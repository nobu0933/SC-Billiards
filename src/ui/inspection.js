(function(root){
  const numbers=ball=>ball.ids||[ball.id];
  const remaining=(balls,id)=>balls.some(b=>!b.sunk&&b.kind!=='hole'&&numbers(b).includes(id));
  function hit(balls,point,radius){
    // A cue-ball placement takes priority when balls are close together.
    if(balls.some(b=>b.id===0&&!b.sunk&&Math.hypot(b.x-point.x,b.y-point.y)<=radius*1.4))return null;
    return balls.filter(b=>b.id>0&&!b.sunk&&Math.hypot(b.x-point.x,b.y-point.y)<=radius*1.4)
      .sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y))[0]||null;
  }
  root.PoolInspection={numbers,remaining,hit};
})(globalThis);
