/* Firebase transport is loaded only when ONLINE is selected. */
(function(root){
  const fields=['state','initialState','phase','angle','impact','message','deadline','shotSeconds','aimOffset','breaker','before','pendingPower','pendingImpactY','strikeTime','breakAlertUntil'];
  const pack=m=>JSON.stringify(Object.fromEntries(fields.filter(k=>m[k]!==undefined).map(k=>[k,m[k]])));
  function unpack(m,json){Object.assign(m,JSON.parse(json));m.accumulator=0;m.pocketEffects=[];}
  const cleanName=s=>String(s||'Player').replace(/[^a-z0-9]/gi,'').slice(0,10)||'Player';
  class Online {
    constructor(callbacks){this.cb=callbacks;this.stops=[];this.closed=false;this.seq=0;this.version=0;this.round=0;this.scores=[0,0];this.ready=[false,false];this.lastSeen=Date.now();this.pending=false;}
    async connect(phrase,settings){
      const normalized=phrase.normalize('NFKC').trim();
      if(normalized.length<4||normalized.length>64)throw Error('phrase');
      const sdk='https://www.gstatic.com/firebasejs/12.0.0/';
      const [app,a,d]=await Promise.all([import(sdk+'firebase-app.js'),import(sdk+'firebase-auth.js'),import(sdk+'firebase-database.js')]);
      if(this.closed)return;
      this.d=d;this.auth=a.getAuth(app.getApps()[0]||app.initializeApp(root.PoolFirebaseConfig));
      await a.setPersistence(this.auth,a.inMemoryPersistence);
      const user=(await a.signInAnonymously(this.auth)).user;this.uid=user.uid;this.a=a;
      this.db=d.getDatabase();this.settings=settings;this.playerName=cleanName(settings.name);
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('SCB-v1:'+normalized));
      this.lobby='lobbies/'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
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
              if(!meta||meta.guest||meta.expires<this.now())return;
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
      const d=this.d,fail=e=>this.cb.error(e);
      this.cb.status('waiting');
      this.stops.push(d.onValue(this.ref(this.room+'/meta'),snap=>{
        this.meta=snap.val();if(!this.meta)return;
        if(this.meta.guest&&!this.started){this.started=true;this.lastSeen=this.now();if(this.seat===0){this.releaseLobby().catch(fail);this.newSet(crypto.getRandomValues(new Uint32Array(1))[0]%2);}}
      },fail));
      this.stops.push(d.onValue(this.ref(this.room+'/frame'),snap=>{if(this.seat===1&&snap.exists()){try{this.receive(snap.val());}catch(e){fail(e);}}},fail));
      this.stops.push(d.onValue(this.ref(this.room+'/requests'),snap=>{if(this.seat===0)this.requests(snap.val()||{});},fail));
      this.stops.push(d.onValue(this.ref(this.room+'/presence'),snap=>{
        const other=this.meta&&(this.seat===0?this.meta.guest:this.meta.host),p=snap.val()?.[other];
        if(p&&p.time)this.lastSeen=Math.max(this.lastSeen,p.time);
        if(p?.left){this.peerLeft=true;if(this.seat===0)this.forfeit(1,true);this.cb.status('left');}
      },fail));
      this.presence=this.ref(this.room+'/presence/'+this.uid);
      d.onDisconnect(this.presence).remove().catch(fail);
      const beat=async()=>{
        if(this.closed)return;
        try{await d.set(this.presence,{time:d.serverTimestamp()});
          if(this.seat===0&&!this.started){
            await d.update(this.ref(this.room+'/meta'),{expires:this.now()+30000});
            await d.runTransaction(this.ref(this.lobby),v=>v?.owner===this.uid?{...v,expires:this.now()+20000}:undefined,{applyLocally:false});
          }
        }catch(e){fail(e);}
      };beat();this.heartbeat=setInterval(beat,5000);
    }
    newSet(breaker){
      if(this.live?.state.winner!==null&&this.live)this.scores[this.live.state.winner]++;
      this.live=new PoolMatch(this.meta.rule,'online',this.meta.hostName,this.meta.variant);
      this.live.state.turn=breaker;this.live.breaker=breaker;this.live.deadline=this.now()+60000;this.live.aim();
      this.round++;this.ready=[false,false];this.lastRequest={};this.replay=null;
      this.install();this.publish();
    }
    install(){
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
      if(frame.v<=this.version)return;
      this.version=frame.v;this.pending=false;
      const next=JSON.parse(frame.body);if(!next.state||next.state.mode!=='online')return;
      const isNew=this.round!==frame.round;
      if(!this.live||isNew)this.live=new PoolMatch(next.state.rule,'online',next.state.name,next.state.variant);
      unpack(this.live,frame.body);this.live.onlinePassive=true;this.live.localSeat=this.seat;
      const shot=JSON.parse(frame.shot);this.live.history=shot?[shot]:[];
      this.round=frame.round;this.scores=frame.scores;
      if(isNew){this.replay=null;this.install();}
      if(frame.closed){this.peerLeft=true;this.cb.status('left');}
    }
    canControl(){return !this.closed&&!this.peerLeft&&!this.pending&&!this.replay&&this.live?.state.turn===this.seat&&['aiming','placing'].includes(this.live.phase);}
    shoot(power){
      if(!this.canControl())return;
      const m=this.live,c=m.state.balls[0];
      this.send({type:'shot',angle:m.angle,power,impactY:m.impact.y,x:c.x,y:c.y});
    }
    send(command){
      if(this.closed)return;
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
      if(m.state.ballInHand){if(!m.place(c.x,c.y))return;}
      else if(Math.hypot(ball.x-c.x,ball.y-c.y)>.01)return;
      m.angle=c.angle;m.impact={x:0,y:c.impactY};m.shoot(c.power,this.now());this.publish();
    }
    forfeit(seat,leaving=false){
      if(!this.live)return;
      if(this.live.state.winner===null){this.live.state.winner=1-seat;this.live.phase='ended';this.live.message='ended';}
      if(leaving)this.peerLeft=true;this.publish();
    }
    toggleReplay(){
      if(this.replay){this.replay.toggleReplay();return;}
      if(!this.live?.canReplay()||this.live.phase==='online-wait')return;
      const m=new PoolMatch(this.live.state.rule,'online',this.live.state.name,this.live.state.variant);
      unpack(m,pack(this.live));m.history=structuredClone(this.live.history);m.startReplay(this.now());this.replay=m;
    }
    tick(dt){
      if(!this.live||this.closed)return;
      const before=this.live.phase;this.live.update(dt,this.now());
      if(this.seat===0&&this.live.phase!==before&&this.live.phase!=='moving')this.publish();
      if(this.started&&!this.peerLeft&&this.now()-this.lastSeen>30000){this.peerLeft=true;if(this.seat===0)this.forfeit(1,true);else {if(this.live.state.winner===null)this.live.state.winner=1;this.live.phase='ended';}this.cb.status('disconnected');}
      if(this.replay){this.replay.deadline=this.live.deadline;this.replay.advanceReplay(dt,this.now());if(!this.replay.replay)this.replay=null;}
    }
    async leave(){
      if(this.closed)return;this.closed=true;clearInterval(this.heartbeat);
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


