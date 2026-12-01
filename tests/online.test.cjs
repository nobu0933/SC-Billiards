const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/game/physics.js');require('../src/game/super.js');require('../src/game/rules.js');require('../src/game/match.js');require('../src/online/online.js');
function pair(){
 const cb={start(){},status(){},error(e){throw e;}};
 const host=new PoolOnline(cb),guest=new PoolOnline(cb);
 host.seat=0;guest.seat=1;host.meta=guest.meta={rule:9,variant:'normal',hostName:'Same',guestName:'Same'};
 host.publish=function(){this.version++;guest.receive({v:this.version,round:this.round,scores:this.scores,body:PoolOnlineCodec.pack(this.live),shot:JSON.stringify(this.live.history.at(-1)||null)});};
 host.newSet(0);return {host,guest};
}
test('matchmaking separates rules for both random matches and identical friend passwords',async()=>{
 assert.notEqual(await PoolOnline.lobbyPath('',8),await PoolOnline.lobbyPath('',9));
 assert.notEqual(await PoolOnline.lobbyPath('0123',8),await PoolOnline.lobbyPath('0123',9));
 assert.equal(await PoolOnline.lobbyPath('0123',8),await PoolOnline.lobbyPath('0123',8));
 assert.notEqual(await PoolOnline.lobbyPath('0123',8),await PoolOnline.lobbyPath('123',8));
});
test('stamps display once for each participant, without replaying stale events or arbitrary kinds',()=>{
 const messages=[],session=new PoolOnline({stamp:kind=>messages.push(kind)});
 session.meta={host:'host',guest:'guest'};session.now=()=>100000;
 const events={host:{kind:'laugh',seq:1,time:100000},guest:{kind:'think',seq:1,time:100000}};
 session.receiveStamps(events);session.receiveStamps(events);
 assert.deepEqual(messages,['laugh','think']);
 session.receiveStamps({host:{kind:'unknown',seq:2,time:100000},guest:{kind:'angry',seq:2,time:1000}});
 assert.deepEqual(messages,['laugh','think']);
});
test('stamps use a dedicated small write and throttle rapid repeated taps',async()=>{
 const {host}=pair();let now=100000;host.now=()=>now;host.uid='host';host.ref=p=>p;
 const sent=[];host.d={serverTimestamp:()=>100000,set:(path,value)=>{sent.push({path,value});return Promise.resolve();}};
 assert.equal(host.sendStamp('clap'),true);assert.equal(host.sendStamp('baby'),false);
 await new Promise(r=>setImmediate(r));now+=750;
 assert.equal(host.sendStamp('baby'),true);assert.equal(sent.length,2);
 assert.ok(sent[0].path.endsWith('/stamps/host'));assert.equal(sent[1].value.seq,2);
 assert.equal(host.sendStamp('invalid'),false);
});
test('stamp cooldown begins after server acknowledgement when the connection is slow',async()=>{
 const {host}=pair();let now=100000,finish;
 host.now=()=>now;host.uid='host';host.ref=p=>p;
 host.d={serverTimestamp:()=>now,set:()=>new Promise(resolve=>finish=resolve)};
 assert.equal(host.sendStamp('laugh'),true);now+=1500;
 assert.equal(host.sendStamp('baby'),false);finish();await new Promise(r=>setImmediate(r));
 now+=749;assert.equal(host.sendStamp('baby'),false);
 now++;assert.equal(host.sendStamp('baby'),true);finish();
});
test('the opponent introduction lasts at least two seconds without consuming the shot timer',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let now=100000,starts=0;const status=[];
 const host=new PoolOnline({start(){starts++;},status:v=>status.push(v),error(e){throw e;}});
 Object.assign(host,{seat:0,meta:{rule:9,variant:'super',hostName:'Host',guestName:'Guest'},now:()=>now,publish(){}});
 host.announceOpponent();host.newSet(0,true);
 assert.deepEqual(status,['found']);assert.equal(starts,0);assert.equal(host.canControl(),false);
 now+=1999;t.mock.timers.tick(1999);host.tick(1.999);
 assert.equal(starts,0);assert.equal(host.idle[0],0);assert.equal(host.live.phase,'placing');
 now+=201;t.mock.timers.tick(201);
 assert.equal(starts,1);assert.equal(host.canControl(),true);assert.equal(host.live.remaining(now),60);
});
test('a late recipient still gets two seconds to see the opponent before the game screen starts',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let now=100000,starts=0;
 const guest=new PoolOnline({start(){starts++;},status(){},error(e){throw e;}});
 Object.assign(guest,{seat:1,meta:{rule:9,variant:'super',hostName:'Host',guestName:'Guest'},now:()=>now});
 const live=new PoolMatch(9,'online','Host','super');live.onlineStartAt=now+500;
 guest.receive({v:1,round:1,scores:[0,0],body:PoolOnlineCodec.pack(live),shot:'null',closed:false});
 now+=500;t.mock.timers.tick(500);assert.equal(starts,0);
 now+=1499;t.mock.timers.tick(1499);assert.equal(starts,0);
 now++;t.mock.timers.tick(1);assert.equal(starts,1);
});
test('online shot replicates before-state, power and impact; passive peer cannot time out',()=>{
 const {host,guest}=pair();host.live.state.break=false;host.live.phase='aiming';host.live.state.ballInHand=false;
 const c=host.live.state.balls[0];host.command(0,{type:'shot',seq:1,round:1,angle:.2,power:.4,impactY:.3,x:c.x,y:c.y});
 assert.equal(guest.live.phase,'striking');assert.equal(guest.live.pendingPower,.4);assert.equal(guest.live.pendingImpactY,.3);
 assert.deepEqual(guest.live.state,host.live.state);
 guest.live.phase='aiming';guest.live.deadline=0;guest.live.update(1);assert.equal(guest.live.phase,'aiming');
 assert.equal(guest.live.canUndo(),false);
});
test('online rejects wrong seat, stale round, invalid shots and duplicate requests',()=>{
 const {host}=pair(),m=host.live,c=m.state.balls[0];
 const shot={type:'shot',seq:1,round:1,angle:0,power:.4,impactY:0,x:c.x,y:c.y};
 host.command(1,shot);assert.equal(m.phase,'placing');
 host.command(0,{...shot,round:0});assert.equal(m.phase,'placing');
 host.command(0,{...shot,power:2});assert.equal(m.phase,'placing');
 host.command(0,{...shot,seq:2});assert.equal(m.phase,'striking');
 host.command(0,{...shot,seq:2});assert.equal(m.history.length,1);
});
test('surrender ends one set and both ready votes start the next, with shared scores',()=>{
 const {host,guest}=pair();host.command(1,{type:'surrender',seq:1,round:1});
 assert.equal(host.live.state.winner,0);assert.equal(guest.live.state.winner,0);
 host.command(0,{type:'next',seq:1,round:1});assert.equal(host.round,1);
 host.command(1,{type:'next',seq:2,round:1});assert.equal(host.round,2);assert.equal(guest.round,2);
 assert.deepEqual(host.scores,[1,0]);assert.deepEqual(guest.scores,[1,0]);assert.equal(host.live.state.turn,1);
});
test('replay is isolated while the authoritative online clock and table continue',()=>{
 const {host}=pair();const m=host.live;
 m.shoot(.3);m.launch();m.phase='aiming';m.deadline=host.now()+100;
 host.toggleReplay();assert.ok(host.replay);assert.notEqual(host.replay.state,m.state);
 m.deadline=host.now()-1;host.tick(.2);
 assert.ok(['striking','moving'].includes(m.phase));assert.equal(host.replay,null);
});

test('idle time pauses on the other turn, resumes, and clicking resets only the local player',()=>{
 const {host}=pair();let now=100000;host.now=()=>now;host.clockAt=now;host.clockTurn=0;
 host.live.update=()=>{};host.preview=()=>{};host.writePresence=async()=>{};
 now+=50000;host.tick(50);assert.equal(host.idle[0],50000);
 host.live.state.turn=1;host.tick(0);now+=40000;host.tick(40);
 assert.equal(host.idle[0],50000);assert.equal(host.idle[1],40000);
 host.touch();assert.equal(host.idle[0],50000);
 host.live.state.turn=0;host.tick(0);host.touch();assert.equal(host.idle[0],0);
 now+=90000;host.tick(90);assert.equal(host.retired,true);assert.equal(host.live.state.winner,1);
});

test('an unselected result retires after 30 seconds without changing the completed winner',()=>{
 const {host}=pair();let now=100000;host.now=()=>now;host.live.update=()=>{};host.preview=()=>{};host.writePresence=async()=>{};
 host.live.phase='ended';host.live.state.winner=0;host.tick(0);
 now+=29999;host.tick(29.999);assert.equal(host.retired,false);
 now++;host.tick(.001);assert.equal(host.retired,true);assert.equal(host.live.state.winner,0);
});

test('remote idle retirement delivers the reason and cannot be overwritten by a late frame',()=>{
 const {host,guest}=pair();const statuses=[];guest.cb.status=s=>statuses.push(s);guest.writePresence=async()=>{};
 host.peerExit('idle-timeout');
 const frame={v:host.version+1,round:host.round,scores:host.scores,body:PoolOnlineCodec.pack(host.live),shot:'null',closed:true};
 guest.receive(frame);assert.equal(guest.retired,true);assert.equal(guest.live.state.winner,0);
 assert.ok(statuses.includes('idle-timeout'));
 guest.receive({...frame,v:frame.v+1,closed:false});assert.equal(guest.retired,true);
});

test('remote previews interpolate all controls while authoritative state stays at the received target',()=>{
 const {host}=pair();host.seat=1;let now=1000;host.now=()=>now;
 const m=host.live,c=m.state.balls[0],x=c.x,y=c.y;m.angle=Math.PI-.1;m.state.break=false;
 host.acceptPreview({round:1,x:x+5,y:y+5,angle:-Math.PI+.1,impact:{x:.4,y:.8},power:.8});
 assert.equal(c.x,x+5);assert.equal(m.previewPower,.8);
 now+=150;const v=host.visualPreview();
 assert.equal(v.x,x+2.5);assert.equal(v.y,y+2.5);assert.ok(Math.abs(v.angle-Math.PI)<1e-10);
 assert.equal(v.impact.y,.4);assert.equal(v.power,.4);
 host.drawPreview(()=>{assert.equal(c.x,x+2.5);assert.equal(m.previewPower,.4);});
 assert.equal(c.x,x+5);assert.equal(m.previewPower,.8);
 host.acceptPreview({round:1,x:x+8,y:y+8,angle:0,impact:{x:0,y:0},power:.2});
 assert.equal(host.visualPreview().x,v.x);
 now+=300;assert.equal(host.visualPreview().x,x+8);
});

test('replay return snaps to the current table instead of interpolating from replay controls',()=>{
 const {host}=pair();host.seat=1;host.live.update=()=>{};
 host.replay={deadline:0,advanceReplay(){this.replay=null;},replay:{}};
 host.previewTween={from:{},to:{},start:0};host.tick(0);
 assert.equal(host.replay,null);assert.equal(host.previewTween,null);
});

test('slow preview writes never accumulate a queue of stale aim positions',async()=>{
 const {host}=pair();const sent=[];let finish;
 host.db={};host.ref=p=>p;host.d={set:(p,value)=>{sent.push(JSON.parse(value));return new Promise(r=>finish=r);}};
 host.preview();host.live.angle=.5;host.preview();host.live.angle=.8;host.preview();
 assert.equal(sent.length,1);
 finish();await new Promise(r=>setImmediate(r));host.preview();
 assert.equal(sent.length,2);assert.equal(sent[1].angle,.8);
 finish();
});

test('online replay stop immediately restores the live view without changing its deadline',()=>{
 const {host}=pair(),live=host.live;
 live.shoot(.3);live.launch();live.phase='aiming';live.deadline=host.now()+45000;
 host.toggleReplay();assert.ok(host.replay);
 const deadline=live.deadline;host.toggleReplay();
 assert.equal(host.replay,null);assert.equal(host.live,live);assert.equal(live.deadline,deadline);
});

test('guest shot starts before a network reply and acknowledgement does not rewind its animation',()=>{
 const {host,guest}=pair();host.live.state.turn=1;host.live.breaker=1;host.publish();
 let request;guest.ref=p=>p;guest.d={set:(p,value)=>{request=JSON.parse(value);return Promise.resolve();}};
 guest.live.angle=.2;guest.live.impact.y=.3;guest.shoot(.6);
 assert.equal(guest.live.phase,'striking');assert.equal(guest.pending,true);
 guest.live.launch();const velocity=guest.live.state.balls[0].vx;
 host.command(1,request);
 assert.equal(guest.pending,false);assert.equal(guest.live.phase,'moving');
 assert.equal(guest.live.state.balls[0].vx,velocity);
 host.live.phase='aiming';host.live.state.turn=0;host.publish();
 assert.equal(guest.live.phase,'aiming');assert.equal(guest.live.state.turn,0);
});
