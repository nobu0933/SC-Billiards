const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/game/physics.js');
require('../src/game/super.js');
require('../src/game/rules.js');
require('../src/game/match.js');
const P=PoolPhysics,R=PoolRules;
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
test('eight ball early loss, legal win, scratch loss',()=>{
  const m=new PoolMatch(8,'local','Test'),s=m.state;
  s.break=false;s.groups=['low','high'];
  const e={first:1,rail:true,breakRails:new Set(),pots:[8]};
  assert.equal(R.evaluate(s,s.balls,e).winner,1);
  s.balls.forEach(b=>{if(b.id>0&&b.id<8)b.sunk=true;});e.first=8;
  assert.equal(R.evaluate(s,s.balls,e).winner,0);
  s.balls[0].sunk=true;assert.equal(R.evaluate(s,s.balls,e).winner,1);
});
test('practice nine ball violation keeps player and respots nine',()=>{
  const m=new PoolMatch(9,'practice','Test');m.state.break=false;
  const result=R.evaluate(m.state,m.state.balls,{first:2,rail:true,breakRails:new Set(),pots:[9]});
  assert.equal(result.turn,0);assert.equal(result.foul,'wrong');assert.deepEqual(result.respot,[9]);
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
test('electron contacts merge numbers and a fixed pocket splits the pair',()=>{
  const a=P.ball(2,500,300),b=P.ball(7,516,300);
  a.kind=b.kind='electron';a.vx=120;b.vx=-20;
  const s={rule:9,balls:[P.ball(0,345,338),a,b],holes:[]};
  const e={first:null,rail:false,breakRails:new Set(),pots:[]};
  PoolSuper.step(s,1/480,e);
  const pair=s.balls.find(ball=>ball.kind==='cooper'&&!ball.sunk);
  assert.deepEqual(pair.ids,[2,7]);assert.ok(Math.abs(pair.vx-100)<1);
  pair.x=P.pockets[1][0];pair.y=P.pockets[1][1];pair.vx=100;pair.vy=0;
  PoolSuper.step(s,1/480,e);
  const children=s.balls.filter(ball=>!ball.sunk&&ball.id>0);
  assert.deepEqual(children.map(ball=>ball.id).sort((x,y)=>x-y),[2,7]);
  assert.ok(children.find(ball=>ball.id===2).vx>0);
  assert.ok(children.find(ball=>ball.id===7).vx<0);
  assert.equal(s.holes.length,0);
});
test('eight-ball split sends the number nearest eight back along the incoming path',()=>{
  for(const [ids,expected] of [[[14,7],7],[[3,9],9],[[10,6],6]]){
    const pair=P.ball(ids[0],...P.pockets[1]);pair.kind='cooper';pair.ids=ids;pair.vx=100;
    const state={rule:8,balls:[P.ball(0,345,338),pair],holes:[]};
    PoolSuper.step(state,1/480,{first:null,rail:false,breakRails:new Set(),pots:[]});
    assert.equal(state.balls.find(b=>!b.sunk&&b.vx<0).id,expected);
  }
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
  assert.ok(s.holes[0].vx<0);
  assert.ok(pair.vx>electron.vx);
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
