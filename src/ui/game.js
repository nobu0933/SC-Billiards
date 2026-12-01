(function(){
  'use strict';
  const $=id=>document.getElementById(id),P=PoolPhysics,R=PoolRules;
  const setText=(el,value)=>{const text=String(value);if(el.textContent!==text)el.textContent=text;};
  let pendingTableMove=null,expanded=false,largeImpact=null;
  let viewport=PoolViewLayout.fit(innerWidth,innerHeight,false);
  const pressedPointers=new Set();
  const ctx=$('table').getContext('2d'),pc=$('power-art').getContext('2d');
  let lang='en',rule=8,variant='super',reflectionGuide=true,match=null,sound=true,music=true,drag=null,power=0,scale=1,rotated=false,offsetX=0,offsetY=0;
  let online=null,modalAction='home',onlineStatus='',lobbyMode='random',lobbySearching=false;
  const inputBlocked=()=>!!online&&!online.canControl();
  const andreev=true,samePairReturn=false; // Fixed rules: POCKET / SPLIT.
  const images={},textures={},cache={};
  const stampFiles={laugh:'face-laugh-solid-full',tears:'face-grin-squint-tears-solid-full',angry:'face-angry-solid-full',baby:'baby-solid-full',clap:'hands-clapping-solid-full',think:'face-thinking-solid-full'};
  const audio=new PoolAudio();
  const backgroundMusic=new PoolMusic();
  const trails=new PoolTrails();
  for(const event of ['pointerdown','pointerup','touchend','keydown'])document.addEventListener(event,()=>{audio.unlock(true);backgroundMusic.unlock();},{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){audio.pause();backgroundMusic.pause();}else{audio.recover();backgroundMusic.recover();}});
  for(const event of ['focus','pageshow'])window.addEventListener(event,()=>{audio.recover();backgroundMusic.recover();});
  const clickSounds=new WeakSet();
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('button');
    if(!button||button.disabled||button.matches('#power,#power-left'))return;
    clickSounds.add(e);
  },true);
  // Bubble phase runs after button handlers, including the sound on/off toggle.
  document.addEventListener('click',e=>{if(clickSounds.has(e))audio.click();});
  let hoverPoint=null,hoveredNumber=null,rightImpactDrag=null,touchInspection=null,trayPointer=null,boardPointer=null;
  function clearInspection(){touchInspection=null;trayPointer=null;boardPointer=null;hoveredNumber=null;hoverPoint=null;}
  let renderDensity=1;
  let ballRenderer=null;
  let rendererError='';
  let setScores=[0,0],awardedWinner=null,resultStarted=0,pointPlayed=false;
  const front=$('front-layer').getContext('2d');
  const colors=['#ffffff','#e5df53','#8e91ed','#b97d85','#9f89bd','#dca478','#d8dc54','#b3a994','#14241b'];
  const text={
    en:{breakRetry:'Break foul — break again at maximum power',place:'Drag the cue ball, then aim and shoot',turn:'Aim and shoot',moving:'',replay:'REPLAY',scratch:'Scratch — place the cue ball',wrong:'Wrong first ball — place the cue ball',breakFoul:'Break foul — place the cue ball',railFoul:'No rail after contact — place the cue ball',home:'Return to title?',cancel:'Cancel',yes:'Return',again:'Play again',soon:'This mode is coming later.',win:'wins!',clear:'Practice complete!',lose:'Practice lost — early or foul 8-ball',power:'POWER'},
    ja:{breakRetry:'ブレイクファウル — 最大パワーで打ち直し',place:'手球を動かして、狙いを定めてください',turn:'狙いを定めてショット',moving:'',replay:'リプレイ中',scratch:'スクラッチ — 手球を配置してください',wrong:'最初に当てた球が違います — 手球を配置',breakFoul:'ブレイクファウル — 手球を配置',railFoul:'クッション未到達 — 手球を配置',home:'タイトルへ戻りますか？',cancel:'キャンセル',yes:'戻る',again:'もう一度',soon:'このモードは今後実装予定です。',win:'の勝利！',clear:'練習クリア！',lose:'敗北 — 8番の早入れ・ファウル',power:'パワー'}
  };
  const tr=key=>text[lang][key]??key;
  async function load(src){
    let url=src,temporary=false;
    if(src.endsWith('.svg')){
      const source=await (await fetch(src)).text();
      const doc=new DOMParser().parseFromString(source,'image/svg+xml');
      const svg=doc.documentElement,box=svg.getAttribute('viewBox').split(/\s+/).map(Number);
      svg.setAttribute('width',box[2]);svg.setAttribute('height',box[3]);
      url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));temporary=true;
    }
    return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{if(temporary)URL.revokeObjectURL(url);resolve(img);};img.onerror=reject;img.src=url;});
  }
  async function assets(){
    await Promise.all(Array.from({length:16},async(_,id)=>{
      const path='assets/items/ball_'+String(id).padStart(2,'0')+'.svg';
      images[id]=await load(path);
      // Crop the supplied SVG to its visible ball circle for the remaining-ball strip.
      const c=document.createElement('canvas');c.width=c.height=48;
      c.getContext('2d').drawImage(images[id],4.65,4.65,5.7,5.7,0,0,48,48);
      cache[id]=c.toDataURL();
      const source=await (await fetch(path)).text();
      const doc=new DOMParser().parseFromString(source,'image/svg+xml');
      const numbered=doc.querySelector('[id="_レイヤー_4"]');
      if(numbered){
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('viewBox','6 6 3 3');
        const style=doc.querySelector('style');if(style)svg.appendChild(style.cloneNode(true));
        svg.appendChild(numbered.cloneNode(true));
        const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
        const img=await load(url);URL.revokeObjectURL(url);
        const stamp=document.createElement('canvas');stamp.width=stamp.height=256;
        stamp.getContext('2d').drawImage(img,0,0,256,256);
        textures[id]=stamp;
      }
    }));
    images.cue=await load('assets/items/cue.svg');images.pocket=await load('assets/items/pocket.svg');
    await Promise.all(Array.from({length:15},async(_,i)=>{
      const id=i+1;images['hole'+id]=await load('assets/items/hole_'+String(id).padStart(2,'0')+'.svg');
    }));
    images.cooperGlow=rasterEffect(await load('assets/items/cooper-glow-c.svg'));
    images.magneticGlow=rasterEffect(await load('assets/items/magnetic-glow-c.svg'));
  }
  function rasterEffect(image){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    canvas.getContext('2d').drawImage(image,0,0,256,256);return canvas;
  }
  function resize(){
    if(touchInspection?.source==='tray')touchInspection.anchor=null;
    const zoom=expanded&&!$('game-screen').hidden;
    const visual=window.visualViewport;
    const rootStyle=getComputedStyle(document.documentElement);
    const inset=side=>parseFloat(rootStyle.getPropertyValue('--safe-'+side))||0;
    const left=inset('left'),right=inset('right'),top=inset('top'),bottom=inset('bottom');
    viewport=PoolViewLayout.fit(Math.max(1,(visual?.width||document.documentElement.clientWidth)-left-right),Math.max(1,(visual?.height||document.documentElement.clientHeight)-top-bottom),zoom,(visual?.offsetLeft||0)+left,(visual?.offsetTop||0)+top);
    // overflow:hidden allowed focused controls to scroll this oversized element.
    $('stage').scrollTop=$('stage').scrollLeft=0;
    document.documentElement.scrollTop=document.documentElement.scrollLeft=0;
    document.body.scrollTop=document.body.scrollLeft=0;
    ({rotated,scale,offsetX,offsetY}=viewport);
    $('stage').classList.toggle('expanded',zoom);
    renderDensity=Math.max(1,scale*(window.devicePixelRatio||1));
    for(const [id,width,height] of [['table',1080,720],['front-layer',1080,720],['power-art',44,426],['power-art-left',44,426],['diagram',360,180]]){
      const canvas=$(id);
      canvas.width=Math.ceil(width*renderDensity);
      canvas.height=Math.ceil(height*renderDensity);
      const context=canvas.getContext('2d');
      context.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
      context.imageSmoothingEnabled=true;
      context.imageSmoothingQuality='high';
    }
    if(ballRenderer)ballRenderer.resize(renderDensity);
    diagram();
    $('stage').style.transform=viewport.transform;
    actionLayoutKey='';layoutExpandedActions();
  }
  function point(e){return PoolViewLayout.point(viewport,e.clientX,e.clientY);}
  let actionLayoutKey='';
  function layoutExpandedActions(){
    if(!expanded)return;
    const buttons=[...document.querySelector('.game-actions').children];
    const key=buttons.map(b=>b.id+':'+b.hidden+':'+b.textContent).join('|');
    if(key===actionLayoutKey)return;
    actionLayoutKey=key;
    const visible=buttons.filter(b=>!b.hidden);
    // offsetWidth is in table coordinates, unaffected by viewport scale/rotation.
    const positions=PoolViewLayout.actions(visible.map(b=>b.offsetWidth));
    visible.forEach((button,i)=>button.style.left=positions[i]+'px');
  }
  function closeLargeImpact(){
    largeImpact=null;for(const id of ['impact','impact-left'])$(id).classList.remove('large-impact');
  }
  function diagram(){
    const c=$('diagram').getContext('2d');c.clearRect(0,0,360,180);
    c.strokeStyle='#dcd6ac';c.lineWidth=3;c.strokeRect(2,2,356,176);c.fillStyle='#dcd6ac';
    c.beginPath();c.arc(92,92,7.2,0,Math.PI*2);c.fill();
    const rows=rule===8?[1,2,3,4,5]:[1,2,3,2,1];
    rows.forEach((n,i)=>{for(let j=0;j<n;j++){c.beginPath();c.arc(238+i*12,92+(j-(n-1)/2)*14,6.9,0,Math.PI*2);c.fill();}});
  }
  function name(turn,raw=false){if(online?.meta)return !raw?(turn===online.seat?'You':'Opponent'):turn===0?online.meta.hostName:online.meta.guestName;return turn===0?(match.state.name||'Player'):match.state.mode==='cpu'?'CPU':'Player 2';}
  function start(mode,breaker=0,keepScores=false,networkMatch=null){
    if(document.activeElement?.closest?.('#game-screen'))document.activeElement.blur();
    pressedPointers.clear();pendingTableMove=null;
    for(const id of ['left-set-score','right-set-score'])delete $(id).dataset.layoutKey;
    closeStampMenu();$('stamp-effects').replaceChildren();
    if(!keepScores)setScores=[0,0];
    awardedWinner=null;resultStarted=0;pointPlayed=false;
    match=networkMatch||new PoolMatch(rule,mode,$('player-name').value||'Player',variant,andreev,samePairReturn);
    if(!networkMatch){match.state.turn=breaker;match.breaker=breaker;match.aim();}
    $('title-screen').hidden=true;$('game-screen').hidden=false;
    setText($('mode-label'),mode==='cpu'?'VS CPU':mode.toUpperCase());$('balls').replaceChildren();
    for(let id=1;id<=(rule===8?15:9);id++){
      const img=new Image();img.src=cache[id];img.alt=String(id);img.dataset.id=id;$('balls').appendChild(img);
      img.onpointerenter=e=>{if(e.pointerType!=='touch')hoveredNumber=id;};
      img.onpointerleave=()=>{if(hoveredNumber===id)hoveredNumber=null;};
    }
    drag=null;rightImpactDrag=null;hoverPoint=null;hoveredNumber=null;power=0;clearInspection();closeLargeImpact();resize();buildExpandedBalls();sync();
  }
  function buildExpandedBalls(){
    for(const side of ['left','right']){
      const tray=$('expanded-remaining-'+side).querySelector('.ball-tray');tray.replaceChildren();
      const ids=rule===8?Array.from({length:8},(_,i)=>i+(side==='left'?1:8)):side==='right'?Array.from({length:9},(_,i)=>i+1):[];
      for(const id of ids){const img=new Image();img.src=cache[id];img.alt=String(id);img.dataset.id=id;
        img.onpointerenter=e=>{if(e.pointerType!=='touch')hoveredNumber=id;};img.onpointerleave=()=>{if(hoveredNumber===id)hoveredNumber=null;};tray.appendChild(img);}
    }
  }
  function syncExpanded(s){
    $('power-left').disabled=$('power').disabled;$('impact-left').disabled=$('impact').disabled;
    for(const side of ['left','right']){
      const strip=$('expanded-remaining-'+side);strip.hidden=!expanded||(rule===9&&side==='left');
      for(const img of strip.querySelectorAll('img'))img.classList.toggle('sunk',s.balls.filter(b=>b.kind!=='hole'&&(b.ids||[b.id]).includes(Number(img.dataset.id))).every(b=>b.sunk));
      const owner=s.groups.indexOf(side==='left'?'low':'high');setText(strip.querySelector('.owner'),rule===8&&owner!==-1?(side==='left'?name(owner)+' ▸':'◂ '+name(owner)):'');
    }
    updateGestureVisibility();
  }
  function syncSetResult(live){
    // Replay uses the completed live state; undo restores a state with no winner.
    const winner=live.mode==='practice'?null:live.winner;
    if(winner!==awardedWinner){
      if(awardedWinner!==null)setScores[awardedWinner]--;
      awardedWinner=winner;
      if(winner!==null)setScores[winner]++;
      resultStarted=performance.now();pointPlayed=false;
    }
    const ended=match.phase==='ended'&&!match.replay;
    $('set-result').hidden=!ended||live.mode==='practice';
    $('set-scoreboard').hidden=live.mode==='practice';
    const heading=live.mode==='practice'?(live.winner===0?tr('clear'):tr('lose')):
      (online?(live.winner===online.seat?'You':'Opponent'):name(live.winner))+(lang==='ja'?'がセットを獲得！':' wins the set!');
    if(ended&&$('set-heading').textContent!==heading)setText($('set-heading'),heading);
    const incremented=performance.now()-resultStarted>=750;
    if(ended&&winner!==null&&incremented&&!pointPlayed){pointPlayed=true;audio.notice('point');}
    for(const [side,turn] of [['left',online?1-online.seat:1],['right',online?online.seat:0]]){
      const label=$(side+'-set-score'),player=$(side+'-player');
      label.hidden=live.mode==='practice';
      label.textContent=setScores[turn];
      label.setAttribute('aria-label',name(turn)+': '+setScores[turn]+(lang==='ja'?' セット':' sets'));
      const layoutKey=side+':'+name(turn,true)+':'+scale+':'+expanded;
      if(label.dataset.layoutKey!==layoutKey){label.dataset.layoutKey=layoutKey;label.style.left=(side==='left'?player.offsetLeft+player.offsetWidth+12:player.offsetLeft-48)+'px';}
      setText($('set-'+side+'-name'),online?(turn===online.seat?'You':'Opponent'):name(turn));
      const number=$('set-'+side+'-number');
      const winning=ended&&turn===awardedWinner;
      number.querySelector('.set-score-old').textContent=setScores[turn]-(winning?1:0);
      number.querySelector('.set-score-new').textContent=setScores[turn];
      number.classList.toggle('score-increment',winning&&incremented);
    }
  }
  function syncLobbyLanguage(){
    const ja=lang==='ja';
    setText($('online-heading'),ja?'オンライン対戦':'Online match');
    setText($('online-rule'),ja?(rule===8?'ルール：エイトボール':'ルール：ナインボール'):(rule===8?'Rules: Eight-ball':'Rules: Nine-ball'));
    setText($('online-instructions'),lobbyMode==='friend'?(ja?'パスワードを入力':'Enter a password'):(ja?'世界中のプレイヤーと対戦':'Play against players worldwide'));
    setText($('match-random'),ja?'ランダムマッチ':'Random match');
    setText($('match-friend'),ja?'フレンドマッチ':'Friend match');
    setText($('online-wait-mode'),ja?'フレンドマッチ':'Friend match');
    $('match-random').setAttribute('aria-pressed',lobbyMode==='random');
    $('match-friend').setAttribute('aria-pressed',lobbyMode==='friend');
    $('passphrase').placeholder=ja?'4桁の数字を入力':'Enter up to 4 digits';
    $('passphrase').setAttribute('aria-label',ja?'対戦パスワード':'Match password');
    setText($('online-join'),ja?'対戦':'Join');
    setText($('online-cancel'),ja?'キャンセル':'Cancel');
  }
  function lobbyWaiting(waiting){
    lobbySearching=waiting;
    $('online-form').classList.remove('opponent-found');$('online-opponent').hidden=true;
    $('match-select').hidden=waiting;
    $('online-wait-mode').hidden=!waiting||lobbyMode!=='friend';
    $('online-instructions').hidden=waiting;
    $('online-form').classList.toggle('friend-mode',lobbyMode==='friend');
    $('passphrase').hidden=waiting||lobbyMode!=='friend';$('passphrase').readOnly=waiting;
    $('passphrase').required=!waiting&&lobbyMode==='friend';
    $('online-password').hidden=!waiting;
    setText($('online-password'),lobbyMode==='friend'?$('passphrase').value.split('').join(' '):(lang==='ja'?'ランダムマッチ':'Random match'));
    $('online-join').disabled=waiting;
  }
  for(const mode of ['random','friend'])$('match-'+mode).onclick=()=>{
    if(lobbySearching)return;
    lobbyMode=mode;syncLobbyLanguage();lobbyWaiting(false);setText($('online-status'),'');

  };
  function sync(){
    backgroundMusic.setScene($('game-screen').hidden?null:match?.state.mode);
    syncLobbyLanguage();
    $('stamp-toggle').hidden=!online||!match;
    $('stamp-toggle').disabled=!!online&&(online.closed||online.retired||online.peerLeft);
    $('stamp-toggle').setAttribute('aria-label',lang==='ja'?'スタンプ':'Stamps');
    $('english').setAttribute('aria-pressed',lang==='en');$('japanese').setAttribute('aria-pressed',lang==='ja');
    setText($('question'),modalAction==='home'?tr('home'):(lang==='ja'?(modalAction==='surrender'?'このセットを降参しますか？':'対戦から退出しますか？'):(modalAction==='surrender'?'Surrender this set?':'Leave the match?')));setText($('cancel'),tr('cancel'));setText($('confirm'),modalAction==='home'?tr('yes'):(lang==='ja'?'はい':'Confirm'));setText($('again'),tr('again'));setText($('power-label'),tr('power'));
    if(!match)return;
    $('undo').hidden=$('home').hidden=!!online;
    $('surrender').hidden=$('leave-online').hidden=!online;
    setText($('surrender'),lang==='ja'?'降参':'Surrender');
    setText($('leave-online'),lang==='ja'?'退出':'Leave');
    $('surrender').disabled=!!online&&(online.peerLeft||online.live?.phase==='ended');
    const s=match.state,live=online?.live?.state||match.replay?.liveState||s;
    setText($('again'),live.mode==='practice'?tr('again'):(lang==='ja'?'次のセットへ':'Next set'));
    $('again').classList.toggle('next-set',live.mode!=='practice');
    for(const [id,turn] of [['left-player',online?1-online.seat:1],['right-player',online?online.seat:0]]){
      $(id).hidden=live.mode==='practice'&&turn===1;
      $(id).classList.toggle('active',live.turn===turn);
      setText($(id).querySelector('.name'),name(turn,true));
      $(id).querySelector('.you-tag').hidden=!online;
      setText($(id).querySelector('.you-tag'),turn===online?.seat?'You':'Opponent');
      const seconds=live.turn===turn?(online?online.live.remaining(online.now()):match.remaining()):60;
      $(id).classList.toggle('time-warning',live.mode!=='practice'&&live.winner===null&&live.turn===turn&&seconds<10);
      setText($(id).querySelector('.clock'),live.mode==='practice'?'':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
    }
    syncSetResult(live);layoutExpandedActions();
    $('stage').classList.toggle('normal-table',s.variant!=='super');
    $('break-alert').hidden=match.phase!=='break-alert';
    setText($('break-alert'),lang==='ja'?'ブレイクファウル':'Break foul');
    audio.checkFoul(match,online?online.seat:0);
    for(const img of $('balls').children)img.classList.toggle('sunk',s.balls.filter(b=>b.kind!=='hole'&&(b.ids||[b.id]).includes(Number(img.dataset.id))).every(b=>b.sunk));
    setText($('low-owner'),s.groups.includes('low')?name(s.groups.indexOf('low'))+' ▸':'');
    setText($('high-owner'),s.mode!=='practice'&&s.groups.includes('high')?'◂ '+name(s.groups.indexOf('high')):'');
    if(s.mode==='practice'&&s.groups[0]==='high'){setText($('low-owner'),'');setText($('high-owner'),'◂ '+name(0));}
    setText($('message'),onlineStatus||rendererError || (match.replay?tr('replay'):match.phase==='ended'?(s.mode==='practice'?(s.winner===0?tr('clear'):tr('lose')):name(s.winner)+' '+tr('win')):online&&live.turn!==online.seat&&['aiming','placing'].includes(online.live.phase)?(lang==='ja'?'相手が操作中':'Opponent is playing'):match.isCPU()&&['aiming','placing','striking'].includes(match.phase)?(lang==='ja'?'CPUが操作中':'CPU is playing'):tr(match.message)));
    $('set-result').classList.toggle('online-result',!!online);
    setText($('online-result-message'),onlineStatus);
    $('again').hidden=match.phase!=='ended';
    if(online?.peerLeft)setText($('again'),lang==='ja'?'退出':'Leave');
    $('again').disabled=!!online?.nextWaiting&&!online.peerLeft;
    $('message').hidden=match.phase==='ended';
    $('undo').disabled=!match.canUndo();
    $('replay').disabled=!match.replay&&!match.canReplay();
    const replayIcon='assets/icon/'+(match.replay?(online?'stop':!match.replay.paused?'pause':'replay'):'replay')+'.svg';
    if($('replay').querySelector('img').getAttribute('src')!==replayIcon)$('replay').querySelector('img').src=replayIcon;
    $('replay').setAttribute('aria-label',online&&match.replay?(lang==='ja'?'リプレイ終了':'Stop replay'):match.replay&&!match.replay.paused?'Pause replay':match.replay?'Resume replay':'Replay');
    $('power').disabled=match.isCPU()||inputBlocked()||!!match.replay||match.phase==='break-alert'||match.phase==='moving'||match.phase==='ended';
    $('impact').disabled=match.isCPU()||inputBlocked()||!!match.replay||['break-alert','striking','moving','ended'].includes(match.phase);
    syncExpanded(s);
  }
  const light = {x:540, y:200, height:600};
  function shadowPoint(x,y,height){
    const projection=height/(light.height-height);
    return {x:x+(x-light.x)*projection,y:y+(y-light.y)*projection};
  }
  function cueShape(){
    const angle=match.angle;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const shownPower=match.replay?.stage==='drawing'
      ?match.pendingPower*(1-match.replay.drawTime/match.replay.drawDuration)
      :match.replay?.stage==='ready'?match.pendingPower
      :match.phase==='striking'||match.replay?.stage==='striking'
        ?match.pendingPower*Math.max(0,match.strikeTime/.12):(match.cpuPower||(online&&match.state.turn!==online.seat?match.previewPower||0:power));
    const distance=17+shownPower*80;
    const ball=match.state.balls[0];
    return {angle,dx,dy,x:ball.x-dx*distance,y:ball.y-dy*distance};
  }
  function drawCueShadow(cue){
    // Project both ends from their heights above the cloth onto the table plane.
    const corners=[[-430,-4,24],[-430,4,24],[0,2,10],[0,-2,10]];
    ctx.fillStyle='#2e503e';
    ctx.beginPath();
    corners.forEach(([along,across,height],index)=>{
      const x=cue.x+along*cue.dx-across*cue.dy;
      const y=cue.y+along*cue.dy+across*cue.dx;
      const projected=shadowPoint(x,y,height);
      if(index===0)ctx.moveTo(projected.x,projected.y);
      else ctx.lineTo(projected.x,projected.y);
    });
    ctx.closePath();
    ctx.fill();
  }
  function drawCue(cue){
    front.save();
    front.translate(cue.x,cue.y);
    front.rotate(cue.angle);
    front.scale(-1,1);
    front.drawImage(images.cue,35.87,8.85,144,3,0,-4,430,8);
    front.restore();
  }
  function drawBallShadow(ball){
    const radius=P.T.radius;
    const shadow=shadowPoint(ball.x,ball.y,radius);
    ctx.fillStyle='#234c38';
    ctx.beginPath();
    ctx.ellipse(shadow.x,shadow.y,radius,radius*.83,0,0,7);
    ctx.fill();
  }
  function line(x,y,dx,dy,len){
    const n=Math.hypot(dx,dy);if(n<.001)return;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx/n*len,y+dy/n*len);ctx.stroke();
  }
  function drawCooperPreview(ball,radius){
    const [left,right]=ball.ids,cx=ball.x,cy=ball.y;
    front.save();front.beginPath();front.arc(cx,cy,radius,0,Math.PI*2);front.clip();
    front.drawImage(images[left],4.65,4.65,2.85,5.7,cx-radius,cy-radius,radius,2*radius);
    front.drawImage(images[right],7.5,4.65,2.85,5.7,cx,cy-radius,radius,2*radius);
    front.restore();
    front.fillStyle='#fff';front.beginPath();front.arc(cx,cy,radius*.46,0,Math.PI*2);front.fill();
    const number=ball.ids[Math.floor(Date.now()/500)%2];
    if(textures[number])front.drawImage(textures[number],cx-radius*.43,cy-radius*.43,radius*.86,radius*.86);
  }
  function drawSurfaceOutline(points,color,paint=ctx){
    paint.fillStyle=color;paint.beginPath();paint.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)paint.lineTo(...points[i]);
    paint.closePath();paint.fill();
  }
  function offsetSurface(points,amount){
    const cx=P.grid.centerX,cy=P.grid.centerY;
    return points.map(([x,y])=>[x+(x-cx)*amount/380,y+(y-cy)*amount/380]);
  }
  // Build the trim on the raised edge of the wall. The wall face covers
  // the inward half of each stroke, leaving a nine-unit band outside.
  const wallTop=offsetSurface(P.surfaceOutline,9);
  const trimOutline=new Path2D();
  trimOutline.moveTo(...wallTop[0]);
  for(const point of wallTop.slice(1))trimOutline.lineTo(...point);
  trimOutline.closePath();
  const trailClip=new Path2D();
  trailClip.moveTo(...P.surfaceOutline[0]);
  for(const vertex of P.surfaceOutline.slice(1))trailClip.lineTo(...vertex);
  trailClip.closePath();
  const trimWidth=9;
  const [[trimLeft,trimTop],[trimRight,trimBottom]]=offsetSurface(
    [[P.T.left,P.T.top],[P.T.right,P.T.bottom]],9);
  const backgroundCanvas=document.createElement('canvas');let backgroundKey='';
  function drawCachedBackground(variant){
    const key=variant+':'+ctx.canvas.width+':'+ctx.canvas.height;
    if(key!==backgroundKey){
      backgroundCanvas.width=ctx.canvas.width;backgroundCanvas.height=ctx.canvas.height;
      const paint=backgroundCanvas.getContext('2d');
      paint.setTransform(backgroundCanvas.width/1080,0,0,backgroundCanvas.height/720,0,0);
      paint.fillStyle='#e1cbb3';paint.beginPath();paint.roundRect(93,85,894,504,18);paint.fill();
      // The raised trim and the wall face sit outside the physical green contour.
      paint.save();
      paint.lineWidth=2*trimWidth;
      paint.lineJoin='round';
      paint.strokeStyle='#1e2a22';
      paint.stroke(trimOutline);
      // The rail's outer edges cut both pocket-band ends flush with the cushion.
      paint.beginPath();
      paint.rect(trimLeft-trimWidth,trimTop-trimWidth,
        trimRight-trimLeft+2*trimWidth,trimBottom-trimTop+2*trimWidth);
      paint.clip();
      paint.strokeStyle=variant==='super'?'#597571':'#517900';
      paint.stroke(trimOutline);
      paint.restore();
      drawSurfaceOutline(wallTop,'#3a594a',paint);
      drawSurfaceOutline(P.surfaceOutline,variant==='super'?'#597571':'#477800',paint);
      paint.strokeStyle='#6d847c';paint.lineWidth=.6;
      for(let i=1;i<P.grid.columns;i++){
        const x=P.T.left+(P.T.right-P.T.left)*i/P.grid.columns;
        paint.beginPath();paint.moveTo(x,P.T.top);paint.lineTo(x,P.T.bottom);paint.stroke();
      }
      for(let i=1;i<P.grid.rows;i++){
        const y=P.T.top+(P.T.bottom-P.T.top)*i/P.grid.rows;
        paint.beginPath();paint.moveTo(P.T.left,y);paint.lineTo(P.T.right,y);paint.stroke();
      }
      backgroundKey=key;
    }
    ctx.drawImage(backgroundCanvas,0,0,1080,720);
  }
  function draw(){
    if(!match)return;
    const s=match.state,c=s.balls[0];
    ctx.clearRect(0,0,1080,720);
    front.clearRect(0,0,1080,720);
    drawCachedBackground(s.variant);
    if(s.variant==='super')for(const flash of s.fieldFlashes||[]){
      const fade=Math.max(0,1-(Date.now()-flash.start)/500);
      const horizontal=flash.side==='top'||flash.side==='bottom';
      const bound=flash.side==='left'?P.T.left:flash.side==='right'?P.T.right:
        flash.side==='top'?P.T.top:P.T.bottom;
      const low=horizontal?P.T.left:P.T.top,high=horizontal?P.T.right:P.T.bottom;
      ctx.save();ctx.globalAlpha=fade;ctx.lineCap='round';ctx.beginPath();
      if(horizontal){ctx.moveTo(Math.max(low,flash.at-48),bound);ctx.lineTo(Math.min(high,flash.at+48),bound);}
      else{ctx.moveTo(bound,Math.max(low,flash.at-48));ctx.lineTo(bound,Math.min(high,flash.at+48));}
      ctx.strokeStyle='#b97d85';ctx.lineWidth=9;ctx.shadowColor='#b97d85';ctx.shadowBlur=12;
      ctx.globalAlpha=fade*.45;ctx.stroke();
      ctx.shadowBlur=0;ctx.globalAlpha=fade;ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle='#f8dce0';ctx.lineWidth=2.2;ctx.stroke();ctx.restore();
    }
    if(trails.count){ctx.save();ctx.clip(trailClip);trails.draw(ctx,Date.now());ctx.restore();}
    for(const b of s.balls)if(!b.sunk)drawBallShadow(b);
    const centerX=P.grid.centerX,centerY=P.grid.centerY;
    for(const [i,[x,y]] of P.pockets.entries()){
      const radius=P.pocketRadius(i);
      // The SVG's visible inner wall faces down (+Y) in its default orientation.
      const angle=Math.atan2(y-centerY,x-centerX)-Math.PI/2;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.drawImage(images.pocket,4.65,4.65,5.7,5.7,-radius,-radius,2*radius,2*radius);
      ctx.restore();
    }
    if(s.variant==='super')for(const h of s.holes){
      const angle=Math.atan2(h.y-centerY,h.x-centerX)-Math.PI/2;
      ctx.save();ctx.translate(h.x,h.y);ctx.rotate(angle);
      ctx.drawImage(images.pocket,4.65,4.65,5.7,5.7,-12,-12,24,24);ctx.restore();
    }
    if(s.variant==='super')for(const b of s.balls)if(!b.sunk&&
      (b.kind==='cooper'||b.magneticCue||(b.id===0&&b.magneticContact&&Date.now()-b.magneticContact.start<220))){
      const radius=P.T.radius;
      const afterglow=!b.magneticCue&&b.id===0&&b.magneticContact;
      if(afterglow){ctx.save();ctx.globalAlpha=Math.max(0,1-(Date.now()-b.magneticContact.start)/220);}
      ctx.drawImage(b.kind==='cooper'?images.cooperGlow:images.magneticGlow,
        b.x-radius*2,b.y-radius*2,radius*4,radius*4);
      if(afterglow)ctx.restore();
      if(b.magneticCue&&b.magneticContact){
        const fade=Math.max(0,1-(Date.now()-b.magneticContact.start)/220);
        if(fade){
          ctx.save();ctx.globalAlpha=fade;ctx.strokeStyle='#ffe2e5';ctx.lineWidth=2.5;
          ctx.shadowColor='#d95870';ctx.shadowBlur=9;
          ctx.beginPath();ctx.arc(b.x,b.y,radius*1.7,
            b.magneticContact.angle-.55,b.magneticContact.angle+.55);ctx.stroke();ctx.restore();
        }
      }
    }
    const cueVisible=match.phase!=='break-alert'&&match.phase!=='moving'&&match.phase!=='ended'&&match.replay?.stage!=='moving'&&!c.sunk;
    const cue=cueVisible?cueShape():null;
    if(cueVisible&&!match.replay){
      const a=match.angle,dx=Math.cos(a),dy=Math.sin(a),hit=P.trace(s.balls.filter(b=>b.kind!=='hole'),a);
      ctx.save();ctx.beginPath();ctx.moveTo(...P.surfaceOutline[0]);
      for(let i=1;i<P.surfaceOutline.length;i++)ctx.lineTo(...P.surfaceOutline[i]);
      ctx.closePath();ctx.clip();
      ctx.strokeStyle='#dbe6a3';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(c.x,c.y);ctx.lineTo(hit.x,hit.y);ctx.stroke();
      ctx.beginPath();ctx.arc(hit.x,hit.y,P.T.radius,0,7);
      if(hit.hit&&!(hit.hit.ids||[hit.hit.id]).some(id=>R.legal(s).includes(id))){
        ctx.fillStyle='rgba(224,57,64,.55)';ctx.fill();
      }
      ctx.stroke();
      if(reflectionGuide&&hit.hit){
        const nx=(hit.hit.x-hit.x)/(2*P.T.radius),ny=(hit.hit.y-hit.y)/(2*P.T.radius),dot=dx*nx+dy*ny;
        line(hit.hit.x,hit.hit.y,nx,ny,125);line(hit.x,hit.y,dx-dot*nx,dy-dot*ny,65);
      }else if(reflectionGuide&&hit.normal){
        const [nx,ny]=hit.normal,dot=dx*nx+dy*ny;line(hit.x,hit.y,dx-2*dot*nx,dy-2*dot*ny,95);
      }
      ctx.restore();
      drawCueShadow(cue);
    }
    if(cueVisible&&match.replay)drawCueShadow(cue);
    if(match.canPlace()&&!c.sunk){
      ctx.beginPath();
      ctx.arc(c.x,c.y,P.T.radius*(c.magneticCue?2.4:1.8),0,Math.PI*2);
      ctx.strokeStyle='#d8d940';
      ctx.lineWidth=P.T.radius*.34;
      ctx.stroke();
    }
    if(touchInspection&&(touchInspection.source==='table'?touchInspection.ball.sunk||!s.balls.includes(touchInspection.ball):!PoolInspection.remaining(s.balls,touchInspection.id)))clearInspection();
    const selected=touchInspection?.source==='table'?touchInspection.ball:null;
    const hovered=selected||(hoverPoint&&!drag&&$('modal').hidden
      ?s.balls.find(b=>b.id&&!b.sunk&&Math.hypot(b.x-hoverPoint.x,b.y-hoverPoint.y)<=P.T.radius):null);
    const highlightedNumbers=new Set(hovered?(hovered.ids||[hovered.id]):[]);
    if(hoveredNumber!==null&&PoolInspection.remaining(s.balls,hoveredNumber))highlightedNumbers.add(hoveredNumber);
    if(touchInspection?.source==='tray')highlightedNumbers.add(touchInspection.id);
    if(highlightedNumbers.size&&$('modal').hidden){
      ctx.strokeStyle='#e6ed5b';ctx.lineWidth=2.8;
      for(const b of s.balls)if(!b.sunk&&b.id>0&&(b.ids||[b.id]).some(id=>highlightedNumbers.has(id))){
        ctx.beginPath();ctx.arc(b.x,b.y,P.T.radius*1.55,0,Math.PI*2);ctx.stroke();
      }
    }
    match.pocketEffects=match.pocketEffects.filter(b=>P.pocketVisual(b));
    if(ballRenderer)ballRenderer.draw([...s.balls.filter(b=>!b.sunk),...match.pocketEffects],P.T.radius);
    if(cue)drawCue(cue);
    if(hovered){
        const radius=P.T.radius*3;
        if(hovered.kind==='cooper'&&hovered.ids)drawCooperPreview(hovered,radius);
        else front.drawImage(hovered.kind==='hole'?images['hole'+hovered.id]:images[hovered.id],4.65,4.65,5.7,5.7,
          hovered.x-radius,hovered.y-radius,radius*2,radius*2);
    }
    if(touchInspection?.source==='tray'){
      if(!touchInspection.anchor){const rect=touchInspection.element.getBoundingClientRect();touchInspection.anchor=point({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});}
      const p=touchInspection.anchor;
      const radius=P.T.radius*3;
      front.drawImage(images[touchInspection.id],4.65,4.65,5.7,5.7,p.x-radius,p.y-radius*2.6,2*radius,2*radius);
    }
    pc.clearRect(0,0,44,426);
    if(expanded){
      pc.fillStyle='#3a594a';pc.beginPath();pc.roundRect(3,0,38,421,13);pc.fill();
      pc.fillStyle=s.variant==='super'?'#597571':'#517900';pc.beginPath();pc.roundRect(3,8,33,413,9);pc.fill();
    }else{pc.fillStyle='#315d39';pc.beginPath();pc.roundRect(8,0,27,421,12);pc.fill();}
    const gauge=match.replay?.stage==='drawing'
      ?match.pendingPower*(1-match.replay.drawTime/match.replay.drawDuration)
      :match.replay?.stage==='ready'?match.pendingPower
      :match.phase==='striking'||match.replay?.stage==='striking'
        ?match.pendingPower*Math.max(0,match.strikeTime/.12):(match.cpuPower||(online&&match.state.turn!==online.seat?match.previewPower||0:power));
    const top=9+gauge*270;
    pc.save();pc.beginPath();pc.roundRect(10,8,23,413,9);pc.clip();
    pc.fillStyle=['#c9df54','#e5df53','#e5a34e','#df6250'][Math.min(3,Math.floor(gauge*4))];pc.fillRect(10,8,23,top-8);
    pc.translate(20,top);pc.rotate(Math.PI/2);pc.drawImage(images.cue,35.87,8.85,144,3,0,-4,412,8);pc.restore();
    $('impact-dot').style.left=(50+match.impact.x*15/44*100)+'%';
    $('impact-dot').style.top=(50+match.impact.y*15/44*100)+'%';
    const leftDot=$('impact-left').querySelector('.impact-dot');leftDot.style.left=(50+match.impact.x*15/44*100)+'%';leftDot.style.top=(50+match.impact.y*15/44*100)+'%';
    if(expanded){const copy=$('power-art-left').getContext('2d');copy.save();copy.setTransform(1,0,0,1,0,0);copy.clearRect(0,0,copy.canvas.width,copy.canvas.height);copy.translate(copy.canvas.width,0);copy.scale(-1,1);copy.drawImage($('power-art'),0,0,copy.canvas.width,copy.canvas.height);copy.restore();}
  }
  function onlineError(error){
    const code=String(error?.code||error?.message||'');
    if(online?.live&&code.toLowerCase().includes('permission')){console.warn('Online operation was denied:',error);return;}
    const message=code==='wait-timeout'?(lang==='ja'?'30秒以内に対戦相手が見つからなかったためキャンセルしました。':'No opponent found within 30 seconds. Matchmaking cancelled.') :code.toLowerCase().includes('permission')
      ?(lang==='ja'?'Firebaseのアクセスルールを公開してください。':'Publish the Firebase access rules first.')
      :code==='phrase'?(lang==='ja'?'合言葉は数字4桁以内で入力してください（空欄でランダム対戦）。':'Use up to four digits, or leave blank for random matchmaking.')
      :(lang==='ja'?'オンライン接続に失敗しました。通信環境とFirebase設定を確認してください。':'Connection failed. Check your network and Firebase settings.');
    setText($('online-status'),message);if(online?.live)onlineStatus=message;
    if(code==='wait-timeout'){online=null;lobbyWaiting(false);}
  }
  $('passphrase').oninput=e=>{e.target.value=e.target.value.replace(/[^0-9]/g,'').slice(0,4);};
  $('online-form').onsubmit=async e=>{
    e.preventDefault();if(online)return;
    lobbyWaiting(true);
    const session=new PoolOnline({error:onlineError,stamp:kind=>{if(online===session&&session.live&&!$('game-screen').hidden)showStamp(kind);},
      status:value=>{
        const messages={found:['対戦相手がみつかりました','Opponent found'],waiting:['対戦相手を待っています…','Waiting for an opponent…'],left:['相手が退出しました','The other player has left.'],
          'result-timeout':['30秒以内に選択されなかったため退出しました','You left because no selection was made within 30 seconds.'],
          'idle-timeout':['90秒間操作しなかったため退出します','You are leaving after 90 seconds without input.']};
        const msg=(messages[value]||messages.left)[lang==='ja'?0:1];
        setText($('online-status'),msg);if(!['waiting','found'].includes(value))onlineStatus=msg;
        if(value==='found'){
          audio.notice('matching');
          $('online-form').classList.add('opponent-found');
          for(const id of ['match-select','online-instructions','passphrase','online-password','online-wait-mode'])$(id).hidden=true;
          $('online-opponent').hidden=false;setText($('online-opponent'),session.seat===0?session.meta.guestName:session.meta.hostName);
        }
        if(value==='idle-timeout'){setText($('idle-question'),msg);setText($('idle-exit'),lang==='ja'?'退出':'Leave');$('idle-modal').hidden=false;}
      },
      start:(m,meta,seat,scores)=>{if(session.closed||online!==session)return;rule=meta.rule;variant=meta.variant;setScores=[...scores];onlineStatus='';session.nextWaiting=false;$('online-lobby').hidden=true;start('online',m.state.turn,true,m);}
    });online=session;
    const phrase=lobbyMode==='friend'?$('passphrase').value:'';$('passphrase').readOnly=true;
    try{await session.connect(phrase,{rule,variant,name:$('player-name').value});}
    catch(error){onlineError(error);await session.leave();if(online===session)online=null;lobbyWaiting(false);}
  };
  function closeStampMenu(){
    $('stamp-menu').hidden=true;$('stamp-toggle').setAttribute('aria-expanded','false');
  }
  function showStamp(kind){
    if(!stampFiles[kind])return;
    const layer=$('stamp-effects');
    while(layer.children.length>=12)layer.firstElementChild.remove();
    const values=crypto.getRandomValues(new Uint32Array(3)),random=i=>values[i]/4294967296;
    const stamp=document.createElement('span'),image=new Image();image.src='assets/icon/'+stampFiles[kind]+'.svg';image.alt='';image.style.animationDelay=-(random(1)*1.4)+'s';stamp.appendChild(image);stamp.className='floating-stamp';
    const nameRect=$('left-player').querySelector('.name').getBoundingClientRect();
    const nameCenter=point({clientX:nameRect.left+nameRect.width/2,clientY:nameRect.top+nameRect.height/2});
    const nameHeight=(rotated?nameRect.width:nameRect.height)/scale,size=expanded?56:44;
    stamp.style.left=(expanded?nameCenter.x-size/2+(random(0)-.5)*16:18+random(0)*10)+'px';
    stamp.style.top=(nameCenter.y-nameHeight/2-size-8+(random(1)-.5)*8)+'px';
    stamp.style.setProperty('--sway',(expanded?random(2)*24+10:random(2)*6+8)+'px');
    layer.appendChild(stamp);stamp.onanimationend=()=>stamp.remove();setTimeout(()=>stamp.remove(),3200);
  }
  for(const kind of ['think','clap','baby','angry','tears','laugh']){
    const button=document.createElement('button');button.type='button';button.setAttribute('aria-label',kind);
    const image=new Image();image.src='assets/icon/'+stampFiles[kind]+'.svg';image.alt='';button.appendChild(image);
    button.onclick=()=>online?.sendStamp(kind);$('stamp-menu').appendChild(button);
  }
  $('stamp-toggle').onclick=()=>{
    const open=$('stamp-menu').hidden;$('stamp-menu').hidden=!open;$('stamp-toggle').setAttribute('aria-expanded',open);
  };
  document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('#stamp-toggle,#stamp-menu'))closeStampMenu();},true);
  document.addEventListener('keydown',e=>{if(!e.target.closest?.('#stamp-toggle,#stamp-menu')||e.key==='Escape')closeStampMenu();},true);
  $('idle-exit').onclick=()=>{$('idle-modal').hidden=true;modalAction='leave';$('confirm').click();};
  document.addEventListener('pointerdown',()=>online?.touch(),true);
  document.addEventListener('pointermove',e=>{if(e.buttons)online?.touch();},true);
  window.addEventListener('pagehide',()=>{if(online?.presence)online.d.set(online.presence,{left:true,time:online.d.serverTimestamp()}).catch(()=>{});});
  $('online-cancel').onclick=async()=>{
    const wasSearching=lobbySearching,session=online;
    if(session){online=null;await session.leave();}
    $('online-lobby').hidden=!wasSearching;
    lobbyWaiting(false);syncLobbyLanguage();setText($('online-status'),'');

  };
  for(const [id,action] of [['surrender','surrender'],['leave-online','leave']])$(id).onclick=()=>{modalAction=action;$('modal').hidden=false;drag=null;rightImpactDrag=null;power=0;sync();$('cancel').focus();};
  const playerNameKey='sc-billiards.playerName';
  const cleanPlayerName=value=>value.replace(/[^a-z0-9]/gi,'').slice(0,10);
  try{
    const savedName=localStorage.getItem(playerNameKey);
    if(savedName!==null)$('player-name').value=cleanPlayerName(savedName);
  }catch(e){/* Storage may be unavailable in private or restricted browsers. */}
  $('player-name').addEventListener('input',e=>{
    e.target.value=cleanPlayerName(e.target.value);
    try{localStorage.setItem(playerNameKey,e.target.value);}catch(e){/* Keep playing if storage is unavailable. */}
  });
  const languageKey='sc-billiards.language';
  try{
    const savedLanguage=localStorage.getItem(languageKey);
    if(savedLanguage==='en'||savedLanguage==='ja')lang=savedLanguage;
  }catch(e){/* Use English when browser storage is unavailable. */}
  document.documentElement.lang=lang;
  function changeLanguage(value){
    lang=value;document.documentElement.lang=lang;
    try{localStorage.setItem(languageKey,lang);}catch(e){/* Language switching still works without storage. */}
    sync();
  }
  $('english').onclick=()=>changeLanguage('en');
  $('japanese').onclick=()=>changeLanguage('ja');
  for(const b of document.querySelectorAll('[data-rule]'))b.onclick=()=>{
    rule=Number(b.dataset.rule);for(const other of document.querySelectorAll('[data-rule]'))other.setAttribute('aria-pressed',other===b);diagram();
  };
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
    if(b.dataset.mode==='online'){$('passphrase').value='';$('online-lobby').hidden=false;lobbyWaiting(false);syncLobbyLanguage();setText($('online-status'),'');return;}start(b.dataset.mode);
  };
  function savedToggle(key,fallback){
    try{const value=localStorage.getItem('sc-billiards.'+key);return value==='true'?true:value==='false'?false:fallback;}
    catch(e){return fallback;}
  }
  function saveToggle(key,value){
    try{localStorage.setItem('sc-billiards.'+key,String(value));}catch(e){/* Settings remain usable when browser storage is unavailable. */}
  }
  function syncAudioButtons(){
    audio.setEnabled(sound);
    backgroundMusic.setEnabled(music);
    for(const [selector,prefix,enabled] of [['.music','bgm',music],['.sound','sound',sound]]){
      for(const button of document.querySelectorAll(selector)){
        button.querySelector('img').src='assets/icon/'+prefix+'-'+(enabled?'on':'off')+'.svg';
        button.setAttribute('aria-pressed',enabled);
      }
    }
  }
  function syncExpandButton(){
    $('expand').querySelector('img').src='assets/icon/'+(expanded?'expand-off':'expand')+'.svg';
    $('expand').setAttribute('aria-pressed',expanded);
  }
  music=savedToggle('music',music);sound=savedToggle('sound',sound);expanded=savedToggle('expanded',expanded);
  syncAudioButtons();syncExpandButton();
  for(const b of document.querySelectorAll('.music'))b.onclick=()=>{
    music=!music;saveToggle('music',music);syncAudioButtons();
  };
  for(const b of document.querySelectorAll('.sound'))b.onclick=()=>{
    sound=!sound;saveToggle('sound',sound);syncAudioButtons();
  };
  $('expand').onclick=()=>{
    expanded=!expanded;closeStampMenu();$('stamp-effects').replaceChildren();closeLargeImpact();pressedPointers.clear();$('stage').classList.remove('gesture-active');
    saveToggle('expanded',expanded);syncExpandButton();resize();sync();
  };
  $('home').onclick=()=>{modalAction='home';sync();$('modal').hidden=false;drag=null;rightImpactDrag=null;power=0;$('cancel').focus();};
  $('cancel').onclick=()=>{$('modal').hidden=true;$('home').focus();};
  $('modal').onclick=e=>{if(e.target===$('modal'))$('cancel').click();};
  $('confirm').onclick=async()=>{if(online){$('modal').hidden=true;if(modalAction==='surrender'){online.send({type:'surrender'});return;}await online.leave();online=null;onlineStatus='';}match=null;closeStampMenu();$('stamp-effects').replaceChildren();$('modal').hidden=true;$('game-screen').hidden=true;$('title-screen').hidden=false;closeLargeImpact();resize();sync();};
  $('undo').onclick=()=>{clearInspection();match.undo();drag=null;hoverPoint=null;power=0;sync();};
  $('replay').onclick=()=>{clearInspection();if(online){online.toggleReplay();match=online.replay||online.live;}else match.toggleReplay();drag=null;rightImpactDrag=null;power=0;sync();};
  $('reflection-guide').onclick=()=>{
    reflectionGuide=!reflectionGuide;
    $('reflection-guide').querySelector('img').src='assets/icon/'+(reflectionGuide?'reflection-guide':'reflection-guide-off')+'.svg';
    $('reflection-guide').setAttribute('aria-pressed',reflectionGuide);
    $('reflection-guide').setAttribute('aria-label',reflectionGuide?'Hide reflection guides':'Show reflection guides');
  };
  $('again').onclick=()=>{if(online){if(online.peerLeft){modalAction='leave';$('confirm').click();return;}online.nextWaiting=true;onlineStatus=lang==='ja'?'相手の選択を待っています':'Waiting for the other player';online.send({type:'next'});sync();}else start(match.state.mode,match.state.mode==='practice'?0:1-match.breaker,true);};
  function selectTrayAt(e){
    const node=document.elementFromPoint(e.clientX,e.clientY);
    const tray=node?.closest?.('#balls,.ball-tray');
    let image=node?.closest?.('#balls img,.ball-tray img');
    if(!image&&tray){
      image=[...tray.querySelectorAll('img')].sort((a,b)=>{
        const distance=el=>{const r=el.getBoundingClientRect();return Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);};
        return distance(a)-distance(b);
      })[0];
    }
    if(expanded&&image&&!PoolInspection.remaining(match.state.balls,Number(image.dataset.id))){
      const images=[...image.parentElement.querySelectorAll('img')];
      const distances=images.map(img=>{const r=img.getBoundingClientRect();return Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);});
      const selected=PoolInspection.trayChoice(match.state.balls,images.map(img=>Number(img.dataset.id)),images.indexOf(image),distances);
      image=selected<0?null:images[selected];
    }
    touchInspection=image&&PoolInspection.remaining(match.state.balls,Number(image.dataset.id))
      ?{source:'tray',id:Number(image.dataset.id),element:image}:null;
    hoverPoint=null;hoveredNumber=null;updateGestureVisibility();
  }
  document.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||!match||$('game-screen').hidden||!$('modal').hidden||!$('idle-modal').hidden)return;
    if(drag&&drag.id!==e.pointerId)return;
    const tray=e.target.closest?.('#balls,.ball-tray');
    if(tray){
      clearInspection();closeLargeImpact();trayPointer=e.pointerId;
      selectTrayAt(e);e.target.setPointerCapture?.(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;
    }
    clearInspection();
    if(e.target===$('table')){
      const ball=PoolInspection.hit(match.state.balls,point(e),P.T.radius);
      if(ball){closeLargeImpact();boardPointer=e.pointerId;touchInspection={source:'table',ball};$('table').setPointerCapture(e.pointerId);updateGestureVisibility();e.preventDefault();e.stopImmediatePropagation();}
    }
  },true);
  window.addEventListener('pointermove',e=>{
    if(e.pointerId===trayPointer&&match){selectTrayAt(e);e.preventDefault();}
    if(e.pointerId===boardPointer&&match){
      const ball=PoolInspection.hit(match.state.balls,point(e),P.T.radius);
      if(ball)touchInspection={source:'table',ball};
      updateGestureVisibility();e.preventDefault();
    }
  },{capture:true,passive:false});
  for(const event of ['pointerup','pointercancel'])window.addEventListener(event,e=>{
    if(trayPointer===e.pointerId){trayPointer=null;if(event==='pointercancel')clearInspection();}
    if(boardPointer===e.pointerId){boardPointer=null;if(event==='pointercancel')clearInspection();}
  },true);
  $('table').onpointerdown=e=>{
    if(e.button!==0||drag&&drag.id!==e.pointerId)return;
    if(!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
    clearInspection();
    const p=point(e),c=match.state.balls[0];
    if(!PoolViewLayout.insideSurface(p,P.surfaceOutline)||expanded&&PoolViewLayout.expandedTouchTarget(p)!=='table')return;
    const canPlace=match.canPlace();
    drag={kind:canPlace&&Math.hypot(p.x-c.x,p.y-c.y)<25?'place':'aim',id:e.pointerId};
    $('table').setPointerCapture(e.pointerId);tableMove(e);
  };
  function tableMove(e){
    if(!drag||drag.id!==e.pointerId||!match||match.replay||['break-alert','striking','moving'].includes(match.phase))return;
    const p=point(e),c=match.state.balls[0];
    if(drag.kind==='place')match.place(p.x,p.y);
    else if(drag.kind==='aim'){match.angle=Math.atan2(p.y-c.y,p.x-c.x);if(match.phase==='placing')match.phase='aiming';}
  }
  $('table').onpointermove=e=>{
    hoverPoint=e.pointerType==='touch'?null:point(e);
    if(drag)pendingTableMove=e;
  };
  $('table').onpointerleave=()=>{hoverPoint=null;};
  $('table').onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    // Touch-up coordinates often shift as the finger loses contact.
    if(e.pointerType==='touch'){if(pendingTableMove)tableMove(pendingTableMove);}
    else tableMove(e);
    pendingTableMove=null;
    if(!['break-alert','striking','moving'].includes(match.phase)){match.phase='aiming';match.message='turn';}
    drag=null;
  };
  $('table').onpointercancel=()=>{drag=null;pendingTableMove=null;};
  $('power').onpointerdown=e=>{
    if(e.button!==0||drag&&drag.id!==e.pointerId)return;
    if(!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
    clearInspection();
    drag={kind:'power',id:e.pointerId,start:point(e).y};power=match.state.breakTimeLimit!==undefined&&match.state.break?1:0;e.currentTarget.setPointerCapture(e.pointerId);
  };
  $('power').onpointermove=e=>{if(drag?.kind==='power'&&drag.id===e.pointerId)power=match.state.break&&match.state.breakTimeLimit!==undefined?1:Math.max(0,Math.min(1,(point(e).y-drag.start)/270));};
  $('power').onpointerup=e=>{
    if(drag?.kind!=='power'||drag.id!==e.pointerId)return;
    const strength=power;drag=null;power=0;
    if(strength>.005){if(online)online.shoot(strength);else match.shoot(strength);sync();}
  };
  $('power').onpointercancel=()=>{drag=null;power=0;};
  for(const event of ['pointerdown','pointermove','pointerup','pointercancel'])$('power-left')['on'+event]=$('power')['on'+event];
  function impactMove(e){
    if(drag?.kind!=='impact'||drag.id!==e.pointerId)return;
    if(drag.relative){match.impact=PoolViewLayout.relativeImpact(drag.start,point(e),drag.startImpact,drag.impactRange);return;}
    const rect=drag.element.getBoundingClientRect(),size=rotated?rect.height:rect.width;
    const dx=(e.clientX-(rect.left+rect.width/2))/(size*.34),dy=(e.clientY-(rect.top+rect.height/2))/(size*.34);
    const x=rotated?dy:dx,y=rotated?-dx:dy,length=Math.hypot(x,y);
    match.impact={x:length>1?x/length:x,y:length>1?y/length:y};
  }
  for(const id of ['impact','impact-left']){
    const element=$(id);
    element.onpointerdown=e=>{
      if(e.button!==0||drag&&drag.id!==e.pointerId||!match||match.isCPU()||inputBlocked()||match.replay||['break-alert','striking','moving','ended'].includes(match.phase))return;
      clearInspection();
      if(expanded&&largeImpact!==id){closeLargeImpact();largeImpact=id;element.classList.add('large-impact');return;}
      drag={kind:'impact',id:e.pointerId,element,relative:e.pointerType==='touch',start:point(e),startImpact:{...match.impact},impactRange:(expanded&&largeImpact===id?220:44)*.34};element.setPointerCapture(e.pointerId);impactMove(e);
    };
    element.onpointermove=impactMove;
    for(const event of ['pointerup','pointercancel'])element['on'+event]=e=>{if(drag?.kind==='impact'&&drag.id===e.pointerId)drag=null;};
  }
  document.addEventListener('pointerdown',e=>{
    if(!expanded||$('game-screen').hidden)return;
    if(!e.target.closest?.('#impact,#impact-left'))closeLargeImpact();
    if(e.target.closest?.('#modal,#idle-modal,#set-result,#again,.game-actions,#stamp-toggle,#stamp-menu'))return;
    pressedPointers.add(e.pointerId);updateGestureVisibility();
    if(e.pointerType==='touch'&&e.target===$('table')){
      const target=PoolViewLayout.expandedTouchTarget(point(e));
      if(target==='table')return;
      e.preventDefault();e.stopImmediatePropagation();
      if(target&&!$(target).disabled)$(target).onpointerdown({button:e.button,pointerId:e.pointerId,pointerType:e.pointerType,clientX:e.clientX,clientY:e.clientY,currentTarget:$(target)});
    }
  },true);
  for(const event of ['pointerup','pointercancel'])window.addEventListener(event,e=>{pressedPointers.delete(e.pointerId);updateGestureVisibility();},true);
  window.addEventListener('blur',()=>{pressedPointers.clear();boardPointer=null;trayPointer=null;updateGestureVisibility();});
  function updateGestureVisibility(){
    $('stage').classList.toggle('inspecting',!!touchInspection);
    $('stage').classList.toggle('gesture-active',expanded&&pressedPointers.size>0&&!!match&&match.phase!=='ended'&&$('modal').hidden&&$('idle-modal').hidden);
    const live=online?.live||match;
    $('stage').classList.toggle('shot-active',!!match&&(!!match.replay||['striking','moving','online-wait'].includes(match.phase)||
      (online&&['striking','moving','online-wait'].includes(live.phase))));
  }
  document.addEventListener('selectstart',e=>{if(!e.target.closest?.('input,textarea'))e.preventDefault();});
  document.addEventListener('dragstart',e=>{if(!e.target.closest?.('input,textarea'))e.preventDefault();});
  document.addEventListener('contextmenu',e=>{
    if(!e.target.closest?.('input,textarea'))e.preventDefault();
  });
  document.addEventListener('pointerdown',e=>{
    if(e.button!==2||!match||match.isCPU()||inputBlocked()||match.replay||$('game-screen').hidden||!$('modal').hidden||
      ['break-alert','striking','moving','ended'].includes(match.phase))return;
    clearInspection();
    const start=point(e);
    rightImpactDrag={id:e.pointerId,start,impact:{...match.impact}};
    e.preventDefault();
  },true);
  window.addEventListener('pointermove',e=>{
    if(!rightImpactDrag||rightImpactDrag.id!==e.pointerId||!match||!$('modal').hidden||
      ['break-alert','striking','moving','ended'].includes(match.phase))return;
    const p=point(e),x=rightImpactDrag.impact.x+(p.x-rightImpactDrag.start.x)/70;
    const y=rightImpactDrag.impact.y+(p.y-rightImpactDrag.start.y)/70;
    const length=Math.hypot(x,y);
    match.impact={x:length>1?x/length:x,y:length>1?y/length:y};
    e.preventDefault();
  },true);
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(rightImpactDrag?.id===e.pointerId)rightImpactDrag=null;
  },true);
  document.addEventListener('keydown',e=>{
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)){closeLargeImpact();clearInspection();}
    if(e.key==='Escape'){if(!$('modal').hidden)$('cancel').click();drag=null;rightImpactDrag=null;power=0;}
    if(e.target.tagName==='INPUT'||!match||match.isCPU()||inputBlocked()||!$('modal').hidden)return;
    if(match.replay||match.phase==='break-alert'||match.phase==='moving'||match.phase==='ended')return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();match.angle+=(e.key==='ArrowLeft'?-1:1)*.015;}
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();power=Math.max(0,Math.min(1,power+(e.key==='ArrowDown'?.05:-.05)));}
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();if(online)online.shoot(power||.35);else match.shoot(power||.35);power=0;sync();}
  });
  let lastUpdate=Date.now(),lastUI=0;
  function advanceSimulation(){
    const now=Date.now();
    const elapsed=Math.max(0,(now-lastUpdate)/1000);
    lastUpdate=now;
    if(online?.live){online.localPower=power;online.tick(elapsed);match=online.replay||online.live;audio.flush(match.soundEvents);}else if(match){match.update(elapsed,now);audio.flush(match.soundEvents);}
    if(match){audio.checkTime(online?.live||match,online?online.now():now);trails.update(match.state,now,['moving','replay-moving'].includes(match.phase));}else trails.clear();
  }
  // Rendering may stop in a hidden tab. A shared clock prevents double stepping.
  setInterval(advanceSimulation,100);
  document.addEventListener('visibilitychange',advanceSimulation);
  for(const event of ['pointerdown','pointerup','keydown','click']){
    document.addEventListener(event,e=>{
      if(e.target.closest?.('#undo'))return;
      advanceSimulation();
    },true);
  }
  function frame(now){
    if(pendingTableMove){tableMove(pendingTableMove);pendingTableMove=null;}
    advanceSimulation();
    updateGestureVisibility();
    if(match){
      if(['break-alert','striking','moving'].includes(match.phase)){power=0;drag=null;rightImpactDrag=null;closeLargeImpact();}
      if(online)online.drawPreview(draw);else draw();if(now-lastUI>100){sync();lastUI=now;}
    }
    requestAnimationFrame(frame);
  }
  let viewportResizePending=false;
  function queueViewportResize(){
    if(viewportResizePending)return;viewportResizePending=true;
    requestAnimationFrame(()=>{viewportResizePending=false;resize();});
  }
  window.addEventListener('resize',queueViewportResize);
  document.addEventListener('fullscreenchange',queueViewportResize);
  window.visualViewport?.addEventListener('resize',queueViewportResize);
  window.visualViewport?.addEventListener('scroll',queueViewportResize);
  for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>e.preventDefault(),{passive:false});
  document.addEventListener('touchmove',e=>{if(e.touches.length>1||!e.target.closest?.('input,textarea'))e.preventDefault();},{passive:false});
  resize();diagram();sync();
  for(const b of document.querySelectorAll('[data-mode]'))b.disabled=true;
  assets().then(()=>{
    ballRenderer=new PoolBallRenderer($('ball-layer'),textures,colors,error=>{rendererError=error;sync();});
    ballRenderer.resize(renderDensity);
    for(const b of document.querySelectorAll('[data-mode]'))b.disabled=false;
    requestAnimationFrame(frame);
  }).catch(error=>{setText($('title-message'),'Unable to initialize graphics. Check WebGL support and open via the local HTTP server.');console.error(error);});
})();
