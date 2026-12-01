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
