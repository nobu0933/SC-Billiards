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
  function relativeImpact(start,current,impact,range){
    const x=impact.x+(current.x-start.x)/range,y=impact.y+(current.y-start.y)/range;
    const length=Math.hypot(x,y),divisor=Math.max(1,length);
    return {x:x/divisor,y:y/divisor};
  }
  function actions(widths,{right=905,pocketLeft=500,pocketRight=580,gap=18}={}){
    const positions=new Array(widths.length);
    for(let i=widths.length-1;i>=0;i--){
      const width=widths[i];
      if(right>pocketLeft&&right-width<pocketRight)right=pocketLeft-gap;
      positions[i]=right-width;right=positions[i]-gap;
    }
    return positions;
  }
  function expandedTouchTarget({x,y}){
    const side=x>=93&&x<=149?'left':x>=931&&x<=987?'right':null;
    if(side){
      if(y>=154&&y<=210)return side==='left'?'impact-left':'impact';
      if(y>=222&&y<=522)return side==='left'?'power-left':'power';
      return null;
    }
    return x>=159&&x<=921&&y>=145&&y<=528?'table':null;
  }
  function insideSurface({x,y},outline){
    let inside=false;
    for(let i=0,j=outline.length-1;i<outline.length;j=i++){
      const [ax,ay]=outline[i],[bx,by]=outline[j];
      if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
    }
    return inside;
  }
  root.PoolViewLayout={fit,point,relativeImpact,actions,expandedTouchTarget,insideSurface};
})(globalThis);
