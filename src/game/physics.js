/* Table coordinates are independent of the display transform. */
(function (root) {
  const T = {left:158.5, right:921.5, top:146.25, bottom:527.75, radius:8.3};
  const grid={columns:8,rows:4,headX:T.left+(T.right-T.left)/4,footX:T.left+3*(T.right-T.left)/4,centerX:(T.left+T.right)/2,centerY:(T.top+T.bottom)/2};
  // Dimensions in the 1080 x 720 reference. Each throat ends tangent to its rounded back.
  const pocketGeometry={cornerRadius:16,sideRadius:16,rim:4,cornerOffset:5.5,sideOffset:13.5};
  const {cornerRadius,sideRadius,rim,cornerOffset,sideOffset}=pocketGeometry;
  const {left,right,top,bottom}=T, cx=grid.centerX;
  const pockets=[[left-cornerOffset,top-cornerOffset],[cx,top-sideOffset],[right+cornerOffset,top-cornerOffset],
    [left-cornerOffset,bottom+cornerOffset],[cx,bottom+sideOffset],[right+cornerOffset,bottom+cornerOffset]];
  const pocketRadius=i=>i%3===1?sideRadius:cornerRadius;
  const arc=(center,r,start,end)=>Array.from({length:25},(_,i)=>{
    const angle=(start+(end-start)*i/24)*Math.PI/180;
    return [center[0]+r*Math.cos(angle),center[1]+r*Math.sin(angle)];
  });
  const reach=(cornerRadius+rim)*Math.SQRT2;
  const corner=[[left,top+reach],...arc(pockets[0],cornerRadius+rim,135,315),[left+reach,top]];
  // Parallel throats meet the outer semicircle tangentially at its sides.
  // The renderer derives both the wall face and trim from this same contour.
  const sideArc=arc(pockets[1],sideRadius+rim,180,360);
  const mouthX=cx-sideRadius-rim;
  const side=[[mouthX,top],...sideArc,[2*cx-mouthX,top]];
  const upper=[...corner,...side,...corner.slice().reverse().map(([x,y])=>[left+right-x,y])];
  const surfaceOutline=[...upper,...upper.slice().reverse().map(([x,y])=>[x,top+bottom-y])];
  const length=Math.hypot, slidingDeceleration=400;
  const walls=surfaceOutline.map(([x,y],i)=>{
    const [ex,ey]=surfaceOutline[(i+1)%surfaceOutline.length],len=length(ex-x,ey-y);
    const ux=(ex-x)/len,uy=(ey-y)/len;
    return {x,y,ex,ey,len,ux,uy,nx:-uy,ny:ux};
  });
  function reflectRails(b){
    const r=T.radius;
    if(b.x>left+r&&b.x<right-r&&b.y>top+r&&b.y<bottom-r)return false;
    let hit=false;
    for(const w of walls){
      if(b.x<Math.min(w.x,w.ex)-r||b.x>Math.max(w.x,w.ex)+r||
         b.y<Math.min(w.y,w.ey)-r||b.y>Math.max(w.y,w.ey)+r)continue;
      const along=Math.max(0,Math.min(w.len,(b.x-w.x)*w.ux+(b.y-w.y)*w.uy));
      const dx=b.x-w.x-w.ux*along,dy=b.y-w.y-w.uy*along,d=length(dx,dy);
      if(d>=r||d===0)continue;
      const nx=dx/d,ny=dy/d,v=b.vx*nx+b.vy*ny;
      b.x+=nx*(r-d);b.y+=ny*(r-d);
      if(v<0){b.vx-=1.84*v*nx;b.vy-=1.84*v*ny;hit=true;}
    }
    return hit;
  }
  function rollingDeceleration(speed) {
    const slow=Math.max(0,1-speed/100);
    const current=13+100*slow*slow+20/(1+(speed/200)**2);
    const ratio=speed/100;
    // Match the existing low-speed peak, but retain more resistance in the middle.
    return current+120*ratio/(1+ratio)**2;
  }
  let contactChanges=new Float64Array(0);
  function ball(id,x,y) {
    return {id,x,y,vx:0,vy:0,wx:0,wy:0,wz:0,q:[1,0,0,0],sunk:false,fall:null};
  }
  function pocketVisual(b,now=Date.now()) {
    if(!b.sunk||!b.fall)return null;
    const fall=b.fall,elapsed=Math.max(0,(now-fall.start)/1000);
    const lipTime=fall.lip?0.28:0,dropTime=0.52;
    if(elapsed>=lipTime+dropTime)return null;
    const dx=fall.px-fall.x,dy=fall.py-fall.y;
    if(elapsed<lipTime){
      const t=elapsed/lipTime,travel=0.65*t*t;
      const distance=length(dx,dy)||1,spin=2.5*t*t,half=spin/2;
      const ax=-dy/distance,ay=dx/distance,c=Math.cos(half),s=Math.sin(half);
      const [w,x,y,z]=fall.q;
      return {x:fall.x+dx*travel,y:fall.y+dy*travel,radius:T.radius,
        opacity:1,q:[c*w-s*(ax*x+ay*y),c*x+s*(ax*w+ay*z),c*y+s*(ay*w-ax*z),c*z+s*(ax*y-ay*x)]};
    }
    const t=(elapsed-lipTime)/dropTime,travel=fall.lip?0.65+0.35*t:t;
    return {x:fall.x+dx*travel,y:fall.y+dy*travel,
      radius:T.radius*(1-0.82*t),opacity:1-t,q:fall.lip?pocketVisual(b,fall.start+lipTime*1000-0.001).q:fall.q};
  }
  function orient(b,dt) {
    const [w,x,y,z]=b.q, a=b.wx*dt/2, c=b.wy*dt/2, d=b.wz*dt/2;
    // Angular velocity is in table/world axes, so multiply omega * q.
    const q=[w-x*a-y*c-z*d,x+w*a+c*z-d*y,y+w*c+d*x-a*z,z+w*d+a*y-c*x];
    const n=length(...q); b.q=q.map(v=>v/n);
  }
  function step(balls,dt,events) {
    const r=T.radius;
    for(const b of balls) {
      if(b.sunk) continue;
      // Slip velocity at the cloth contact point, with I = 2 m r² / 5.
      const ux=b.vx-r*b.wy, uy=b.vy+r*b.wx, slip=length(ux,uy);
      if(slip>0.05) {
        const impulse=Math.min(slidingDeceleration*dt,slip/3.5);
        const ix=-impulse*ux/slip, iy=-impulse*uy/slip;
        b.vx+=ix; b.vy+=iy; b.wx+=2.5*iy/r; b.wy-=2.5*ix/r;
      } else {
        const speed=length(b.vx,b.vy);
        const factor=speed>0?Math.max(0,1-rollingDeceleration(speed)*dt/speed):0;
        b.vx*=factor; b.vy*=factor; b.wx=-b.vy/r; b.wy=b.vx/r;
      }
      b.x+=b.vx*dt; b.y+=b.vy*dt; orient(b,dt);
      const pocket=pockets.find(([x,y],i)=>length(b.x-x,b.y-y)<pocketRadius(i));
      if(pocket) {
        const distance=length(b.x-pocket[0],b.y-pocket[1]);
        b.fall={start:Date.now(),x:b.x,y:b.y,px:pocket[0],py:pocket[1],
          q:[...b.q],lip:length(b.vx,b.vy)<100&&distance>pocketRadius(pockets.indexOf(pocket))*.8};
        b.sunk=true; b.vx=b.vy=b.wx=b.wy=0;
        if(events.sound)events.sound.pocket++;
        events.pots.push(b.id); continue;
      }
      const incomingX=b.vx,incomingY=b.vy;
      const rail=reflectRails(b);
      if(rail) {
        if(events.sound)events.sound.rail=Math.max(events.sound.rail||0,Math.hypot(b.vx-incomingX,b.vy-incomingY)/2);
        if(events.first!==null) events.rail=true;
        if(b.id) events.breakRails.add(b.id);
      }
    }
    // Resolve simultaneous contacts from the same snapshot to avoid array-order bias.
    if(contactChanges.length<balls.length*4)contactChanges=new Float64Array(balls.length*4);
    contactChanges.fill(0,0,balls.length*4);
    for(let i=0;i<balls.length;i++) for(let j=i+1;j<balls.length;j++) {
      const a=balls[i],b=balls[j]; if(a.sunk||b.sunk) continue;
      const dx=b.x-a.x,dy=b.y-a.y,dist=length(dx,dy);
      if(dist>=r*2 || dist<1e-8) continue;
      const nx=dx/dist,ny=dy/dist,overlap=(2*r-dist)/2+0.00001;
      contactChanges[i*4]-=nx*overlap; contactChanges[i*4+1]-=ny*overlap;
      contactChanges[j*4]+=nx*overlap; contactChanges[j*4+1]+=ny*overlap;
      const approach=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
      if(approach<=0) continue;
      if(events.sound)events.sound.impact=Math.max(events.sound.impact,approach);
      const impulse=approach*0.98;
      contactChanges[i*4+2]-=impulse*nx; contactChanges[i*4+3]-=impulse*ny;
      contactChanges[j*4+2]+=impulse*nx; contactChanges[j*4+3]+=impulse*ny;
      if(events.first===null && (a.id===0 || b.id===0)) events.first=a.id===0?b.id:a.id;
    }
    for(let i=0;i<balls.length;i++){
      const b=balls[i],offset=i*4;
      b.x+=contactChanges[offset];b.y+=contactChanges[offset+1];
      b.vx+=contactChanges[offset+2];b.vy+=contactChanges[offset+3];
    }
  }
  function moving(balls) {return balls.some(b=>!b.sunk&&(length(b.vx,b.vy)>0.1||length(b.wx,b.wy)*T.radius>0.1));}
  function valid(balls,x,y) {
    const r=T.radius;
    return x>=T.left+r&&x<=T.right-r&&y>=T.top+r&&y<=T.bottom-r
      && !pockets.some((p,i)=>length(x-p[0],y-p[1])<pocketRadius(i)+r)
      && !balls.some(b=>b.id&&!b.sunk&&length(b.x-x,b.y-y)<r*2+0.1);
  }
  function trace(balls,angle) {
    const c=balls[0],dx=Math.cos(angle),dy=Math.sin(angle),r=T.radius;
    let distance=Infinity,hit=null,normal=null,pocket=null;
    for(const b of balls) {
      if(!b.id||b.sunk) continue;
      const x=b.x-c.x,y=b.y-c.y,along=x*dx+y*dy,side=x*x+y*y-along*along;
      if(along<=0||side>4*r*r) continue;
      const t=along-Math.sqrt(Math.max(0,4*r*r-side));
      if(t>=0&&t<distance) {distance=t;hit=b;normal=null;}
    }
    for(const [i,[px,py]] of pockets.entries()){
      const x=px-c.x,y=py-c.y,along=x*dx+y*dy;
      const side=x*x+y*y-along*along,limit=pocketRadius(i)**2;
      if(along<=0||side>=limit)continue;
      const t=along-Math.sqrt(Math.max(0,limit-side));
      if(t>0&&t<distance){distance=t;hit=null;normal=null;pocket=[px,py];}
    }
    for(const w of walls){
      const vn=dx*w.nx+dy*w.ny;
      if(vn<0){
        const t=(r-(c.x-w.x)*w.nx-(c.y-w.y)*w.ny)/vn;
        const along=(c.x+t*dx-w.x)*w.ux+(c.y+t*dy-w.y)*w.uy;
        if(t>=0&&t<distance&&along>=0&&along<=w.len){distance=t;hit=pocket=null;normal=[w.nx,w.ny];}
      }
      const rx=w.x-c.x,ry=w.y-c.y,along=rx*dx+ry*dy,side=rx*dy-ry*dx;
      if(along<=0||Math.abs(side)>r)continue;
      const t=along-Math.sqrt(Math.max(0,r*r-side*side));
      if(t>=0&&t<distance){distance=t;hit=pocket=null;normal=[(dx*t-rx)/r,(dy*t-ry)/r];}
    }
    const x=c.x+dx*distance,y=c.y+dy*distance;
    return {x,y,hit,normal,pocket,distance};
  }
  root.PoolPhysics={T,grid,pockets,pocketRadius,pocketGeometry,surfaceOutline,reflectRails,ball,step,moving,valid,trace,rollingDeceleration,pocketVisual,orient};
})(globalThis);
