/* Stream pre-rendered music separately from SFX and the deterministic simulation. */
(function(root){
  class PoolMusic {
    constructor(){
      this.enabled=true;this.track='after-hours';this.started=false;
      this.players=new Map();this.current=null;this.fade=null;this.volume=.38;
    }
    player(track){
      if(!this.players.has(track)){
        const player=new root.Audio('assets/audio/bgm/'+track+'.mp3');
        player.loop=true;player.preload='metadata';player.volume=0;
        player.setAttribute?.('playsinline','');
        this.players.set(track,player);
      }
      return this.players.get(track);
    }
    setScene(mode){
      const track=mode&&mode!=='practice'?'velvet-break':'after-hours';
      if(this.track===track)return;
      this.track=track;this.update();
    }
    setEnabled(enabled){
      enabled=Boolean(enabled);if(this.enabled===enabled)return;
      this.enabled=enabled;this.update();
    }
    unlock(){this.started=true;this.update();}
    clearFade(){if(this.fade!==null){clearInterval(this.fade);this.fade=null;}}
    pause(){
      this.clearFade();this.current=null;
      for(const player of this.players.values()){player.pause();player.volume=0;}
    }
    recover(){this.update();}
    update(){
      if(!this.started)return;
      if(!this.enabled||document.hidden){this.pause();return;}
      const target=this.player(this.track);
      if(this.current===this.track&&!target.paused)return;
      this.clearFade();this.current=this.track;
      // A rejected autoplay attempt is retried by the next real user gesture.
      try{const playing=target.play();playing?.catch(()=>{});}catch(e){return;}
      const from=new Map([...this.players].map(([track,player])=>[track,player.volume]));
      const began=performance.now();
      this.fade=setInterval(()=>{
        const progress=Math.min(1,(performance.now()-began)/450);
        const smooth=progress*progress*(3-2*progress);
        for(const [track,player] of this.players){
          const end=track===this.track?this.volume:0;
          player.volume=Math.max(0,Math.min(1,from.get(track)+(end-from.get(track))*smooth));
          if(progress===1&&track!==this.track)player.pause();
        }
        if(progress===1)this.clearFade();
      },30);
    }
  }
  root.PoolMusic=PoolMusic;
})(globalThis);
