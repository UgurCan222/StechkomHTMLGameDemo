import {createNetwork} from './net.js'
import {audio} from './audio.js'
const $=id=>document.getElementById(id)
const touch=matchMedia('(pointer:coarse)').matches
let prefs={voice:true,volume:.55,sensitivity:1,quality:touch?'low':'high',mute:false}
try{Object.assign(prefs,JSON.parse(localStorage.sonSinyal||'{}'))}catch{}
const save=()=>{
  try{localStorage.sonSinyal=JSON.stringify(prefs)}catch{}
  if(prefs.mute||!prefs.voice)audio.stopDialogue()
  audio.setVolume(prefs.mute?0:prefs.volume)
  $('sound').firstElementChild.innerHTML='<use href="#i-'+(prefs.mute?'muted':'audio')+'"/>'
}
save()
const cover=$('cover'),nav=document.querySelector('nav'),overlay=$('overlay')
const panel=$('panel')
let game,role='',page='',ticket=0,peerReady=false
function paintTitle(){
  const grit=document.createElement('canvas')
  grit.width=grit.height=350
  const brush=grit.getContext('2d')
  brush.fillRect(0,0,350,350)
  for(let i=0;i<9500;i++){
    brush.globalAlpha=Math.random()*.9
    brush.globalCompositeOperation='destination-out'
    const x=Math.random()*350,y=Math.random()*350,w=Math.random()**7*2+.4
    brush.fillRect(x,y,w,w*.74)
    if(i%29===0)for(let j=0;j<18;j++)brush.fillRect(x+j*.8,y+Math.random()*2-j*.35,Math.random()*2,.67)
  }
  document.documentElement.style.setProperty('--grit','url('+grit.toDataURL()+')')
  const canvas=$('dust'),c=canvas.getContext('2d')
  const sparks=Array.from({length:42},()=>[Math.random(),Math.random(),Math.random()])
  let last=0
  function glow(t){
    requestAnimationFrame(glow)
    if(cover.hidden||t-last<40)return
    last=t
    if(canvas.width!==innerWidth||canvas.height!==innerHeight){canvas.width=innerWidth;canvas.height=innerHeight}
    c.clearRect(0,0,innerWidth,innerHeight)
    for(let [x,y,v] of sparks){
      c.fillStyle='rgba(255,169,70,'+(.35+.32*Math.sin(t*.001+x*870))+')'
      c.beginPath();c.arc(((x+t*v*.000015)%1)*innerWidth*.55,((y+90-t*(.000019*v))%1)*innerHeight,.5+v**3*1.78,0,7);c.fill()
    }
  }
  glow(0)
}
paintTitle()
function best(){
  let level=0
  try{level=Number(localStorage.sonSinyalWave)}catch{}
  $('best').textContent=level>0?'REKOR  '+level:''
}
best()
document.addEventListener('pointerdown',e=>{
  audio.unlock()
  if(e.target.closest('button')&&!e.target.closest('#touch'))audio.fx('click')
},{capture:true})
$('sound').onclick=()=>{prefs.mute=!prefs.mute;save()}
$('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{message('Tam ekran açılamadı','Oyunu ayrı bir tarayıcı sekmesinde açıp tekrar dene.',back)}
}
const btn=(label,id,css='action')=>'<button class="'+css+'" id="'+id+'">'+label+'</button>'
const main=(label,id)=>btn(label,id,'action primary')
function show(key,head,html,footer='GERİ',onback=back){
  if(page==='settings'||key==='pause')audio.stopDialogue()
  page=key;overlay.hidden=false
  panel.innerHTML='<div class="eyebrow">SON SİNYAL &nbsp; // &nbsp; '+(role==='solo'?'TEK OYUNCU':role?'İKİ OYUNCU':'STECHKOM')+'</div><h2>'+head+'</h2><div class="stack">'+html+'<p id="feedback" role="status"></p>'+(footer?btn(footer,'back','sub'):'')+'</div>'
  if(footer)$('back').onclick=onback
  panel.scrollTop=0
}
function message(title,text,fn){
  show('message',title,'','TAMAM',fn)
  $('feedback').textContent=text
}
function hide(){page='';overlay.hidden=true;panel.innerHTML=''}
function menu(){
  audio.stopDialogue()
  ticket++;game?.stop();net.close();role='';peerReady=false
  best();hide();$('game').hidden=true;cover.hidden=nav.hidden=false
  if(location.hash)history.replaceState({},'',location.pathname+location.search)
}
function back(){if(game?.playing)pause();else menu()}
function keys(){
  const list=[['Hareket','W A S D'],['Koş / Zıpla','Shift / Boşluk'],['Ateş / Nişan','Sol / Sağ tık'],['Şarjör / Atış modu','R / V'],['M4A1 / MP5 / M870 / AWM','1 / 2 / 3 / 4'],['Çömel / Ayağa kalk','C'],['Bomba nişan al / Fırlat','G bas / bırak'],['Konum işaretle','Q'],['Ele geçir / Bin / İn','E'],['Sür / Hızlan','WASD / Shift'],['Bot ve zırhlıda öne bak','Boşluk'],['Helikopter yüksel / alçal','Boşluk / C'],['Helikopterde öne bak','R'],['Karakol / İkmal / Canlandır','E'],['Harita','M'],['Sonraki dalga · Oda sahibi','N'],['Sarıl / Sohbet / Ada bilgisi','F / J / K'],['Mesaj yaz / Gönder','T / Enter'],['Konuştuğun kişiyi değiştir · Tek oyuncu','L'],['Sohbeti gizle / göster','B'],['İlk yardım','H'],['Menü','Esc']]
  show('keys','KONTROLLER','<p>Kumsaldan güneybatıya giden yolu takip et. Batıya dönünce Kartal Üssü’nün girişini göreceksin. Pistteki helikopteri E ile al. Hasar verip yere indirdiğin düşman helikopterlerini de kullanabilirsin. İlk binen sürer, ikinci binen ateş eder. Tek başınaysan ikisini de yaparsın.</p><div>'+list.map(([k,v])=>'<div class="key">'+k+'<b>'+v+'</b></div>').join('')+'</div>'+(touch?'<p>Soldaki çubukla yürü, sağda sürükleyerek bak. ADS nişan alır, + iyileştirir. G ile bombayı hedefleyip bırak, C ile çömel.</p>':''))
}
function settings(){
  show('settings','AYARLAR','<label>Görüntü kalitesi<select id="quality"><option value="high">Yüksek</option><option value="medium">Orta</option><option value="low">Düşük</option></select></label><label>Hassasiyet<input id="sens" type="range" min=".2" max="2.5" step=".05"></label><label>Ses düzeyi<input id="vol" type="range" min="0" max="1" step=".05"></label><label>Türkçe diyalog sesi<select id="voice"><option value="yes">Açık</option><option value="no">Kapalı</option></select></label><div id="samples"><button class="sub" id="adaVoice">▶ ADA</button><button class="sub" id="denizVoice">▶ DENİZ</button></div><button class="sub" id="restore">VARSAYILANA DÖN</button><div class="credits"><a href="assets/gun/CREDITS.txt" target="_blank" rel="noopener">Silah ve eller</a><a href="assets/soldiers/CREDITS.txt" target="_blank" rel="noopener">Askerler</a><a href="assets/world/CREDITS.txt" target="_blank" rel="noopener">Adalar</a><a href="assets/companions/CREDITS.txt" target="_blank" rel="noopener">Ada ve Deniz</a><a href="assets/voices/CREDITS.txt" target="_blank" rel="noopener">Sesler</a></div>','BİTTİ')
  $('voice').value=prefs.voice?'yes':'no'
  $('voice').onchange=e=>{prefs.voice=e.target.value==='yes';save()}
  const preview=(who,id)=>{
    if(prefs.mute||!prefs.volume){$('feedback').textContent='Örneği dinlemek için ses düzeyini yükselt.';return}
    $('feedback').textContent=''
    audio.unlock();audio.dialogue(who,id)
  }
  $('adaVoice').onclick=()=>preview(0,1)
  $('denizVoice').onclick=()=>preview(1,4)
  $('quality').value=prefs.quality
  $('quality').onchange=e=>{prefs.quality=e.target.value;save();game?.resize();if(game?.playing)$('feedback').textContent='Çözünürlük değişti. Ada ayrıntıları yeni oyunda güncellenir.'}
  $('sens').value=prefs.sensitivity;$('vol').value=prefs.mute?0:prefs.volume
  $('sens').oninput=e=>{prefs.sensitivity=+e.target.value;save()}
  $('vol').oninput=e=>{prefs.volume=+e.target.value;prefs.mute=!prefs.volume;save()}
  $('restore').onclick=()=>{Object.assign(prefs,{voice:true,volume:.55,sensitivity:1,mute:false,quality:touch?'low':'high'});save();game?.resize();settings()}
}
function pause(){
  if(!game?.playing)return
  game.pause()
  show('pause',role==='solo'?'DURAKLATILDI':'OYUN MENÜSÜ',(role!=='solo'?'<p>Oyun devam ediyor. Oda kodu &nbsp; <b>'+net.code+'</b></p>':'')+main('DEVAM ET','resume')+btn('AYARLAR','options')+btn('KONTROLLER','controls'),'ANA MENÜYE DÖN',confirmLeave)
  $('resume').onclick=resume;$('options').onclick=settings;$('controls').onclick=keys
}
function confirmLeave(){
  show('exit','GÖREVDEN AYRIL','<p>'+(role==='host'?'Oda kapanacak ve arkadaşının bağlantısı kesilecek.':'Bu görevdeki ilerlemen kaybolacak.')+'</p>'+main('GÖREVDEN AYRIL','exit'),'VAZGEÇ',pause)
  $('exit').onclick=menu
}
function resume(){hide();game.resume()}
function end(s,id){
  const me=s.players[id]
  const record=Number($('best').textContent.match(/\d+/)?.[0]||0)
  const time=Math.floor(s.clock/60)+':'+String(Math.floor(s.clock%60)).padStart(2,'0')
  show('end',s.wave+'. DALGA','<p>'+(s.wave>record?'Yeni dalga rekoru! ':'')+'Sinyal kesildi. Bir sonraki denemende saldırı yönleri değişecek.</p><div class="key">Tamamlanan dalga<b>'+(s.wave-1+(s.rest>0?1:0))+'</b></div><div class="key">Etkisiz hâle getirdiğin düşman<b>'+me.kills+'</b></div><div class="key">Ele geçirdiğin araç<b>'+me.captures+'</b></div><div class="key">İsabet oranı<b>%'+Math.round(me.hits/Math.max(me.shots,1)*100)+'</b></div><div class="key">Kafadan vuruş<b>'+me.heads+'</b></div><div class="key">Hayatta kalma süren<b>'+time+'</b></div>'+(role==='guest'?'<p>Oda sahibinin yeniden başlatması bekleniyor.</p>':main('YENİDEN OYNA','again')),'ANA MENÜ',menu)
  best()
  if($('again'))$('again').onclick=()=>start(true)
}
function multi(){
  role='host'
  show('multi','İKİ OYUNCU','<p>Bir oda kur ve altı karakterli kodu arkadaşına gönder. Aynı helikoptere, bota veya zırhlıya binin. Biriniz sürerken diğeriniz silahı kullansın.</p>'+main('ODA KUR','host')+btn('KODLA KATIL','join'))
  $('host').onclick=()=>connect(true)
  $('join').onclick=()=>join()
}
function join(code=''){
  role='guest'
  show('join','ODAYA KATIL','<input type="text" id="room" maxlength="6" placeholder="ODA KODU" aria-label="Oda kodu" autocomplete="off" spellcheck="false">'+main('KATIL','enter'),'GERİ',multi)
  const input=$('room');input.value=code;input.focus()
  input.onkeydown=e=>{if(e.key==='Enter')$('enter').click()}
  $('enter').onclick=()=>connect(false,input.value)
}
const net=createNetwork({
  onJoin(){
    if(role==='host'){
      peerReady=true
      if(game?.playing)game.addGuest()
      if(page==='lobby')$('feedback').textContent='Arkadaşın bağlandı.'
    }
  },
  onLeave(){
    peerReady=false;game?.removeGuest()
    if(page==='lobby')$('feedback').textContent='Arkadaşın ayrıldı. Odaya tekrar katılabilir.'
  },
  onError(msg){
    if(role==='host'&&game?.playing){role='solo';game.goSolo();return}
    menu();message('BAĞLANTI KESİLDİ',msg,menu)
  },
  onData(d){game?.receive(d)}
})
async function connect(host,code='',online=false){
  const t=++ticket
  show('connecting','BAĞLANIYOR','<div class="progress"></div>','İPTAL',menu)
  try{
    if(host)await net.host(online)
    else await net.join(code)
    if(t!==ticket)return
    lobby()
  }catch(err){
    if(t!==ticket)return
    if(host)multi();else join(code)
    $('feedback').textContent=err.message
  }
}
function lobby(){
  const owner=role==='host'
  const local=net.mode==='relay'
  show('lobby',owner?'ODA HAZIR':'BAĞLANDIN','<div class="code">'+net.code+'</div><p>'+(owner?(local?'Yerel ağ odası. Arkadaşın da senin bilgisayarındaki sunucu adresini açmalı.':'Oda kodunu arkadaşına gönder. Sen oyundayken de katılabilir.'):'Göreve gir ve oda sahibini bekle.')+'</p>'+main('GÖREVE GİR','begin')+(owner?btn('DAVETİ KOPYALA','copy')+(local?btn('İNTERNET ODASI KUR','online','sub'):''):''),'ODADAN AYRIL',menu)
  $('begin').onclick=()=>start()
  if(peerReady)$('feedback').textContent='Arkadaşın bağlandı.'
  if($('copy'))$('copy').onclick=async()=>{
    const url=new URL(location.href)
    url.hash='oda='+net.code
    const value=/^(localhost|127\.0\.0\.1)$/.test(url.hostname)?net.code:url.href
    try{await navigator.clipboard.writeText(value);$('feedback').textContent=value===net.code?'Kod kopyalandı.':'Davet bağlantısı kopyalandı.'}
    catch{$('feedback').textContent=value}
  }
  if($('online'))$('online').onclick=()=>{net.close();peerReady=false;connect(true,'',true)}
}
async function start(restart=false){
  const t=++ticket
  nav.hidden=true
  show('loading','KARANLIK ADALARI','<p>M ile haritayı aç. Batıdaki Kartal Üssü’nde iki helikopter var. E ile bin, Boşluk ile yüksel, C ile alçal. Dalga sonunda hazır olduğunda N’ye bas.</p><div class="progress"></div><small id="loadingState">ADA VE MODELLER YÜKLENİYOR</small>','')
  try{
    const module=await import('./game.js')
    if(t!==ticket)return
    if(!game)game=module.createGame({net,prefs,pause,end,touch})
    await game.start(role,restart)
    if(t!==ticket)return
    cover.hidden=true;$('game').hidden=false;game.resize()
    hide();game.resume()
  }catch(e){
    console.error(e);menu()
    message('OYUN AÇILAMADI',e.message.includes('WebGL')?'WebGL 2 kullanılamıyor. Tarayıcıda donanım hızlandırmasını açıp tekrar dene.':'Oyun dosyaları açılamadı. Sayfayı yenileyip tekrar dene. '+e.message,menu)
  }
}
$('multi').onclick=multi;$('solo').onclick=()=>{role='solo';start()};$('settings').onclick=settings;$('keys').onclick=keys
$('pauseButton').onclick=pause
addEventListener('keydown',e=>{
  if(e.target?.id==='say')return
  if((e.code==='Escape'||e.code==='KeyP'&&game?.playing)&&!e.repeat){
    if(page==='pause')resume()
    else if(page&&page!=='end'&&page!=='loading')$('back')?.click()
    else if(!page&&game?.playing)pause()
  }
})
const hash=location.hash.match(/^#oda=([A-Z2-9]{6})$/i)
if(hash)join(hash[1])
addEventListener('hashchange',()=>{
  const invite=location.hash.match(/^#oda=([A-Z2-9]{6})$/i)
  if(invite&&!game?.playing){ticket++;net.close();peerReady=false;join(invite[1])}
})