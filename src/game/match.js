(function(root){
  const P=PoolPhysics,R=PoolRules;
  const clone=value=>structuredClone(value);
  // A subtle ±0.15 degree variation, held constant while placing the cue ball.
  const initialAimVariation=0.15*Math.PI/180;
  function randomAimOffset(){
    return (Math.random()*2-1)*initialAimVariation;
  }
  class Match {
    constructor(rule,mode,name,variant='normal',andreev=true,samePairReturn=false){
      this.state={rule,mode,name,variant,andreev,samePairReturn,balls:R.rack(rule),holes:[],turn:0,groups:[null,null],break:true,winner:null,ballInHand:true};
      if(variant==='super'){
        this.state.randomState=(Math.random()*0x100000000)>>>0 || 0x9e3779b9;
        for(const b of this.state.balls)if(b.id)b.kind='electron';
        // Rack geometry stays fixed; randomizing processing order prevents an
        // upper-neighbor tie from always winning the first break collision.
        for(let i=this.state.balls.length-1;i>2;i--){
          const j=2+Math.floor(Math.random()*(i-1));
          [this.state.balls[i],this.state.balls[j]]=[this.state.balls[j],this.state.balls[i]];
        }
      }
      this.initialState=clone(this.state);
      this.soundEvents={cue:0,impact:0,cooper:0,pocket:0,rail:0,breakWall:0,breakCue:0};
      this.history=[];this.pocketEffects=[];this.phase='placing';this.angle=0;this.power=0;this.impact={x:0,y:0};this.message='place';this.deadline=Date.now()+60000;
      this.aimOffset=randomAimOffset();this.aim();this.accumulator=0;this.shotSeconds=60;
    }
    aim(){
      const s=this.state,c=s.balls[0],ids=R.legal(s);
      const targets=s.balls.filter(b=>b.kind!=='hole');
      const candidates=targets.filter(b=>!b.sunk&&(b.ids||[b.id]).some(id=>ids.includes(id)))
        .map(ball=>({ball,distance:Math.hypot(ball.x-c.x,ball.y-c.y)})).sort((a,b)=>a.distance-b.distance);
      const visible=candidates.find(({ball})=>P.trace(targets,Math.atan2(ball.y-c.y,ball.x-c.x)).hit===ball);
      const target=(visible||candidates[0])?.ball;
      this.angle=target?Math.atan2(target.y-c.y,target.x-c.x)+this.aimOffset:0;
    }
    remaining(now=Date.now()){return this.replay?this.replay.livePhase==='ended'?this.shotSeconds:Math.max(0,Math.ceil((this.replay.frozenRemaining??(this.deadline-now))/1000)):['break-alert','striking','moving','online-wait','ended'].includes(this.phase)?this.shotSeconds:Math.max(0,Math.ceil((this.deadline-now)/1000));}
    canReplay(){return !!this.history.length&&!['break-alert','striking','moving','online-wait'].includes(this.phase);}
    isCPU(){return this.state.mode==='cpu'&&this.state.turn===1&&this.state.winner===null;}
    canUndo(){
      if(this.state.mode==='online')return false;
      return this.state.mode==='cpu'
        ?this.history.some(shot=>shot.state.turn===0)
        :this.history.length>0;
    }
    startReplay(now=Date.now()){
      if(!this.canReplay()||this.replay)return false;
      const shot=this.history[this.history.length-1];
      this.replay={liveState:this.state,livePhase:this.phase,liveAngle:this.angle,
        frozenRemaining:this.state.mode==='online'?null:Math.max(0,this.deadline-now),
        liveImpact:this.impact,liveMessage:this.message,liveEffects:this.pocketEffects,
        stage:'drawing',paused:false,drawDuration:.65,drawTime:.65,holdTime:.85,accumulator:0};
      this.state=clone(shot.state);this.angle=shot.angle;
      this.pendingPower=shot.power;this.pendingImpactY=shot.impactY;
      this.impact={x:0,y:0};this.pocketEffects=[];
      this.strikeTime=.12;this.phase='replay-drawing';this.message='moving';return true;
    }
    toggleReplay(){
      if(!this.replay)return this.startReplay();
      this.replay.paused=!this.replay.paused;
      this.phase=this.replay.paused?'replay-paused':'replay-'+this.replay.stage;
      return true;
    }
    stopReplay(now=Date.now()){
      if(!this.replay)return;
      const replay=this.replay;
      if(replay.frozenRemaining!==null&&replay.liveState.mode!=='practice'&&replay.livePhase!=='ended')this.deadline=now+replay.frozenRemaining;
      this.state=replay.liveState;this.phase=replay.livePhase;this.angle=replay.liveAngle;
      this.impact=replay.liveImpact;this.message=replay.liveMessage;
      this.pocketEffects=replay.liveEffects;this.replay=null;
      if(this.phase!=='ended')this.update(0,now);
    }
    advanceReplay(dt,now){
      if(this.replay.livePhase!=='ended'&&this.state.mode==='online'&&now>=this.deadline){this.stopReplay(now);return;}
      if(this.replay.paused)return;
      if(this.replay.stage==='drawing'){
        const consumed=Math.min(dt,this.replay.drawTime);
        this.replay.drawTime-=consumed;dt-=consumed;
        if(this.replay.drawTime>0)return;
        this.replay.stage='ready';this.phase='replay-ready';
      }
      if(this.replay.stage==='ready'){
        const consumed=Math.min(dt,this.replay.holdTime);
        this.replay.holdTime-=consumed;dt-=consumed;
        if(this.replay.holdTime>0)return;
        this.replay.stage='striking';this.phase='replay-striking';
      }
      if(this.replay.stage==='striking'){
        const consumed=Math.min(dt,this.strikeTime);
        this.strikeTime-=consumed;dt-=consumed;
        if(this.strikeTime>0)return;
        this.launch();this.replay.stage='moving';this.phase='replay-moving';
      }
      this.replay.accumulator+=dt;
      const fixed=1/480;
      while(this.replay.accumulator>=fixed){
        const priorPots=this.events.pots.length,priorFalls=this.events.falls.length;
        if(this.state.variant==='super')PoolSuper.step(this.state,fixed,this.events);
        else P.step(this.state.balls,fixed,this.events);
        if(this.state.variant==='super')this.pocketEffects.push(...this.events.falls.slice(priorFalls));
        else for(const id of this.events.pots.slice(priorPots)){
          const ball=this.state.balls.find(b=>b.id===id);
          if(ball?.fall)this.pocketEffects.push({...ball,q:[...ball.q],fall:ball.fall});
        }
        this.replay.accumulator-=fixed;
        if(!(this.state.variant==='super'?PoolSuper.moving(this.state):P.moving(this.state.balls))){
          this.stopReplay(now);return;
        }
      }
    }
    canPlace(){
      return !this.replay&&!['break-alert','striking','moving','online-wait','ended'].includes(this.phase)
        && (this.state.ballInHand || this.state.mode==='practice');
    }
    place(x,y,retarget=true){
      if(!this.canPlace())return false;
      if(!(this.state.variant==='super'?PoolSuper.valid(this.state,x,y):P.valid(this.state.balls,x,y)))return false;
      if(this.state.break&&this.state.mode!=='practice'&&x>P.grid.headX+5)return false;
      Object.assign(this.state.balls[0],{x,y,sunk:false});if(retarget)this.aim();return true;
    }
    shoot(power,now=Date.now()){
      if(this.replay||['break-alert','striking','moving','online-wait','ended'].includes(this.phase))return;
      if(this.state.break&&this.state.breakTimeLimit!==undefined)power=1;
      this.shotSeconds=this.remaining(now);
      const before=clone(this.state);
      this.history.push({state:before,phase:this.phase,angle:this.angle,power,impactY:this.impact.y});this.before=before;
      this.state.ballInHand=false;
      this.pendingImpactY=this.impact.y;this.impact={x:0,y:0};
      this.pendingPower=power;this.strikeTime=.12;this.phase='striking';
    }
    launch(){
      this.cpuPlan=null;this.cpuPower=0;
      const power=this.pendingPower;
      this.events={first:null,rail:false,breakRails:new Set(),pots:[],falls:[]};
      this.events.sound=this.soundEvents;
      this.soundEvents.cue=Math.max(.01,power);
      const b=this.state.balls[0],speed=80+Math.max(0,Math.min(1,power))*1520;
      b.vx=Math.cos(this.angle)*speed;b.vy=Math.sin(this.angle)*speed;
      const spin=-this.pendingImpactY*1.5*speed/P.T.radius;
      b.wx=-Math.sin(this.angle)*spin;b.wy=Math.cos(this.angle)*spin;
      this.phase='moving';this.power=0;this.message='moving';this.accumulator=0;
    }
    respot(id){
      let b=this.state.balls.find(b=>b.id===id&&b.sunk&&!b.ids&&b.kind!=='hole');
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
      this.foulEvent={sequence:(this.foulEvent?.sequence??0)+1,turn:this.before.turn,foul:result.foul,
        nextTurn:this.before.break&&result.foul==='breakFoul'?this.before.turn:result.turn,winner:result.winner};
      if(this.before.break&&result.foul==='breakFoul'){
        this.phase='break-alert';this.message='moving';
        this.breakAlertUntil=now+1200;
        return;
      }
      Object.assign(s,{turn:result.turn,groups:result.groups,winner:result.winner,break:false,ballInHand:Boolean(result.foul)});
      delete s.breakFirstHitUid;
      s.balls[0].magneticCue=s.variant==='super'&&s.winner===null&&
        (s.balls[0].magneticCue||(s.mode!=='practice'&&Boolean(result.foul)));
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
    restartBreak(now){
        const limit=Math.floor((this.before.breakTimeLimit??60)/2);
        this.state=clone(this.initialState);
        Object.assign(this.state,{turn:this.before.turn,breakTimeLimit:limit});
        this.cpuPlan=null;this.cpuPower=0;this.cpuElapsed=0;this.pocketEffects=[];
        this.phase='placing';this.message='breakRetry';this.impact={x:0,y:0};this.power=0;
        this.shotSeconds=limit;this.deadline=now+limit*1000;
        this.aimOffset=randomAimOffset();this.aim();
        if(limit===0)this.shoot(1,now);
    }
    update(dt,now=Date.now()){
      if(!Number.isFinite(dt)||dt<0)return;
      if(this.replay){this.advanceReplay(dt,now);return;}
      if(this.onlinePassive&&this.phase==='break-alert')return;
      if(this.phase==='break-alert'){
        if(now<this.breakAlertUntil)return;
        const resumeAt=this.breakAlertUntil;
        this.restartBreak(resumeAt);
        dt=Math.max(0,(now-resumeAt)/1000);
      }
      if(this.isCPU()&&!['break-alert','striking','moving','online-wait','ended'].includes(this.phase)&&now<this.deadline){
        if(!this.cpuPlan){
          this.cpuPlan=PoolCPU.plan(this.state);this.cpuElapsed=0;
          if(this.cpuPlan.position)this.place(this.cpuPlan.position.x,this.cpuPlan.position.y);
          this.angle=this.cpuPlan.angle;this.impact={x:0,y:this.cpuPlan.impactY};
        }
        this.cpuElapsed+=dt;
        this.cpuPower=this.cpuPlan.power*Math.min(1,this.cpuElapsed/.65);
        if(this.cpuElapsed<1.5)return;
        const plan=this.cpuPlan;this.cpuPlan=null;this.cpuPower=0;
        this.shoot(plan.power,now);dt=Math.max(0,this.cpuElapsed-1.5);
      }
      if(this.onlinePassive&&!['striking','moving'].includes(this.phase))return;
      if(!['break-alert','striking','moving','online-wait','ended'].includes(this.phase)){
        if(this.state.mode==='practice'||now<this.deadline)return;
        const overdue=(now-this.deadline)/1000;
        if(this.phase==='placing')this.aim();
        this.shoot(this.state.break?1:Math.random(),this.deadline);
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
          if(this.onlinePassive){this.phase='online-wait';return;}
          this.finish(now-remaining*1000);
          // Apply elapsed time to the following turn as well.
          if(remaining>0)this.update(remaining,now);
          return;
        }
      }
    }
    undo(){
      if(!this.canUndo())return false;
      if(this.replay){
        const replay=this.replay;
        this.state=replay.liveState;this.phase=replay.livePhase;this.replay=null;
      }
      const index=this.state.mode==='cpu'
        ?this.history.findLastIndex(shot=>shot.state.turn===0)
        :this.history.length-1;
      const [saved]=this.history.splice(index);
      this.state=saved.state;this.phase=saved.phase;
      this.before=null;this.events=null;this.accumulator=0;this.strikeTime=0;
      this.cpuPlan=null;this.cpuPower=0;this.cpuElapsed=0;
      this.pocketEffects=[];this.impact={x:0,y:0};
      this.message=this.phase==='placing'?'place':'turn';this.deadline=Date.now()+60000;
      this.shotSeconds=60;this.power=0;this.pendingPower=0;
      this.aimOffset=randomAimOffset();this.aim();return true;
    }
  }
  root.PoolMatch=Match;
})(globalThis);

