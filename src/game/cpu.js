(function(root){
  const P=PoolPhysics,R=PoolRules,r=P.T.radius;
  const tuning={angleOffset:.25,powerDifficultyScale:1400};
  const sidePocketMinSine=Math.sin(37*Math.PI/180);
  function limitBackspin(impactY,near,power){
    const tableLength=P.T.right-P.T.left;
    const distanceFactor=Math.max(0,Math.min(1,(near-tableLength*2/3)/(tableLength/6)));
    const powerFactor=Math.max(0,Math.min(1,(.75-power)/.2));
    return Math.min(impactY,1-.85*distanceFactor*powerFactor);
  }
  function shotPower(score,random=Math.random,weightedDistance=0){
    const difficulty=Math.max(0,Math.min(1,score/tuning.powerDifficultyScale));
    const distanceFloor=.24+.22*Math.min(1,Math.max(0,weightedDistance)/800);
    const minimum=Math.max(.16+.34*difficulty,distanceFloor),maximum=.54+.36*difficulty;
    return minimum+(maximum-minimum)*random()**(2-.5*difficulty);
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function clearance(a,b,p){
    const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy;
    const t=d?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)):0;
    return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
  }
  function choices(s,c){
    const legal=R.legal(s),balls=s.balls.filter(b=>!b.sunk&&b.id&&b.kind!=='hole');
    let targets=balls.filter(b=>(b.ids||[b.id]).some(id=>legal.includes(id)));
    if(!c.magneticCue&&targets.some(b=>b.kind!=='cooper'))targets=targets.filter(b=>b.kind!=='cooper');
    const pockets=P.pockets.map(([x,y],i)=>({x,y,radius:P.pocketRadius(i),side:i===1||i===4}));
    if(s.variant==='super')pockets.push(...s.holes.filter(h=>!h.sunk).map(h=>({...h,radius:12.2})));
    const result=[];
    for(const b of targets){
      let best=null;
      for(const p of pockets){
        const d=distance(b,p),ux=(p.x-b.x)/d,uy=(p.y-b.y)/d;
        if(p.side&&Math.abs(uy)<sidePocketMinSine)continue;
        const angle=Math.acos(Math.max(-1,Math.min(1,((b.x-c.x)*ux+(b.y-c.y)*uy)/distance(c,b))));
        const courses=[];
        for(let i=-4;i<=4;i++){
          const offset=i/4*Math.max(0,p.radius-r)*.85;
          const goal={x:p.x-uy*offset,y:p.y+ux*offset};
          const length=distance(b,goal),vx=(goal.x-b.x)/length,vy=(goal.y-b.y)/length;
          const ghost={x:b.x-2*r*vx,y:b.y-2*r*vy};
          if(pockets.some(h=>clearance(c,ghost,h)<h.radius))continue;
          if((ghost.x-c.x)*vx+(ghost.y-c.y)*vy<=0)continue;
          // Validate the actual cue-center contact point, including pocket jaws.
          // A blocked line to the target's center need not block a cut shot.
          const cueAngle=Math.atan2(ghost.y-c.y,ghost.x-c.x);
          const contact=P.trace([c,...balls],cueAngle);
          if(contact.hit!==b||Math.hypot(contact.x-ghost.x,contact.y-ghost.y)>.01)continue;
          if(balls.some(o=>o!==b&&(clearance(c,ghost,o)<2*r||clearance(b,goal,o)<2*r)))continue;
          if(pockets.some(o=>o!==p&&clearance(b,goal,o)<o.radius))continue;
          let blocked=false;
          for(let t=0;t<length-p.radius;t+=4){
            const probe=P.ball(1,b.x+vx*t,b.y+vy*t);probe.vx=vx;probe.vy=vy;
            if(P.reflectRails(probe)){blocked=true;break;}
          }
          if(!blocked)courses.push(Math.atan2(ghost.y-c.y,ghost.x-c.x));
        }
        if(courses.length&&(!best||angle<best.angle))best={angle,courses,d,near:distance(c,b),target:b};
      }
      if(best){best.score=(best.d*.6+best.near*.4)*(best.angle+tuning.angleOffset);result.push(best);}
    }
    return result.sort((a,b)=>a.score-b.score);
  }
  function fallback(s,c,random){
    const ids=R.legal(s),objects=s.balls.filter(b=>b.id&&!b.sunk&&b.kind!=='hole');
    const targets=objects.filter(b=>(b.ids||[b.id]).some(id=>ids.includes(id))).sort((a,b)=>distance(c,a)-distance(c,b));
    function trace(origin,angle){
      const hit=P.trace([origin,...objects],angle),dx=Math.cos(angle),dy=Math.sin(angle);
      if(s.variant==='super')for(const h of s.holes.filter(h=>!h.sunk)){
        const x=h.x-origin.x,y=h.y-origin.y,along=x*dx+y*dy,side=x*x+y*y-along*along;
        if(along<0||side>=12.2**2)continue;
        const t=Math.max(0,along-Math.sqrt(Math.max(0,12.2**2-side)));
        if(t<hit.distance)Object.assign(hit,{distance:t,hit:null,normal:null,pocket:h});
      }
      return hit;
    }
    const angles=[];
    for(const b of targets){
      angles.push(Math.atan2(b.y-c.y,b.x-c.x));
      for(const x of [P.T.left+r,P.T.right-r])angles.push(Math.atan2(b.y-c.y,2*x-b.x-c.x));
      for(const y of [P.T.top+r,P.T.bottom-r])angles.push(Math.atan2(2*y-b.y-c.y,b.x-c.x));
    }
    for(let i=0;i<180;i++)angles.push(i*Math.PI/90);
    const candidates=[];
    for(const angle of angles){
      let origin={...c},direction=angle,path=0;
      for(let bounce=0;bounce<3;bounce++){
        const hit=trace(origin,direction);path+=hit.distance;
        if(hit.hit){
          if((hit.hit.ids||[hit.hit.id]).some(id=>ids.includes(id)))candidates.push({angle,path,bounce,target:hit.hit,rank:distance(c,hit.hit)+bounce*50});
          break;
        }
        if(hit.pocket||!hit.normal)break;
        const [nx,ny]=hit.normal,dx=Math.cos(direction),dy=Math.sin(direction),dot=dx*nx+dy*ny;
        direction=Math.atan2(dy-2*dot*ny,dx-2*dot*nx);
        origin={...c,x:hit.x+nx*.01,y:hit.y+ny*.01};
      }
    }
    candidates.sort((a,b)=>a.bounce-b.bounce||a.rank-b.rank);
    const direct=new Map();
    for(const candidate of candidates)if(!candidate.bounce&&!direct.has(candidate.target))direct.set(candidate.target,candidate);
    const shortlist=[...direct.values(),...candidates.filter(a=>a.bounce>0).slice(0,4)];
    let best=null;
    for(const candidate of shortlist)for(const offset of candidate.bounce?[0,-.04,.04,-.08,.08,-.12,.12,-.16,.16]:[0,-.004,.004]){
      const shot={angle:candidate.angle+offset,power:Math.min(.85,.4+candidate.path/3200+random()*.08),impactY:0};
      const firstHit=trace(c,shot.angle);
      if(firstHit.pocket||(firstHit.hit&&!(firstHit.hit.ids||[firstHit.hit.id]).some(id=>ids.includes(id))))continue;
      const trial=structuredClone(s);Object.assign(trial.balls[0],c);
      const speed=80+1520*shot.power;
      Object.assign(trial.balls[0],{vx:Math.cos(shot.angle)*speed,vy:Math.sin(shot.angle)*speed,wx:0,wy:0,wz:0});
      const events={first:null,rail:false,breakRails:new Set(),pots:[],falls:[]};
      for(let i=0;i<1440;i++){
        if(s.variant==='super')PoolSuper.step(trial,1/240,events);else P.step(trial.balls,1/240,events);
        if(!(s.variant==='super'?PoolSuper.moving(trial):P.moving(trial.balls)))break;
      }
      const result=R.evaluate(s,trial.balls,events);
      if(trial.balls[0].sunk)continue;
      const score=candidate.rank+(result.foul?10000:0)+(trial.balls[0].sunk?20000:0)+(result.winner===1-s.turn?30000:0);
      if(!best||score<best.score)best={...shot,score};
      if(!result.foul&&result.winner!==1-s.turn)return best;
    }
    if(best)return best;
    // No verified legal route: avoid blindly firing through a pocket at the nearest ball.
    const safe=angles.map(angle=>({angle,hit:trace(c,angle)})).filter(v=>!v.hit.pocket)
      .sort((a,b)=>b.hit.distance-a.hit.distance)[0];
    return {angle:safe?.angle??0,power:.4,impactY:0};
  }
  function plan(s,random=Math.random){
    const cue=s.balls[0];let position=null,options=[];
    const valid=(x,y)=>(!s.break||x<=P.grid.headX+5)&&(s.variant==='super'?PoolSuper.valid(s,x,y):P.valid(s.balls,x,y));
    if(s.ballInHand){
      const spots=[];
      for(let i=0;i<160&&spots.length<8;i++){
        const x=s.break?P.grid.headX:P.T.left+r+random()*(P.T.right-P.T.left-2*r),y=P.T.top+r+random()*(P.T.bottom-P.T.top-2*r);
        if(valid(x,y))spots.push({x,y});
      }
      if(!spots.length)outer:for(let d=0;d<900;d+=2)for(let a=0;a<Math.PI*2;a+=Math.PI/90){
        const x=s.break?P.grid.headX:P.grid.centerX+Math.cos(a)*d,y=P.grid.centerY+Math.sin(a)*d;
        if(valid(x,y)){spots.push({x,y});break outer;}
      }
      let score=Infinity;
      for(const spot of spots){const candidates=choices(s,{...cue,...spot});
        if(!position||(candidates[0]?.score??Infinity)<score){position=spot;options=candidates;score=candidates[0]?.score??Infinity;}}
    }else options=choices(s,cue);
    const c={...cue,...position},best=options[0];
    if(s.break){
      const apex=s.balls.filter(b=>!b.sunk&&b.id&&b.kind!=='hole').sort((a,b)=>a.x-b.x)[0];
      if(apex)return {position,angle:Math.atan2(apex.y-c.y,apex.x-c.x),power:1,impactY:random()*2-1};
    }
    if(!best){
      return {position,...fallback(s,c,random)};
    }
    const angle=best.courses[Math.floor(random()*best.courses.length)]+(random()*2-1)*(.30*Math.PI/180);
    const power=shotPower(best.score,random,best.d*.6+best.near*.4);
    const impactY=best.d/Math.max(1,best.near)*best.angle<.5?.3+random()*.6:random()*2-1;
    return {position,angle,power,impactY:limitBackspin(impactY,best.near,power)};
  }
  root.PoolCPU={plan,choices,tuning,shotPower,limitBackspin};
})(globalThis);
