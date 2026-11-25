/* Two-dimensional superconducting mode. */
(function(root){
  const P=PoolPhysics,T=P.T,r=T.radius;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const speed=b=>Math.hypot(b.vx,b.vy);
  const pocketEntrySpeed=450;
  const maxBalls=96,maxMovingHoles=32;
  const numbers=b=>b.ids||[b.id];
  const hasNumber=(b,id)=>numbers(b).includes(id);
  function newHole(s,x,y,vx,vy){
    if(s.holes.length>=maxMovingHoles)return null;
    const key='moving'+(s.nextHoleId=(s.nextHoleId||0)+1);
    const h={key,x:clamp(x,T.left+12,T.right-12),y:clamp(y,T.top+12,T.bottom-12),vx,vy,sunk:false,activeAt:(s.superTime||0)+.06};
    s.holes.push(h);return h;
  }
  function settle(b,dt){
    const ux=b.vx-r*b.wy,uy=b.vy+r*b.wx,slip=Math.hypot(ux,uy);
    if(slip>.05){
      const impulse=Math.min(400*dt,slip/3.5),ix=-impulse*ux/slip,iy=-impulse*uy/slip;
      b.vx+=ix;b.vy+=iy;b.wx+=2.5*iy/r;b.wy-=2.5*ix/r;
    }else{
      const v=speed(b),factor=v?Math.max(0,1-P.rollingDeceleration(v)*dt/v):0;
      b.vx*=factor;b.vy*=factor;b.wx=-b.vy/r;b.wy=b.vx/r;
    }
  }
  function stop(b){b.sunk=true;b.vx=b.vy=b.wx=b.wy=b.wz=0;}
  function electron(source,id,x,y,vx,vy,reverseSpin=false){
    const b=P.ball(id,clamp(x,T.left+r,T.right-r),clamp(y,T.top+r,T.bottom-r));
    b.kind='electron';b.vx=vx;b.vy=vy;
    b.generated=true;
    b.wx=source.wx*(reverseSpin?-1:1);b.wy=source.wy*(reverseSpin?-1:1);
    b.wz=source.wz*(reverseSpin?-1:1);b.q=[...source.q];return b;
  }
  function sinkWithEffect(b,h,e,stationary=false){
    const x=b.x,y=b.y;
    b.fall={start:Date.now(),x,y,px:stationary?x:h.x,py:stationary?y:h.y,
      q:[...b.q],lip:!stationary&&speed(b)<100&&Math.hypot(x-h.x,y-h.y)>(h.radius??12.2)*.8,
      stationary};
    stop(b);
    (e.falls??=[]).push({...b,q:[...b.q],fall:b.fall});
  }
  function removeNumber(s,id,e,h,entering=null){
    for(const b of s.balls){
      if(b.sunk||b.id===0||!hasNumber(b,id))continue;
      if(b.kind==='cooper'&&b.ids[0]!==b.ids[1]){
        b.id=b.ids[0]===id?b.ids[1]:b.ids[0];b.ids=null;b.kind='electron';
      }else sinkWithEffect(b,h,e,b!==entering);
    }
    if(!e.pots.includes(id))e.pots.push(id);
  }
  function split(s,b,field,reflected,returning){
    if(s.balls.reduce((count,ball)=>count+!ball.sunk,0)>=maxBalls)return;
    const ids=[...(b.ids||[b.id,b.id])];
    if(s.rule===8)ids.sort((a,c)=>Math.abs(a-8)-Math.abs(c-8)||a-c);
    else ids.sort((a,c)=>c-a);
    const inward=field.inward||(field.side==='left'?[1,0]:field.side==='right'?[-1,0]:
      field.side==='top'?[0,1]:[0,-1]);
    const tangent=[-inward[1],inward[0]],spacing=r+1;
    let backX,backY,frontX,frontY;
    if(field.magneticCue){
      const cue=field.magneticCue;
      const clearance=Math.max(.2,2*r+.2-Math.hypot(b.x-cue.x,b.y-cue.y));
      backX=b.x+inward[0]*clearance;backY=b.y+inward[1]*clearance;
      const length=Math.hypot(reflected.vx,reflected.vy);
      const dx=length?reflected.vx/length:inward[0],dy=length?reflected.vy/length:inward[1];
      frontX=backX+dx*(2*r+.3);frontY=backY+dy*(2*r+.3);
    }else{
      const baseX=b.x+inward[0]*spacing,baseY=b.y+inward[1]*spacing;
      backX=baseX-tangent[0]*spacing;backY=baseY-tangent[1]*spacing;
      frontX=baseX+tangent[0]*spacing;frontY=baseY+tangent[1]*spacing;
    }
    const back=electron(b,ids[0],backX,backY,
      returning.vx,returning.vy,true);
    const front=electron(b,ids[1],frontX,frontY,
      reflected.vx,reflected.vy);
    if(s.mergeSpeed==='average')back.mergeImmuneUntil=front.mergeImmuneUntil=s.superTime+.08;
    s.balls.push(back,front);
    stop(b);
  }
  function reflectMagneticWall(b){
    const edges={left:T.left+r,right:T.right-r,top:T.top+r,bottom:T.bottom-r};
    if(b.x<edges.left&&b.vx<0){b.x=edges.left;b.vx=-b.vx;return {side:'left',at:b.y};}
    if(b.x>edges.right&&b.vx>0){b.x=edges.right;b.vx=-b.vx;return {side:'right',at:b.y};}
    if(b.y<edges.top&&b.vy<0){b.y=edges.top;b.vy=-b.vy;return {side:'top',at:b.x};}
    if(b.y>edges.bottom&&b.vy>0){b.y=edges.bottom;b.vy=-b.vy;return {side:'bottom',at:b.x};}
    return null;
  }
  function moveHoles(s,dt){
    for(const h of s.holes){
      const v=speed(h),factor=v?Math.max(0,1-180*dt/v):0;
      h.vx*=factor;h.vy*=factor;h.x+=h.vx*dt;h.y+=h.vy*dt;
      if(h.x<T.left+12||h.x>T.right-12){h.x=clamp(h.x,T.left+12,T.right-12);h.vx*=-.84;}
      if(h.y<T.top+12||h.y>T.bottom-12){h.y=clamp(h.y,T.top+12,T.bottom-12);h.vy*=-.84;}
    }
    const all=[...P.pockets.map(([x,y],i)=>({key:'fixed'+i,x,y,fixed:true,radius:P.pocketRadius(i)})),...s.holes];
    for(const h of s.holes)for(const other of all){
      if(h===other||other.sunk||(!other.fixed&&s.holes.indexOf(other)<s.holes.indexOf(h)))continue;
      const dx=h.x-other.x,dy=h.y-other.y,d=Math.hypot(dx,dy);
      const collisionRadius=other.fixed?other.radius+12:24;
      if(d>=collisionRadius||d<1e-9)continue;
      const nx=dx/d,ny=dy/d,overlap=collisionRadius-d;
      if(other.fixed){
        h.x+=nx*overlap;h.y+=ny*overlap;
        const toward=h.vx*nx+h.vy*ny;
        if(toward<0){h.vx-=1.84*toward*nx;h.vy-=1.84*toward*ny;}
      }else{
        h.x+=nx*overlap/2;h.y+=ny*overlap/2;other.x-=nx*overlap/2;other.y-=ny*overlap/2;
        const toward=(h.vx-other.vx)*nx+(h.vy-other.vy)*ny;
        if(toward<0){h.vx-=toward*nx;h.vy-=toward*ny;other.vx+=toward*nx;other.vy+=toward*ny;}
      }
    }
    return all;
  }
  function step(s,dt,e){
    s.superTime=(s.superTime||0)+dt;
    s.fieldFlashes=(s.fieldFlashes||[]).filter(f=>Date.now()-f.start<500);
    const balls=s.balls;
    const splits=[];
    for(const b of balls){
      if(b.sunk)continue;
      if(!Number.isFinite(b.x)||!Number.isFinite(b.y))continue;
      if(b.uid===undefined)b.uid=(s.nextBallUid=(s.nextBallUid||0)+1);
      settle(b,dt);b.x+=b.vx*dt;b.y+=b.vy*dt;P.orient(b,dt);
      let rail;
      if(b.kind==='cooper'||b.magneticCue){
        const incoming={vx:b.vx,vy:b.vy};
        const field=reflectMagneticWall(b);
        if(field){
          if(!b.magneticCue)splits.push({b,field,incoming,reflected:{vx:b.vx,vy:b.vy}});
          s.fieldFlashes.push({...field,start:Date.now()});
          rail=true;
        }
      }else rail=P.reflectRails(b);
      if(rail){
        if(e.first!==null)e.rail=true;
        if(b.id)for(const id of numbers(b))e.breakRails.add(id);
      }
    }
    for(const {b,field,incoming,reflected} of splits)
      split(s,b,field,reflected,{vx:-incoming.vx,vy:-incoming.vy});
    const pockets=moveHoles(s,dt);
    for(const h of pockets){
      if(h.sunk)continue;
      for(const b of [...balls]){
        const captureRadius=h.fixed?h.radius:12.2;
        if(b.sunk||b.kind==='cooper'||b.magneticCue)continue;
        const inside=Math.hypot(b.x-h.x,b.y-h.y)<captureRadius;
        if(h.fixed&&b.passThroughPocketKey===h.key)delete b.passThroughPocketKey;
        if(!h.fixed&&b.passThroughPocketKey===h.key){
          if(!inside)delete b.passThroughPocketKey;
          continue;
        }
        if(!inside||(!h.fixed&&s.superTime<h.activeAt))continue;
        if(!h.fixed&&b.id>0&&Math.hypot(b.vx-h.vx,b.vy-h.vy)>=pocketEntrySpeed){
          b.passThroughPocketKey=h.key;
          continue;
        }
        if(b.id===0){sinkWithEffect(b,h,e);e.pots.push(0);}
        else removeNumber(s,b.id,e,h,b);
        if(!h.fixed){h.sunk=true;break;}
      }
    }
    s.holes=s.holes.filter(h=>!h.sunk);
    const runaway=s.balls.filter(b=>!b.sunk&&b.id>0&&speed(b)>12000);
    s.runawaySeconds=runaway.length?(s.runawaySeconds||0)+dt:0;
    if(s.runawaySeconds>=.35){
      const b=runaway.reduce((fastest,candidate)=>speed(candidate)>speed(fastest)?candidate:fastest);
      const h={x:b.x,y:b.y,radius:r};
      for(const id of [...new Set(numbers(b))])removeNumber(s,id,e,h);
      s.runawaySeconds=0;
    }
    const count=balls.length,changes=Array.from({length:count},()=>[0,0,0,0]);
    const used=new Set(),transforms=[];
    for(let i=0;i<count;i++)for(let j=i+1;j<count;j++){
      const a=balls[i],b=balls[j];
      if(a.sunk||b.sunk||used.has(i)||used.has(j)||(a.kind==='cooper'&&b.kind==='cooper'))continue;
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d>=2*r||d<1e-9)continue;
      const nx=dx/d,ny=dy/d,overlap=(2*r-d)/2+1e-5;
      changes[i][0]-=nx*overlap;changes[i][1]-=ny*overlap;
      changes[j][0]+=nx*overlap;changes[j][1]+=ny*overlap;
      const approach=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
      if(approach<=0)continue;
      if(a.magneticCue||b.magneticCue){
        const cue=a.magneticCue?a:b,side=cue===a?1:-1;
        cue.magneticContact={angle:Math.atan2(ny*side,nx*side),start:Date.now()};
      }
      if(e.first===null&&(a.id===0||b.id===0))e.first=a.id===0?numbers(b):numbers(a);
      const mergeImmune=a.kind==='electron'&&b.kind==='electron'&&
        ((a.mergeImmuneUntil||0)>s.superTime||(b.mergeImmuneUntil||0)>s.superTime);
      if(a.id&&b.id&&!mergeImmune){used.add(i);used.add(j);transforms.push({a,b,nx,ny,approach,avx:a.vx,avy:a.vy,bvx:b.vx,bvy:b.vy});}
      else if((a.magneticCue&&b.kind==='cooper')||(b.magneticCue&&a.kind==='cooper')){
        used.add(i);used.add(j);
        const cue=a.magneticCue?a:b,pair=cue===a?b:a;
        const inward=cue===a?[nx,ny]:[-nx,-ny];
        transforms.push({magneticCue:cue,pair,inward,incoming:{vx:pair.vx,vy:pair.vy},
          a,b,nx,ny,approach,avx:a.vx,avy:a.vy,bvx:b.vx,bvy:b.vy});
      }
      else{
        const impulse=approach*.98;
        changes[i][2]-=impulse*nx;changes[i][3]-=impulse*ny;
        changes[j][2]+=impulse*nx;changes[j][3]+=impulse*ny;
      }
    }
    for(let i=0;i<count;i++){
      const b=balls[i],d=changes[i];b.x+=d[0];b.y+=d[1];b.vx+=d[2];b.vy+=d[3];
    }
    for(const t of transforms){
      const {a,b,nx,ny,approach,avx,avy,bvx,bvy}=t;
      if(t.magneticCue){
        const impulse=approach*.98;
        a.vx=avx-impulse*nx;a.vy=avy-impulse*ny;
        b.vx=bvx+impulse*nx;b.vy=bvy+impulse*ny;
        const pair=t.pair,reflected={vx:pair.vx,vy:pair.vy};
        split(s,pair,{inward:t.inward,magneticCue:t.magneticCue},reflected,
          {vx:-t.incoming.vx,vy:-t.incoming.vy});
      }else if(a.kind==='electron'&&b.kind==='electron'){
        const factor=s.mergeSpeed==='average'?.5:1;
        const joined=electron(a,Math.min(a.id,b.id),(a.x+b.x)/2,(a.y+b.y)/2,(avx+bvx)*factor,(avy+bvy)*factor);
        joined.kind='cooper';joined.ids=[a.id,b.id];stop(a);stop(b);balls.push(joined);
      }else{
        const source=a.kind==='electron'?a:b;
        const ex=source===a?avx:bvx,ey=source===a?avy:bvy;
        const impulse=approach*.98;
        a.vx=avx-impulse*nx;a.vy=avy-impulse*ny;
        b.vx=bvx+impulse*nx;b.vy=bvy+impulse*ny;
        const ev=Math.hypot(ex,ey),dx=ev?ex/ev:-nx,dy=ev?ey/ev:-ny;
        if(!s.break||s.breakHoles!=='off')newHole(s,source.x-dx*24,source.y-dy*24,-ex,-ey);
        source.kind='cooper';source.ids=[source.id,source.id];
      }
    }
    for(const b of balls){
      if(b.sunk||!b.id)continue;
      const visible=Number.isFinite(b.x)&&Number.isFinite(b.y)&&
        b.q.every(Number.isFinite)&&
        b.x>=T.left-2*r&&b.x<=T.right+2*r&&b.y>=T.top-2*r&&b.y<=T.bottom+2*r;
      b.outOfBoundsSeconds=visible?0:(b.outOfBoundsSeconds||0)+dt;
      if(b.outOfBoundsSeconds>=.35){
        if(!Number.isFinite(b.x)||!Number.isFinite(b.y)){b.x=P.grid.centerX;b.y=P.grid.centerY;}
        if(!b.q.every(Number.isFinite))b.q=[1,0,0,0];
        const h={x:b.x,y:b.y,radius:r};
        for(const id of [...new Set(numbers(b))])removeNumber(s,id,e,h);
      }
    }
    s.balls=s.balls.filter(b=>!b.sunk||!b.generated);
  }
  function moving(s){return P.moving(s.balls)||s.holes.some(h=>speed(h)>.1);}
  function valid(s,x,y){
    return x>=T.left+r&&x<=T.right-r&&y>=T.top+r&&y<=T.bottom-r
      && !s.balls.some(b=>b.id&&!b.sunk&&Math.hypot(b.x-x,b.y-y)<2*r+.1)
      && !P.pockets.some(([px,py],i)=>Math.hypot(px-x,py-y)<P.pocketRadius(i)+r)
      && !s.holes.some(h=>Math.hypot(h.x-x,h.y-y)<21);
  }
  root.PoolSuper={step,moving,valid,numbers,hasNumber,maxBalls,maxMovingHoles};
})(globalThis);
