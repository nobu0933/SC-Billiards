const {test}=require('node:test'),assert=require('node:assert/strict');
require('../src/ui/view-layout.js');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
for(const [width,height] of [[844,390],[390,844],[1920,1080],[768,1024]]){
  test(`expanded table fits ${width}×${height}, and touch positions match the physical rails`,()=>{
    const l=PoolViewLayout.fit(width,height,true),{view:v,scale:s,offsetX:ox,offsetY:oy,rotated:r}=l;
    const renderedWidth=(r?v.height:v.width)*s,renderedHeight=(r?v.width:v.height)*s;
    assert.ok(ox>=0&&oy>=0);assert.ok(renderedWidth<=width+1e-8&&renderedHeight<=height+1e-8);
    near(Math.min(width-renderedWidth,height-renderedHeight),0);
    for(const [x,y] of [[93,85],[987,589],[159,145],[921,528],[540,337]]){
      const sx=r?ox+(v.height-y+v.y)*s:ox+(x-v.x)*s;
      const sy=r?oy+(x-v.x)*s:oy+(y-v.y)*s;
      const p=PoolViewLayout.point(l,sx,sy);near(p.x,x);near(p.y,y);
    }
    assert.equal(r,height>width);
  });
}
test('returning to the title restores the complete 1080×720 view',()=>{
 const l=PoolViewLayout.fit(390,844,false);assert.deepEqual(l.view,{x:0,y:0,width:1080,height:720});
});
test('browser viewport offsets and notch insets preserve the touch coordinates',()=>{
 const l=PoolViewLayout.fit(750,369,true,47,12);
 const corner=PoolViewLayout.point(l,l.offsetX,l.offsetY);
 near(corner.x,93);near(corner.y,85);
 assert.ok(l.offsetX>=47&&l.offsetY>=12);
});
test('touching the strike control preserves the current impact until the finger moves',()=>{
 const initial={x:.25,y:-.4},start={x:200,y:120};
 assert.deepEqual(PoolViewLayout.relativeImpact(start,start,initial,75),initial);
 const moved=PoolViewLayout.relativeImpact(start,{x:215,y:150},initial,75);
 near(moved.x,.45);near(moved.y,0);assert.deepEqual(initial,{x:.25,y:-.4});
 const edge=PoolViewLayout.relativeImpact(start,{x:2000,y:1500},initial,75);near(Math.hypot(edge.x,edge.y),1);
});
test('relative touch adjustments follow the displayed axes after portrait rotation',()=>{
 const l=PoolViewLayout.fit(390,844,true),x=200,y=300;
 const start=PoolViewLayout.point(l,x,y);
 const current=PoolViewLayout.point(l,x-15*l.scale,y+30*l.scale);
 const impact=PoolViewLayout.relativeImpact(start,current,{x:0,y:0},75);
 near(impact.x,.4);near(impact.y,.2);
});
test('expanded action rows respect actual text-button widths and uniform gaps around the pocket',()=>{
 for(const widths of [[39,39,39,39,39,39,39],[39,39,39,39,39,104,71],[39,39,39,39,39,64,64]]){
  const positions=PoolViewLayout.actions(widths);
  for(let i=0;i<widths.length;i++){
   const left=positions[i],right=left+widths[i];
   assert.ok(right<=500||left>=580,'button overlaps the middle pocket');
   if(i){const gap=left-(positions[i-1]+widths[i-1]);
    assert.ok(gap>=18,'buttons overlap or have insufficient spacing');
    if(left>=580&&positions[i-1]+widths[i-1]<=500)continue;
    assert.equal(gap,18);
   }
  }
  assert.ok(positions[0]>=300,'buttons overlap the mode label');
 }
});
test('expanded touch zones separate both power controls and spin controls from table aiming',()=>{
 const target=(x,y)=>PoolViewLayout.expandedTouchTarget({x,y});
 assert.equal(target(140,180),'impact-left');assert.equal(target(936,180),'impact');
 assert.equal(target(140,300),'power-left');assert.equal(target(936,300),'power');
 assert.equal(target(115,216),null);assert.equal(target(960,216),null);
 assert.equal(target(154,300),null);assert.equal(target(926,300),null);
 assert.equal(target(300,300),'table');assert.equal(target(540,100),null);
 for(const [width,height] of [[844,390],[390,844]]){
  const l=PoolViewLayout.fit(width,height,true),v=l.view;
  const x=140,y=300;
  const sx=l.rotated?l.offsetX+(v.height-y+v.y)*l.scale:l.offsetX+(x-v.x)*l.scale;
  const sy=l.rotated?l.offsetY+(x-v.x)*l.scale:l.offsetY+(y-v.y)*l.scale;
  assert.equal(PoolViewLayout.expandedTouchTarget(PoolViewLayout.point(l,sx,sy)),'power-left');
 }
});
test('normal aiming rejects the wooden frame and accepts only the actual inner surface',()=>{
 require('../src/game/physics.js');
 const outline=PoolPhysics.surfaceOutline;
 for(const point of [{x:100,y:337},{x:980,y:337},{x:300,y:100},{x:500,y:580}])assert.equal(PoolViewLayout.insideSurface(point,outline),false);
 for(const point of [{x:350,y:337},{x:540,y:300},{x:900,y:400}])assert.equal(PoolViewLayout.insideSurface(point,outline),true);
});
