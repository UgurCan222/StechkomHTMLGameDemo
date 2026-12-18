import {createCompanion} from './companions.js'

const $=id=>document.getElementById(id)
const {hypot,min,max,cos,sin,atan2,abs}=Math
import {audio} from './audio.js'
const line=(id,text)=>({id,text})
const names=['ADA','DENİZ']
const greetings=[
  [line(1,'Seni gördüm ya, şimdi içim rahat. Gel, biraz böyle kalalım.'),line(2,'Kıyıda ayak seslerini duydum. Sen olduğunu hemen anladım.'),line(3,'Yanımdayken şu adanın sessizliğini seviyorum. Seni özledim.')],
  [line(4,'Nihayet! Ne kadar merak ettim seni. Sıkı sarıl bana.'),line(5,'Sana bir sır vereyim mi? Daha gider gitmez özledim seni.'),line(6,'Bir dahaki sefere beni de götür. Seni beklemek uçmaktan çok daha zor.')]
]
const stories=[
  [line(7,'Köyde bir verandam var. Sabahları iki fincan kahve koyuyorum artık. Birini senin için.'),line(8,'Bugün kıyıda mavi bir deniz kabuğu buldum. Cebime atarken aklıma sen geldin.'),line(9,'Yanımda kalır mısın biraz daha? Seninle konuşurken saatleri unutuyorum.'),line(10,'Fenerin tepesinden üç adayı birden görebiliyorsun. İlk randevumuz orada olsun mu?'),line(11,'Sana âşık oldum. Bunu her gelişinde biraz daha iyi anlıyorum.')],
  [line(12,'Uçuştan önce bir şarkı mırıldanırım hep. Son günlerde şarkının sözlerinde sen varsın.'),line(13,'İnci Sahili’nde yarışalım mı? Kaybeden kazanana dondurma ısmarlar.'),line(14,'Ben eskiden tek başıma uçardım. Şimdi yanımdaki koltuğu sana ayırıyorum.'),line(15,'Bir akşam telsizi kapatıp sahilde dans edelim mi? Sadece sen ve ben.'),line(16,'Şaka yapmıyorum bu kez. Sana gerçekten âşık oldum.')]
]
const tips=[
 line(17,'Başladığın kumsalın batısında Kartal Üssü var. İki helikopter de hangarların önünde. Haritada H işaretini bul.'),
 line(18,'Mercan Limanı ana adanın doğusunda. Oradan kuzeydoğuya bakınca İnci Sahili’ni görürsün.'),
 line(19,'Palmiye Köyü’ne giden yolu güneye doğru takip et. Meydandan geçerken evlerin arasına bak.'),
 line(20,'Güneydoğu adasındaki tersaneye botla gidebilirsin. Kıyıda vinçleri göreceksin.'),
 line(21,'Helikopterde biri pilot koltuğuna otursun. İkinci binen makineli tüfeği devralır. Aşağıyı gözden kaçırmayın.')
]
function normalize(s){
  return s.trim().toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i')
}
export function createCamp(scene,heightAt,sim,input,prefs){
  const panel=$('camp'),form=$('talk'),field=$('say'),options=$('responses'),relation=$('relation')
  const actors=names.map((_,i)=>{
    const model=createCompanion(i)
    scene.add(model.root)
    model.root.visible=false
    return {...model,affinity:0,story:0,tip:0}
  })
  let wave=0,now=0,who=0,me=0,radio=false,busy=true,until=0,leaving=false,duo=false,hidden=false
  function finishTyping(){
    field.blur();field.value='';form.hidden=true;options.hidden=false
  }
  function hide(){
    if(wave)audio.stopDialogue()
    panel.hidden=true;finishTyping();$('hud').classList.remove('atRest')
    document.body.classList.remove('inCamp')
    for(const a of actors)a.root.visible=false
    wave=0;busy=true;leaving=false;hidden=false
  }
  function reset(){
    hide()
    for(const a of actors){a.affinity=0;a.story=0;a.tip=0}
  }
  function speak({id,text},affection=false,stat=''){
    const a=actors[who]
    if(affection)a.affinity=min(5,a.affinity+1)
    $('speaker').textContent=names[who]+(radio?'  /  TELSİZ':'')
    relation.textContent='♥'.repeat(a.affinity)+'♡'.repeat(5-a.affinity)
    $('speech').textContent=text+(stat?'  ·  '+stat:'')
    if(prefs.voice&&!prefs.mute&&!document.hidden)audio.dialogue(who,id,radio)
    until=now+min(6,1.1+text.length*.046)
  }
  function greet(){
    speak(radio?line(22,'Sesini duyunca rahatladım. Karaya çıkıp araçtan indiğinde yanına gelirim.'):greetings[who][(wave-1)%3])
  }
  function hug(){
    const a=actors[who]
    if(radio){speak(line(23,'Keşke şimdi yanımda olsan. Karaya çıkınca sana sımsıkı sarılacağım.'));return}
    a.again=true
    speak(a.affinity>=3?line(24,'Seni seviyorum. Biraz daha kal böyle.'):who?line(25,'Bir sarılma daha mı? Tam da bunu isteyecektim.'):line(26,'Gel… Kalbimin nasıl attığını duyuyor musun?'),true)
  }
  function chat(){
    const a=actors[who]
    speak(stories[who][a.story++%stories[who].length],true)
  }
  function tip(){
    const a=actors[who]
    speak(tips[a.tip++%tips.length])
  }
  function answer(text){
    const m=normalize(text)
    if(!m)return
    const a=actors[who]
    if(/saril|kucak/.test(m))return hug()
    if(/sevmiyor|istemiyor|birak|dur artik|git buradan/.test(m)){a.again=false;a.hold=0;speak(line(27,'Tamam, sana biraz alan bırakayım. Hazır olduğunda buradayım.'));return}
    if(/seviyor|sever misin|as(ik|ig)|askim|kalbim/.test(m))return speak(who?line(28,'Sana âşığım. Telsizde sesini duyduğum an bile gülümsüyorum.'):line(29,'Ben de seni seviyorum. Şu kıyıda elini tutup sabaha kadar yürümek istiyorum.'),true)
    if(/ozled|guzel|tatli|harika|canim|begen/.test(m))return speak(who?line(30,'Beni utandırmayı başardın. Seni çok özledim.'):line(31,'Yüzüm kızardı bak. İyi ki varsın.'),true)
    if(/selam|merhaba|gunaydin|naber|nasilsin|ne haber/.test(m))return speak(who?line(32,'Selam! Seni görünce kendime geldim. Sen iyi misin?'):line(33,'Merhaba sevgilim. Şimdi iyiyim. Günün nasıl geçti?'),true)
    if(/kimsin|adin ne|kendin|mesleg/.test(m))return speak(who?line(34,'Ben Deniz. Kartal’da yıllarca pilotluk yaptım. Bir gün sana da ilk uçuşumu anlatırım.'):line(35,'Ben Ada. Palmiye Köyü’nde büyüdüm. Buralardaki her patikayı bilirim.'))
    if(/uzgun|kotuyum|kork|yorgun|yoruld|yaral/.test(m))return speak(line(36,'Bir yere gitmiyorum. Yanımda dinlen, acelemiz yok. Dilersen sana sarılayım.'),true)
    if(/kac (tane )?(kisi|asker|dusman)|skor|kac (kisi )?oldurdum/.test(m))return speak(line(37,'Telsizden takip ettim. Bu dalgayı da atlattık.'),false,'Etkisiz hâle getirdiklerin  '+sim.s.players[me].kills)
    if(/hangi silah|silahlar|mermi|tufek|nisan al/.test(m))return speak(line(38,'Yakın mesafede pompalıyı, uzun mesafede AWM’yi dene. Dört silahın arasında 1’den 4’e kadar tuşlarla geçiş yapabilirsin.'))
    if(/helikopter|ucus|ucal|kartal|pilot/.test(m))return speak(tips[0])
    if(/aciktim|kahve|yemek|dondurma|kahvalti/.test(m))return speak(who?line(39,'İnci Sahili’nde bir kafe biliyorum. Dondurması nefis. Seni oraya götüreyim mi?'):line(40,'Köydeki evime gidelim. Bahçede kahve içeriz, biraz da denizi seyrederiz.'),true)
    if(/liman|inci|tersane|koy|ada|nerede|botla/.test(m))return speak(tips[/tersane|botla/.test(m)?3:/koy/.test(m)?2:1])
    if(/kacinci dalga|dalga kac/.test(m))return speak(line(41,'Bir sonraki dalgaya kadar biraz nefes alabiliriz.'),false,'Tamamlanan dalga  '+wave)
    if(/dalga|basla|hazir/.test(m))return speak(me?line(42,'Oda sahibi N’ye basınca yeni dalga başlayacak. O zamana kadar güvendeyiz.'):line(43,'Hazır olunca yazı alanını kapatıp N’ye bas. O zamana kadar yanındayım.'))
    if(/dans|sarki|muzik/.test(m))return speak(who?line(44,'Şu eski radyoyu bulalım. Epeydir seninle dans etmek istiyordum.'):line(45,'Duyuyor musun? Rüzgâr palmiyelerin yapraklarını kıpırdatınca eski bir şarkıyı hatırlıyorum.'),true)
    if(/evet|olur|tamam|tabii|soz|randevu/.test(m))return speak(who?line(46,'Anlaştık. Bu kez sözünden dönmek yok!'):line(47,'O zaman sözleştik. Bunu duymak çok güzel.'),true)
    if(/hosca|bay bay|gorusuruz|kendine iyi/.test(m))return speak(line(48,'Görüşürüz sevgilim. Dönüşünü bekleyeceğim.'))
    if(/tesek|sag ?ol/.test(m))return speak(line(49,'Her zaman. İkimiz de buradayız, en güzeli bu.'),true)
    if(/konus|anlat|sohbet/.test(m))return chat()
    speak([line(50,'Tam anlayamadım. Bir daha söylesene?'),line(51,'Beni mi merak ettin? İstersen sana kendimden bahsedeyim.'),line(52,'Biraz dalmışım. Bana adayı ya da uçuşları sorabilirsin.')][a.story++%3])
  }
  function action(i){
    if(busy||panel.hidden||!form.hidden)return
    if(i===0)hug()
    if(i===1)chat()
    if(i===2)tip()
    if(i===3){
      input.clear();options.hidden=true;form.hidden=false
      field.focus({preventScroll:true})
    }
    if(i===4&&!duo){
      actors[who].hold=0;actors[who].again=false;who=1-who
      actors[who].angle=actors[1-who].angle
      actors[1-who].angle+=who?.8:-.8
      $('switchTalk').textContent='L · '+(who?'Ada':'Deniz')
      greet()
    }
  }
  options.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>action(i))
  form.onsubmit=e=>{e.preventDefault();const text=field.value;finishTyping();answer(text)}
  field.onkeydown=e=>{
    e.stopPropagation()
    if(e.code==='Escape'){e.preventDefault();finishTyping()}
  }
  document.onkeydown=e=>{
    if(busy||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target===field||!$('overlay').hidden)return
    if(e.code==='KeyB'){hidden=!hidden;panel.hidden=hidden}
    const i=['KeyF','KeyJ','KeyK','KeyT','KeyL'].indexOf(e.code)
    if(i!==-1){e.preventDefault();action(i)}
  }
  function safe(x,z){
    const y=heightAt(x,z)
    return y>.015&&sim.clear(x,z,.19)&&!sim.fleet.blocked(x,y,z,.2)
  }
  function approach(p,angle,side){
    let best=0,dir=angle
    for(const offset of [0,.48,-.48,.95,-.95,1.5,-1.5,2.3,-2.3,3.14]){
      const turn=angle+offset
      let d=.34
      while(d<5.4&&safe(p.x-sin(turn)*d,p.z-cos(turn)*d))d+=.25
      if(d>best){best=d;dir=turn}
      if(d>=(side?2.2:3.9))break
    }
    return {dir,distance:max(.55,best-.32)}
  }
  function arrive(a,p,local,side){
    const angle=p.yaw+(side?-.72:0)
    const {dir,distance}=approach(p,angle,side)
    if(local){input.stand();input.face(dir,-.13)}
    const d=min(side?4:5,distance)
    const x=p.x-sin(dir)*d,z=p.z-cos(dir)*d
    a.root.position.set(x,heightAt(x,z),z)
    a.root.rotation.y=dir
    a.root.visible=true;a.angle=dir;a.hold=0;a.again=!side;a.walk=0
  }
  function step(a,p,dt,local,side,remaining){
    const obj=a.root
    if(!p?.hp||p.vid||heightAt(p.x,p.z)<.04){obj.visible=false;return}
    const pos=obj.position
    if(!obj.visible||hypot(p.x-pos.x,p.z-pos.z)>11){
      if(leaving)return
      arrive(a,p,local,side)
    }
    let reach=hypot(p.x-pos.x,p.z-pos.z)
    if(leaving){
      a.again=false;a.hold=0
    }else if(a.again&&reach<=.41){
      a.again=false;a.hold=now+1.68
    }
    if(reach>2.6&&p.move>.4){
      a.angle=atan2(p.x-pos.x,p.z-pos.z)
      a.hold=0
    }
    const embrace=now<a.hold
    const d=leaving?1.55+max(0,1.1-remaining)*4:side?1.93:(a.again||embrace)?.355:1.21
    const x=p.x-sin(a.angle)*d,z=p.z-cos(a.angle)*d
    const dx=x-pos.x,dz=z-pos.z,len=hypot(dx,dz)
    const speed=leaving?3.6:reach>3.6?2.3:1.78
    const f=min(1,dt*speed/max(.001,len))
    let X=pos.x+dx*f,Z=pos.z+dz*f
    if(safe(X,Z)){
      pos.set(X,heightAt(X,Z),Z)
    }else if(!leaving&&len>.18){
      const {dir}=approach(p,a.angle,side)
      if(abs(dir-a.angle)>.1)a.angle=dir
      else if(reach>2.5)obj.visible=false
    }
    const face=atan2(p.x-pos.x,p.z-pos.z)+(leaving&&remaining<.92?Math.PI:0)
    const delta=face-obj.rotation.y
    obj.rotation.y+=atan2(sin(delta),cos(delta))*min(1,dt*10)
    a.walk=min(1,len*3)
    a.update(dt,{walk:a.walk,hug:!leaving&&!side&&reach<.86&&(embrace||a.again)?min(1,(.86-reach)*2.8):0,
      talk:local&&reach<2.5&&!leaving&&(audio.speaking()||now<until)?1:0,
      mouth:local?audio.mouth():0,wave:leaving&&remaining>.87?1:0})
  }
  function update(dt,s,id,camera,keys,paused){
    if(!s.rest){if(wave)hide();return}
    const p=s.players[id]
    if(!p)return
    me=id;now=s.clock
    const remote=!!p.vid||heightAt(p.x,p.z)<.04
    if(wave!==s.wave||duo!==!!s.players[1]){
      hide();wave=s.wave;duo=!!s.players[1];who=duo?id:(wave-1)%2;radio=remote
      for(const a of actors)a.affinity=min(5,a.affinity+1)
      $('switchTalk').hidden=duo;$('switchTalk').textContent='L · '+(who?'Ada':'Deniz')
      greet()
    }else if(remote!==radio&&!leaving){radio=remote;greet()}
    if(s.leaving&&!leaving){
      leaving=true;finishTyping();hidden=false
      speak(who?line(53,'Sağ salim dön!'):line(54,'Kendine dikkat et!'))
    }
    busy=leaving||!!keys.map||paused
    if(busy&&!form.hidden)finishTyping()
    panel.hidden=!!keys.map||paused||hidden
    options.hidden=leaving||!form.hidden
    $('hud').classList.toggle('atRest',!panel.hidden)
    document.body.classList.toggle('inCamp',!panel.hidden&&!radio)
    for(const [i,a] of actors.entries()){
      const target=duo?s.players[i]:p
      step(a,target,dt,i===who,!duo&&i!==who,s.leaving-now)
    }
  }
  return {update,reset}
}