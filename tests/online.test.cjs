const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/game/physics.js');require('../src/game/super.js');require('../src/game/rules.js');require('../src/game/match.js');require('../src/online/online.js');
function pair(){
 const cb={start(){},status(){},error(e){throw e;}};
 const host=new PoolOnline(cb),guest=new PoolOnline(cb);
 host.seat=0;guest.seat=1;host.meta=guest.meta={rule:9,variant:'normal',hostName:'Same',guestName:'Same'};
 host.publish=function(){this.version++;guest.receive({v:this.version,round:this.round,scores:this.scores,body:PoolOnlineCodec.pack(this.live),shot:JSON.stringify(this.live.history.at(-1)||null)});};
 host.newSet(0);return {host,guest};
}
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
