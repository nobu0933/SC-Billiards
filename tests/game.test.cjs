const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/game/physics.js');
require('../src/game/super.js');
require('../src/game/rules.js');
require('../src/game/match.js');
require('../src/game/cpu.js');
const P=PoolPhysics,R=PoolRules;
test('break fouls restore the initial table and halve the same player clock down to zero',()=>{
  const m=new PoolMatch(9,'local','Test','super'),initial=structuredClone(m.state.balls);
  m.state.turn=1;
  for(const limit of [30,15,7,3,1,0]){
    m.phase='aiming';m.shoot(.2);m.launch();
    m.events={first:1,rail:false,breakRails:new Set(),pots:[]};
    m.finish(100000);
    assert.equal(m.phase,'break-alert');
    assert.equal(m.foulEvent.turn,1);assert.equal(m.foulEvent.foul,'breakFoul');
    assert.equal(m.canReplay(),false);
    const held=structuredClone(m.state.balls);
    m.shoot(1,100100);
    m.update(1.1,101100);
    assert.equal(m.phase,'break-alert');
    assert.deepEqual(m.state.balls,held);
    m.update(.1,101200);
    assert.deepEqual(m.state.balls,initial);
    assert.equal(m.state.turn,1);assert.equal(m.state.break,true);
    assert.equal(m.state.breakTimeLimit,limit);
    assert.equal(m.deadline,101200+limit*1000);
    if(limit===0){assert.equal(m.phase,'striking');assert.equal(m.pendingPower,1);}
    else {m.shoot(.1,100000);assert.equal(m.pendingPower,1);}
  }
});
test('a break scratch keeps the played table and passes ball in hand to the opponent',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  m.before=structuredClone(m.state);
  const cue=m.state.balls[0];cue.sunk=true;
  const object=m.state.balls.find(b=>b.id===1);object.x+=30;
  m.events={first:[1],rail:true,breakRails:new Set([1,2,3,4]),pots:[0],falls:[]};
  m.finish();
  assert.deepEqual(m.foulEvent,{sequence:1,turn:0,foul:'scratch',nextTurn:1,winner:null});
  assert.equal(m.state.break,false);
  assert.equal(m.state.turn,1);
  assert.equal(m.state.ballInHand,true);
  assert.equal(object.x,m.state.balls.find(b=>b.id===1).x);
  assert.equal(m.state.breakTimeLimit,undefined);
  assert.equal(m.phase,'placing');
});
test('a break with enough rails continues after a wrong first hit',()=>{
  const m=new PoolMatch(9,'local','Test');m.before=structuredClone(m.state);
  const ball=m.state.balls.find(b=>b.id===2);ball.x+=25;
  m.events={first:[2],rail:true,breakRails:new Set([1,2,3,4]),pots:[],falls:[]};
  m.finish();
  assert.equal(m.state.break,false);assert.equal(m.state.turn,1);
  assert.equal(m.state.ballInHand,true);assert.equal(m.state.balls.find(b=>b.id===2).x,ball.x);
});
test('a legal eight-ball break with the eight pocketed continues with the eight respotted',()=>{
  const m=new PoolMatch(8,'local','Test');m.before=structuredClone(m.state);
  m.state.balls.find(b=>b.id===8).sunk=true;
  m.events={first:[1],rail:true,breakRails:new Set([1,2,3,4]),pots:[8],falls:[]};
  m.finish();
  assert.equal(m.state.break,false);assert.equal(m.state.turn,0);
  assert.equal(m.state.ballInHand,false);assert.equal(m.state.balls.find(b=>b.id===8).sunk,false);
});
test('a timed out break always launches at maximum power',()=>{
  const m=new PoolMatch(8,'local','Test');m.deadline=Date.now()-1;
  m.update(0);assert.equal(m.pendingPower,1);assert.equal(m.history[0].power,1);
});
test('CPU limits draw at long range with weak or medium power',()=>{
  const length=P.T.right-P.T.left;
  assert.ok(PoolCPU.limitBackspin(.9,length*5/6,.5)<=.16);
  assert.ok(PoolCPU.limitBackspin(.9,length*.8,.6)<.9);
  assert.equal(PoolCPU.limitBackspin(.9,200,.5),.9);
  for(const power of [.1,.5,.8])assert.equal(PoolCPU.limitBackspin(.9,length*2/3,power),.9);
  assert.equal(PoolCPU.limitBackspin(.9,length,.8),.9);
  assert.equal(PoolCPU.limitBackspin(-.8,length,.5),-.8);
});
test('CPU plans a legal shot and launches after its cue animation',()=>{
  const m=new PoolMatch(9,'cpu','Test');m.state.turn=1;m.state.break=false;m.state.ballInHand=false;
  m.state.balls=[P.ball(0,540,380),P.ball(1,540,250),P.ball(2,700,380)];
  const plan=PoolCPU.plan(m.state,()=>.5);
  assert.ok(Number.isFinite(plan.angle));assert.ok(plan.power>0&&plan.power<=1);
  m.update(.2);assert.ok(m.cpuPlan);assert.equal(m.history.length,0);
  m.update(1.6);assert.equal(m.history.length,1);
  assert.ok(['moving','striking'].includes(m.phase));
});
test('CPU breaks aim at the leftmost object ball with maximum power',()=>{
  for(const rule of [8,9])for(const variant of ['normal','super']){
    const m=new PoolMatch(rule,'cpu','Test',variant);m.state.turn=1;
    for(const randomValue of [.1,.5,.9]){
      const plan=PoolCPU.plan(m.state,()=>randomValue);
      const cue={...m.state.balls[0],...plan.position};
      const apex=m.state.balls.filter(b=>b.id&&!b.sunk).sort((a,b)=>a.x-b.x)[0];
      assert.equal(plan.power,1);
      assert.equal(plan.position.x,P.grid.headX);
      assert.equal(plan.angle,Math.atan2(apex.y-cue.y,apex.x-cue.x));
    }
  }
});
test('CPU seeks a cushion route when an illegal ball blocks the nearest legal ball',()=>{
  const m=new PoolMatch(9,'cpu','Test');
  Object.assign(m.state,{turn:1,break:false,ballInHand:false,balls:[P.ball(0,300,337),P.ball(1,700,337),P.ball(2,500,337)]});
  const shot=PoolCPU.plan(m.state,()=>.5);
  m.state.mode='local';
  assert.ok(shot.power>=.4&&shot.power<=.85);
  m.angle=shot.angle;m.impact.y=shot.impactY;m.shoot(shot.power);m.update(20);
  assert.equal(m.events.first,1);
  assert.equal(m.state.balls[0].sunk,false);
  assert.ok(m.events.rail||m.events.pots.length);
});
test('CPU avoids a moving pocket before contact and searches another legal ball',()=>{
  const m=new PoolMatch(8,'local','Test','super');
  const cue=P.ball(0,500,400),near=P.ball(1,500,280),other=P.ball(2,700,400);
  near.kind=other.kind='electron';
  Object.assign(m.state,{break:false,ballInHand:false,groups:['low','high'],balls:[cue,near,other],
    holes:[{x:500,y:340,vx:0,vy:0,sunk:false,activeAt:0}]});
  const shot=PoolCPU.plan(m.state,()=>.5);
  const dx=Math.cos(shot.angle),dy=Math.sin(shot.angle),along=-60*dy;
  assert.ok(along<=0||Math.abs(60*dx)>12.2);
  const hit=P.trace(m.state.balls,shot.angle);
  assert.equal(hit.pocket,null);
});
test('random racks preserve fixed positions and avoid overlap',()=>{
  for(const rule of [8,9])for(let trial=0;trial<25;trial++){
    const balls=R.rack(rule);assert.equal(new Set(balls.map(b=>b.id)).size,rule===8?16:10);
    assert.equal(balls[0].x,P.grid.headX);assert.equal(balls[0].y,P.grid.centerY);
    assert.ok(Math.abs(balls[1].x-P.grid.footX)<=0.36);
    if(rule===8)assert.equal(balls[5].id,8);
    else {assert.equal(balls[1].id,1);assert.equal(balls[5].id,9);}
    for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++)
      assert.ok(Math.hypot(balls[i].x-balls[j].x,balls[i].y-balls[j].y)>=2*P.T.radius);
  }
});
test('top and bottom pockets and straight breaks are mirror symmetric',()=>{
  const mid=P.grid.centerY;
  for(let i=0;i<3;i++){
    assert.equal(P.pockets[i][0],P.pockets[i+3][0]);
    assert.equal(P.pockets[i][1]+P.pockets[i+3][1],2*mid);
  }
  const upper=R.rack(8),lower=structuredClone(upper);
  for(const ball of lower)ball.y=2*mid-ball.y;
  upper[0].vx=lower[0].vx=1600;
  const first=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  const a=first(),b=first();
  for(let i=0;i<1200;i++){P.step(upper,1/480,a);P.step(lower,1/480,b);}
  upper.forEach((ball,i)=>{
    assert.equal(ball.sunk,lower[i].sunk);
    assert.ok(Math.abs(ball.x-lower[i].x)<1e-6);
    assert.ok(Math.abs(ball.y+lower[i].y-2*mid)<1e-6);
  });
});
test('pocket dimensions place six openings on the rails and keep ordinary rails solid',()=>{
  assert.equal((P.T.right-P.T.left)/(P.T.bottom-P.T.top),2);
  assert.equal(P.T.left-P.pockets[0][0],P.T.top-P.pockets[0][1]);
  const cue=P.ball(0,P.grid.centerX,300);
  const prediction=P.trace([cue],-Math.PI/2);
  assert.deepEqual(prediction.pocket,P.pockets[1]);
  assert.ok(Number.isFinite(prediction.distance));
  const ball=P.ball(1,P.grid.centerX,P.T.top+P.T.radius+.1);ball.vy=-80;
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  for(let i=0;i<80&&!ball.sunk;i++)P.step([ball],1/480,e);
  assert.equal(ball.sunk,true);
  const railBall=P.ball(2,620,P.T.top+P.T.radius+.1);railBall.vy=-80;
  P.step([railBall],1/480,e);
  assert.ok(railBall.vy>0);
});
test('central pocket throats are parallel and reflect horizontally on both sides',()=>{
  const reach=P.pocketGeometry.sideRadius+P.pocketGeometry.rim;
  for(const index of [1,4]){
    const [cx,cy]=P.pockets[index],railY=index===1?P.T.top:P.T.bottom;
    for(const side of [-1,1]){
      const x=cx+side*reach;
      const segments=P.surfaceOutline.map((a,i)=>[a,P.surfaceOutline[(i+1)%P.surfaceOutline.length]]);
      assert.ok(segments.some(([a,b])=>Math.abs(a[0]-x)<1e-8&&Math.abs(b[0]-x)<1e-8&&
        Math.abs(Math.min(a[1],b[1])-Math.min(cy,railY))<1e-8&&
        Math.abs(Math.max(a[1],b[1])-Math.max(cy,railY))<1e-8));
      const ball=P.ball(0,x-side*(P.T.radius-.1),(cy+railY)/2);
      ball.vx=side*60;
      assert.ok(P.reflectRails(ball));
      assert.ok(ball.vx*side<0);
      assert.ok(Math.abs(ball.vy)<1e-8);
    }
  }
});
test('corner jaws are parallel 45 degree walls and reflect a grazing shot',()=>{
  const outline=P.surfaceOutline;
  for(const [a,b] of [[outline[0],outline[1]],[outline[25],outline[26]]]){
    assert.ok(Math.abs((b[0]-a[0])-(b[1]-a[1]))<1e-8);
    const sign=Math.sign(b[0]-a[0]),nx=-sign/Math.SQRT2,ny=sign/Math.SQRT2;
    const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
    const cue=P.ball(0,x+nx*12,y+ny*12);
    const prediction=P.trace([cue],Math.atan2(-ny,-nx));
    assert.ok(Math.abs(prediction.distance-(12-P.T.radius))<1e-6);
    cue.x=x+nx*(P.T.radius-.1);cue.y=y+ny*(P.T.radius-.1);
    cue.vx=-nx*60;cue.vy=-ny*60;
    assert.ok(P.reflectRails(cue));assert.ok(cue.vx*nx+cue.vy*ny>0);
  }
});
test('simultaneous rack contacts do not depend on ball array order',()=>{
  const original=R.rack(8),reversed=[original[0],...original.slice(1).reverse()].map(b=>structuredClone(b));
  original[0].x=original[1].x-2*P.T.radius+0.3;
  original[0].y=original[1].y;
  reversed[0].x=original[0].x;reversed[0].y=original[0].y;
  original[0].vx=reversed[0].vx=500;
  const events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  P.step(original,1/480,events());P.step(reversed,1/480,events());
  for(const ball of original){
    const other=reversed.find(b=>b.id===ball.id);
    assert.ok(Math.hypot(ball.x-other.x,ball.y-other.y)<1e-9);
    assert.ok(Math.hypot(ball.vx-other.vx,ball.vy-other.vy)<1e-9);
  }
});
test('pocketed balls roll at a slow lip, then sink and disappear',()=>{
  const [px,py]=P.pockets[1],events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  const slow=P.ball(1,px+P.pocketRadius(1)-.1,py);slow.vx=-20;slow.wy=slow.vx/P.T.radius;
  P.step([slow],1/480,events());
  assert.equal(slow.sunk,true);assert.equal(slow.fall.lip,true);
  const start=slow.fall.start;
  const atLip=P.pocketVisual(slow,start+140);
  assert.ok(atLip.x<slow.fall.x);
  assert.notDeepEqual(atLip.q,slow.fall.q);
  const falling=P.pocketVisual(slow,start+500);
  assert.ok(falling.radius<P.T.radius);
  assert.ok(falling.opacity<1);
  assert.equal(P.pocketVisual(slow,start+801),null);
  const fast=P.ball(2,px+P.pocketRadius(1)-.1,py);fast.vx=-300;
  P.step([fast],1/480,events());
  assert.equal(fast.fall.lip,false);
  assert.deepEqual(P.pocketVisual(fast,fast.fall.start+100).q,fast.fall.q);
});
test('cloth converts sliding velocity to roll, then stops',()=>{
  const b=P.ball(1,300,300);b.vx=100;
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  for(let i=0;i<150;i++)P.step([b],1/480,e);
  assert.ok(b.wy>0);assert.ok(Math.abs(b.vx-P.T.radius*b.wy)<.1);
  for(let i=0;i<5000;i++)P.step([b],1/480,e);
  assert.equal(P.moving([b]),false);
});
test('rolling resistance increases smoothly and stays above the previous curve',()=>{
  const previous=speed=>13+100*Math.max(0,1-speed/100)**2+20/(1+(speed/200)**2);
  assert.equal(P.rollingDeceleration(0),previous(0));
  for(const speed of [0,25,50,75,100,150,300,800,1600]){
    assert.ok(P.rollingDeceleration(speed)>=previous(speed));
  }
  assert.ok(P.rollingDeceleration(100)>previous(100)+25);
  assert.ok(P.rollingDeceleration(1600)-previous(1600)<10);
  for(let speed=1;speed<=1600;speed++){
    assert.ok(P.rollingDeceleration(speed)<P.rollingDeceleration(speed-1));
  }
  const events={first:null,rail:false,breakRails:new Set(),pots:[]};
  const slow=P.ball(1,400,338);slow.vx=30;slow.wy=slow.vx/P.T.radius;
  for(let i=0;i<720;i++)P.step([slow],1/480,events);
  assert.equal(P.moving([slow]),false);
  const fast=P.ball(2,400,338);fast.vx=120;fast.wy=fast.vx/P.T.radius;
  P.step([fast],1/480,events);
  assert.ok(Math.abs(fast.vx-(120-P.rollingDeceleration(120)/480))<0.01);
});
test('strong break settles and undo restores rack and resets clock',()=>{
  const m=new PoolMatch(8,'local','Test'),initial=structuredClone(m.state.balls);
  m.shoot(1);let count=0;
  while(['striking','moving'].includes(m.phase)&&count++<30000)m.update(1/120);
  assert.ok(count<30000);assert.ok(m.events.first!==null);
  m.undo();assert.deepEqual(m.state.balls,initial);assert.equal(m.remaining(),60);assert.equal(m.state.break,true);
});
test('undo during an unfinished shot restores the last settled table',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  const settled=structuredClone(m.state);
  m.shoot(1);m.update(.5);
  assert.equal(m.phase,'moving');assert.equal(m.canUndo(),true);
  assert.equal(m.undo(),true);
  assert.deepEqual(m.state,settled);
  assert.equal(m.phase,'placing');assert.equal(m.remaining(),60);
  assert.equal(m.history.length,0);
  m.update(1);
  assert.deepEqual(m.state,settled);
});
test('CPU undo skips CPU shots and restores the latest player shot',()=>{
  const m=new PoolMatch(9,'cpu','Test');
  const beforePlayer=structuredClone(m.state);
  m.shoot(.3);
  m.phase='aiming';m.state.turn=1;
  m.shoot(.5);m.update(.2);
  assert.equal(m.canUndo(),true);
  assert.equal(m.undo(),true);
  assert.deepEqual(m.state,beforePlayer);
  assert.equal(m.history.length,0);
  assert.equal(m.remaining(),60);
});
test('replay resimulates a completed shot without changing the live table',()=>{
  const m=new PoolMatch(9,'local','Test');
  m.angle=0.06;m.impact.y=.35;m.shoot(.6);
  const shot=m.history[0];
  assert.equal(shot.angle,.06);
  assert.equal(shot.impactY,.35);
  assert.equal(shot.power,.6);
  m.update(20);
  const live=structuredClone(m.state),phase=m.phase,deadline=m.deadline;
  assert.equal(m.startReplay(),true);
  assert.deepEqual(m.state,shot.state);
  assert.equal(m.replay.stage,'drawing');
  m.update(.06);m.toggleReplay();
  const held=m.replay.drawTime;
  m.update(1);
  assert.equal(m.replay.drawTime,held);
  m.toggleReplay();m.update(.6);
  assert.equal(m.replay.stage,'ready');
  m.update(.7);
  assert.equal(m.replay.stage,'ready');
  m.update(20);
  assert.equal(m.replay,null);
  assert.deepEqual(m.state,live);
  assert.equal(m.phase,phase);
  assert.ok(m.deadline>=deadline);
  assert.equal(m.history.length,1);
  assert.equal(m.startReplay(),true);
  m.stopReplay();
});
test('undo discards the latest replay and selects the preceding shot',()=>{
  const m=new PoolMatch(9,'practice','Test');
  m.shoot(.2);m.update(20);
  m.shoot(.7);m.update(20);
  assert.equal(m.history.length,2);
  m.undo();
  assert.equal(m.history.length,1);
  assert.equal(m.startReplay(),true);
  assert.equal(m.pendingPower,.2);
  m.stopReplay();
});
test('replay uses the live turn clock and expires into an automatic shot',()=>{
  const m=new PoolMatch(9,'online','Test');
  m.shoot(.4);m.update(20);
  m.deadline=Date.now()-1000;
  assert.equal(m.startReplay(),true);
  assert.equal(m.remaining(),0);
  m.update(0);
  assert.equal(m.replay,null);
  assert.equal(m.history.length,2);
});
test('offline replay freezes the clock including pauses and resumes with the same time',()=>{
  for(const mode of ['local','cpu']){
    const m=new PoolMatch(9,mode,'Test');m.shoot(.2);m.update(10);
    m.phase='aiming';m.state.turn=0;
    const now=Date.now();m.deadline=now+23456;
    assert.equal(m.startReplay(now),true);
    m.toggleReplay();m.update(120,now+120000);
    assert.equal(m.remaining(now+120000),24);
    assert.ok(m.replay);
    m.stopReplay(now+120000);
    assert.equal(m.deadline,now+120000+23456);
    assert.equal(m.remaining(now+121000),23);
  }
});
test('CPU high difficulty power has an increasing draw floor',()=>{
  assert.ok(Math.abs(PoolCPU.shotPower(200,()=>0,800)-.46)<1e-10);
  for(const d of [0,.25,.5,.75,1]){
    const minimum=PoolCPU.shotPower(d*PoolCPU.tuning.powerDifficultyScale,()=>0);
    assert.ok(Math.abs(minimum-Math.max(.24,.16+.34*d))<1e-10);
    assert.ok(PoolCPU.shotPower(d*PoolCPU.tuning.powerDifficultyScale,()=>1)<=.9);
  }
});
test('eight ball early loss, legal win, scratch loss',()=>{
  const m=new PoolMatch(8,'local','Test'),s=m.state;
  s.break=false;s.groups=['low','high'];
  const e={first:1,rail:true,breakRails:new Set(),pots:[8]};
  assert.equal(R.evaluate(s,s.balls,e).winner,1);
  s.balls.forEach(b=>{if(b.id>0&&b.id<8)b.sunk=true;});e.first=8;
  assert.equal(R.evaluate(s,s.balls,e).winner,0);
  s.balls[0].sunk=true;assert.equal(R.evaluate(s,s.balls,e).winner,1);
});
test('eight ball is legal without assigned groups after either group is cleared',()=>{
  for(const cleared of ['low','high']){
    const m=new PoolMatch(8,'local','Test'),s=m.state;
    s.break=false;
    for(const b of s.balls)if(b.id>0&&b.id!==8&&R.group(b.id)===cleared)b.sunk=true;
    assert.deepEqual(R.legal(s),[8]);
    const e={first:8,rail:true,breakRails:new Set(),pots:[8]};
    assert.equal(R.evaluate(s,s.balls,e).winner,0);
  }
});
test('practice nine ball violation keeps player and respots nine',()=>{
  const m=new PoolMatch(9,'practice','Test');m.state.break=false;
  const result=R.evaluate(m.state,m.state.balls,{first:2,rail:true,breakRails:new Set(),pots:[9]});
  assert.equal(result.turn,0);assert.equal(result.foul,'wrong');assert.deepEqual(result.respot,[9]);
});
test('super mode respots a sunk nine as a stationary electron',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  const nine=m.state.balls.find(b=>b.id===9);
  Object.assign(nine,{sunk:true,kind:'cooper',ids:[9,4],vx:120,vy:-30,wx:2,wy:3,wz:4});
  m.respot(9);
  const restored=m.state.balls.find(b=>b.id===9&&!b.sunk);
  assert.equal(restored.kind,'electron');
  assert.equal(restored.ids,null);
  assert.deepEqual([restored.vx,restored.vy,restored.wx,restored.wy,restored.wz],[0,0,0,0,0]);
  assert.deepEqual(restored.q,[1,0,0,0]);
});
test('respotting a nine does not replace a live Cooper pair with an electron',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  const nine=m.state.balls.find(b=>b.id===9);
  nine.id=4;
  nine.x=P.grid.headX;
  nine.y=P.grid.centerY+60;
  const pair=Object.assign(P.ball(9,P.grid.centerX,P.grid.centerY+80),{kind:'cooper',ids:[9,2]});
  m.state.balls.push(pair);
  m.respot(9);
  assert.equal(pair.kind,'cooper');
  assert.deepEqual(pair.ids,[9,2]);
  assert.equal(m.state.balls.filter(b=>b.id===9&&!b.sunk&&b.kind==='electron').length,1);
});
test('deadline fires once and undo grants sixty seconds',()=>{
  const m=new PoolMatch(9,'local','Test');m.deadline=Date.now()-1;m.update(.01);
  assert.equal(m.phase,'striking');assert.equal(m.history.length,1);m.update(.01);assert.equal(m.history.length,1);
  m.phase='ended';m.undo();assert.equal(m.remaining(),60);
});
test('ball in hand survives repeated placement and aiming, then restores on undo',()=>{
  const m=new PoolMatch(8,'local','Test');
  m.state.break=false;m.state.ballInHand=true;m.phase='placing';
  assert.equal(m.place(250,250),true);
  m.phase='aiming';
  assert.equal(m.place(280,260),true);
  assert.equal(m.canPlace(),true);
  m.shoot(.3);
  assert.equal(m.canPlace(),false);
  assert.equal(m.place(300,280),false);
  m.phase='ended';m.undo();
  assert.equal(m.canPlace(),true);
  assert.equal(m.remaining(),60);
});
test('world angular velocity rotates the pattern in the travel direction after a turn',()=>{
  const b=P.ball(1,400,330),half=Math.sqrt(.5);
  b.q=[half,0,0,half];b.vx=100;b.wy=b.vx/P.T.radius;
  P.step([b],1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  const [w,x,y,z]=b.q;
  const topX=2*(x*z+w*y),topY=2*(y*z-w*x);
  assert.ok(topX>0);
  assert.ok(Math.abs(topY)<1e-10);
});
test('slip settles quickly after perpendicular change of velocity',()=>{
  const b=P.ball(1,350,300);
  b.vy=250;b.wy=250/P.T.radius;
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  for(let i=0;i<144;i++)P.step([b],1/480,e);
  assert.ok(Math.hypot(b.vx-P.T.radius*b.wy,b.vy+P.T.radius*b.wx)<.1);
});
test('maximum power launches at 1600 table units per second',()=>{
  const m=new PoolMatch(8,'practice','Test');
  m.shoot(1);m.launch();
  assert.ok(Math.abs(Math.hypot(m.state.balls[0].vx,m.state.balls[0].vy)-1600)<1e-8);
});
test('delayed background update matches frequent updates',()=>{
  const frequent=new PoolMatch(8,'practice','Test');
  const delayed=new PoolMatch(8,'practice','Test');
  delayed.state=structuredClone(frequent.state);delayed.angle=frequent.angle;
  const start=Date.now();
  frequent.shoot(1,start);delayed.shoot(1,start);
  for(let i=1;i<=1200;i++)frequent.update(1/120,start+i*1000/120);
  delayed.update(10,start+10000);
  for(let i=0;i<frequent.state.balls.length;i++){
    const a=frequent.state.balls[i],b=delayed.state.balls[i];
    assert.equal(a.sunk,b.sunk);
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<.01);
  }
});
test('long pause completes shot and charges elapsed time to next turn',()=>{
  const m=new PoolMatch(9,'local','Test'),start=Date.now();
  m.state.break=false;
  m.shoot(.2,start);
  m.update(50,start+50000);
  assert.notEqual(m.phase,'moving');
  assert.ok(m.remaining(start+50000)<60);
  assert.equal(m.history.length,1);
});
test('position jitter alone changes identical break outcomes',()=>{
  const originalRandom=Math.random;
  function seededRack(seed){
    let value=seed;
    Math.random=()=>{value=(1664525*value+1013904223)>>>0;return value/4294967296;};
    try{return R.rack(8);}finally{Math.random=originalRandom;}
  }
  const first=seededRack(123),second=seededRack(456);
  // Keep the same ball identities and shot direction to isolate position changes.
  second.forEach((ball,index)=>{ball.id=first[index].id;});
  function simulate(balls){
    const match=new PoolMatch(8,'practice','Test');
    match.state.balls=balls;match.angle=0;match.shoot(1);match.update(45);
    assert.notEqual(match.phase,'moving');
    return match.state.balls;
  }
  const a=simulate(first),b=simulate(second);
  assert.ok(a.some((ball,index)=>ball.sunk!==b[index].sunk ||
    Math.hypot(ball.x-b[index].x,ball.y-b[index].y)>P.T.radius*2));
});
test('initial aim varies subtly and holds its offset during placement',()=>{
  const m=new PoolMatch(9,'local','Test');
  const cue=m.state.balls[0],target=m.state.balls.find(b=>b.id===1);
  const direct=Math.atan2(target.y-cue.y,target.x-cue.x);
  assert.ok(Math.abs(m.angle-direct)<=.15*Math.PI/180+1e-10);
  const offset=m.aimOffset;
  m.place(300,320);
  assert.equal(m.aimOffset,offset);
  assert.ok(Math.abs(m.angle-Math.atan2(target.y-320,target.x-300)-offset)<1e-10);
  m.angle=.123;
  m.shoot(.5);m.launch();
  assert.ok(Math.abs(Math.atan2(cue.vy,cue.vx)-.123)<1e-10);
});
test('vertical strike point adds follow or draw and resets after shooting',()=>{
  const makeShot=y=>{
    const match=new PoolMatch(8,'practice','Test');
    match.angle=0;match.impact={x:.4,y};match.shoot(.35);
    assert.deepEqual(match.impact,{x:0,y:0});
    match.launch();return match;
  };
  const follow=makeShot(-1),center=makeShot(0),draw=makeShot(1);
  assert.ok(follow.state.balls[0].wy>0);
  assert.ok(Math.abs(center.state.balls[0].wy)<1e-12);
  assert.ok(draw.state.balls[0].wy<0);
  const events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  for(const match of [follow,center,draw]){
    const e=events();for(let i=0;i<250;i++)P.step([match.state.balls[0]],1/480,e);
  }
  assert.ok(follow.state.balls[0].vx>center.state.balls[0].vx);
  assert.ok(center.state.balls[0].vx>draw.state.balls[0].vx);
});
test('super mode starts with fixed pockets and walls only reflect balls',()=>{
  const m=new PoolMatch(8,'local','Test','super');
  assert.equal(m.state.holes.length,0);
  assert.ok(m.state.balls.slice(1).every(b=>b.kind==='electron'));
  const b=m.state.balls[1];b.x=P.T.right-P.T.radius-.01;b.y=300;b.vx=400;
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(m.state,1/480,e);
  assert.equal(b.kind,'electron');assert.ok(b.vx<0);
  assert.equal(m.state.holes.length,0);
});
test('straight super breaks can pair the apex ball with either neighbor',()=>{
  const random=Math.random,sides=new Set();
  try{
    for(let seed=1;seed<=4;seed++){
      let value=seed;
      Math.random=()=>{value=(1664525*value+1013904223)>>>0;return value/4294967296;};
      const m=new PoolMatch(9,'local','Test','super');
      const initialY=new Map(m.state.balls.map(b=>[b.id,b.y]));
      m.state.balls[0].vx=1600;
      const e={first:null,rail:false,breakRails:new Set(),pots:[]};
      for(let i=0;i<300;i++){
        PoolSuper.step(m.state,1/480,e);
        const pair=m.state.balls.find(b=>!b.sunk&&b.kind==='cooper'&&b.ids.includes(1));
        if(pair){
          const other=pair.ids.find(id=>id!==1);
          sides.add(Math.sign(initialY.get(other)-initialY.get(1)));
          break;
        }
      }
    }
  }finally{Math.random=random;}
  assert.deepEqual([...sides].sort(),[-1,1]);
});
test('a foul grants a magnetic cue ball that survives a later turn change',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  m.state.break=false;
  m.before=structuredClone(m.state);
  m.events={first:null,rail:false,breakRails:new Set(),pots:[]};
  m.finish();
  assert.equal(m.state.turn,1);
  assert.equal(m.state.ballInHand,true);
  assert.equal(m.state.balls[0].magneticCue,true);
  m.before=structuredClone(m.state);
  m.events={first:1,rail:true,breakRails:new Set(),pots:[]};
  m.finish();
  assert.equal(m.state.balls[0].magneticCue,true);
});
test('a legal pot does not turn an ordinary cue ball magnetic',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  m.state.break=false;m.before=structuredClone(m.state);
  m.events={first:1,rail:false,breakRails:new Set(),pots:[1]};
  m.finish();
  assert.equal(m.state.turn,0);
  assert.equal(m.state.balls[0].magneticCue,false);
});
test('magnetic cue persists when a clean miss passes the turn',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  m.state.break=false;m.state.balls[0].magneticCue=true;
  m.before=structuredClone(m.state);
  m.events={first:1,rail:true,breakRails:new Set(),pots:[]};
  m.finish();
  assert.equal(m.state.turn,1);
  assert.equal(m.state.balls[0].magneticCue,true);
});
test('ordinary cue becomes magnetic at the field and can enter a fixed pocket',()=>{
  const cue=P.ball(0,P.pockets[1][0],P.T.top+P.T.radius+.05);
  cue.vy=-200;
  const s={rule:9,balls:[cue],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.equal(cue.magneticCue,true);
  for(let i=0;i<80&&!cue.sunk;i++)PoolSuper.step(s,1/480,e);
  assert.equal(cue.sunk,true);
  assert.ok(e.pots.includes(0));
});
test('magnetic cue bounces off an electron without creating a pair or hole',()=>{
  const cue=P.ball(0,500,300);cue.magneticCue=true;cue.vx=120;
  const electron=P.ball(2,516,300);electron.kind='electron';
  const s={rule:9,balls:[cue,electron],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.deepEqual(e.first,[2]);
  assert.equal(electron.kind,'electron');
  assert.equal(s.holes.length,0);
  assert.ok(electron.vx>0);
  assert.ok(cue.magneticContact);
});
test('magnetic cue splits a Cooper pair and becomes ordinary',()=>{
  const cue=P.ball(0,500,300);cue.magneticCue=true;cue.vx=120;
  const pair=P.ball(2,516,300);pair.kind='cooper';pair.ids=[2,7];pair.vx=20;
  const s={rule:9,balls:[cue,pair],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  const children=s.balls.filter(b=>!b.sunk&&b.id>0);
  assert.deepEqual(e.first,[2,7]);
  assert.equal(cue.magneticCue,false);
  assert.equal(cue.sunk,false);
  assert.equal(pair.sunk,true);
  assert.deepEqual(children.map(b=>b.id).sort((a,b)=>a-b),[2,7]);
  assert.ok(children.find(b=>b.id===7).vx<0);
  assert.ok(children.find(b=>b.id===2).vx>0);
  const back=children.find(b=>b.id===7),front=children.find(b=>b.id===2);
  assert.ok(Math.hypot(back.x-pair.x,back.y-pair.y)<Math.hypot(front.x-pair.x,front.y-pair.y));
  assert.ok(Math.hypot(back.x-cue.x,back.y-cue.y)>=2*P.T.radius);
  assert.ok(Math.hypot(front.x-back.x,front.y-back.y)>=2*P.T.radius);
  assert.equal(s.holes.length,0);
});
test('electron contacts merge numbers and the Cooper pair passes over a fixed pocket',()=>{
  const a=P.ball(2,500,300),b=P.ball(7,516,300);
  a.kind=b.kind='electron';a.vx=120;b.vx=-20;
  const s={rule:9,balls:[P.ball(0,345,338),a,b],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  const pair=s.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
  assert.deepEqual(pair.ids,[2,7]);assert.ok(Math.abs(pair.vx-50)<1);
  pair.x=P.pockets[1][0];pair.y=P.pockets[1][1];pair.vx=100;pair.vy=0;
  PoolSuper.step(s,1/480,e);
  assert.equal(pair.sunk,false);
  assert.deepEqual(e.pots,[]);
  assert.equal(s.fieldFlashes.length,0);
});
test('electron pairs use the average collision velocity outside the break',()=>{
  const run=()=>{
    const a=P.ball(2,500,300),b=P.ball(7,516,300);
    a.kind=b.kind='electron';a.vx=120;b.vx=-20;
    const s={rule:9,break:false,balls:[P.ball(0,345,338),a,b],holes:[]};
    PoolSuper.step(s,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
    return s.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk).vx;
  };
  assert.ok(Math.abs(run()-50)<1);
});
test('only fusion of the first ball hit on a break inherits the faster electron',()=>{
  for(const fastOnLeft of [true,false]){
    const left=P.ball(2,500,300),right=P.ball(7,516,300);
    left.kind=right.kind='electron';
    const cue=P.ball(0,484,300);cue.vx=120;
    right.x=600;
    const state={rule:9,break:true,balls:[cue,left,right],holes:[]};
    const events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
    const first=events();
    PoolSuper.step(state,1/480,first);
    assert.deepEqual(first.first,[2]);
    assert.equal(state.breakFirstHitUid,left.uid);
    cue.x=345;cue.y=338;cue.vx=cue.vy=0;
    left.x=500;right.x=516;
    left.vx=fastOnLeft?120:20;
    right.vx=fastOnLeft?-20:-120;
    left.wy=.75;left.wz=3;
    right.wy=-1.25;right.wz=-4;
    const fast=fastOnLeft?left:right;
    const reference=structuredClone(fast);
    PoolSuper.step({rule:9,break:true,balls:[P.ball(0,345,338),reference],holes:[]},1/480,events());
    PoolSuper.step(state,1/480,first);
    const pair=state.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
    assert.ok(pair);
    assert.deepEqual(pair.ids,[2,7]);
    for(const key of ['vx','vy','wx','wy','wz'])assert.equal(pair[key],reference[key]);
    assert.deepEqual(pair.q,reference.q);
    assert.equal(state.breakFirstHitUid,undefined);
    // Split the resulting pair at the field, then collide its electrons again.
    pair.x=600;pair.y=P.T.top+P.T.radius+.05;pair.vx=0;pair.vy=-200;
    PoolSuper.step(state,1/480,first);
    const children=state.balls.filter(ball=>ball.id>0&&!ball.sunk);
    assert.equal(children.length,2);
    state.superTime=Math.max(...children.map(ball=>ball.mergeImmuneUntil));
    children.forEach((ball,i)=>{
      ball.x=500+i*16;ball.y=300;ball.vx=i?-20:120;ball.vy=0;
      ball.wx=ball.wy=ball.wz=0;
    });
    PoolSuper.step(state,1/480,first);
    const rejoined=state.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
    assert.ok(Math.abs(rejoined.vx-50)<1);
  }
});
test('other electron fusions on the break still average their velocities',()=>{
  const firstTarget=P.ball(1,700,300);firstTarget.kind='electron';firstTarget.uid=41;
  const a=P.ball(2,500,300),b=P.ball(7,516,300);
  a.kind=b.kind='electron';a.vx=120;b.vx=-20;
  const state={rule:9,break:true,breakFirstHitUid:41,
    balls:[P.ball(0,345,338),firstTarget,a,b],holes:[],nextBallUid:41};
  PoolSuper.step(state,1/480,{first:[1],rail:false,breakRails:new Set(),pots:[]});
  const pair=state.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
  assert.ok(Math.abs(pair.vx-50)<1);
});
test('a Cooper pair passes over a moving hole without consuming it',()=>{
  const pair=P.ball(2,540,300);pair.kind='cooper';pair.ids=[2,7];
  const state={rule:9,balls:[P.ball(0,345,338),pair],holes:[{key:'moving1',x:540,y:300,vx:0,vy:0,sunk:false}]};
  const events={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,events);
  assert.equal(pair.sunk,false);
  assert.equal(state.holes.length,1);
  assert.deepEqual(events.pots,[]);
});
test('magnetic wall splits pairs with rule-specific back number and reversed spin',()=>{
  for(const [rule,ids,backId] of [[8,[14,7],7],[8,[3,9],9],[8,[10,6],6],[9,[2,7],7]]){
    const pair=P.ball(ids[0],500,P.T.top+P.T.radius+.05);
    pair.kind='cooper';pair.ids=ids;pair.vx=80;pair.vy=-200;pair.wz=3;
    const state={rule,balls:[P.ball(0,345,338),pair],holes:[]};
    const e={first:null,rail:false,breakRails:new Set(),pots:[]};
    PoolSuper.step(state,1/480,e);
    const children=state.balls.filter(b=>!b.sunk&&b.id>0);
    assert.equal(children.length,2);assert.ok(pair.sunk);
    assert.ok(children.find(b=>b.id===backId).vx<0);
    assert.ok(children.find(b=>b.id!==backId).vx>0);
    assert.ok(children.find(b=>b.id===backId).wz<0);
    assert.ok(children.find(b=>b.id!==backId).wz>0);
    assert.equal(state.fieldFlashes[0].side,'top');
  }
});
test('same-number return mode converts a Cooper pair on a magnetic wall rebound',()=>{
  const pair=P.ball(3,500,P.T.top+P.T.radius+.05);
  pair.kind='cooper';pair.ids=[3,3];pair.vy=-200;pair.wz=4;
  const state={rule:9,samePairReturn:true,balls:[P.ball(0,345,338),pair],holes:[]};
  PoolSuper.step(state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  assert.equal(pair.kind,'electron');assert.equal(pair.ids,null);
  assert.ok(pair.vy>0);assert.equal(pair.wz,4);
  assert.equal(state.balls.filter(b=>b.id===3&&!b.sunk).length,1);
  assert.equal(state.fieldFlashes.length,1);
});
test('same-number return mode converts a Cooper pair after magnetic cue rebound',()=>{
  const cue=P.ball(0,500,300);cue.magneticCue=true;cue.vx=120;
  const pair=P.ball(5,516,300);pair.kind='cooper';pair.ids=[5,5];pair.vx=20;
  const state={rule:9,samePairReturn:true,balls:[cue,pair],holes:[]};
  const events={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,events);
  assert.deepEqual(events.first,[5,5]);
  assert.equal(pair.kind,'electron');assert.equal(pair.ids,null);
  assert.ok(pair.vx>20);assert.equal(cue.magneticCue,false);
  assert.equal(state.balls.filter(b=>b.id===5&&!b.sunk).length,1);
});
test('magnetic cue split distance follows the shooter group and randomizes open-table ties',()=>{
  const splitBack=(groups,seed,ids=[3,12])=>{
    const cue=P.ball(0,500,300);cue.magneticCue=true;cue.vx=120;
    const pair=P.ball(ids[0],516,300);
    pair.kind='cooper';pair.ids=ids;pair.vx=20;
    const state={rule:8,turn:0,groups,randomState:seed,
      balls:[cue,pair],holes:[]};
    const e={first:null,rail:false,breakRails:new Set(),pots:[]};
    PoolSuper.step(state,1/480,e);
    const back=state.balls.find(b=>!b.sunk&&b.id>0);
    return {back:back.id,randomState:state.randomState};
  };
  assert.equal(splitBack(['low','high'],1).back,12);
  assert.equal(splitBack(['high','low'],1).back,3);
  assert.equal(splitBack([null,null],1).back,12);
  const a=splitBack([null,null],1,[1,15]);
  const b=splitBack([null,null],2,[1,15]);
  assert.notEqual(a.back,b.back);
  assert.equal(splitBack([null,null],1,[1,15]).back,a.back);
});
test('replay reproduces a tied eight-ball split and the stopped table',()=>{
  const m=new PoolMatch(8,'practice','Test','super');
  const cue=P.ball(0,500,300);cue.magneticCue=true;
  const pair=P.ball(1,520,300);pair.kind='cooper';pair.ids=[1,15];
  m.state.balls=[cue,pair];m.state.break=false;m.state.randomState=1;
  m.angle=0;
  const finish=m.finish;
  let firstEnd;
  m.finish=function(now){firstEnd=structuredClone(this.state);return finish.call(this,now);};
  m.shoot(.3);m.update(30);
  assert.ok(firstEnd);
  assert.notEqual(firstEnd.randomState,m.history[0].state.randomState);
  const stop=m.stopReplay;
  let replayEnd;
  m.stopReplay=function(now){replayEnd=structuredClone(this.state);return stop.call(this,now);};
  assert.equal(m.startReplay(),true);
  m.update(35);
  assert.ok(replayEnd);
  const zero=v=>v===0?0:v;
  const physical=s=>({randomState:s.randomState,
    balls:s.balls.map(b=>({id:b.id,ids:b.ids,kind:b.kind,sunk:b.sunk,
      x:b.x,y:b.y,vx:zero(b.vx),vy:zero(b.vy),wx:zero(b.wx),wy:zero(b.wy),wz:zero(b.wz),q:b.q})),
    holes:s.holes.map(h=>({x:h.x,y:h.y,vx:h.vx,vy:h.vy}))});
  assert.deepEqual(physical(replayEnd),physical(firstEnd));
});
test('average mode briefly prevents split electrons from merging again',()=>{
  const pair=P.ball(2,500,P.T.top+P.T.radius+.05);
  pair.kind='cooper';pair.ids=[2,7];pair.vy=-200;
  const state={rule:9,mergeSpeed:'average',balls:[P.ball(0,345,338),pair],holes:[]};
  const events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  PoolSuper.step(state,1/480,events());
  const children=state.balls.filter(b=>b.id>0&&!b.sunk);
  assert.equal(children.length,2);
  assert.ok(children.every(b=>b.mergeImmuneUntil>state.superTime));
  children[0].x=500;children[1].x=516;
  children[0].y=children[1].y=300;
  children[0].vx=120;children[1].vx=-20;
  children[0].vy=children[1].vy=0;
  PoolSuper.step(state,1/480,events());
  assert.equal(state.balls.filter(b=>b.kind==='cooper'&&!b.sunk).length,0);
  assert.ok(children[0].vx<0&&children[1].vx>0);
  state.superTime=children[0].mergeImmuneUntil;
  children[0].x=500;children[1].x=516;
  children[0].vx=120;children[1].vx=-20;
  PoolSuper.step(state,1/480,events());
  assert.equal(state.balls.filter(b=>b.kind==='cooper'&&!b.sunk).length,1);
});
test('magnetic wall splits a Cooper pair in front of a fixed pocket',()=>{
  const pair=P.ball(2,P.pockets[1][0],P.T.top+P.T.radius+.05);
  pair.kind='cooper';pair.ids=[2,7];pair.vy=-200;
  const state={rule:9,balls:[P.ball(0,345,338),pair],holes:[]};
  const events={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,events);
  assert.equal(state.balls.filter(b=>!b.sunk&&b.id>0).length,2);
  assert.deepEqual(events.pots,[]);
  assert.equal(state.fieldFlashes[0].side,'top');
});
test('magnetic-wall contacts beside fixed pockets count both Cooper numbers on a break',()=>{
  for(const x of [P.pockets[0][0],P.pockets[1][0]]){
    const m=new PoolMatch(8,'local','Test','super');
    const pair=m.state.balls.find(b=>b.id===2);
    pair.kind='cooper';pair.ids=[2,7];pair.x=x;pair.y=P.T.top+P.T.radius+.05;pair.vy=-200;
    const e={first:1,rail:false,breakRails:new Set([3,4]),pots:[]};
    PoolSuper.step(m.state,1/480,e);
    assert.equal(e.rail,true);
    assert.deepEqual([...e.breakRails].sort((a,b)=>a-b),[2,3,4,7]);
    assert.equal(R.evaluate(m.state,m.state.balls,e).foul,null);
  }
});
test('ball limit keeps a Cooper pair reflected when another split would exceed it',()=>{
  const pair=P.ball(2,500,P.T.top+P.T.radius+.05);
  pair.kind='cooper';pair.ids=[2,7];pair.vy=-200;
  const balls=Array.from({length:PoolSuper.maxBalls-1},(_,i)=>
    P.ball(i?3:0,200+(i%10)*40,230+Math.floor(i/10)*26));
  const state={rule:9,balls:[...balls,pair],holes:[]};
  PoolSuper.step(state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  assert.equal(state.balls.filter(b=>!b.sunk).length,PoolSuper.maxBalls);
  assert.equal(pair.kind,'cooper');
  assert.ok(pair.vy>0);
});
test('moving-hole limit keeps the Andreev contact without creating another hole',()=>{
  const electron=P.ball(2,500,300);electron.kind='electron';electron.vx=120;
  const pair=P.ball(4,516,300);pair.kind='cooper';pair.ids=[4,5];
  const holes=Array.from({length:PoolSuper.maxMovingHoles},(_,i)=>
    ({key:'moving'+i,x:180+(i%8)*80,y:180+Math.floor(i/8)*80,
      vx:0,vy:0,sunk:false,activeAt:100}));
  const state={rule:9,balls:[P.ball(0,345,338),electron,pair],holes};
  PoolSuper.step(state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  assert.equal(state.holes.length,PoolSuper.maxMovingHoles);
  assert.equal(electron.kind,'cooper');
});
test('pocketing an electron clears its number and unwraps mixed pairs',()=>{
  const a=P.ball(3,P.pockets[1][0],P.pockets[1][1]);a.kind='electron';
  const b=P.ball(3,600,300);b.kind='electron';
  const pair=P.ball(3,700,300);pair.kind='cooper';pair.ids=[3,6];
  const same=P.ball(3,750,300);same.kind='cooper';same.ids=[3,3];
  const s={balls:[P.ball(0,345,338),a,b,pair,same],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.ok(a.sunk&&b.sunk&&same.sunk);
  assert.equal(pair.kind,'electron');assert.equal(pair.id,6);
  assert.deepEqual(e.pots,[3]);
  assert.equal(e.falls.length,3);
  assert.equal(e.falls.find(effect=>effect.x===a.x).fall.stationary,false);
  assert.equal(e.falls.find(effect=>effect.x===b.x).fall.stationary,true);
  assert.ok(P.pocketVisual(e.falls[0],e.falls[0].fall.start+260).opacity<1);
});
test('a newly created moving hole waits briefly before capturing an electron',()=>{
  const electron=P.ball(4,540,300);electron.kind='electron';
  const hole={key:'moving1',x:540,y:300,vx:0,vy:0,sunk:false,activeAt:.06};
  const state={rule:9,balls:[P.ball(0,345,338),electron],holes:[hole]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,false);
  assert.equal(state.holes.length,1);
  state.superTime=.06;
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,true);
  assert.equal(state.holes.length,0);
  assert.equal(e.falls.length,1);
});
test('fixed corner and side pockets capture fast electrons',()=>{
  for(const index of [0,1]){
    const [x,y]=P.pockets[index];
    const electron=P.ball(4,x,y);electron.kind='electron';electron.vx=600;
    const state={rule:9,balls:[P.ball(0,345,338),electron],holes:[]};
    const e={first:null,rail:false,breakRails:new Set(),pots:[]};
    PoolSuper.step(state,1/480,e);
    assert.equal(electron.sunk,true);
    assert.deepEqual(e.pots,[4]);
  }
});
test('very fast electrons pass through moving pockets until they exit',()=>{
  const x=540,y=300;
  const electron=P.ball(4,x,y);electron.kind='electron';electron.vx=1100;
  const hole={key:'moving1',x,y,vx:0,vy:0,sunk:false,activeAt:0};
  const state={rule:9,balls:[P.ball(0,345,338),electron],holes:[hole]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,false);
  assert.equal(electron.passThroughPocketKey,'moving1');
  electron.vx=electron.vy=0;
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,false);
  electron.x=x+50;
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.passThroughPocketKey,undefined);
  electron.x=state.holes[0].x;
  electron.y=state.holes[0].y;
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,true);
});
test('moving pockets capture electrons at the previously excluded speed',()=>{
  const electron=P.ball(4,540,300);electron.kind='electron';electron.vx=600;
  const hole={key:'moving1',x:540,y:300,vx:0,vy:0,sunk:false,activeAt:0};
  const state={rule:9,balls:[P.ball(0,345,338),electron],holes:[hole]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,true);
  assert.deepEqual(e.pots,[4]);
});
test('electron and moving pocket with similar velocities can still meet',()=>{
  const electron=P.ball(4,540,300);electron.kind='electron';electron.vx=600;
  const hole={key:'moving1',x:540,y:300,vx:600,vy:0,sunk:false,activeAt:0};
  const state={rule:9,balls:[P.ball(0,345,338),electron],holes:[hole]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,e);
  assert.equal(electron.sunk,true);
  assert.deepEqual(e.pots,[4]);
});
test('only sustained runaway speed triggers a forced pocket',()=>{
  const ball=P.ball(4,540,300);ball.kind='electron';ball.vx=20000;
  const state={rule:9,balls:[P.ball(0,345,338),ball],holes:[],runawaySeconds:.349};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(state,1/480,e);
  assert.equal(ball.sunk,true);
  assert.deepEqual(e.pots,[4]);
  assert.equal(e.falls.length,1);
  const ordinary=P.ball(5,540,300);ordinary.kind='electron';ordinary.vx=1600;
  const next={rule:9,balls:[P.ball(0,345,338),ordinary],holes:[],runawaySeconds:.349};
  PoolSuper.step(next,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  assert.equal(ordinary.sunk,false);
  assert.equal(next.runawaySeconds,0);
});
test('a ball outside the table for long enough is counted as pocketed',()=>{
  const ball=P.ball(4,P.T.right+50,300);ball.kind='electron';
  const state={rule:9,balls:[P.ball(0,345,338),ball],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  for(let i=0;i<100;i++)PoolSuper.step(state,1/480,e);
  assert.equal(ball.sunk,false);
  for(let i=0;i<100;i++)PoolSuper.step(state,1/480,e);
  assert.equal(ball.sunk,true);
  assert.deepEqual(e.pots,[4]);
});
test('Andreev contact leaves the original pair and creates a same-number pair and moving hole',()=>{
  const electron=P.ball(2,500,300);electron.kind='electron';electron.vx=120;
  const pair=P.ball(4,516,300);pair.kind='cooper';pair.ids=[4,5];
  const s={balls:[P.ball(0,345,338),electron,pair],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.deepEqual(pair.ids,[4,5]);
  assert.deepEqual(electron.ids,[2,2]);
  assert.equal(s.holes.length,1);
  assert.ok(Math.abs(s.holes[0].vx+(120-400/480)/2)<1e-9);
  assert.equal(Math.abs(s.holes[0].vy),0);
  assert.ok(pair.vx>electron.vx);
});
test('Andreev contacts create holes after the break only',()=>{
  const run=isBreak=>{
    const electron=P.ball(2,500,300);electron.kind='electron';electron.vx=120;
    const pair=P.ball(4,516,300);pair.kind='cooper';pair.ids=[4,5];
    const s={rule:9,break:isBreak,balls:[P.ball(0,345,338),electron,pair],holes:[]};
    PoolSuper.step(s,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
    assert.deepEqual(electron.ids,[2,2]);
    return s.holes.length;
  };
  assert.equal(run(true),0);
  assert.equal(run(false),1);
});
test('Andreev ball mode creates a reversed hole ball and cancels its matching electron',()=>{
  const electron=P.ball(2,500,300);electron.kind='electron';electron.vx=120;electron.wz=3;
  const pair=P.ball(4,516,300);pair.kind='cooper';pair.ids=[4,5];
  const s={rule:9,break:false,andreev:'ball',balls:[P.ball(0,345,338),electron,pair],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  const hole=s.balls.find(b=>b.kind==='hole'&&!b.sunk);
  assert.ok(hole);assert.equal(hole.id,2);
  assert.ok(Math.abs(hole.vx+(120-400/480))<1e-9);
  assert.equal(hole.wz,-3);
  assert.equal(s.holes.length,0);
  const victim=P.ball(2,600,300);victim.kind='electron';s.balls.push(victim);
  hole.x=600;hole.y=300;hole.vx=hole.vy=0;
  victim.vx=victim.vy=0;s.superTime=hole.activeAt;
  PoolSuper.step(s,1/480,e);
  assert.ok(e.pots.includes(2));
  assert.ok(victim.sunk);
  assert.ok(!s.balls.some(b=>b.kind==='hole'&&!b.sunk&&b.id===2));
});
test('a hole ball entering a pocket does not count as an electron pot',()=>{
  const hole=P.ball(3,...P.pockets[1]);hole.kind='hole';
  const electron=P.ball(3,600,300);electron.kind='electron';
  const s={rule:9,turn:0,groups:[null,null],balls:[P.ball(0,345,338),hole,electron],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.ok(hole.sunk);assert.equal(electron.sunk,false);assert.deepEqual(e.pots,[]);
  assert.ok(PoolRules.legal(s).includes(3));
});
test('hole balls rebound from one another and pass through ordinary balls',()=>{
  const a=P.ball(2,500,300),b=P.ball(3,516,300);
  a.kind=b.kind='hole';a.vx=120;b.vx=-20;
  const ordinary=P.ball(4,500,300);ordinary.kind='electron';
  const s={rule:9,balls:[P.ball(0,345,338),a,b,ordinary],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.ok(a.vx<5&&b.vx>100);
  assert.equal(ordinary.kind,'electron');assert.equal(ordinary.sunk,false);
  assert.deepEqual(e.pots,[]);
});
test('Andreev switch disables electron-Cooper conversion while preserving their rebound',()=>{
  const match=new PoolMatch(9,'local','Test','super',false);
  assert.equal(match.state.andreev,false);
  const electron=P.ball(2,500,300);electron.kind='electron';electron.vx=120;
  const pair=P.ball(4,516,300);pair.kind='cooper';pair.ids=[4,5];
  match.state.balls=[P.ball(0,345,338),electron,pair];
  match.state.break=false;
  PoolSuper.step(match.state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  assert.equal(electron.kind,'electron');
  assert.deepEqual(pair.ids,[4,5]);
  assert.equal(match.state.holes.length,0);
  assert.ok(electron.vx<5&&pair.vx>100);
});
test('fresh break Cooper balls briefly rebound from one another, then pass through',()=>{
  const a=P.ball(2,500,300);a.kind='cooper';a.ids=[2,7];a.vx=120;
  const b=P.ball(4,516,300);b.kind='cooper';b.ids=[4,5];b.vx=-20;
  const state={rule:9,break:true,balls:[P.ball(0,345,338),a,b],holes:[],superTime:0};
  const events=()=>({first:null,rail:false,breakRails:new Set(),pots:[]});
  a.cooperRepelUntil=.08;
  PoolSuper.step(state,1/480,events());
  assert.ok(a.vx<0&&b.vx>0);
  assert.deepEqual(a.ids,[2,7]);assert.deepEqual(b.ids,[4,5]);
  a.x=500;b.x=516;a.vx=120;b.vx=-20;
  state.superTime=.08;
  PoolSuper.step(state,1/480,events());
  assert.ok(a.vx>0&&b.vx<0);
});
test('electrons merged on a break grant their new Cooper ball brief repulsion',()=>{
  const a=P.ball(2,500,300),b=P.ball(7,516,300);
  a.kind=b.kind='electron';a.vx=120;b.vx=-20;
  const state={rule:9,break:true,balls:[P.ball(0,345,338),a,b],holes:[]};
  PoolSuper.step(state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
  const pair=state.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
  assert.ok(pair.cooperRepelUntil>state.superTime);
});
test('either Cooper number is a legal first hit',()=>{
  const m=new PoolMatch(9,'local','Test','super');
  const pair=m.state.balls.find(b=>b.id===1);
  pair.kind='cooper';pair.ids=[1,7];
  const e={first:[1,7],rail:true,breakRails:new Set([1,2,3,4]),pots:[]};
  assert.equal(PoolRules.evaluate(m.state,m.state.balls,e).foul,null);
});
test('super holes lose speed quickly to table friction',()=>{
  const s={balls:[P.ball(0,345,338)],holes:[{x:540,y:300,vx:100,vy:0,sunk:false}]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  assert.ok(Math.abs(s.holes[0].vx-(100-180/480))<1e-9);
});
test('super break reaches a stable turn and undo restores electrons and empty table holes',()=>{
  const match=new PoolMatch(9,'local','Test','super');
  match.shoot(.8);match.update(40);
  assert.notEqual(match.phase,'moving');
  assert.ok(match.state.holes.length>=0);
  match.undo();
  assert.equal(match.state.variant,'super');
  assert.equal(match.state.holes.length,0);
  assert.ok(match.state.balls.slice(1).every(b=>b.kind==='electron'));
});

test('sound events report cue strike, real ball contact and pocket entry',()=>{
  const m=new PoolMatch(9,'local','Sound','normal');
  m.shoot(.7);m.launch();
  assert.equal(m.soundEvents.cue,.7);
  const a=P.ball(0,350,330),b=P.ball(1,350+P.T.radius*2-.1,330);
  a.vx=400;
  P.step([a,b],1/480,m.events);
  assert.ok(m.soundEvents.impact>300);
  m.soundEvents.impact=0;
  P.step([a],1/480,m.events);
  assert.equal(m.soundEvents.impact,0);
  const pocket=P.pockets[0],falling=P.ball(2,pocket[0],pocket[1]);
  P.step([falling],1/480,m.events);
  assert.equal(m.soundEvents.pocket,1);
  P.step([falling],1/480,m.events);
  assert.equal(m.soundEvents.pocket,1);
});

test('superconducting fusion emits only its dedicated sound event',()=>{
  const m=new PoolMatch(9,'local','Sound','super');
  m.shoot(.4);m.launch();
  const a=P.ball(1,400,330),b=P.ball(2,400+P.T.radius*2-.1,330);
  a.kind=b.kind='electron';a.vx=300;
  m.state.balls=[P.ball(0,250,250),a,b];
  PoolSuper.step(m.state,1/480,m.events);
  assert.ok(m.soundEvents.cooper>200);
  assert.equal(m.soundEvents.impact,0);
  assert.ok(m.state.balls.some(ball=>!ball.sunk&&ball.kind==='cooper'));
});

test('ordinary and magnetic wall reflections emit a quiet rail sound event',()=>{
  for(const variant of ['normal','super']){
    const m=new PoolMatch(9,'local','Sound',variant);
    m.shoot(.5);m.launch();
    const b=P.ball(1,350,P.T.top+P.T.radius+.1);
    b.vy=-300;
    if(variant==='super'){b.kind='cooper';b.ids=[1,2];}
    m.state.balls=[b];
    if(variant==='super')PoolSuper.step(m.state,1/480,m.events);
    else P.step(m.state.balls,1/480,m.events);
    assert.ok(m.soundEvents[variant==='super'?'breakWall':'rail']>200,variant+' wall impact');
    assert.equal(m.soundEvents.impact,0);
  }
});

test('CPU evaluates clear cut-shot contact paths even when target-center line is blocked',()=>{
  const c=P.ball(0,300,400),b=P.ball(1,350,230),blocker=P.ball(2,330,240);
  const s={rule:9,turn:0,groups:[null,null],break:false,variant:'normal',balls:[c,b,blocker]};
  assert.equal(P.trace(s.balls,Math.atan2(b.y-c.y,b.x-c.x)).hit,blocker);
  const choices=PoolCPU.choices(s,c);
  assert.ok(choices.length);
  for(const angle of choices[0].courses)assert.equal(P.trace(s.balls,angle).hit,b);
});
test('CPU accepts a contact point inside a pocket opening outside the rectangular rail inset',()=>{
  const c=P.ball(0,620,220),b=P.ball(1,518,157);
  const s={rule:9,turn:0,groups:[null,null],break:false,variant:'normal',balls:[c,b]};
  const choices=PoolCPU.choices(s,c);
  assert.ok(choices.length);
  for(const angle of choices[0].courses){
    const contact=P.trace(s.balls,angle);
    assert.equal(contact.hit,b);
    assert.ok(contact.y<P.T.top+P.T.radius);
  }
});
test('audio toggle mutes active output and discards events while disabled',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const context={fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),context);
  const audio=new context.PoolAudio(),gains=[];
  audio.context={currentTime:1};audio.master={gain:{setValueAtTime:value=>gains.push(value)}};
  audio.setEnabled(false);
  const events={cue:1,impact:600,cooper:300,rail:200,pocket:1};
  audio.flush(events);
  assert.ok(Object.values(events).every(v=>v===0));
  assert.equal(audio.enabled,false);assert.equal(gains[0],0);
  audio.setEnabled(true);assert.equal(audio.enabled,true);assert.equal(gains[1],.65);
});

test('turning sound off stops voices that are already playing',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const context={fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)}),document:{hidden:false}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),context);
  const audio=new context.PoolAudio(),source={stopped:false,stop(){this.stopped=true}};
  audio.activeSources.add(source);
  audio.context={currentTime:2};
  let volume=1;
  audio.master={gain:{setValueAtTime:v=>{volume=v}}};
  audio.setEnabled(false);
  assert.equal(volume,0);assert.equal(source.stopped,true);assert.equal(audio.activeSources.size,0);
  audio.setEnabled(true);assert.equal(volume,.65);
});


test('magnetizing the cue and splitting at the cue emit their dedicated sounds',()=>{
  const m=new PoolMatch(9,'local','Sound','super');m.shoot(.5);m.launch();
  const cue=P.ball(0,350,P.T.top+P.T.radius+.1);cue.vy=-300;
  m.state.balls=[cue];PoolSuper.step(m.state,1/480,m.events);
  assert.equal(cue.magneticCue,true);assert.ok(m.soundEvents.breakWall>200);assert.equal(m.soundEvents.rail,0);
  Object.assign(cue,{x:400,y:330,vx:300,vy:0,wx:0,wy:0});
  const pair=P.ball(1,400+2*P.T.radius-.1,330);pair.kind='cooper';pair.ids=[1,2];
  m.state.balls.push(pair);PoolSuper.step(m.state,1/480,m.events);
  assert.ok(m.soundEvents.breakCue>200);assert.equal(m.soundEvents.impact,0);assert.equal(pair.sunk,true);
});
test('formation sound blends from A to C with speed and breakup pitch changes modestly',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const context={fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/audio.js'),'utf8'),context);
  const audio=new context.PoolAudio(),calls=[];audio.play=(...args)=>calls.push(args);
  for(const [speed,expected] of [[100,0],[560,.5],[1100,1]]){
    calls.length=0;audio.flush({cooper:speed});
    const a=calls.find(c=>c[0]==='cooperA')[1],c=calls.find(c=>c[0]==='cooperC')[1];
    assert.ok(Math.abs(c/(a+c)-expected)<1e-9);
  }
  calls.length=0;audio.flush({breakWall:100,breakCue:1100});
  assert.ok(calls[0][2]<1&&calls[1][2]>1);
});
