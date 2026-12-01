/* Firebase transport is loaded only when ONLINE is selected. */
(function(root){
  const fields=['state','initialState','phase','angle','impact','message','deadline','shotSeconds','aimOffset','breaker','before','pendingPower','pendingImpactY','strikeTime','breakAlertUntil','foulEvent','networkExit','networkShot','onlineStartAt'];
  const pack=m=>JSON.stringify(Object.fromEntries(fields.filter(k=>m[k]!==undefined).map(k=>[k,m[k]])));
  function unpack(m,json){Object.assign(m,JSON.parse(json));m.accumulator=0;m.pocketEffects=[];}
  const cleanName=s=>String(s||'Player').replace(/[^a-z0-9]/gi,'').slice(0,10)||'Player';
  class Online {
    static async lobbyPath(phrase,rule){
      const normalized=phrase.normalize('NFKC').trim();
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('SCB-v3:super:'+rule+':'+(normalized||'random')));
      return 'lobbies/'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
    }
    constructor(callbacks){this.cb=callbacks;this.stops=[];this.closed=false;this.seq=0;this.version=0;this.round=0;this.scores=[0,0];this.ready=[false,false];this.lastSeen=Date.now();this.pending=false;this.idle=[0,0];this.activity=[0,0];}
    async connect(phrase,settings){
      this.waitTimer=setTimeout(()=>{if(!this.started){this.cb.error(Error('wait-timeout'));this.leave();}},30000);
      const normalized=phrase.normalize('NFKC').trim();
      if(!/^[0-9]{0,4}$/.test(normalized))throw Error('phrase');
      const sdk='https://www.gstatic.com/firebasejs/12.0.0/';
      const [app,a,d]=await Promise.all([import(sdk+'firebase-app.js'),import(sdk+'firebase-auth.js'),import(sdk+'firebase-database.js')]);
      if(this.closed)return;
      this.d=d;this.auth=a.getAuth(app.getApps()[0]||app.initializeApp(root.PoolFirebaseConfig));
      await a.setPersistence(this.auth,a.inMemoryPersistence);
      const user=(await a.signInAnonymously(this.auth)).user;this.uid=user.uid;this.a=a;
      this.db=d.getDatabase();this.settings={...settings,variant:'super'};this.playerName=cleanName(settings.name);
      this.lobby=await Online.lobbyPath(normalized,settings.rule);
      this.stops.push(d.onValue(d.ref(this.db,'.info/serverTimeOffset'),s=>{this.offset=s.val()||0;}));
      if(this.closed){await a.deleteUser(user);return;}
      await this.findRoom();
    }
    now(){return Date.now()+(this.offset||0);}
    ref(path){return this.d.ref(this.db,path);}
    async findRoom(){
      const d=this.d;
      for(let attempt=0;attempt<12&&!this.closed;attempt++){
        const slot=(await d.get(this.ref(this.lobby))).val();
        if(slot&&slot.expires>this.now()&&slot.owner!==this.uid){
          const path='rooms/'+slot.room;
          try{
            const known=(await d.get(this.ref(path+'/meta'))).val();
            const joined=await d.runTransaction(this.ref(path+'/meta'),meta=>{
              meta=meta||known;
              if(!meta||meta.guest||meta.expires<this.now()||meta.rule!==this.settings.rule||meta.variant!==this.settings.variant)return;
              return {...meta,guest:this.uid,guestName:this.playerName};
            },{applyLocally:false});
            if(joined.committed){this.room=path;this.seat=1;this.meta=joined.snapshot.val();return this.watch();}
          }catch(e){if(!/permission/i.test(String(e.code)+' '+e.message))throw e;}
        }
        const room=crypto.randomUUID().replaceAll('-',''),path='rooms/'+room;
        const meta={host:this.uid,guest:'',hostName:this.playerName,guestName:'',rule:this.settings.rule,variant:this.settings.variant,expires:this.now()+30000};
        await d.set(this.ref(path+'/meta'),meta);
        const claimed=await d.runTransaction(this.ref(this.lobby),current=>{
          if(current&&current.expires>this.now())return;
          return {owner:this.uid,room,expires:this.now()+20000};
        },{applyLocally:false}).catch(e=>{if(/permission/i.test(String(e.code)+' '+e.message))return {committed:false};throw e;});
        if(claimed.committed){this.room=path;this.seat=0;this.meta=meta;return this.watch();}
        await d.remove(this.ref(path));
        await new Promise(r=>setTimeout(r,250+Math.random()*300));
      }
      if(!this.closed)throw Error('busy');
    }
    async releaseLobby(){
      const known=(await this.d.get(this.ref(this.lobby))).val();
      return this.d.runTransaction(this.ref(this.lobby),value=>{const v=value||known;return v?.owner===this.uid?null:undefined;},{applyLocally:false});
    }
    watch(){
      if(this.closed){this.leave();return;}
      const d=this.d,fail=e=>{if(!this.closed&&!this.peerLeft&&!this.retired)this.cb.error(e);};
      this.cb.status('waiting');
      this.stops.push(d.onValue(this.ref(this.room+'/meta'),snap=>{
        this.meta=snap.val();if(!this.meta)return;
        if(this.meta.guest&&!this.started){clearTimeout(this.waitTimer);this.started=true;this.lastSeen=this.now();this.announceOpponent();if(this.seat===0){this.releaseLobby().catch(fail);this.newSet(crypto.getRandomValues(new Uint32Array(1))[0]%2,true);}}
      },fail));
      this.stops.push(d.onValue(this.ref(this.room+'/frame'),snap=>{if(this.seat===1&&snap.exists()){try{this.receive(snap.val());}catch(e){fail(e);}}},fail));
      this.stops.push(d.onValue(this.ref(this.room+'/requests'),snap=>{if(this.seat===0)this.requests(snap.val()||{});},fail));
      this.stops.push(d.onValue(this.ref(this.room+'/stamps'),snap=>this.receiveStamps(snap.val()||{}),fail));
      this.stops.push(d.onValue(this.ref(this.room+'/presence'),snap=>{
        const other=this.meta&&(this.seat===0?this.meta.guest:this.meta.host),p=snap.val()?.[other];
        const peer=1-this.seat;
        if(p?.activity>this.activity[peer]){this.activity[peer]=p.activity;this.idle[peer]=0;}
        if(p?.readyRound===this.round)this.ready[peer]=true;
        if(p&&p.time)this.lastSeen=Math.max(this.lastSeen,p.time);
        if(p?.left)this.peerExit();
      },fail));
      this.stops.push(d.onValue(this.ref(this.room+'/preview'),snap=>{
        if(!this.live||this.live.state.turn===this.seat||!['aiming','placing'].includes(this.live.phase))return;
        const other=this.seat===0?this.meta.guest:this.meta.host;
        try{const p=JSON.parse(snap.val()?.[other]||'null');
          this.acceptPreview(p);
        }catch(e){/* Ignore incomplete previews. */}
      },fail));
      this.presence=this.ref(this.room+'/presence/'+this.uid);
      d.onDisconnect(this.presence).set({left:true,time:d.serverTimestamp()}).catch(fail);
      const beat=async()=>{
        if(this.closed)return;
        try{await this.writePresence();
          if(this.seat===0&&!this.started){
            await d.update(this.ref(this.room+'/meta'),{expires:this.now()+30000});
            await d.runTransaction(this.ref(this.lobby),v=>v?.owner===this.uid?{...v,expires:this.now()+20000}:undefined,{applyLocally:false});
          }
        }catch(e){fail(e);}
      };beat();this.heartbeat=setInterval(beat,5000);
    }
    announceOpponent(){
      if(this.foundAt!==undefined)return;
      this.foundAt=this.now();this.cb.status('found');
    }
    newSet(breaker,intro=false){
      if(this.live?.state.winner!==null&&this.live)this.scores[this.live.state.winner]++;
      this.live=new PoolMatch(this.meta.rule,'online',this.meta.hostName,this.meta.variant);
      this.live.state.turn=breaker;this.live.breaker=breaker;this.live.deadline=this.now()+60000;this.live.aim();
      if(intro){this.live.onlineStartAt=this.now()+2200;this.live.deadline=this.live.onlineStartAt+60000;}
      this.round++;this.idle=[0,0];this.clockAt=this.now();this.clockTurn=breaker;this.resultAt=null;this.retired=false;this.ready=[false,false];this.lastRequest={};this.replay=null;
      this.install();this.publish();
    }
    install(){
      clearTimeout(this.introTimer);
      if(this.closed||this.peerLeft||this.retired)return;
      const until=this.round===1?Math.max(this.live.onlineStartAt||0,this.foundAt!==undefined?this.foundAt+2000:0):0;
      const delay=until-this.now();
      if(delay>0){this.introTimer=setTimeout(()=>this.install(),delay);return;}
      const m=this.live;
      m.onlinePassive=this.seat!==0;
      m.localSeat=this.seat;
      this.cb.start(m,this.meta,this.seat,this.scores,this.round);
    }
    publish(){
      if(this.closed||this.seat!==0)return;
      const frame={v:++this.version,round:this.round,scores:this.scores,body:pack(this.live),shot:JSON.stringify(this.live.history.at(-1)||null),closed:!!this.peerLeft};
      this.writes=(this.writes||Promise.resolve()).then(()=>this.d.set(this.ref(this.room+'/frame'),frame)).catch(e=>this.cb.error(e));
      this.lastPhase=this.live.phase;
    }
    receive(frame){
      if(frame.v<=this.version||this.retired||this.peerLeft)return;
      this.version=frame.v;this.pending=false;
      const next=JSON.parse(frame.body);if(!next.state||next.state.mode!=='online')return;
      const isNew=this.round!==frame.round;
      if(!this.live||isNew)this.live=new PoolMatch(next.state.rule,'online',next.state.name,next.state.variant);
      this.previewTween=null;
      const predicted=next.phase==='striking'&&this.predictedSeq!==undefined&&next.networkShot?.seat===this.seat&&next.networkShot.seq===this.predictedSeq;
      if(!predicted){Object.assign(this.live,next);this.live.accumulator=0;this.live.pocketEffects=[];}
      this.predictedSeq=undefined;this.live.onlinePassive=true;this.live.localSeat=this.seat;
      const shot=JSON.parse(frame.shot);this.live.history=shot?[shot]:[];
      this.round=frame.round;this.scores=frame.scores;
      if(isNew&&frame.round===1&&next.onlineStartAt)this.announceOpponent();
      if(isNew){this.idle=[0,0];this.clockAt=this.now();this.clockTurn=this.live.state.turn;this.resultAt=null;this.ready=[false,false];this.replay=null;this.install();}
      if(frame.closed){
        const exit=this.live.networkExit;
        if(exit?.seat===this.seat&&exit.reason!=='left'){this.retired=true;this.peerLeft=true;this.replay=null;this.cb.status(exit.reason);this.writePresence().catch(e=>this.cb.error(e));}
        else this.peerExit();
      }
    }
    async writePresence(){
      if(!this.presence||this.closed)return;
      await this.d.set(this.presence,{time:this.d.serverTimestamp(),activity:this.activity[this.seat]||0,readyRound:this.ready[this.seat]?this.round:0,left:!!this.retired});
    }
    receiveStamps(values){
      this.seenStamps??={};
      for(const uid of [this.meta?.host,this.meta?.guest]){
        const stamp=values[uid];
        if(!stamp||!Number.isInteger(stamp.seq)||stamp.seq<=(this.seenStamps[uid]||0))continue;
        this.seenStamps[uid]=stamp.seq;
        if(!/^(laugh|tears|angry|baby|clap|think)$/.test(stamp.kind)||Math.abs(this.now()-stamp.time)>6000)continue;
        this.cb.stamp?.(stamp.kind);
      }
    }
    sendStamp(kind){
      if(this.closed||this.retired||this.peerLeft||!this.live||this.stampWriting||!/^(laugh|tears|angry|baby|clap|think)$/.test(kind))return false;
      const now=this.now();if(now-Math.max(this.lastStampAt||0,this.stampAckAt||0)<750)return false;
      this.lastStampAt=now;this.stampWriting=true;
      const value={seq:(this.stampSeq=(this.stampSeq||0)+1),kind,time:this.d.serverTimestamp()};
      this.d.set(this.ref(this.room+'/stamps/'+this.uid),value).then(()=>{this.stampAckAt=this.now();}).catch(e=>this.cb.error(e)).finally(()=>{this.stampWriting=false;});
      return true;
    }
    peerExit(reason='left'){
      if(this.peerLeft)return;
      clearTimeout(this.introTimer);this.peerLeft=true;this.replay=null;
      if(this.live){this.live.networkExit={seat:1-this.seat,reason};if(this.live.state.winner===null)this.live.state.winner=this.seat;this.live.phase='ended';this.live.message='ended';}
      if(this.seat===0)this.publish();
      if(!this.retired)this.cb.status('left');
    }
    retire(reason){
      if(this.retired)return;
      this.retired=true;this.replay=null;this.live.networkExit={seat:this.seat,reason};
      this.forfeit(this.seat,true);
      this.writePresence().catch(e=>this.cb.error(e));this.cb.status(reason);
    }
    touch(){
      if(!this.live||this.retired||this.peerLeft||this.live.state.turn!==this.seat||this.live.phase==='ended')return;
      this.idle[this.seat]=0;this.activity[this.seat]=this.now();
      this.activityDirty=true;
    }
    previewState(){
      const m=this.live,c=m.state.balls[0];
      return {x:c.x,y:c.y,angle:m.angle,impact:{...m.impact},power:m.previewPower||0};
    }
    visualPreview(now=this.now()){
      const t=this.previewTween;
      if(!t)return this.previewState();
      const u=Math.max(0,Math.min(1,(now-t.start)/300)),ease=u*u*(3-2*u);
      const mix=(a,b)=>a+(b-a)*ease;
      const angleDelta=Math.atan2(Math.sin(t.to.angle-t.from.angle),Math.cos(t.to.angle-t.from.angle));
      return {x:mix(t.from.x,t.to.x),y:mix(t.from.y,t.to.y),angle:t.from.angle+angleDelta*ease,
        impact:{x:mix(t.from.impact.x,t.to.impact.x),y:mix(t.from.impact.y,t.to.impact.y)},power:mix(t.from.power,t.to.power)};
    }
    acceptPreview(p){
      if(!p||p.round!==this.round||this.live.state.turn===this.seat||!['aiming','placing'].includes(this.live.phase)||
        ![p.angle,p.x,p.y,p.impact?.x,p.impact?.y,p.power??0].every(Number.isFinite))return;
      const from=this.visualPreview();
      if(this.live.state.ballInHand)this.live.place(p.x,p.y,false);
      this.live.angle=p.angle;this.live.impact={x:Math.max(-1,Math.min(1,p.impact.x)),y:Math.max(-1,Math.min(1,p.impact.y))};
      this.live.previewPower=Math.max(0,Math.min(1,p.power||0));
      this.previewTween=this.replay?null:{from,to:this.previewState(),start:this.now()};
    }
    drawPreview(draw){
      const m=this.live;
      if(this.replay||!m||m.state.turn===this.seat||!['aiming','placing'].includes(m.phase))return draw();
      const saved=this.previewState(),v=this.visualPreview(),c=m.state.balls[0];
      Object.assign(c,{x:v.x,y:v.y});m.angle=v.angle;m.impact=v.impact;m.previewPower=v.power;
      try{return draw();}finally{Object.assign(c,{x:saved.x,y:saved.y});m.angle=saved.angle;m.impact=saved.impact;m.previewPower=saved.power;}
    }
    preview(){
      if(!this.canControl()||!this.db||this.previewWriting)return;
      const m=this.live,c=m.state.balls[0],value=JSON.stringify({round:this.round,angle:m.angle,impact:m.impact,x:c.x,y:c.y,power:this.localPower||0});
      if(value===this.lastPreview)return;
      this.lastPreview=value;this.previewWriting=true;
      this.d.set(this.ref(this.room+'/preview/'+this.uid),value).catch(e=>{this.lastPreview=null;this.cb.error(e);}).finally(()=>{this.previewWriting=false;});
    }
    canControl(){return this.now()>=(this.live?.onlineStartAt||0)&&!this.closed&&!this.peerLeft&&!this.pending&&!this.replay&&this.live?.state.turn===this.seat&&['aiming','placing'].includes(this.live.phase);}
    shoot(power){
      if(!this.canControl())return;
      const m=this.live,c=m.state.balls[0];
      const command={type:'shot',angle:m.angle,power,impactY:m.impact.y,x:c.x,y:c.y};
      if(this.seat===1){
        this.predictedSeq=this.seq+1;
        m.shoot(power,this.now());
      }
      this.send(command);
    }
    send(command){
      if(this.closed)return;
      if(command.type==='next'){this.ready[this.seat]=true;this.writePresence().catch(e=>this.cb.error(e));}
      const cmd={...command,seq:++this.seq,round:this.round};
      if(this.seat===0)this.command(0,cmd);
      else {this.pending=true;this.d.set(this.ref(this.room+'/requests/'+this.uid),JSON.stringify(cmd)).catch(e=>{this.pending=false;this.cb.error(e);});}
    }
    requests(values){if(!this.meta?.guest)return;const raw=values[this.meta.guest];if(raw){try{this.command(1,JSON.parse(raw));}catch(e){this.cb.error(e);}}}
    command(seat,c){
      if(!this.live||c.round!==this.round||!Number.isInteger(c.seq)||c.seq<=(this.lastRequest?.[seat]||0))return;
      (this.lastRequest??={})[seat]=c.seq;
      if(c.type==='surrender'){this.forfeit(seat);return;}
      if(c.type==='leave'){this.forfeit(seat,true);return;}
      if(c.type==='next'&&this.live.phase==='ended'){
        this.ready[seat]=true;if(this.ready.every(Boolean)&&!this.peerLeft)this.newSet(1-this.live.breaker);return;
      }
      if(c.type!=='shot'||this.live.state.turn!==seat||!['aiming','placing'].includes(this.live.phase))return;
      if(![c.angle,c.power,c.impactY,c.x,c.y].every(Number.isFinite)||c.power<0||c.power>1||Math.abs(c.impactY)>1)return;
      const m=this.live,ball=m.state.balls[0];
      if(m.state.ballInHand){if(!m.place(c.x,c.y,false))return;}
      else if(Math.hypot(ball.x-c.x,ball.y-c.y)>.01)return;
      m.networkShot={seat,seq:c.seq};m.angle=c.angle;m.impact={x:0,y:c.impactY};m.shoot(c.power,this.now());this.publish();
    }
    forfeit(seat,leaving=false){
      if(!this.live)return;
      if(this.live.state.winner===null){this.live.state.winner=1-seat;this.live.phase='ended';this.live.message='ended';}
      if(leaving)this.peerLeft=true;this.publish();
    }
    toggleReplay(){
      if(this.replay){this.replay=null;this.previewTween=null;return;}
      if(!this.live?.canReplay()||this.live.phase==='online-wait')return;
      const m=new PoolMatch(this.live.state.rule,'online',this.live.state.name,this.live.state.variant);
      unpack(m,pack(this.live));m.history=structuredClone(this.live.history);m.startReplay(this.now());this.replay=m;this.previewTween=null;
    }
    tick(dt){
      if(!this.live||this.closed)return;
      const introUntil=this.round===1?Math.max(this.live.onlineStartAt||0,this.foundAt!==undefined?this.foundAt+2000:0):0;
      if(this.now()<introUntil){this.clockAt=this.now();return;}
      const before=this.live.phase;if(!this.peerLeft&&!this.retired)this.live.update(dt,this.now());
      if(!['aiming','placing'].includes(this.live.phase)||this.live.state.turn===this.seat){this.previewTween=null;this.live.previewPower=0;}
      if(this.seat===0&&this.live.phase!==before&&this.live.phase!=='moving')this.publish();
      const now=this.now(),delta=Math.max(0,now-(this.clockAt??now));this.clockAt=now;
      if(!this.peerLeft&&!this.retired){
        if(this.live.phase==='ended'){
          this.resultAt??=now;
          if(now-this.resultAt>=30000){
            if(!this.ready[this.seat])this.retire('result-timeout');
            else if(!this.ready[1-this.seat])this.peerExit('result-timeout');
          }
        }else{
          const turn=this.clockTurn??this.live.state.turn;this.idle[turn]+=delta;
          if(this.idle[turn]>=90000){if(turn===this.seat)this.retire('idle-timeout');else this.peerExit('idle-timeout');}
        }
      }
      this.clockTurn=this.live.state.turn;
      if(now-(this.lastControlWrite||0)>=300){
        this.lastControlWrite=now;this.preview();
        if(this.activityDirty&&now-(this.lastActivityWrite||0)>=1000){this.lastActivityWrite=now;this.activityDirty=false;this.writePresence().catch(e=>this.cb.error(e));}
      }
      if(this.replay){this.replay.deadline=this.live.deadline;this.replay.advanceReplay(dt,this.now());if(!this.replay.replay){this.replay=null;this.previewTween=null;}}
    }
    async leave(){
      if(this.closed)return;this.closed=true;clearTimeout(this.introTimer);clearTimeout(this.waitTimer);clearInterval(this.heartbeat);
      for(const stop of this.stops)stop();this.stops=[];
      try{
        if(this.room){
          if(this.seat===0&&this.live){this.closed=false;this.forfeit(0,true);await this.writes;this.closed=true;}
          await this.d.set(this.ref(this.room+'/presence/'+this.uid),{left:true,time:this.d.serverTimestamp()});
          if(this.started){
            const presence=(await this.d.get(this.ref(this.room+'/presence'))).val()||{};
            if(presence[this.meta.host]?.left&&presence[this.meta.guest]?.left)await this.d.remove(this.ref(this.room));
          }
          if(!this.started&&this.seat===0){await this.d.remove(this.ref(this.room));await this.releaseLobby();}
        }
      }catch(e){/* Disconnection timeout handles an unreachable service. */}
      // Delete the anonymous account on graceful exit; credentials live only in memory.
      if(this.auth&&this.a&&this.auth.currentUser){try{await this.a.deleteUser(this.auth.currentUser);}catch(e){await this.a.signOut(this.auth);}}
    }
  }
  root.PoolOnline=Online;root.PoolOnlineCodec={pack,unpack};
})(globalThis);


