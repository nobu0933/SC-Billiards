(function(root){
  const numbers=ball=>ball.ids||[ball.id];
  const remaining=(balls,id)=>balls.some(b=>!b.sunk&&b.kind!=='hole'&&numbers(b).includes(id));
  function hit(balls,point,radius){
    // A cue-ball placement takes priority when balls are close together.
    if(balls.some(b=>b.id===0&&!b.sunk&&Math.hypot(b.x-point.x,b.y-point.y)<=radius*1.4))return null;
    return balls.filter(b=>b.id>0&&!b.sunk&&Math.hypot(b.x-point.x,b.y-point.y)<=radius*1.4)
      .sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y))[0]||null;
  }
  function trayChoice(balls,ids,index,distances=[]){
    if(index<0||index>=ids.length)return -1;
    if(remaining(balls,ids[index]))return index;
    return [index-1,index+1].filter(i=>i>=0&&i<ids.length&&remaining(balls,ids[i]))
      .sort((a,b)=>(distances[a]??1)-(distances[b]??1))[0]??-1;
  }
  root.PoolInspection={numbers,remaining,hit,trayChoice};
})(globalThis);
