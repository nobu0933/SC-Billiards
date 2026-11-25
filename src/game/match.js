(function(root){
  const P=PoolPhysics,R=PoolRules;
  const clone=value=>structuredClone(value);
  // A subtle ±0.15 degree variation, held constant while placing the cue ball.
  const initialAimVariation=0.15*Math.PI/180;
  function randomAimOffset(){
    return (Math.random()*2-1)*initialAimVariation;
  }
  class Match {
    constructor(rule,mode,name,variant='normal',mergeSpeed='sum',breakHoles='on'){
      this.state={rule,mode,name,variant,mergeSpeed,breakHoles,balls:R.rack(rule),holes:[],turn:0,groups:[null,null],break:true,winner:null,ballInHand:true};
      if(variant==='super')for(const b of this.state.balls)if(b.id)b.kind='electron';
      this.history=[];this.pocketEffects=[];this.phase='placing';this.angle=0;this.power=0;this.impact={x:0,y:0};this.message='place';this.deadline=Date.now()+60000;
      this.aimOffset=randomAimOffset();this.aim();this.accumulator=0;this.shotSeconds=60;
    }
    aim(){
      const s=this.state,c=s.balls[0],ids=R.legal(s);
      const candidates=s.balls.filter(b=>!b.sunk&&(b.ids||[b.id]).some(id=>ids.includes(id))).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y));
      const visible=candidates.find(b=>P.trace(s.balls,Math.atan2(b.y-c.y,b.x-c.x)).hit===b);
      const target=visible||candidates[0];
      this.angle=target?Math.atan2(target.y-c.y,target.x-c.x)+this.aimOffset:0;
    }
    remaining(now=Date.now()){return ['striking','moving','ended'].includes(this.phase)?this.shotSeconds:Math.max(0,Math.ceil((this.deadline-now)/1000));}
    canPlace(){
      return !['striking','moving','ended'].includes(this.phase)
        && (this.state.ballInHand || this.state.mode==='practice');
    }
    place(x,y){
      if(!this.canPlace())return false;
      if(!(this.state.variant==='super'?PoolSuper.valid(this.state,x,y):P.valid(this.state.balls,x,y)))return false;
      if(this.state.break&&this.state.mode!=='practice'&&x>P.grid.headX+5)return false;
      Object.assign(this.state.balls[0],{x,y,sunk:false});this.aim();return true;
    }
    shoot(power,now=Date.now()){
      if(['striking','moving','ended'].includes(this.phase))return;
      this.shotSeconds=this.remaining(now);
      this.history.push({state:clone(this.state),phase:this.phase});this.before=clone(this.state);
      this.state.ballInHand=false;
      this.pendingImpactY=this.impact.y;this.impact={x:0,y:0};
      this.pendingPower=power;this.strikeTime=.12;this.phase='striking';
    }
    launch(){
      const power=this.pendingPower;
      this.events={first:null,rail:false,breakRails:new Set(),pots:[],falls:[]};
      const b=this.state.balls[0],speed=80+Math.max(0,Math.min(1,power))*1520;
      b.vx=Math.cos(this.angle)*speed;b.vy=Math.sin(this.angle)*speed;
      const spin=-this.pendingImpactY*1.5*speed/P.T.radius;
      b.wx=-Math.sin(this.angle)*spin;b.wy=Math.cos(this.angle)*spin;
      this.phase='moving';this.power=0;this.message='moving';this.accumulator=0;
    }
    respot(id){
      let b=this.state.balls.find(b=>b.id===id&&b.sunk&&!b.ids);
      if(!b){
        b=P.ball(id,P.grid.footX,P.grid.centerY);
        b.sunk=true;
        this.state.balls.push(b);
      }
      if(this.state.variant==='super'){
        b.kind='electron';
        b.ids=null;
        b.generated=false;
      }
      for(let offset=0;offset<760;offset++){
        for(const direction of [1,-1]){
          const x=P.grid.footX+direction*offset;
          if(this.state.variant==='super'?PoolSuper.valid(this.state,x,P.grid.centerY):P.valid(this.state.balls,x,P.grid.centerY)){
            Object.assign(b,{x,y:P.grid.centerY,sunk:false,fall:null,vx:0,vy:0,wx:0,wy:0,wz:0,q:[1,0,0,0]});return;
          }
        }
      }
    }
    finish(now=Date.now()){
      const s=this.state,result=R.evaluate(this.before,s.balls,this.events);
      Object.assign(s,{turn:result.turn,groups:result.groups,winner:result.winner,break:false,ballInHand:Boolean(result.foul)});
      s.balls[0].magneticCue=s.variant==='super'&&s.mode!=='practice'&&Boolean(result.foul)&&s.winner===null;
      s.balls[0].magneticContact=null;
      result.respot.forEach(id=>this.respot(id));
      if(s.winner!==null){this.phase='ended';this.message='ended';return;}
      const c=s.balls[0];
      if(c.sunk){
        c.sunk=true;
        outer:for(let x=P.grid.headX;x<900;x+=18)for(let y=P.grid.centerY;y<510;y+=18){
          if(s.variant==='super'?PoolSuper.valid(s,x,y):P.valid(s.balls,x,y)){Object.assign(c,{x,y,sunk:false,fall:null});break outer;}
        }
      }
      this.phase=result.foul?'placing':'aiming';
      this.message=result.foul||'turn';this.deadline=now+60000;this.aimOffset=randomAimOffset();this.aim();
    }
    update(dt,now=Date.now()){
      if(!Number.isFinite(dt)||dt<0)return;
      if(!['striking','moving','ended'].includes(this.phase)){
        if(this.state.mode==='practice'||now<this.deadline)return;
        const overdue=(now-this.deadline)/1000;
        if(this.phase==='placing')this.aim();
        this.shoot(Math.random(),this.deadline);
        dt=overdue;
      }
      if(this.phase==='striking'){
        const consumed=Math.min(dt,this.strikeTime);
        this.strikeTime-=consumed;
        dt-=consumed;
        if(this.strikeTime>0)return;
        this.launch();
      }
      if(this.phase!=='moving')return;
      this.accumulator+=dt;
      const fixed=1/480;
      while(this.accumulator>=fixed){
        const priorPots=this.events.pots.length,priorFalls=this.events.falls.length;
        if(this.state.variant==='super')PoolSuper.step(this.state,fixed,this.events);
        else P.step(this.state.balls,fixed,this.events);
        if(this.state.variant==='super')this.pocketEffects.push(...this.events.falls.slice(priorFalls));
        else for(const id of this.events.pots.slice(priorPots)){
          const ball=this.state.balls.find(b=>b.id===id);
          if(ball?.fall)this.pocketEffects.push({...ball,q:[...ball.q],fall:ball.fall});
        }
        this.accumulator-=fixed;
        if(!(this.state.variant==='super'?PoolSuper.moving(this.state):P.moving(this.state.balls))){
          for(const b of this.state.balls)b.vx=b.vy=b.wx=b.wy=0;
          const remaining=this.accumulator;
          this.accumulator=0;
          this.finish(now-remaining*1000);
          // Apply elapsed time to the following turn as well.
          if(remaining>0)this.update(remaining,now);
          return;
        }
      }
    }
    undo(){
      if(['striking','moving'].includes(this.phase)||!this.history.length)return;
      const saved=this.history.pop();this.state=saved.state;this.phase=saved.phase;this.pocketEffects=[];this.impact={x:0,y:0};
      this.message=this.phase==='placing'?'place':'turn';this.deadline=Date.now()+60000;this.power=0;this.aimOffset=randomAimOffset();this.aim();
    }
  }
  root.PoolMatch=Match;
})(globalThis);
