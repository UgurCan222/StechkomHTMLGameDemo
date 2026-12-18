// Effects and reflections are synthesized locally. Dialogue uses bundled audio. Time is in seconds.
let ctx, mix, volume = .75, output, echo, hiss;
let outdoors = false, shore, birds, rotorLevel = 0, helicopter;
const rifles = [];
const tau = Math.PI * 2;
const random = (a, b) => a + Math.random() * (b - a);
const noise = () => 2 * Math.random() - 1;
const clamp = n => Math.max(0, Math.min(1, Number(n) || 0));

function mono(seconds, sample) {
  const rate = Math.min(ctx.sampleRate, 48000);
  const buf = ctx.createBuffer(1, Math.ceil(seconds * rate), rate);
  const samples = buf.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = sample(i / rate, rate);
  return buf;
}

function gain(level, destination = mix) {
  const g = ctx.createGain();
  g.gain.value = level;
  g.connect(destination);
  return g;
}

function pan(x, destination = mix) {
  if (!x || !ctx.createStereoPanner) return destination;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.min(1, Math.max(-1, x));
  p.connect(destination);
  return p;
}

function filter(type, hz, q, destination) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  f.connect(destination);
  return f;
}

function envelope(at, level, attack, duration, destination) {
  const g = gain(0, destination);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + attack);
  g.gain.exponentialRampToValueAtTime(.00001, at + duration);
  return g;
}

function tone(hz, endHz, level, duration, delay = 0, attack = .002, destination = mix, type = 'sine') {
  const at = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, at);
  if (endHz !== hz) o.frequency.exponentialRampToValueAtTime(endHz, at + duration * .55);
  o.connect(envelope(at, level, attack, duration, destination));
  o.start(at);
  o.stop(at + duration);
}

function rustle(hz, q, level, duration, delay = 0, attack = .003, destination = mix, endHz = hz) {
  const at = ctx.currentTime + delay;
  const source = ctx.createBufferSource();
  source.buffer = hiss;
  const amp = envelope(at, level, attack, duration, destination);
  const f = filter('bandpass', hz, q, amp);
  if (hz !== endHz) f.frequency.exponentialRampToValueAtTime(endHz, at + duration * .65);
  source.connect(f);
  source.start(at, random(0, 3 - duration), duration);
}

// A short high-frequency crack, turbulent blast and the slower pressure wave.
function rifleSample() {
  let low = 0, middle = 0, bass = 0, air = 0;
  const pitch = random(.9, 1.1);
  return mono(.53, (t, rate) => {
    const r = noise(), dt = tau / rate;
    air += Math.min(.97, dt * 5200) * (r - air);
    middle += dt * 1030 * (r - middle);
    low += dt * 190 * (r - low);
    bass += dt * 40 * (r - bass);
    const crack = (r - middle) * 1.6 * Math.exp(-t * 220) + (air - middle) * .65 * Math.exp(-t * 66);
    const blast = (middle - low) * 4 * Math.exp(-t * 29);
    const body = (low - bass) * 7.3 * Math.exp(-t * 17);
    const thump = Math.sin(tau * pitch * (73 * t + 2.9 * (1 - Math.exp(-t * 39)))) * .72 * Math.exp(-t * 25);
    const bolt = t < .046 ? 0 : (air + middle) * .29 * Math.exp(-190 * (t - .046));
    const x = (crack + blast + body + thump + bolt) * Math.min(t * 2800, 1);
    return x / Math.sqrt(1 + x * x);
  });
}

// Independent early reflections off rock and a diffuse, darker jungle tail.
function createReflections() {
  const rate = ctx.sampleRate;
  const ir = ctx.createBuffer(2, Math.floor(rate * 1.34), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = ir.getChannelData(channel);
    for (const [arrival, strength] of [[.041, .20], [.107, -.14], [.215, .11], [.346, -.065], [.53, .04]]) {
      data[Math.floor((arrival + random(-.005, .005)) * rate)] = strength;
    }
    for (let k = Math.floor(.054 * rate); k < data.length; k++) {
      data[k] += noise() * .008 * Math.exp(-4.7 * (k / rate - .05));
    }
  }
  const convolver = ctx.createConvolver();
  convolver.normalize = false;
  convolver.buffer = ir;
  convolver.connect(mix);
  return filter('lowpass', 2400, -.5, convolver);
}

function shot(distance = 0, direction = 0) {
  if (!ctx || !volume) return;
  const d = Math.max(0, distance);
  const gun = ctx.createBufferSource();
  gun.buffer = rifles[Math.floor(Math.random() * rifles.length)];
  gun.playbackRate.value = random(.95, 1.04) * (d ? .94 : 1);
  const level = d ? .52 / (1 + d * .047) : .86;
  const g = gain(level, pan(direction));
  g.connect(echo);
  gun.connect(d ? filter('lowpass', 10200 / (1 + d * .083), -.5, g) : g);
  gun.start();
  if (!d) {
    rustle(4100, 1.2, .13, .072, .074);
    tone(2450, 2040, .021, .065, .075);
  }
}

function flock() {
  if (!shore) return;
  const side = pan(random(-.95, .95), shore.gain);
  const base = random(930, 2350);
  const count = Math.floor(random(2, 5));
  for (let i = 0; i < count; i++) {
    const t = i * .165 + random(0, .035);
    const f = base * random(.88, 1.08);
    const finish = f * (i === count - 1 ? .74 : 1.42);
    tone(f, finish, .009, .18, t, .031, side);
    tone(2 * f, 2 * finish, .002, .15, t, .025, side);
  }
  birds = setTimeout(flock, random(4200, 11000));
}

function fadeOut(group) {
  if (!group) return;
  group.gain.gain.setTargetAtTime(0, ctx.currentTime, .1);
  for (const node of group.sources) node.stop(ctx.currentTime + .7);
}

function ambience(playing) {
  outdoors = !!playing;
  if (!ctx || !!shore === outdoors) return;
  if (!outdoors) {
    clearTimeout(birds);
    fadeOut(shore);
    shore = null;
    return;
  }
  const group = shore = { gain: gain(0), sources: [] };
  group.gain.gain.setTargetAtTime(1, ctx.currentTime, .58);
  // Offsetting playback rates avoids a common loop point across the surf layers.
  function wind(hz, q, amount, sweep, side, speed) {
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    source.playbackRate.value = speed;
    const level = gain(amount, pan(side, group.gain));
    source.connect(filter('bandpass', hz, q, level));
    const swell = ctx.createOscillator();
    swell.frequency.value = sweep;
    swell.connect(gain(amount * .69, level.gain));
    source.start(0, random(0, 3));
    swell.start();
    group.sources.push(source, swell);
  }
  wind(143, .72, .18, .116, .35, .75);
  wind(960, .65, .056, .105, .58, .92);
  wind(3150, .85, .019, .139, -.17, 1.05);
  wind(470, .65, .065, .064, -.68, .81);
  birds = setTimeout(flock, 1500);
}

let blades;
function rotor(n) {
  const target = clamp(n);
  if (target === rotorLevel && (!!helicopter === (target > 0))) return;
  rotorLevel = target;
  if (!ctx) return;
  if (!rotorLevel) {
    fadeOut(helicopter);
    helicopter = null;
    return;
  }
  if (!helicopter) {
    let bass = 0, mid = 0, air = 0;
    blades ||= mono(2, (t, rate) => {
      const r = noise();
      bass += 1050 / rate * (r - bass);
      mid += 4100 / rate * (r - mid);
      air += 15000 / rate * (r - air);
      const phase = (19.5 * t + .018 * Math.sin(t * tau * 3)) % 1;
      const pulse = 24 * phase * (1 - phase) ** 8;
      const chop = pulse * (bass * 3 + mid * .9 + .14 * Math.sin(phase * tau * 3));
      const turbine = .033 * Math.sin(tau * (674 * t + .16 * Math.sin(tau * 39 * t)));
      const engine = .16 * Math.sin(tau * 78 * t) + .08 * Math.sin(tau * 117 * t);
      return (chop + turbine + engine + air * .18) * Math.min(1, t * 500, (2 - t) * 500);
    });
    const source = ctx.createBufferSource();
    source.buffer = blades;
    source.loop = true;
    helicopter = { gain: gain(0), sources: [source] };
    source.connect(helicopter.gain);
    source.start();
  }
  helicopter.gain.gain.setTargetAtTime(.43 * rotorLevel, ctx.currentTime, .13);
  helicopter.sources[0].playbackRate.setTargetAtTime(.944 + .072 * rotorLevel, ctx.currentTime, .16);
}

let drive,cycles
function engine(level,speed,boat=false){
  if(!ctx)return
  if(level<=0){if(drive){fadeOut(drive);drive=null}return}
  if(!drive){
    let f=0
    cycles ||= mono(2,(t,rate)=>{
      f+=950/rate*(noise()-f)
      const phase=t*tau*43+.12*Math.sin(t*tau*1.5)
      const swish=.28+.26*Math.sin(phase*.5)
      return (Math.sin(phase)*.42+Math.sin(phase*2)*.26+Math.sin(phase*3)*.09+f*swish*3)*Math.min(1,t*500,(2-t)*500)
    })
    const loop=ctx.createBufferSource()
    loop.buffer=cycles;loop.loop=true
    drive={gain:gain(0),sources:[loop]}
    loop.connect(drive.gain);loop.start()
  }
  const rpm=(boat?1.21:.9)+Math.min(1,Math.abs(speed)/21)*1.25
  drive.gain.gain.setTargetAtTime(level*(boat?.21:.26),ctx.currentTime,.1)
  drive.sources[0].playbackRate.setTargetAtTime(rpm,ctx.currentTime,.16)
}
function clack(time, pitch, level) {
  rustle(2550 * pitch, 1, .27 * level, .105, time);
  rustle(675 * pitch, 1.2, .37 * level, .14, time + .013);
  tone(1350 * pitch, 1090 * pitch, .041 * level, .086, time);
  tone(2860 * pitch, 2820 * pitch, .024 * level, .092, time + .013);
}

function score(win) {
  const melody = win ? [294, 370, 440, 587, 740] : [293, 220, 196, 147];
  melody.forEach((hz, i) => {
    const t = i * (win ? .14 : .245);
    tone(hz, hz, .078, 2.25, t, .048);
    tone(hz * 1.003, hz * 1.003, .048, 2.45, t, .067, pan(i % 2 ? .5 : -.5), 'triangle');
    tone(hz * .5, hz * .5, .054, 2.9, t, .16);
  });
  tone(125, 45, .21, 2);
  rustle(880, .55, .059, 2.5, 0, .4, mix, 130);
}

function fx(name) {
  if (!ctx || !volume) return;
  switch (name) {
    case 'pump':
      tone(87,24,.36,.45);rustle(530,1.1,1.27,.37)
      clack(.19,.74,.91);clack(.4,.9,.73)
      break
    case 'bolt':
      tone(137,36,.41,.79);rustle(510,.88,.91,.72,.1,.003,echo,151)
      clack(.31,.88,.75);clack(.66,1.05,.8)
      break
    case 'mounted':
      tone(107,37,.3,.22)
      rustle(720,.82,.55,.17)
      break
    case 'boom':
      tone(99,26,.62,1.42,0,.007)
      tone(68,21,.43,1.18,.04,.012)
      rustle(780,.8,2.7,.89,0,.003,mix,90)
      rustle(2600,.37,1,.3,0,.002)
      rustle(570,.51,1.6,2.35,.067,.09,echo,150)
      for(let j=0;j<9;j++)rustle(random(1200,3800),2,.21,.15,random(.18,.82))
      break
    case 'throw':
      tone(2600,1100,.044,.17)
      rustle(820,.62,.32,.3,.015,.04)
      break
    case 'brass':
      tone(5380,4790,.008,.09)
      tone(3670,3520,.014,.18,.046)
      break
    case 'ping':
      tone(810,880,.073,.21)
      tone(1215,1280,.05,.29,.07)
      break
    case 'step': {
      const f = random(.83, 1.14);
      rustle(155 * f, .74, .64, .27, 0, .009);
      rustle(1800 * f, .58, .073, .27, .021, .032, mix, 630);
      rustle(3920, .82, .037, .11, .058, .021);
      tone(114 * f, 52, .053, .14, 0, .01);
      break;
    }
    case 'splash':
      rustle(407, .53, .55, .46, 0, .018, mix, 1550);
      rustle(3210, .65, .14, .58, .05, .04);
      for (let i = 0; i < 8; i++) {
        const f = random(380, 1580);
        tone(f, f * 1.64, .024, random(.025, .062), random(.038, .29));
      }
      break;
    case 'jump':
      rustle(265, .64, .34, .46, 0, .045, mix, 1120);
      rustle(2810, .72, .06, .26, .056, .021);
      break;
    case 'reload':
      clack(.07, 1.35, .64);
      rustle(700, .69, .18, .4, .28, .08, mix, 2900);
      clack(.43, 1.02, .81);
      rustle(1620, .62, .128, .31, .81, .093, mix, 660);
      clack(1.24, .62, 1.27);
      clack(1.49, 1.05, 1);
      clack(1.59, .8, .91);
      break;
    case 'hurt':
      rustle(284, .58, .97, .46);
      tone(130, 44, .31, .56);
      tone(84, 48, .135, .37, .22, .01);
      break;
    case 'hit':
    case 'kill':
      rustle(3400, .9, .21, .095);
      tone(1450, 642, .068, .11);
      if (name === 'kill') {
        tone(229, 75, .16, .32);
        tone(960, 1210, .055, .36, .036);
      }
      break;
    case 'heal':
      rustle(3240, .52, .102, .68, 0, .052, mix, 1080);
      tone(440, 440, .059, .56, .08, .012);
      tone(659, 659, .061, .79, .218, .02);
      break;
    case 'pickup':
      clack(0, .89, .62);
      clack(.112, 1.28, .39);
      tone(790, 1010, .043, .33, .117);
      break;
    case 'radio':
      rustle(1840, 1.43, .2, .53);
      tone(865, 865, .105, .26, .062);
      tone(1100, 1100, .092, .345, .232);
      rustle(2240, 1.53, .085, .23, .46);
      break;
    case 'win': case 'lose': score(name === 'win'); break;
    case 'click':
      rustle(2350, .8, .112, .048);
      tone(586, 248, .081, .072);
      break;
  }
}

function setVolume(n) {
  volume = clamp(n);
  if (ctx) output.gain.setTargetAtTime(volume, ctx.currentTime, .021);
}

function unlock() {
  if (!ctx) {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    try { ctx = new Audio({ latencyHint: 'interactive' }); } catch { return; }
    output = gain(volume, ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 5;
    limiter.ratio.value = 12;
    limiter.attack.value = .002;
    limiter.release.value = .18;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({length: 1025}, (_, i) => .96 * Math.tanh((i - 512) / 480));
    limiter.connect(ceiling).connect(output);
    mix = gain(.83, limiter);
    hiss = mono(3, noise);
    for (let i = 0; i < 4; i++) rifles.push(rifleSample());
    echo = createReflections();
    ambience(outdoors);
    rotor(rotorLevel);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

// Dialogue is always spoken by the matching character. Never use a system TTS fallback.
let voice,sequence=0
const clips=new Map()
function stopDialogue(){
  sequence++
  if(voice){
    const {node,level}=voice
    level.gain.setTargetAtTime(0,ctx.currentTime,.012)
    node.stop(ctx.currentTime+.055)
    voice=null
  }
}
async function dialogue(who,id,radio=false){
  stopDialogue()
  if(!ctx||!volume)return
  const ticket=sequence
  const key=(who?'deniz':'ada')+String(id).padStart(2,'0')
  try{
    if(!clips.has(key)){
      const url=new URL('./assets/voices/'+key+'.mp3',import.meta.url)
      clips.set(key,fetch(url).then(r=>{
        if(!r.ok)throw Error('audio')
        return r.arrayBuffer()
      }).then(bytes=>ctx.decodeAudioData(bytes)))
      if(clips.size>12)clips.delete(clips.keys().next().value)
    }
    const clip=await clips.get(key)
    if(ticket!==sequence||!volume)return
    const node=ctx.createBufferSource()
    node.buffer=clip
    const level=gain(.0001)
    node.connect(radio?filter('highpass',330,.6,filter('lowpass',4300,.8,level)):level)
    level.gain.setTargetAtTime(radio?1.48:1.27,ctx.currentTime,.008)
    const start=ctx.currentTime
    voice={node,start,level,samples:clip.getChannelData(0),rate:clip.sampleRate}
    node.onended=()=>{if(voice?.node===node)voice=null;node.disconnect();level.disconnect()}
    node.start(start)
  }catch{clips.delete(key)}
}
function mouth(){
  if(!voice)return null
  const {start,samples,rate}=voice
  const n=Math.max(0,Math.floor((ctx.currentTime-start)*rate))
  let sum=0
  for(let i=n;i<Math.min(samples.length,n+1200);i+=4)sum+=samples[i]*samples[i]
  return clamp(Math.sqrt(sum/300)*5.2-.04)
}
export const audio = { dialogue,stopDialogue,mouth,speaking:()=>!!voice,unlock, setVolume, ambience, shot, fx, rotor, engine };