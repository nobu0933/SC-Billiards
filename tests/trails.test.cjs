const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/ui/trails.js');
function context(){return {strokes:0,segments:0,save(){},restore(){},beginPath(){},moveTo(){},lineTo(){this.segments++;},stroke(){this.strokes++;}};}
test('only Cooper and magnetic cue centers leave trails; physics state remains unchanged',()=>{
 const balls=[{id:0,magneticCue:true,x:100,y:100},{id:1,kind:'cooper',x:200,y:100},{id:2,kind:'electron',x:300,y:100},{id:3,kind:'hole',x:400,y:100}];
 const state={variant:'super',balls},trails=new PoolTrails();
 trails.update(state,0,true);for(const ball of balls)ball.x+=5;
 const before=structuredClone(state);trails.update(state,40,true);
 assert.equal(trails.count,2);assert.deepEqual(state,before);
 assert.deepEqual([...trails.positions.slice(0,4)],[100,100,105,100]);
 assert.equal(trails.types[0],1);assert.equal(trails.types[1],0);
 const ctx=context();trails.draw(ctx,41);assert.equal(ctx.segments,2);
 const fading=context();trails.draw(fading,539);assert.ok(fading.strokes>0);
 trails.draw(ctx,540);assert.equal(trails.count,0);
});
test('placement, long update gaps, transformations, and replay/undo jumps cannot connect unrelated positions',()=>{
 const ball={id:0,magneticCue:true,x:100,y:100},state={variant:'super',balls:[ball]},trails=new PoolTrails();
 trails.update(state,0,false);ball.x=200;trails.update(state,40,false);
 trails.update(state,80,true);ball.x=205;trails.update(state,120,true);assert.equal(trails.count,1);
 ball.x=800;trails.update(state,160,true);assert.equal(trails.count,1);
 ball.x=810;trails.update(state,500,true);assert.equal(trails.count,1);
 ball.magneticCue=false;trails.update(state,540,true);ball.magneticCue=true;ball.x=815;
 trails.update(state,580,true);assert.equal(trails.count,1);
 trails.update(structuredClone(state),620,true);assert.equal(trails.count,0);
});
test('break-scale recording has fixed storage, sampling frequency and at most 32 strokes',()=>{
 const trails=new PoolTrails(),state={variant:'super',balls:Array.from({length:96},(_,id)=>({id:id+1,kind:'cooper',x:100,y:100+id}))};
 for(let step=0;step<400;step++){
  for(const ball of state.balls)ball.x+=.5;
  trails.update(state,step*10,true);
 }
 assert.ok(trails.count<=2048);assert.equal(trails.positions.length,2048*4);
 const ctx=context();trails.draw(ctx,3990);assert.ok(ctx.strokes<=32);assert.ok(ctx.segments<=2048);
 const expired=context();trails.draw(expired,5000);assert.equal(expired.strokes,0);
});
