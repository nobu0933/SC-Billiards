/* Two-dimensional superconducting mode. */
(function(root){
  const P=PoolPhysics,T=P.T,r=T.radius;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const speed=b=>Math.hypot(b.vx,b.vy);
  const numbers=b=>b.ids||[b.id];
  const hasNumber=(b,id)=>numbers(b).includes(id);
  function newHole(s,x,y,vx,vy){
    const key='moving'+(s.nextHoleId=(s.nextHoleId||0)+1);
    const h={key,x:clamp(x,T.left+12,T.right-12),y:clamp(y,T.top+12,T.bottom-12),vx,vy,sunk:false};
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
    b.wx=source.wx*(reverseSpin?-1:1);b.wy=source.wy*(reverseSpin?-1:1);
    b.wz=source.wz*(reverseSpin?-1:1);b.q=[...source.q];return b;
  }
  function removeNumber(s,id,e){
    for(const b of s.balls){
      if(b.sunk||b.id===0||!hasNumber(b,id))continue;
      if(b.kind==='cooper'&&b.ids[0]!==b.ids[1]){
        b.id=b.ids[0]===id?b.ids[1]:b.ids[0];b.ids=null;b.kind='electron';
      }else stop(b);
    }
    if(!e.pots.includes(id))e.pots.push(id);
  }
  function split(s,b,h){
    const ids=[...(b.ids||[b.id,b.id])];
    if(s.rule===8)ids.sort((a,c)=>Math.abs(a-8)-Math.abs(c-8)||a-c);
    else ids.sort((a,c)=>c-a);
    const v=speed(b),dx=v?b.vx/v:1,dy=v?b.vy/v:0;
    const back=electron(b,ids[0],b.x-dx*(r+8),b.y-dy*(r+8),-b.vx,-b.vy,true);
    const front=electron(b,ids[1],b.x+dx*(r+8),b.y+dy*(r+8),b.vx,b.vy);
    for(const child of [back,front]){
      child.ignorePocketKey=h.key;child.pocketGraceUntil=s.superTime+.25;
      s.balls.push(child);
    }
    stop(b);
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
    const balls=s.balls;
    for(const b of balls){
      if(b.sunk)continue;
      if(b.uid===undefined)b.uid=(s.nextBallUid=(s.nextBallUid||0)+1);
      settle(b,dt);b.x+=b.vx*dt;b.y+=b.vy*dt;P.orient(b,dt);
      const rail=P.reflectRails(b);
      if(rail){if(e.first!==null)e.rail=true;if(b.id)e.breakRails.add(b.uid);}
    }
    const pockets=moveHoles(s,dt);
    for(const h of pockets){
      if(h.sunk)continue;
      for(const b of [...balls]){
        const captureRadius=h.fixed?h.radius:12.2;
        if(b.sunk||Math.hypot(b.x-h.x,b.y-h.y)>=captureRadius)continue;
        if(b.ignorePocketKey===h.key&&s.superTime<b.pocketGraceUntil)continue;
        if(b.id===0){stop(b);e.pots.push(0);}
        else if(b.kind==='cooper')split(s,b,h);
        else removeNumber(s,b.id,e);
        if(!h.fixed){h.sunk=true;break;}
      }
    }
    s.holes=s.holes.filter(h=>!h.sunk);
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
      if(e.first===null&&(a.id===0||b.id===0))e.first=a.id===0?numbers(b):numbers(a);
      if(a.id&&b.id){used.add(i);used.add(j);transforms.push({a,b,nx,ny,approach,avx:a.vx,avy:a.vy,bvx:b.vx,bvy:b.vy});}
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
      if(a.kind==='electron'&&b.kind==='electron'){
        const joined=electron(a,Math.min(a.id,b.id),(a.x+b.x)/2,(a.y+b.y)/2,avx+bvx,avy+bvy);
        joined.kind='cooper';joined.ids=[a.id,b.id];stop(a);stop(b);balls.push(joined);
      }else{
        const source=a.kind==='electron'?a:b;
        const ex=source===a?avx:bvx,ey=source===a?avy:bvy;
        const impulse=approach*.98;
        a.vx=avx-impulse*nx;a.vy=avy-impulse*ny;
        b.vx=bvx+impulse*nx;b.vy=bvy+impulse*ny;
        const ev=Math.hypot(ex,ey),dx=ev?ex/ev:-nx,dy=ev?ey/ev:-ny;
        const h=newHole(s,source.x-dx*24,source.y-dy*24,-ex,-ey);
        source.kind='cooper';source.ids=[source.id,source.id];
        source.ignorePocketKey=h.key;source.pocketGraceUntil=s.superTime+.25;
      }
    }
  }
  function moving(s){return P.moving(s.balls)||s.holes.some(h=>speed(h)>.1);}
  function valid(s,x,y){
    return x>=T.left+r&&x<=T.right-r&&y>=T.top+r&&y<=T.bottom-r
      && !s.balls.some(b=>b.id&&!b.sunk&&Math.hypot(b.x-x,b.y-y)<2*r+.1)
      && !P.pockets.some(([px,py],i)=>Math.hypot(px-x,py-y)<P.pocketRadius(i)+r)
      && !s.holes.some(h=>Math.hypot(h.x-x,h.y-y)<21);
  }
  root.PoolSuper={step,moving,valid,numbers,hasNumber};
})(globalThis);
