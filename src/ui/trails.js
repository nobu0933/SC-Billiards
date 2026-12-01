/* Visual-only, bounded trail storage. No physics state or network data is changed. */
(function(root){
  class Trails {
    constructor({capacity=2048,lifetime=500,interval=40}={}){
      this.capacity=capacity;this.lifetime=lifetime;this.interval=interval;
      this.positions=new Float32Array(capacity*4);this.times=new Float64Array(capacity);
      this.types=new Uint8Array(capacity);this.next=new Int32Array(capacity);this.heads=new Int32Array(16);
      this.clear();
    }
    clear(){this.count=0;this.write=0;this.previous=new WeakMap();this.state=null;this.sampleAt=-Infinity;this.recording=false;}
    update(state,now,moving){
      if(this.state!==state){this.clear();this.state=state;}
      if(!moving||state.variant!=='super'){
        if(this.recording)this.previous=new WeakMap();
        this.recording=false;this.sampleAt=-Infinity;return;
      }
      this.recording=true;
      if(now-this.sampleAt<this.interval)return;
      this.sampleAt=now;
      // The game caps the table at 96 balls; retain the same bound even for malformed state.
      let visited=0,tracked=0;
      for(const ball of state.balls){
        if(++visited>192||tracked>=96)break;
        const type=ball.id===0&&ball.magneticCue?1:ball.kind==='cooper'?0:-1;
        if(ball.sunk||type<0||!Number.isFinite(ball.x)||!Number.isFinite(ball.y)){this.previous.delete(ball);continue;}
        tracked++;
        const prior=this.previous.get(ball),x=ball.x,y=ball.y;
        if(prior&&prior.type===type&&now-prior.time<=150){
          const distance=(x-prior.x)**2+(y-prior.y)**2;
          // Ignore tiny stationary jitter and exceptional jumps/teleports.
          if(distance>=.25&&distance<=160*160){
            const index=this.write,offset=index*4;
            this.positions[offset]=prior.x;this.positions[offset+1]=prior.y;
            this.positions[offset+2]=x;this.positions[offset+3]=y;
            this.times[index]=now;this.types[index]=type;
            this.write=(index+1)%this.capacity;this.count=Math.min(this.count+1,this.capacity);
          }
        }
        if(prior){prior.x=x;prior.y=y;prior.type=type;prior.time=now;}
        else this.previous.set(ball,{x,y,type,time:now});
      }
    }
    draw(ctx,now){
      if(!this.count)return;
      // Batch by color and age: at most 16 paths / 32 strokes, regardless of ball count.
      this.heads.fill(-1);let visible=false;
      for(let i=0;i<this.count;i++){
        const age=now-this.times[i];if(age<0||age>=this.lifetime)continue;
        const bucket=this.types[i]*8+Math.min(7,Math.floor(age/this.lifetime*8));
        this.next[i]=this.heads[bucket];this.heads[bucket]=i;visible=true;
      }
      if(!visible){this.count=0;this.write=0;return;}
      ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowBlur=0;
      for(let bucket=0;bucket<16;bucket++){
        if(this.heads[bucket]<0)continue;
        const magnetic=bucket>=8,fade=1-(bucket%8+.5)/8;
        ctx.beginPath();
        for(let i=this.heads[bucket];i>=0;i=this.next[i]){
          const offset=i*4;ctx.moveTo(this.positions[offset],this.positions[offset+1]);ctx.lineTo(this.positions[offset+2],this.positions[offset+3]);
        }
        ctx.strokeStyle=magnetic?'#b97d85':'#8ff2e2';ctx.lineWidth=4;ctx.globalAlpha=fade*.22;ctx.stroke();
        ctx.strokeStyle=magnetic?'#f8dce0':'#8ff2e2';ctx.lineWidth=1.4;ctx.globalAlpha=fade*.7;ctx.stroke();
      }
      ctx.restore();
    }
  }
  root.PoolTrails=Trails;
})(globalThis);
