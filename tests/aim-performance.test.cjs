const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/game/physics.js');require('../src/game/super.js');require('../src/game/rules.js');require('../src/game/match.js');require('../src/online/online.js');
function crowded(){
 const m=new PoolMatch(8,'online','Player','super');
 m.state.balls=[PoolPhysics.ball(0,350,337)];
 for(let i=0;i<95;i++){
  const slot=i*37%95,ball=PoolPhysics.ball(i%15+1,180+(slot%12)*60,180+Math.floor(slot/12)*40);
  ball.kind=i%3===0?'cooper':'electron';if(ball.kind==='cooper')ball.ids=[ball.id,16-ball.id];m.state.balls.push(ball);
 }
 return m;
}
function legacy(m){
 const s=m.state,c=s.balls[0],ids=PoolRules.legal(s),targets=s.balls.filter(b=>b.kind!=='hole');
 const candidates=targets.filter(b=>!b.sunk&&(b.ids||[b.id]).some(id=>ids.includes(id))).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y));
 const target=candidates.find(b=>PoolPhysics.trace(targets,Math.atan2(b.y-c.y,b.x-c.x)).hit===b)||candidates[0];
 return target?Math.atan2(target.y-c.y,target.x-c.x)+m.aimOffset:0;
}
test('crowded-table aim keeps the same legal target while avoiding repeated sort distance calculations',()=>{
 const m=crowded(),hypot=Math.hypot;let calls=0,oldCalls,newCalls,expected;
 try{
  Math.hypot=(...values)=>{calls++;return hypot(...values);};
  expected=legacy(m);oldCalls=calls;calls=0;m.aim();newCalls=calls;
 }finally{Math.hypot=hypot;}
 assert.equal(m.angle,expected);assert.ok(newCalls<=96);assert.ok(oldCalls>newCalls*2);
 for(const group of [null,'low','high'])for(const [x,y] of [[200,220],[480,330],[800,480]]){
  m.state.groups=[group,null];Object.assign(m.state.balls[0],{x,y});
  const angle=legacy(m);m.aim();assert.equal(m.angle,angle);
 }
});
test('remote placement skips automatic aiming because the received angle is authoritative',()=>{
 const online=new PoolOnline({start(){},status(){},error(e){throw e;}});
 online.seat=0;online.round=1;online.live=new PoolMatch(9,'online','Player','super');online.live.state.turn=1;
 online.live.state.break=false;online.live.aim=()=>{throw Error('Unnecessary auto aim');};
 online.acceptPreview({round:1,x:300,y:300,angle:.4,impact:{x:0,y:.2},power:.5});
 assert.equal(online.live.state.balls[0].x,300);assert.equal(online.live.angle,.4);
});
