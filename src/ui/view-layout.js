(function(root){
  function fit(width,height,expanded,originX=0,originY=0){
    const rotated=height>width;
    const view=expanded?{x:93,y:85,width:894,height:504}:{x:0,y:0,width:1080,height:720};
    const scale=Math.min((rotated?height:width)/view.width,(rotated?width:height)/view.height);
    const offsetX=originX+(width-(rotated?view.height:view.width)*scale)/2;
    const offsetY=originY+(height-(rotated?view.width:view.height)*scale)/2;
    const transform=(rotated
      ?`translate(${offsetX+view.height*scale}px,${offsetY}px) rotate(90deg) scale(${scale})`
      :`translate(${offsetX}px,${offsetY}px) scale(${scale})`)+` translate(${-view.x}px,${-view.y}px)`;
    return {view,rotated,scale,offsetX,offsetY,transform};
  }
  function point(layout,x,y){
    const {view,rotated,scale,offsetX,offsetY}=layout;
    return rotated?{x:view.x+(y-offsetY)/scale,y:view.y+view.height-(x-offsetX)/scale}
      :{x:view.x+(x-offsetX)/scale,y:view.y+(y-offsetY)/scale};
  }
  root.PoolViewLayout={fit,point};
})(globalThis);
