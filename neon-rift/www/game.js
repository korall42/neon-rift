(() => {
'use strict';

const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d', { alpha: false });
let W = 0, H = 0;

// ===== ОПТИМИЗАЦИЯ: адаптивный DPR =====
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|Opera Mini/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;
const isPC = !isMobile;
let DPR = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
let currentQuality = isMobile ? 0.7 : 1; // 0.5 = low, 0.7 = mobile, 1 = full
let fpsBuffer = [];
let lastFpsCheck = 0;

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  cvs.width = Math.floor(W * DPR);
  cvs.height = Math.floor(H * DPR);
  cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
resize();
window.addEventListener('resize', resize);

const rnd = (a,b)=>a+Math.random()*(b-a);
const rndInt = (a,b)=>Math.floor(rnd(a,b+1));
const dist = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const dist2 = (a,b)=>{const dx=a.x-b.x,dy=a.y-b.y;return dx*dx+dy*dy;};
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const TAU = Math.PI*2;
const pick = arr => arr[rndInt(0,arr.length-1)];

// ===== AUDIO =====
let AC = null, masterGain = null;
function initAudio() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = AC.createGain(); masterGain.gain.value = 0.18;
    masterGain.connect(AC.destination);
  } catch(e) {}
}
function beep(freq, dur, type='square', vol=0.3, slide=0) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20,freq+slide), AC.currentTime+dur);
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime+dur);
  o.connect(g); g.connect(masterGain);
  o.start(); o.stop(AC.currentTime+dur);
}
function noiseBurst(dur=0.15, vol=0.3) {
  if (!AC) return;
  const n = AC.createBufferSource();
  const buf = AC.createBuffer(1, Math.floor(AC.sampleRate*dur), AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * (1 - i/d.length);
  n.buffer = buf;
  const g = AC.createGain(); g.gain.value = vol; g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime+dur);
  n.connect(g); g.connect(masterGain); n.start();
}
function chord(freqs, dur, type='sine', vol=0.15) {
  freqs.forEach(f => beep(f, dur, type, vol));
}

// ===== WEAPONS (30+) =====
const WEAPONS = {
  pistol:    { name:'Пистолет',      color:'#33ccff', cd:0.32, dmg:12,  type:'bullet',     spd:9,  size:4, count:1, spread:0.03 },
  shotgun:   { name:'Дробовик',      color:'#ffaa33', cd:0.75, dmg:9,   type:'bullet',     spd:8,  size:5, count:5, spread:0.35 },
  smg:       { name:'ПП',            color:'#66ff99', cd:0.10, dmg:6,   type:'bullet',     spd:11, size:3, count:1, spread:0.10 },
  sniper:    { name:'Снайперка',     color:'#ff66cc', cd:1.0,  dmg:55,  type:'bullet',     spd:18, size:4, count:1, spread:0.01, pierce:4 },
  minigun:   { name:'Миниган',       color:'#ff9933', cd:0.06, dmg:4,   type:'bullet',     spd:12, size:3, count:1, spread:0.18 },
  laser:     { name:'Лазер',         color:'#ff3366', cd:0.55, dmg:22,  type:'laser',      width:4 },
  laserFan:  { name:'Лазер-веер',    color:'#ff8844', cd:0.9,  dmg:14,  type:'laserFan',   spread:0.35 },
  plasma:    { name:'Плазма',        color:'#cc66ff', cd:0.5,  dmg:18,  type:'plasma',     spd:7, size:8, splash:40 },
  rocket:    { name:'Ракеты',        color:'#ff6633', cd:0.9,  dmg:30,  type:'rocket',     spd:6, size:7, splash:70 },
  grenade:   { name:'Гранаты',       color:'#ffcc33', cd:1.2,  dmg:35,  type:'grenade',    splash:90 },
  mine:      { name:'Мины',          color:'#ff8888', cd:2.5,  dmg:50,  type:'mine',       splash:100 },
  nuke:      { name:'Ядерка',        color:'#ff0044', cd:8.0,  dmg:120, type:'nuke',       splash:250 },
  chain:     { name:'Цепная',        color:'#ffff44', cd:0.65, dmg:14,  type:'chain',      chains:4 },
  ballLight: { name:'Шаровая',       color:'#66ccff', cd:1.5,  dmg:25,  type:'ballLightning', count:3 },
  orbit:     { name:'Орбиты',        color:'#aa44ff', cd:0,    dmg:10,  type:'orbit' },
  blades:    { name:'Лезвия',        color:'#ff66aa', cd:0,    dmg:15,  type:'blades' },
  satellites:{ name:'Спутники',      color:'#66ffcc', cd:0.3,  dmg:14,  type:'bullet',     spd:8,  size:4, count:1, spread:0.02 },
  blackhole: { name:'Дыра',          color:'#cc44ff', cd:3.5,  dmg:40,  type:'blackhole' },
  ice:       { name:'Лёд',           color:'#88ddff', cd:0.8,  dmg:16,  type:'ice',        spd:8,  size:6 },
  fire:      { name:'Огонь',         color:'#ff4422', cd:1.1,  dmg:20,  type:'fire',       spd:7,  size:7, splash:50 },
  poison:    { name:'Яд',            color:'#88ff44', cd:1.0,  dmg:10,  type:'poison',     spd:6,  size:6, dot:8 },
  boomerang: { name:'Бумеранг',      color:'#ffaa88', cd:0.9,  dmg:22,  type:'boomerang',  spd:8,  size:7 },
  saw:       { name:'Пила',          color:'#cccccc', cd:0.6,  dmg:14,  type:'saw',        spd:10, size:8 },
  harpoon:   { name:'Гарпун',        color:'#4488ff', cd:1.3,  dmg:40,  type:'harpoon',    spd:14, size:5, pull:true },
  // НОВЫЕ
  railgun:   { name:'Рельса',        color:'#ff00ff', cd:2.0,  dmg:80,  type:'bullet',     spd:25, size:5, count:1, spread:0, pierce:8 },
  lightning: { name:'Гроза',         color:'#ffee44', cd:1.5,  dmg:20,  type:'chain',      chains:8 },
  vortex:    { name:'Вихрь',         color:'#44ffff', cd:2.5,  dmg:35,  type:'blackhole' },
  flamethrower:{ name:'Огнемёт',     color:'#ff6600', cd:0.15, dmg:5,   type:'fire',       spd:5,  size:5, splash:30 },
  acidgun:   { name:'Кислота',       color:'#aaff00', cd:0.7,  dmg:14,  type:'poison',     spd:7,  size:6, dot:12 },
  homing:    { name:'Самонаводка',   color:'#00ffff', cd:0.8,  dmg:22,  type:'homing',     spd:8,  size:5 },
  freeze:    { name:'Заморозка',     color:'#aaeaff', cd:2.0,  dmg:10,  type:'ice',        spd:9,  size:8 },
  bow:       { name:'Лук',           color:'#996633', cd:0.4,  dmg:25,  type:'bullet',     spd:15, size:4, count:1, spread:0.01 },
};

// ===== WEAPON ICONS (canvas-drawn) =====
function drawWeaponIcon(ctx, key, size) {
  const w = WEAPONS[key];
  const s = size / 24;
  ctx.save();
  ctx.translate(size/2, size/2);
  ctx.scale(s, s);
  ctx.fillStyle = w.color;
  ctx.strokeStyle = w.color;
  ctx.shadowColor = w.color;
  ctx.shadowBlur = 4;
  
  switch(key) {
    case 'pistol': case 'smg': case 'minigun': case 'shotgun':
      ctx.fillRect(-8, -2, 14, 4); ctx.fillRect(-2, 2, 3, 6);
      if (key==='shotgun') { ctx.fillRect(-10, -3, 4, 6); }
      if (key==='minigun') { ctx.fillRect(-10, -4, 2, 8); ctx.fillRect(-12, -4, 1.5, 8); }
      break;
    case 'sniper': case 'railgun':
      ctx.fillRect(-11, -1.5, 22, 3); ctx.fillRect(2, 2, 2, 4);
      ctx.fillRect(-11, -4, 3, 8);
      break;
    case 'laser': case 'laserFan':
      ctx.fillRect(-8, -1.5, 14, 3);
      ctx.beginPath(); ctx.moveTo(6,-3); ctx.lineTo(11,0); ctx.lineTo(6,3); ctx.closePath(); ctx.fill();
      break;
    case 'plasma': case 'ballLight': case 'vortex':
      ctx.beginPath(); ctx.arc(0,0,7,0,TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0,0,3,0,TAU); ctx.fill();
      break;
    case 'rocket': case 'homing':
      ctx.fillRect(-8, -2, 12, 4);
      ctx.beginPath(); ctx.moveTo(4,-3); ctx.lineTo(10,0); ctx.lineTo(4,3); ctx.closePath(); ctx.fill();
      break;
    case 'grenade': case 'mine':
      ctx.beginPath(); ctx.arc(0,1,6,0,TAU); ctx.fill();
      ctx.fillRect(-1, -7, 2, 4);
      break;
    case 'nuke':
      ctx.beginPath(); ctx.arc(0,0,8,0,TAU); ctx.fill();
      ctx.fillStyle = '#000'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText('☢', 0, 0);
      break;
    case 'chain': case 'lightning':
      ctx.beginPath();
      ctx.moveTo(-6,-7); ctx.lineTo(0,-2); ctx.lineTo(-3,1); ctx.lineTo(6,7);
      ctx.lineTo(3,0); ctx.lineTo(6,-3); ctx.closePath(); ctx.fill();
      break;
    case 'orbit': case 'satellites':
      ctx.beginPath(); ctx.arc(0,0,4,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0,0,8,0,TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(8,0,2,0,TAU); ctx.fill();
      break;
    case 'blades': case 'saw':
      ctx.beginPath();
      for (let i=0;i<8;i++) {
        const a = i*TAU/8;
        ctx.moveTo(0,0); ctx.lineTo(Math.cos(a)*8, Math.sin(a)*8);
      }
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0,0,3,0,TAU); ctx.fill();
      break;
    case 'blackhole':
      ctx.beginPath(); ctx.arc(0,0,8,0,TAU); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0,0,4,0,TAU); ctx.fill();
      break;
    case 'ice': case 'freeze':
      for (let i=0;i<3;i++) {
        ctx.save(); ctx.rotate(i*Math.PI/3);
        ctx.fillRect(-1, -8, 2, 16);
        ctx.restore();
      }
      break;
    case 'fire': case 'flamethrower':
      ctx.beginPath();
      ctx.moveTo(0,-9); ctx.quadraticCurveTo(6,-2,0,8); ctx.quadraticCurveTo(-6,-2,0,-9);
      ctx.fill();
      ctx.fillStyle = '#ffff00'; ctx.beginPath();
      ctx.moveTo(0,-3); ctx.quadraticCurveTo(3,0,0,5); ctx.quadraticCurveTo(-3,0,0,-3);
      ctx.fill();
      break;
    case 'poison': case 'acidgun':
      ctx.beginPath(); ctx.arc(0,0,7,0,TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText('☠', 0, 0);
      break;
    case 'boomerang': case 'bow':
      ctx.beginPath(); ctx.arc(0,0,7,0.3,TAU-0.3); ctx.stroke();
      ctx.lineWidth = 3;
      break;
    case 'harpoon':
      ctx.beginPath(); ctx.moveTo(-8,0); ctx.lineTo(6,0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6,-3); ctx.lineTo(10,0); ctx.lineTo(6,3); ctx.closePath(); ctx.fill();
      break;
    default:
      ctx.beginPath(); ctx.arc(0,0,6,0,TAU); ctx.fill();
  }
  ctx.restore();
}

// ===== ENEMY TYPES (35+) =====
const ENEMY_TYPES = {
  // Базовые
  grunt:     { hp:20,  spd:1.4, size:14, color:'#ff3366', xp:3,  dmg:8,  score:10, ai:'chase' },
  fast:      { hp:12,  spd:2.6, size:10, color:'#ffaa33', xp:2,  dmg:6,  score:8,  ai:'chase' },
  tank:      { hp:80,  spd:0.7, size:22, color:'#aa44ff', xp:10, dmg:15, score:30, ai:'chase' },
  zigzag:    { hp:18,  spd:1.8, size:12, color:'#44aaff', xp:4,  dmg:8,  score:14, ai:'zigzag' },
  splitter:  { hp:30,  spd:1.2, size:16, color:'#ff44aa', xp:5,  dmg:10, score:18, ai:'chase', split:true },
  bomber:    { hp:35,  spd:1.1, size:16, color:'#ff8844', xp:7,  dmg:25, score:25, ai:'chase', explode:true },
  ghost:     { hp:22,  spd:1.5, size:13, color:'#aaffff', xp:6,  dmg:10, score:20, ai:'ghost' },
  invisible: { hp:28,  spd:1.3, size:14, color:'#aaaaaa', xp:7,  dmg:12, score:22, ai:'invisible' },
  shield:    { hp:50,  spd:0.9, size:18, color:'#88aaff', xp:12, dmg:12, score:35, ai:'chase', shield:true },
  healer:    { hp:30,  spd:0.8, size:15, color:'#88ff88', xp:10, dmg:0,  score:30, ai:'healer' },
  summoner:  { hp:45,  spd:0.6, size:18, color:'#cc88ff', xp:12, dmg:0,  score:40, ai:'summoner' },
  booster:   { hp:35,  spd:0.9, size:15, color:'#ffcc44', xp:10, dmg:0,  score:30, ai:'booster' },
  acid:      { hp:40,  spd:0.7, size:17, color:'#88ff44', xp:10, dmg:10, score:30, ai:'chase', leaveAcid:true },
  charger:   { hp:30,  spd:1.0, size:15, color:'#ff8844', xp:8,  dmg:18, score:25, ai:'charger' },
  spiral:    { hp:25,  spd:1.4, size:14, color:'#44ffaa', xp:8,  dmg:10, score:25, ai:'spiral' },
  orbiter:   { hp:30,  spd:1.5, size:13, color:'#cc44ff', xp:9,  dmg:12, score:28, ai:'orbiter' },
  shieldSphere:{hp:60,  spd:0.8, size:20, color:'#44aaff', xp:14, dmg:14, score:40, ai:'chase', shield:true },
  
  // ===== СТРЕЛКИ (новые!) =====
  pistolGrunt: { hp:22,  spd:1.0, size:14, color:'#ffaa33', xp:6,  dmg:0,  score:20, ai:'shooter', gunType:'pistol' },
  smgGrunt:    { hp:26,  spd:1.2, size:14, color:'#ff8844', xp:8,  dmg:0,  score:25, ai:'shooter', gunType:'smg' },
  shotgunGrunt:{ hp:35,  spd:0.9, size:16, color:'#ff6633', xp:9,  dmg:0,  score:28, ai:'shooter', gunType:'shotgun' },
  sniperGrunt: { hp:20,  spd:0.8, size:13, color:'#ff3366', xp:10, dmg:0,  score:32, ai:'shooter', gunType:'sniper' },
  rpgGrunt:    { hp:45,  spd:0.7, size:17, color:'#cc3333', xp:12, dmg:0,  score:40, ai:'shooter', gunType:'rpg' },
  minigunner:  { hp:60,  spd:0.6, size:18, color:'#ff4400', xp:14, dmg:0,  score:45, ai:'shooter', gunType:'minigun' },
  laserTrooper:{ hp:30,  spd:1.0, size:15, color:'#ff00ff', xp:10, dmg:0,  score:35, ai:'shooter', gunType:'laser' },
  grenadier:   { hp:40,  spd:0.8, size:16, color:'#aabb00', xp:11, dmg:0,  score:38, ai:'shooter', gunType:'grenade' },
  flameTrooper:{ hp:35,  spd:1.1, size:15, color:'#ff6600', xp:10, dmg:0,  score:35, ai:'shooter', gunType:'flame' },
  iceTrooper:  { hp:35,  spd:1.0, size:15, color:'#66ccff', xp:10, dmg:0,  score:35, ai:'shooter', gunType:'ice' },
  poisonTrooper:{hp:35,  spd:1.0, size:15, color:'#88ff00', xp:10, dmg:0,  score:35, ai:'shooter', gunType:'poison' },
  droneShooter:{ hp:25,  spd:1.5, size:13, color:'#00ffff', xp:9,  dmg:0,  score:30, ai:'drone' },
  turret:      { hp:80,  spd:0,   size:18, color:'#888888', xp:15, dmg:0,  score:50, ai:'turret' },
  
  // ===== СТЕНД-ЮЗЕРЫ =====
  standUser:   { hp:45,  spd:1.0, size:16, color:'#ff00ff', xp:20, dmg:0,  score:60, ai:'standUser' },
  
  // ===== БОССЫ 1-10 =====
  boss1_chaos:    { hp:400, spd:0.6, size:40, color:'#ff0044', xp:80,  dmg:25, score:200, ai:'boss' },
  boss2_laser:    { hp:500, spd:0.5, size:42, color:'#ff0088', xp:100, dmg:30, score:250, ai:'laserBoss' },
  boss3_summoner: { hp:450, spd:0.5, size:42, color:'#aa44ff', xp:100, dmg:25, score:250, ai:'summonBoss' },
  boss4_bomber:   { hp:550, spd:0.5, size:44, color:'#ff6600', xp:110, dmg:35, score:280, ai:'bomberBoss' },
  boss5_shield:   { hp:650, spd:0.4, size:46, color:'#4488ff', xp:120, dmg:30, score:300, ai:'shieldBoss' },
  boss6_ghost:    { hp:500, spd:0.7, size:42, color:'#aaffff', xp:110, dmg:28, score:280, ai:'ghostBoss' },
  boss7_acid:     { hp:600, spd:0.5, size:44, color:'#88ff44', xp:120, dmg:32, score:300, ai:'acidBoss' },
  boss8_charger:  { hp:700, spd:0.5, size:46, color:'#ff8844', xp:130, dmg:40, score:330, ai:'chargerBoss' },
  boss9_orbital:  { hp:650, spd:0.4, size:44, color:'#44ffff', xp:130, dmg:35, score:330, ai:'orbitalBoss' },
  boss10_mega1:   { hp:3000,spd:0.4, size:60, color:'#ff00ff', xp:400, dmg:45, score:1000,ai:'megaBoss1' },
  
  // ===== БОССЫ 11-20 =====
  boss11_spiral:  { hp:800, spd:0.5, size:46, color:'#44ffaa', xp:140, dmg:35, score:350, ai:'spiralBoss' },
  boss12_frost:   { hp:850, spd:0.4, size:46, color:'#88ddff', xp:150, dmg:30, score:370, ai:'frostBoss' },
  boss13_inferno: { hp:900, spd:0.5, size:48, color:'#ff4400', xp:150, dmg:40, score:380, ai:'infernoBoss' },
  boss14_chain:   { hp:850, spd:0.5, size:46, color:'#ffff44', xp:150, dmg:35, score:380, ai:'chainBoss' },
  boss15_mega2:   { hp:4000,spd:0.4, size:65, color:'#ff00ff', xp:500, dmg:55, score:1400,ai:'megaBoss2' },
  boss16_mirror:  { hp:950, spd:0.5, size:46, color:'#aaccff', xp:160, dmg:35, score:400, ai:'mirrorBoss' },
  boss17_time:    { hp:1000,spd:0.4, size:48, color:'#cc88ff', xp:170, dmg:38, score:420, ai:'timeBoss' },
  boss18_necro:   { hp:1100,spd:0.4, size:48, color:'#8844aa', xp:180, dmg:40, score:440, ai:'necroBoss' },
  boss19_stand:   { hp:1200,spd:0.5, size:50, color:'#ff44aa', xp:200, dmg:42, score:500, ai:'standBoss' },
  boss20_mega3:   { hp:5000,spd:0.4, size:70, color:'#ff00ff', xp:600, dmg:60, score:1800,ai:'megaBoss3' },
};
const BOSS_ORDER = ['boss1_chaos','boss2_laser','boss3_summoner','boss4_bomber','boss5_shield','boss6_ghost','boss7_acid','boss8_charger','boss9_orbital','boss10_mega1','boss11_spiral','boss12_frost','boss13_inferno','boss14_chain','boss15_mega2','boss16_mirror','boss17_time','boss18_necro','boss19_stand','boss20_mega3'];

// ===== STANDS =====
const STANDS = {
  starPlatinum: { name:'Star Platinum', color:'#9966ff', icon:'⭐',
    skills:[
      { name:'Barrage', desc:'Быстрые удары по цели', cd:3, key:'1', icon:'👊' },
      { name:'Star Finger', desc:'Дальний удар', cd:8, key:'2', icon:'☝' },
      { name:'Time Stop', desc:'Стоп времени 2с', cd:45, key:'3', icon:'⏸' },
    ]
  },
  theWorld: { name:'The World', color:'#ffcc00', icon:'🌍',
    skills:[
      { name:'Barrage', desc:'Быстрые удары', cd:3, key:'1', icon:'👊' },
      { name:'Muda Muda', desc:'Рывок + урон', cd:7, key:'2', icon:'💨' },
      { name:'Time Stop', desc:'Стоп 3с', cd:50, key:'3', icon:'⏸' },
    ]
  },
  kingCrimson: { name:'King Crimson', color:'#cc0033', icon:'👑',
    skills:[
      { name:'Barrage', desc:'Быстрые удары', cd:3, key:'1', icon:'👊' },
      { name:'Epitaph', desc:'Уклонение 1.5с', cd:6, key:'2', icon:'👁' },
      { name:'Time Skip', desc:'Телепорт + урон', cd:40, key:'3', icon:'⏭' },
    ]
  },
  killerQueen: { name:'Killer Queen', color:'#ff44aa', icon:'💣',
    skills:[
      { name:'Barrage', desc:'Быстрые удары', cd:3, key:'1', icon:'👊' },
      { name:'Sheer Heart Attack', desc:'Взрыв бомбы', cd:10, key:'2', icon:'💣' },
      { name:'Bites the Dust', desc:'Массовый взрыв', cd:35, key:'3', icon:'💥' },
    ]
  },
  crazyDiamond: { name:'Crazy Diamond', color:'#44aaff', icon:'💎',
    skills:[
      { name:'Barrage', desc:'Быстрые удары', cd:3, key:'1', icon:'👊' },
      { name:'Heal', desc:'+40 HP', cd:15, key:'2', icon:'💚' },
      { name:'Restoration', desc:'Полное HP', cd:60, key:'3', icon:'✨' },
    ]
  },
  tusk: { name:'Tusk', color:'#88ff44', icon:'🎯',
    skills:[
      { name:'Barrage', desc:'Быстрые удары', cd:3, key:'1', icon:'👊' },
      { name:'Nail Shot', desc:'Пробивающий выстрел', cd:8, key:'2', icon:'🎯' },
      { name:'Infinite Spin', desc:'Вихрь урона', cd:30, key:'3', icon:'🌀' },
    ]
  },
};
const STAND_KEYS = Object.keys(STANDS);

// ===== GAME STATE =====
const game = {
  state:'menu', t:0, last:0,
  enemies:[], bullets:[], eBullets:[], pickups:[], floaters:[], hazards:[],
  wave:0, waveTimer:0, spawnQueue:[], spawnTimer:0,
  score:0, kills:0,
  shake:0, flash:0,
  camera:{x:0,y:0},
  timeStop: 0,
  bossActive: null,
};

const player = {
  x:0, y:0, r:14, hp:100, maxHp:100, spd:200,
  level:1, xp:0, xpNext:10,
  weapons:['pistol'],
  cooldowns:{}, fireRateMul:1, dmgMul:1, spdMul:1, critChance:0, critMult:2,
  magnet:60, invuln:0, trail:[], orbitAngles:{},
  hitFlash:0, lifesteal:0, regen:0,
  stand: null,
  standCd: [0,0,0],
  standVisible: false,
  arrowUsed: false,
  arrowAvailable: true,
  dodgeTimer: 0,
  regenAcc: 0,
};

// ===== PARTICLE POOL (оптимизация) =====
const particlePool = [];
const MAX_PARTICLES = isMobile ? 200 : 400;
function getParticle() {
  if (particlePool.length > 0) return particlePool.pop();
  return {};
}
function releaseParticle(p) {
  if (particlePool.length < 100) particlePool.push(p);
}
function spawnParticles(x,y,color,count,speed=120,life=0.5,size=3) {
  const active = game.particles ? game.particles.length : 0;
  if (active >= MAX_PARTICLES) return;
  const actual = Math.min(count, MAX_PARTICLES - active);
  for (let i=0;i<actual;i++) {
    const p = getParticle();
    const a = rnd(0,TAU), s = rnd(speed*0.3,speed);
    p.x = x; p.y = y; p.vx = Math.cos(a)*s; p.vy = Math.sin(a)*s;
    p.life = life; p.maxLife = life; p.color = color; p.size = rnd(size*0.5,size);
    p.laser = false; p.lightning = false; p.blackhole = false; p.nuke = false; p.enemyLaser = false;
    if (!game.particles) game.particles = [];
    game.particles.push(p);
  }
}
game.particles = [];

function spawnFloater(x,y,text,color='#fff',size=12,crit=false) {
  if (game.floaters.length > 30) return;
  game.floaters.push({x,y,text,color,size: crit?size*1.4 : size, life:0.8, maxLife:0.8, crit});
}

function nearestEnemy(x,y,maxDist=99999) {
  let best=null,bd=maxDist*maxDist;
  for (const e of game.enemies) {
    const d = dist2({x,y}, e);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// ===== INPUT =====
const input = { move:{x:0,y:0}, target:null, joystick:{active:false, cx:0, cy:0, id:null} };
const keys = {};
const mouse = { x: W/2, y: H/2, active: false };

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if ((k === 'p' || k === 'escape') && game.state === 'playing') togglePause();
  if (k === '1') useStandSkill(0);
  if (k === '2') useStandSkill(1);
  if (k === '3') useStandSkill(2);
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });

// Тап-управление (мобилка)
const moveZone = document.getElementById('moveZone');
const joyBase = document.getElementById('joyBase');
const joyKnob = document.getElementById('joyKnob');
const tapTarget = document.getElementById('tapTarget');

let tapHold = { active: false, id: null, x: 0, y: 0, startTime: 0 };

function getWorldFromScreen(sx, sy) {
  return { x: sx - W/2 + game.camera.x, y: sy - H/2 + game.camera.y };
}

function onTouchStart(e) {
  if (e.target.closest('#standSkills, #upgradeModal, #rouletteModal, #overlay, #pauseBtn')) return;
  const t = e.changedTouches[0];
  tapHold.active = true;
  tapHold.id = t.identifier;
  tapHold.x = t.clientX;
  tapHold.y = t.clientY;
  tapHold.startTime = performance.now();
  
  // тап-точка
  tapTarget.style.left = t.clientX + 'px';
  tapTarget.style.top = t.clientY + 'px';
  tapTarget.classList.add('show');
  
  // джойстик
  joyBase.style.left = t.clientX + 'px';
  joyBase.style.top = t.clientY + 'px';
  joyBase.classList.add('active');
  joyKnob.style.left = t.clientX + 'px';
  joyKnob.style.top = t.clientY + 'px';
  
  e.preventDefault();
}
function onTouchMove(e) {
  if (!tapHold.active) return;
  let t;
  for (const c of e.changedTouches) if (c.identifier === tapHold.id) { t = c; break; }
  if (!t) return;
  
  const dx = t.clientX - tapHold.x;
  const dy = t.clientY - tapHold.y;
  const d = Math.hypot(dx, dy);
  
  if (d > 20) {
    // это джойстик
    const max = 60;
    const cdx = d > max ? dx/d*max : dx;
    const cdy = d > max ? dy/d*max : dy;
    input.joystick.active = true;
    input.move.x = cdx/max;
    input.move.y = cdy/max;
    joyKnob.style.left = (tapHold.x + cdx) + 'px';
    joyKnob.style.top = (tapHold.y + cdy) + 'px';
    tapTarget.classList.remove('show');
  } else {
    input.joystick.active = false;
    // это тап — идём к точке
    const w = getWorldFromScreen(t.clientX, t.clientY);
    input.target = w;
  }
  tapHold.x = t.clientX;
  tapHold.y = t.clientY;
  e.preventDefault();
}
function onTouchEnd(e) {
  if (!tapHold.active) return;
  let found = false;
  for (const c of e.changedTouches) if (c.identifier === tapHold.id) found = true;
  if (!found) return;
  tapHold.active = false;
  tapHold.id = null;
  input.joystick.active = false;
  input.move.x = 0; input.move.y = 0;
  joyBase.classList.remove('active');
  setTimeout(() => tapTarget.classList.remove('show'), 200);
  e.preventDefault();
}
moveZone.addEventListener('touchstart', onTouchStart, {passive:false});
moveZone.addEventListener('touchmove', onTouchMove, {passive:false});
moveZone.addEventListener('touchend', onTouchEnd, {passive:false});
moveZone.addEventListener('touchcancel', onTouchEnd, {passive:false});

// ===== WAVES =====
function buildWave(n) {
  const q = [];
  const isBoss = n % 10 === 0;
  const isElite = n % 3 === 0;
  const baseCount = Math.min(50, 5 + Math.floor(n * 1.5));
  const pool = ['grunt'];
  if (n >= 2) pool.push('fast');
  if (n >= 3) pool.push('zigzag');
  if (n >= 4) pool.push('pistolGrunt');
  if (n >= 5) pool.push('splitter','smgGrunt');
  if (n >= 6) pool.push('tank');
  if (n >= 7) pool.push('bomber','shotgunGrunt');
  if (n >= 8) pool.push('ghost');
  if (n >= 9) pool.push('invisible','sniperGrunt');
  if (n >= 10) pool.push('charger','spiral');
  if (n >= 11) pool.push('shield','laserTrooper');
  if (n >= 12) pool.push('rpgGrunt');
  if (n >= 13) pool.push('grenadier','iceTrooper');
  if (n >= 14) pool.push('healer','flameTrooper');
  if (n >= 15) pool.push('poisonTrooper','minigunner');
  if (n >= 16) pool.push('summoner');
  if (n >= 17) pool.push('booster','acid');
  if (n >= 18) pool.push('orbiter','droneShooter');
  if (n >= 20) pool.push('shieldSphere','turret');
  
  // Стреляющие враги — с шансом (больше на высоких волнах)
  if (n >= 5 && Math.random() < Math.min(0.5, 0.15 + n*0.01)) {
    q.push(pick(['pistolGrunt','smgGrunt','shotgunGrunt','sniperGrunt','rpgGrunt','minigunner','laserTrooper','grenadier','flameTrooper','iceTrooper','poisonTrooper','droneShooter','turret']));
  }
  
  // Стенд-юзеры (после 5 волны)
  if (n >= 5 && Math.random() < Math.min(0.3, 0.05 + n*0.005)) {
    q.push('standUser');
  }
  
  if (isBoss) {
    const bossIdx = Math.min(19, Math.floor((n - 10) / 10));
    const bossKey = BOSS_ORDER[bossIdx];
    q.push(bossKey);
    for (let i=0;i<baseCount/2;i++) q.push(pick(pool));
  } else {
    for (let i=0;i<baseCount;i++) q.push(pick(pool));
    if (isElite) q.push(pick(['tank','shield','summoner','sniperGrunt','minigunner']));
  }
  return q;
}

function startWave(n) {
  game.wave = n;
  game.waveTimer = 0;
  game.spawnQueue = buildWave(n);
  game.spawnTimer = 0;
  document.getElementById('waveTxt').textContent = 'ВОЛНА ' + n;
  const banner = document.getElementById('waveBanner');
  if (n % 10 === 0) { 
    const idx = Math.min(19, Math.floor((n-10)/10));
    banner.textContent = '👑 БОСС ' + (idx+1) + ' / 20'; 
    banner.style.color = '#ff00ff'; 
    banner.style.fontSize = '26px';
  } else { 
    banner.textContent = 'ВОЛНА ' + n; 
    banner.style.color = '#fff'; 
    banner.style.fontSize = '28px';
  }
  banner.classList.remove('show');
  void banner.offsetWidth;
  banner.classList.add('show');
  if (n % 10 === 0) { beep(60, 1.0, 'sawtooth', 0.5, -40); game.flash = 0.5; }
  else beep(440, 0.15, 'square', 0.2, 100);
}

function spawnEnemy(type, x, y) {
  const t = ENEMY_TYPES[type];
  if (!t) return;
  if (x === undefined) {
    const angle = rnd(0, TAU);
    const radius = Math.max(W,H)*0.7;
    x = player.x + Math.cos(angle)*radius;
    y = player.y + Math.sin(angle)*radius;
  }
  // Скейл после 200 волны
  const loopBonus = game.wave > 200 ? 3 : 1;
  const hpScale = (1 + (game.wave-1)*0.15) * loopBonus;
  const spdScale = 1 + (game.wave-1)*0.015;
  
  const e = {
    type, x, y, hp: t.hp*hpScale, maxHp: t.hp*hpScale,
    spd: t.spd*spdScale, r: t.size, color: t.color, xp: t.xp, dmg: t.dmg,
    score: t.score, ai: t.ai, split: t.split, explode: t.explode,
    shield: t.shield, leaveAcid: t.leaveAcid, gunType: t.gunType,
    t: rnd(0,10), vx:0, vy:0, fireCd: rnd(1,2), abilityCd: rnd(2,4),
    hitFlash:0, phase: rnd(0,TAU), dead:false, slow:0,
    stand: type === 'standUser' ? pick(STAND_KEYS) : null,
  };
  
  if (type === 'standUser') {
    e.color = STANDS[e.stand].color;
  }
  
  game.enemies.push(e);
}

// ===== DAMAGE =====
function damageEnemy(e, dmg, fromPlayer=true) {
  if (e.dead) return;
  if (e.shield) {
    e.shieldHp = (e.shieldHp || 0) + 1;
    if (e.shieldHp < 5) dmg *= 0.5;
  }
  const crit = fromPlayer && Math.random() < player.critChance;
  if (crit) dmg *= player.critMult;
  e.hp -= dmg;
  e.hitFlash = 0.12;
  if (fromPlayer) {
    spawnParticles(e.x, e.y, e.color, crit?4:2, 80, 0.3, crit?3:2);
    spawnFloater(e.x+rnd(-8,8), e.y - e.r, Math.round(dmg), crit?'#ffff44':'#fff', crit?13:10, crit);
    if (player.lifesteal > 0) player.hp = Math.min(player.maxHp, player.hp + dmg*player.lifesteal);
  }
  if (e.hp <= 0 && !e.dead) killEnemy(e);
}

function killEnemy(e) {
  e.dead = true;
  game.kills++;
  game.score += e.score;
  spawnParticles(e.x, e.y, e.color, 10, 180, 0.5, 3);
  game.shake = Math.min(game.shake + 3, 10);
  game.pickups.push({x:e.x, y:e.y, r:6, xp:e.xp, life:12, type:'xp'});
  
  if (Math.random() < 0.06) {
    game.pickups.push({x:e.x+rnd(-20,20), y:e.y+rnd(-20,20), r:8, life:12, type:'hp', amount:15});
  }
  // Стрела из ДжоДжо
  if (!player.arrowUsed && player.arrowAvailable && Math.random() < 0.03) {
    game.pickups.push({x:e.x, y:e.y, r:10, life:20, type:'arrow'});
  }
  // Рокака
  if (player.stand && Math.random() < 0.005) {
    game.pickups.push({x:e.x, y:e.y, r:10, life:20, type:'rokakaka'});
  }
  
  if (e.split) {
    for (let i=0;i<2;i++) {
      const a = rnd(0,TAU);
      spawnEnemy('grunt', e.x+Math.cos(a)*20, e.y+Math.sin(a)*20);
    }
  }
  if (e.explode) {
    spawnParticles(e.x, e.y, '#ff8844', 20, 250, 0.6, 5);
    game.shake = 12;
    noiseBurst(0.3, 0.3);
    if (dist(player, e) < 90) damagePlayer(e.dmg);
    for (const o of game.enemies) if (o!==e && dist(o,e)<90) damageEnemy(o, 20);
  }
  if (e.leaveAcid) {
    game.hazards.push({x:e.x, y:e.y, r:50, life:5, maxLife:5, type:'acid', dmg:5});
  }
}

function damagePlayer(dmg) {
  if (player.invuln > 0 || player.dodgeTimer > 0) return;
  player.hp -= dmg;
  player.invuln = 0.6;
  player.hitFlash = 0.3;
  game.shake = 10;
  spawnParticles(player.x, player.y, '#ff3366', 10, 180, 0.5, 3);
  beep(80, 0.2, 'sawtooth', 0.3, -40);
  if (player.hp <= 0) { player.hp = 0; gameOver(); }
}

// ===== STANDS =====
function useStandSkill(idx) {
  if (!player.stand || game.state !== 'playing') return;
  if (player.standCd[idx] > 0) return;
  const stand = STANDS[player.stand];
  const skill = stand.skills[idx];
  if (!skill) return;
  
  player.standCd[idx] = skill.cd;
  
  if (idx === 0) {
    // Barrage — серия ударов
    const target = nearestEnemy(player.x, player.y, 250);
    if (target) {
      for (let i=0;i<8;i++) {
        setTimeout(() => {
          if (target.dead) return;
          damageEnemy(target, 8 * player.dmgMul);
          spawnParticles(target.x, target.y, stand.color, 2, 60, 0.3, 2);
          beep(400 + i*50, 0.05, 'square', 0.08, -100);
        }, i*60);
      }
    }
  } else if (idx === 1) {
    // Второй скил — разный
    if (player.stand === 'starPlatinum') {
      // Star Finger
      const target = nearestEnemy(player.x, player.y, 500);
      if (target) {
        damageEnemy(target, 60 * player.dmgMul);
        const ang = Math.atan2(target.y-player.y, target.x-player.x);
        game.particles.push({laser:true, x1:player.x,y1:player.y,x2:player.x+Math.cos(ang)*500,y2:player.y+Math.sin(ang)*500,life:0.3,maxLife:0.3,color:stand.color,width:6});
        beep(600, 0.2, 'sawtooth', 0.2, 300);
      }
    } else if (player.stand === 'theWorld') {
      // Muda Muda — рывок к врагу + урон
      const target = nearestEnemy(player.x, player.y, 400);
      if (target) {
        const ang = Math.atan2(target.y-player.y, target.x-player.x);
        player.x += Math.cos(ang)*150;
        player.y += Math.sin(ang)*150;
        spawnParticles(player.x, player.y, stand.color, 15, 200, 0.5, 4);
        for (const e of game.enemies) if (dist(e, player) < 80) damageEnemy(e, 40*player.dmgMul);
        beep(300, 0.15, 'sawtooth', 0.2, 200);
      }
    } else if (player.stand === 'kingCrimson') {
      player.dodgeTimer = 1.5;
      spawnParticles(player.x, player.y, stand.color, 15, 150, 0.5, 4);
      beep(700, 0.2, 'sine', 0.2, -300);
    } else if (player.stand === 'killerQueen') {
      const target = nearestEnemy(player.x, player.y, 400);
      if (target) {
        game.particles.push({nuke:true, x:target.x, y:target.y, r:0, maxR:80, life:1.0, maxLife:1.0, color:'#ff44aa', dmg:60*player.dmgMul, hit:false});
        beep(100, 0.5, 'square', 0.3, -50);
      }
    } else if (player.stand === 'crazyDiamond') {
      player.hp = Math.min(player.maxHp, player.hp + 40);
      spawnParticles(player.x, player.y, '#66ff99', 20, 200, 0.6, 4);
      spawnFloater(player.x, player.y-30, '+40', '#66ff99', 16);
      beep(660, 0.3, 'sine', 0.2, 200);
    } else if (player.stand === 'tusk') {
      const target = nearestEnemy(player.x, player.y, 500);
      if (target) {
        const ang = Math.atan2(target.y-player.y, target.x-player.x);
        game.bullets.push({
          x:player.x, y:player.y, vx:Math.cos(ang)*900, vy:Math.sin(ang)*900,
          r:6, dmg:70*player.dmgMul, color:stand.color, life:1.2, type:'bullet',
          pierce:99, trail:[],
        });
        beep(400, 0.2, 'sawtooth', 0.2, 400);
      }
    }
  } else if (idx === 2) {
    // Ultimate
    if (player.stand === 'starPlatinum' || player.stand === 'theWorld') {
      // Time Stop
      game.timeStop = player.stand === 'theWorld' ? 3 : 2;
      game.flash = 0.4;
      chord([200,300,400], 0.6, 'sine', 0.2);
      for (const e of game.enemies) e.frozen = game.timeStop;
    } else if (player.stand === 'kingCrimson') {
      // Time Skip — телепорт к врагу + урон
      const target = nearestEnemy(player.x, player.y, 500);
      if (target) {
        player.x = target.x - 50;
        player.y = target.y;
        for (const e of game.enemies) if (dist(e, player) < 100) damageEnemy(e, 80*player.dmgMul);
        spawnParticles(player.x, player.y, stand.color, 30, 300, 0.8, 5);
        game.flash = 0.3;
        beep(150, 0.5, 'sawtooth', 0.3, -100);
      }
    } else if (player.stand === 'killerQueen') {
      // Bites the Dust — массовый взрыв
      const target = nearestEnemy(player.x, player.y, 400);
      if (target) {
        game.particles.push({nuke:true, x:target.x, y:target.y, r:0, maxR:200, life:1.5, maxLife:1.5, color:'#ff44aa', dmg:150*player.dmgMul, hit:false});
        game.flash = 0.5;
        game.shake = 20;
        beep(80, 0.8, 'sawtooth', 0.4, -40);
        noiseBurst(0.5, 0.4);
      }
    } else if (player.stand === 'crazyDiamond') {
      player.hp = player.maxHp;
      spawnParticles(player.x, player.y, '#66ff99', 30, 300, 0.8, 5);
      spawnFloater(player.x, player.y-30, 'FULL HEAL', '#66ff99', 18);
      chord([400,600,800], 0.5, 'sine', 0.15);
    } else if (player.stand === 'tusk') {
      // Infinite Spin
      for (let i=0;i<20;i++) {
        const a = rnd(0,TAU);
        game.bullets.push({
          x:player.x, y:player.y, vx:Math.cos(a)*600, vy:Math.sin(a)*600,
          r:5, dmg:40*player.dmgMul, color:stand.color, life:1.5, type:'bullet',
          pierce:5, trail:[],
        });
      }
      beep(300, 0.4, 'sawtooth', 0.3, 400);
    }
  }
  updateStandSkillsUI();
}

function updateStandSkillsUI() {
  const container = document.getElementById('standSkills');
  if (!player.stand) {
    container.classList.add('hidden');
    return;
  }
  container.classList.remove('hidden');
  const stand = STANDS[player.stand];
  container.innerHTML = '';
  for (let i=0;i<3;i++) {
    const skill = stand.skills[i];
    const btn = document.createElement('div');
    btn.className = 'skill-btn';
    btn.style.borderColor = stand.color;
    btn.style.color = stand.color;
    btn.innerHTML = `
      <span class="key">${skill.key}</span>
      <span style="font-size:20px">${skill.icon}</span>
      <span class="label">${skill.name.slice(0,10)}</span>
      <div class="cd-overlay hidden"></div>
    `;
    btn.onclick = (e) => { e.stopPropagation(); useStandSkill(i); };
    container.appendChild(btn);
  }
  refreshSkillCooldowns();
}

function refreshSkillCooldowns() {
  const container = document.getElementById('standSkills');
  if (!player.stand) return;
  const btns = container.querySelectorAll('.skill-btn');
  const stand = STANDS[player.stand];
  for (let i=0;i<3;i++) {
    if (!btns[i]) continue;
    const overlay = btns[i].querySelector('.cd-overlay');
    if (player.standCd[i] > 0) {
      overlay.classList.remove('hidden');
      overlay.textContent = Math.ceil(player.standCd[i]);
    } else {
      overlay.classList.add('hidden');
    }
  }
}

// ===== ROCKAKA / ARROW =====
function openArrowRoulette() {
  game.state = 'roulette';
  const modal = document.getElementById('rouletteModal');
  const wheel = document.getElementById('rouletteWheel');
  const arrow = document.getElementById('rouletteArrow');
  const result = document.getElementById('rouletteResult');
  const resultTitle = document.getElementById('rouletteResultTitle');
  const resultDesc = document.getElementById('rouletteResultDesc');
  const resultBtn = document.getElementById('rouletteResultBtn');
  
  modal.classList.add('show');
  result.classList.remove('show');
  wheel.style.display = 'block';
  arrow.style.display = 'block';
  wheel.classList.remove('spinning');
  void wheel.offsetWidth;
  wheel.classList.add('spinning');
  
  for (let i=0;i<10;i++) setTimeout(() => beep(600 + i*80, 0.04, 'square', 0.1), i*300);
  
  setTimeout(() => {
    wheel.style.display = 'none';
    arrow.style.display = 'none';
    const roll = Math.random();
    let stand = null;
    let resultText = '';
    let resultColor = '#888';
    let resultDescr = '';
    
    if (roll < 0.1) { stand = 'starPlatinum'; }
    else if (roll < 0.2) { stand = 'theWorld'; }
    else if (roll < 0.3) { stand = 'kingCrimson'; }
    else if (roll < 0.4) { stand = 'killerQueen'; }
    else if (roll < 0.5) { stand = 'crazyDiamond'; }
    else if (roll < 0.6) { stand = 'tusk'; }
    
    if (stand) {
      player.stand = stand;
      player.arrowUsed = true;
      player.arrowAvailable = false;
      const s = STANDS[stand];
      resultText = s.name;
      resultColor = s.color;
      resultDescr = 'Ты получил стенд! Используй скилы 1/2/3';
      chord([300,450,600,900], 1.0, 'sine', 0.15);
    } else {
      resultText = 'Ничего...';
      resultColor = '#666';
      resultDescr = 'Стрела не сработала. Попробуй ещё раз позже.';
      beep(100, 0.5, 'sawtooth', 0.2, -60);
    }
    
    resultTitle.textContent = resultText;
    resultTitle.style.color = resultColor;
    resultDesc.textContent = resultDescr;
    result.classList.add('show');
    
    resultBtn.onclick = () => {
      modal.classList.remove('show');
      game.state = 'playing';
      updateStandSkillsUI();
    };
  }, 3000);
}

function openRokakakaChoice() {
  game.state = 'roulette';
  const modal = document.getElementById('rouletteModal');
  const wheel = document.getElementById('rouletteWheel');
  const arrow = document.getElementById('rouletteArrow');
  const result = document.getElementById('rouletteResult');
  const resultTitle = document.getElementById('rouletteResultTitle');
  const resultDesc = document.getElementById('rouletteResultDesc');
  const resultBtn = document.getElementById('rouletteResultBtn');
  
  modal.classList.add('show');
  wheel.style.display = 'none';
  arrow.style.display = 'none';
  result.classList.remove('show');
  
  resultTitle.textContent = '🍇 РОКАКАКА';
  resultTitle.style.color = '#aa44ff';
  resultDesc.textContent = player.stand ? 'Взять рокакаку? Стенд сбросится, но стрела снова выпадет' : 'Взять рокакаку?';
  result.classList.add('show');
  resultBtn.textContent = 'ВЗЯТЬ (сброс стенда)';
  resultBtn.style.display = 'block';
  
  resultBtn.onclick = () => {
    player.stand = null;
    player.standVisible = false;
    player.arrowUsed = false;
    player.arrowAvailable = true;
    player.standCd = [0,0,0];
    modal.classList.remove('show');
    game.state = 'playing';
    updateStandSkillsUI();
    spawnFloater(player.x, player.y-30, 'STAND RESET', '#aa44ff', 16);
    beep(400, 0.5, 'sine', 0.2, -200);
  };
}

// ===== UPDATE =====
function update(dt) {
  game.t += dt;
  
  // time stop
  if (game.timeStop > 0) {
    game.timeStop -= dt;
    for (const e of game.enemies) {
      if (e.frozen > 0) e.frozen -= dt;
    }
  }
  
  if (player.invuln > 0) player.invuln -= dt;
  if (player.hitFlash > 0) player.hitFlash -= dt;
  if (player.dodgeTimer > 0) player.dodgeTimer -= dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt*30);
  if (game.flash > 0) game.flash -= dt;
  
  // stand cooldowns
  for (let i=0;i<3;i++) if (player.standCd[i] > 0) player.standCd[i] -= dt;
  if (Math.floor(game.t * 4) % 2 === 0) refreshSkillCooldowns();
  
  for (const e of game.enemies) {
    if (e._orbitCd > 0) e._orbitCd -= dt;
    if (e._bladeCd > 0) e._bladeCd -= dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.slow > 0) e.slow -= dt;
  }
  
  // ===== ДВИЖЕНИЕ =====
  if (isPC) {
    let kx = 0, ky = 0;
    if (keys['w'] || keys['ц'] || keys['arrowup']) ky -= 1;
    if (keys['s'] || keys['ы'] || keys['arrowdown']) ky += 1;
    if (keys['a'] || keys['ф'] || keys['arrowleft']) kx -= 1;
    if (keys['d'] || keys['в'] || keys['arrowright']) kx += 1;
    if (kx || ky) {
      const len = Math.hypot(kx, ky);
      input.move.x = kx/len; input.move.y = ky/len;
      input.target = null;
    } else {
      input.move.x = 0; input.move.y = 0;
    }
  }
  
  // тап-таргет
  if (input.target && !input.joystick.active) {
    const d = dist(player, input.target);
    if (d < 10) {
      input.target = null;
    } else {
      const a = Math.atan2(input.target.y - player.y, input.target.x - player.x);
      input.move.x = Math.cos(a);
      input.move.y = Math.sin(a);
    }
  }
  
  const mv = input.move;
  const mlen = Math.hypot(mv.x, mv.y);
  if (mlen > 0.1) {
    const norm = mlen > 1 ? 1/mlen : 1;
    player.x += mv.x * norm * player.spd * player.spdMul * dt;
    player.y += mv.y * norm * player.spd * player.spdMul * dt;
  }
  player.trail.push({x:player.x, y:player.y, life:0.25, maxLife:0.25});
  for (const t of player.trail) t.life -= dt;
  player.trail = player.trail.filter(t=>t.life>0);
  
  game.camera.x = lerp(game.camera.x, player.x, 0.12);
  game.camera.y = lerp(game.camera.y, player.y, 0.12);
  
  // waves
  if (game.spawnQueue.length === 0 && game.enemies.length === 0) {
    if (game.waveTimer > 0) {
      game.waveTimer -= dt;
      if (game.waveTimer <= 0) showUpgrades();
    } else {
      game.waveTimer = 1.5;
    }
  }
  
  if (game.spawnQueue.length > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      const type = game.spawnQueue.shift();
      spawnEnemy(type);
      game.spawnTimer = Math.max(0.1, 0.3 - game.wave*0.008);
    }
  }
  
  // fire weapons
  for (const w of player.weapons) {
    if (['orbit','blades'].includes(w)) continue;
    fireWeapon(w, dt);
  }
  updateOrbits(dt);
  
  // enemies
  for (const e of game.enemies) {
    if (e.frozen > 0) continue;
    e.t += dt;
    const spdMul = e.slow > 0 ? 0.4 : 1;
    const dx = player.x - e.x, dy = player.y - e.y;
    const d = Math.hypot(dx,dy) || 1;
    const nx = dx/d, ny = dy/d;
    let speed = e.spd * 60 * spdMul;
    
    if (e.ai === 'chase') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
    } else if (e.ai === 'zigzag') {
      const perp = Math.sin(e.t*5) * 0.8;
      e.x += (nx + ny*perp) * speed * dt; e.y += (ny - nx*perp) * speed * dt;
    } else if (e.ai === 'shooter') {
      const ideal = e.gunType === 'sniper' ? 350 : e.gunType === 'minigun' ? 200 : 220;
      if (d > ideal) { e.x += nx*speed*dt; e.y += ny*speed*dt; }
      else if (d < ideal-50) { e.x -= nx*speed*0.7*dt; e.y -= ny*speed*0.7*dt; }
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 500) {
        fireEnemyGun(e);
      }
    } else if (e.ai === 'ghost') {
      e.x += nx * speed * 1.3 * dt; e.y += ny * speed * 1.3 * dt;
    } else if (e.ai === 'invisible') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
    } else if (e.ai === 'charger') {
      if (e.chargeT > 0) {
        e.chargeT -= dt;
        e.x += nx * speed * 3 * dt; e.y += ny * speed * 3 * dt;
      } else {
        e.chargeCd = (e.chargeCd || rnd(1.5,3)) - dt;
        if (e.chargeCd <= 0 && d < 300) { e.chargeT = 0.5; e.chargeCd = 2.5; }
        e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      }
    } else if (e.ai === 'spiral') {
      const a = e.t * 2;
      e.x += (nx + Math.cos(a)*0.7) * speed * dt;
      e.y += (ny + Math.sin(a)*0.7) * speed * dt;
    } else if (e.ai === 'orbiter') {
      const ideal = 150;
      const perp = Math.sin(e.t*2);
      if (d > ideal) { e.x += (nx - ny*perp*0.5)*speed*dt; e.y += (ny + nx*perp*0.5)*speed*dt; }
      else { e.x += (-ny*perp)*speed*dt; e.y += (nx*perp)*speed*dt; }
    } else if (e.ai === 'healer') {
      const ideal = 350;
      if (d < ideal) { e.x -= nx*speed*dt; e.y -= ny*speed*dt; }
      e.abilityCd -= dt;
      if (e.abilityCd <= 0) {
        e.abilityCd = 3;
        for (const o of game.enemies) {
          if (o !== e && dist(o,e) < 150) {
            o.hp = Math.min(o.maxHp, o.hp + 20);
            spawnParticles(o.x, o.y, '#88ff88', 3, 80, 0.3, 2);
          }
        }
      }
    } else if (e.ai === 'summoner') {
      const ideal = 300;
      if (d < ideal) { e.x -= nx*speed*dt; e.y -= ny*speed*dt; }
      e.abilityCd -= dt;
      if (e.abilityCd <= 0 && game.enemies.length < 40) {
        e.abilityCd = 4;
        spawnEnemy('fast', e.x+rnd(-30,30), e.y+rnd(-30,30));
      }
    } else if (e.ai === 'booster') {
      const ideal = 250;
      if (d > ideal) { e.x += nx*speed*dt; e.y += ny*speed*dt; }
      e.abilityCd -= dt;
      if (e.abilityCd <= 0) {
        e.abilityCd = 5;
        for (const o of game.enemies) {
          if (o !== e && dist(o,e) < 200) { o.boost = 3; }
        }
      }
    } else if (e.ai === 'drone') {
      // летит зигзагом и стреляет
      const a = e.t * 3;
      e.x += (nx*0.5 + Math.cos(a)*0.5) * speed * dt;
      e.y += (ny*0.5 + Math.sin(a)*0.5) * speed * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 400) {
        e.fireCd = 1.5;
        const ang = Math.atan2(dy,dx);
        game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(ang)*300,vy:Math.sin(ang)*300,r:5,dmg:8,life:2.5,color:'#00ffff'});
        beep(700, 0.05, 'square', 0.08, -200);
      }
    } else if (e.ai === 'turret') {
      // не двигается, стреляет
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 500) {
        e.fireCd = 1.0;
        const ang = Math.atan2(dy,dx);
        for (let i=-1;i<=1;i++) {
          const a = ang + i*0.15;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*280,vy:Math.sin(a)*280,r:5,dmg:10,life:3,color:'#888888'});
        }
        beep(250, 0.08, 'square', 0.1, -80);
      }
    } else if (e.ai === 'standUser') {
      // двигается и стреляет
      e.x += nx * speed * 0.8 * dt; e.y += ny * speed * 0.8 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 400) {
        e.fireCd = 2;
        const stand = STANDS[e.stand];
        const ang = Math.atan2(dy,dx);
        // 3 пули веером
        for (let i=-1;i<=1;i++) {
          const a = ang + i*0.2;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*350,vy:Math.sin(a)*350,r:6,dmg:12,life:2.5,color:stand.color});
        }
        beep(500, 0.15, 'sawtooth', 0.15, 200);
      }
    } else if (e.ai === 'boss') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.2;
        const ang0 = Math.atan2(dy,dx);
        for (let i=-2;i<=2;i++) {
          const a = ang0 + i*0.25;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*200,vy:Math.sin(a)*200,r:7,dmg:12,life:3.5,color:'#ff4488'});
        }
        beep(150, 0.2, 'sawtooth', 0.15, -50);
      }
    } else if (e.ai === 'laserBoss') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 2;
        const ang0 = Math.atan2(dy,dx);
        game.particles.push({enemyLaser:true, x:e.x, y:e.y, ang:ang0, len:800, life:0.4, maxLife:0.4, color:'#ff0088', dmg:20, hit:false});
        beep(80, 0.4, 'sawtooth', 0.2, 400);
      }
    } else if (e.ai === 'summonBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.abilityCd -= dt;
      if (e.abilityCd <= 0 && game.enemies.length < 30) {
        e.abilityCd = 3;
        for (let i=0;i<3;i++) spawnEnemy('fast', e.x+rnd(-50,50), e.y+rnd(-50,50));
        beep(400, 0.3, 'sine', 0.2, -100);
      }
    } else if (e.ai === 'bomberBoss') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.abilityCd -= dt;
      if (e.abilityCd <= 0) {
        e.abilityCd = 4;
        for (const o of game.enemies) {
          if (o !== e) o.explode = true;
        }
        game.flash = 0.3;
        beep(100, 0.5, 'sawtooth', 0.3, -50);
      }
    } else if (e.ai === 'shieldBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.5;
        for (let i=0;i<12;i++) {
          const a = i*TAU/12 + e.t;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*180,vy:Math.sin(a)*180,r:6,dmg:15,life:4,color:'#4488ff'});
        }
      }
    } else if (e.ai === 'ghostBoss') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.5;
        const ang = Math.atan2(dy,dx);
        game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(ang)*400,vy:Math.sin(ang)*400,r:5,dmg:18,life:3,color:'#aaffff'});
      }
      if (Math.random() < 0.01) e.x += rnd(-150,150), e.y += rnd(-150,150);
    } else if (e.ai === 'acidBoss') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.abilityCd -= dt;
      if (e.abilityCd <= 0) {
        e.abilityCd = 2;
        game.hazards.push({x:e.x, y:e.y, r:100, life:8, maxLife:8, type:'acid', dmg:8});
      }
    } else if (e.ai === 'chargerBoss') {
      if (e.chargeT > 0) {
        e.chargeT -= dt;
        e.x += nx * speed * 4 * dt; e.y += ny * speed * 4 * dt;
      } else {
        e.chargeCd = (e.chargeCd || 2) - dt;
        if (e.chargeCd <= 0) { e.chargeT = 0.8; e.chargeCd = 2.5; }
        e.x += nx * speed * 0.4 * dt; e.y += ny * speed * 0.4 * dt;
      }
    } else if (e.ai === 'orbitalBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.2;
        for (let i=0;i<6;i++) {
          const a = i*TAU/6 + e.t*2;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*250,vy:Math.sin(a)*250,r:7,dmg:16,life:3.5,color:'#44ffff'});
        }
      }
    } else if (e.ai === 'megaBoss1' || e.ai === 'megaBoss2' || e.ai === 'megaBoss3') {
      e.x += nx * speed * dt; e.y += ny * speed * dt;
      e.fireCd -= dt;
      e.abilityCd -= dt;
      const multi = e.ai === 'megaBoss3' ? 16 : e.ai === 'megaBoss2' ? 12 : 8;
      if (e.fireCd <= 0) {
        e.fireCd = 0.8;
        for (let i=0;i<multi;i++) {
          const a = i*TAU/multi + e.t*0.5;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*220,vy:Math.sin(a)*220,r:8,dmg:15,life:4,color:'#ff00ff'});
        }
        beep(120, 0.2, 'sawtooth', 0.2, -50);
      }
      if (e.abilityCd <= 0) {
        e.abilityCd = 3;
        for (let i=0;i<3;i++) spawnEnemy('fast', e.x+rnd(-80,80), e.y+rnd(-80,80));
      }
    } else if (e.ai === 'spiralBoss') {
      e.x += nx * speed * 0.6 * dt; e.y += ny * speed * 0.6 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 0.8;
        const a0 = e.t * 3;
        for (let i=0;i<4;i++) {
          const a = a0 + i*TAU/4;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*200,vy:Math.sin(a)*200,r:6,dmg:12,life:3,color:'#44ffaa'});
        }
      }
    } else if (e.ai === 'frostBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.5;
        for (let i=0;i<10;i++) {
          const a = i*TAU/10;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*180,vy:Math.sin(a)*180,r:7,dmg:10,life:3.5,color:'#88ddff',slow:true});
        }
      }
    } else if (e.ai === 'infernoBoss') {
      e.x += nx * speed * 0.6 * dt; e.y += ny * speed * 0.6 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.2;
        const ang = Math.atan2(dy,dx);
        for (let i=-3;i<=3;i++) {
          const a = ang + i*0.15;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*250,vy:Math.sin(a)*250,r:7,dmg:15,life:3,color:'#ff4400',fire:true});
        }
      }
    } else if (e.ai === 'chainBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 2;
        game.particles.push({lightning:true, x1:e.x,y1:e.y,x2:player.x,y2:player.y,life:0.3,maxLife:0.3,color:'#ffff44'});
        if (dist(player, e) < 300) damagePlayer(20);
      }
    } else if (e.ai === 'mirrorBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.0;
        const ang0 = Math.atan2(dy,dx);
        for (let i=-4;i<=4;i++) {
          const a = ang0 + i*0.2;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*220,vy:Math.sin(a)*220,r:6,dmg:14,life:3,color:'#aaccff',reflect:true});
        }
      }
    } else if (e.ai === 'timeBoss') {
      e.x += nx * speed * 0.4 * dt; e.y += ny * speed * 0.4 * dt;
      e.abilityCd -= dt;
      if (e.abilityCd <= 0) {
        e.abilityCd = 6;
        game.timeStop = 1;
        for (const o of game.enemies) if (o !== e) o.frozen = 1;
        beep(200, 0.8, 'sine', 0.3, -100);
      }
    } else if (e.ai === 'necroBoss') {
      e.x += nx * speed * 0.4 * dt; e.y += ny * speed * 0.4 * dt;
      e.abilityCd -= dt;
      if (e.abilityCd <= 0 && game.enemies.length < 30) {
        e.abilityCd = 3;
        for (let i=0;i<4;i++) spawnEnemy('grunt', e.x+rnd(-80,80), e.y+rnd(-80,80));
      }
    } else if (e.ai === 'standBoss') {
      e.x += nx * speed * 0.5 * dt; e.y += ny * speed * 0.5 * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        e.fireCd = 1.5;
        const ang0 = Math.atan2(dy,dx);
        for (let i=-3;i<=3;i++) {
          const a = ang0 + i*0.2;
          game.eBullets.push({x:e.x,y:e.y,vx:Math.cos(a)*300,vy:Math.sin(a)*300,r:7,dmg:18,life:3,color:'#ff44aa'});
        }
      }
    }
    
    if (e.boost > 0) { e.x += nx * speed * dt; e.y += ny * speed * dt; e.boost -= dt; }
    
    if (dist(player, e) < player.r + e.r) {
      if (!['shooter','healer','summoner','booster','turret','drone'].includes(e.ai)) damagePlayer(e.dmg);
    }
  }
  
  // ===== BULLETS =====
  for (const b of game.bullets) {
    if (b.type === 'mine') {
      b.life -= dt;
      if (b.life <= 0 || game.enemies.some(e => dist2(b,e) < (e.r + b.r + 8)**2)) { explodeBomb(b); continue; }
    } else if (b.type === 'grenade') {
      b.progress += dt;
      const t = b.progress / 0.8;
      if (t >= 1) { explodeBomb(b); continue; }
      b.x = lerp(b.px, b.tx, t);
      b.y = lerp(b.py, b.ty, t) - Math.sin(t*Math.PI)*80;
    } else if (b.type === 'boomerang') {
      b.t += dt;
      if (b.t > 0.75) {
        const a = Math.atan2(b.origin.y - b.y, b.origin.x - b.x);
        b.vx = Math.cos(a) * 500; b.vy = Math.sin(a) * 500;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
    } else if (b.type === 'homing') {
      const tgt = nearestEnemy(b.x, b.y, 400);
      if (tgt) {
        const a = Math.atan2(tgt.y - b.y, tgt.x - b.x);
        b.vx = lerp(b.vx, Math.cos(a)*500, 0.1);
        b.vy = lerp(b.vy, Math.sin(a)*500, 0.1);
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
    } else {
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
    }
    b.trail = b.trail || [];
    b.trail.push({x:b.x,y:b.y,life:0.15});
    if (b.trail.length > 5) b.trail.shift();
    
    for (const e of game.enemies) {
      if (e.dead) continue;
      if (dist2(b,e) < (e.r + b.r)**2) {
        damageEnemy(e, b.dmg);
        if (b.splash) {
          for (const o of game.enemies) if (o!==e && dist2(o,b)<b.splash**2) damageEnemy(o, b.dmg*0.5);
          spawnParticles(b.x, b.y, b.color, 8, 200, 0.4, 3);
        }
        if (b.dot) e.dot = {dmg: b.dot, t: 3};
        if (b.pull) {
          const a = Math.atan2(player.y - e.y, player.x - e.x);
          e.x += Math.cos(a)*30; e.y += Math.sin(a)*30;
        }
        if (b.type === 'ice') e.slow = 2;
        b.pierce--;
        if (b.pierce <= 0) { b.life = 0; break; }
      }
    }
  }
  game.bullets = game.bullets.filter(b=>b.life>0);
  
  // enemy bullets
  for (const b of game.eBullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (dist2(player,b) < (player.r + b.r)**2) {
      damagePlayer(b.dmg);
      if (b.slow) player.slow = 1;
      b.life = 0;
    }
  }
  game.eBullets = game.eBullets.filter(b=>b.life>0);
  
  // particles
  for (let i=game.particles.length-1;i>=0;i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      releaseParticle(p);
      game.particles.splice(i,1);
      continue;
    }
    if (p.blackhole) {
      p.r = p.maxR * (1 - p.life/p.maxLife);
      if (p.life > 0.2) {
        for (const e of game.enemies) {
          if (dist2(p,e) < p.r*p.r) {
            damageEnemy(e, p.dmg*dt);
            const a = Math.atan2(p.y - e.y, p.x - e.x);
            e.x += Math.cos(a)*80*dt; e.y += Math.sin(a)*80*dt;
          }
        }
      }
    } else if (p.nuke) {
      p.r = p.maxR * (1 - p.life/p.maxLife);
      if (!p.hit && p.life < p.maxLife*0.5) {
        p.hit = true;
        game.flash = 0.5;
        for (const e of game.enemies) if (dist2(p,e) < p.maxR*p.maxR) damageEnemy(e, p.dmg);
      }
    } else if (p.enemyLaser) {
      if (!p.hit && p.life < p.maxLife*0.5) {
        p.hit = true;
        const ang = p.ang;
        const t = ((player.x-p.x)*Math.cos(ang) + (player.y-p.y)*Math.sin(ang)) / p.len;
        if (t > 0 && t < 1) {
          const px = p.x + Math.cos(ang)*p.len*t;
          const py = p.y + Math.sin(ang)*p.len*t;
          if (Math.hypot(player.x-px, player.y-py) < player.r + 15) damagePlayer(p.dmg);
        }
      }
    } else if (!p.laser && !p.lightning) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.92; p.vy *= 0.92;
    }
  }
  
  // hazards
  for (const h of game.hazards) {
    h.life -= dt;
    if (dist2(player,h) < h.r*h.r) player.hp -= h.dmg*dt;
  }
  game.hazards = game.hazards.filter(h=>h.life>0);
  if (player.hp <= 0 && game.state === 'playing') { player.hp = 0; gameOver(); }
  
  // pickups
  for (const p of game.pickups) {
    p.life -= dt;
    const d = dist(player, p);
    if (d < player.magnet) {
      const a = Math.atan2(player.y-p.y, player.x-p.x);
      const sp = 400 * (1 - d/player.magnet + 0.3);
      p.x += Math.cos(a)*sp*dt; p.y += Math.sin(a)*sp*dt;
    }
    if (d < player.r + p.r + 4) {
      p.life = 0;
      if (p.type === 'xp') { gainXp(p.xp); beep(880,0.05,'sine',0.08,200); }
      if (p.type === 'hp') { player.hp = Math.min(player.maxHp, player.hp+p.amount); spawnFloater(player.x,player.y-30,'+'+p.amount,'#ff4488',14); beep(660,0.1,'sine',0.15,100); }
      if (p.type === 'arrow') { openArrowRoulette(); }
      if (p.type === 'rokakaka') { openRokakakaChoice(); }
    }
  }
  game.pickups = game.pickups.filter(p=>p.life>0);
  
  // floaters
  for (const f of game.floaters) { f.y -= 40*dt; f.life -= dt; }
  game.floaters = game.floaters.filter(f=>f.life>0);
  
  // DOT
  for (const e of game.enemies) {
    if (e.dot && e.dot.t > 0) {
      e.dot.t -= dt;
      e.hp -= e.dot.dmg * dt;
      if (e.hp <= 0 && !e.dead) killEnemy(e);
    }
  }
  
  // regen
  if (player.regen > 0) {
    player.regenAcc = (player.regenAcc || 0) + dt;
    if (player.regenAcc >= 1) { player.regenAcc -= 1; player.hp = Math.min(player.maxHp, player.hp + player.regen); }
  }
  
  game.enemies = game.enemies.filter(e=>!e.dead);
  updateHud();
}

function fireEnemyGun(e) {
  const ang = Math.atan2(player.y - e.y, player.x - e.x);
  const gt = e.gunType;
  const c = {
    pistol: {cd:1.5, count:1, spread:0, spd:280, dmg:10, r:5, color:'#ffaa33'},
    smg: {cd:0.3, count:1, spread:0.1, spd:320, dmg:6, r:4, color:'#ff8844'},
    shotgun: {cd:2, count:5, spread:0.2, spd:250, dmg:8, r:5, color:'#ff6633'},
    sniper: {cd:2.5, count:1, spread:0, spd:500, dmg:22, r:4, color:'#ff3366'},
    rpg: {cd:3, count:1, spread:0, spd:180, dmg:25, r:9, color:'#cc3333', splash:70},
    minigun: {cd:0.12, count:1, spread:0.15, spd:300, dmg:4, r:3, color:'#ff4400'},
    laser: {cd:1.5, count:1, spread:0, spd:600, dmg:14, r:4, color:'#ff00ff'},
    grenade: {cd:2.5, count:1, spread:0, spd:200, dmg:20, r:7, color:'#aabb00', splash:80},
    flame: {cd:0.2, count:1, spread:0.2, spd:200, dmg:4, r:6, color:'#ff6600'},
    ice: {cd:1.5, count:1, spread:0.05, spd:280, dmg:10, r:6, color:'#66ccff', slow:true},
    poison: {cd:1.5, count:1, spread:0.05, spd:250, dmg:6, r:6, color:'#88ff00'},
  }[gt];
  if (!c) return;
  e.fireCd = c.cd;
  for (let i=0;i<c.count;i++) {
    const a = ang + (i - (c.count-1)/2)*c.spread + rnd(-c.spread*0.3, c.spread*0.3);
    game.eBullets.push({
      x:e.x, y:e.y, vx:Math.cos(a)*c.spd, vy:Math.sin(a)*c.spd,
      r:c.r, dmg:c.dmg, life:3, color:c.color, splash:c.splash, slow:c.slow
    });
  }
  beep(gt === 'sniper' ? 500 : gt === 'minigun' ? 200 : 350, 0.06, 'square', 0.1, -100);
}

function explodeBomb(b) {
  spawnParticles(b.x, b.y, b.color, 15, 250, 0.5, 4);
  game.shake = 10;
  noiseBurst(0.2, 0.25);
  for (const e of game.enemies) if (dist2(e,b) < b.splash**2) damageEnemy(e, b.dmg);
  b.life = 0;
}

function gainXp(n) {
  player.xp += n;
  while (player.xp >= player.xpNext) {
    player.xp -= player.xpNext;
    player.level++;
    player.xpNext = Math.floor(player.xpNext * 1.5);
    player.maxHp += 10;
    player.hp = Math.min(player.maxHp, player.hp + 10);
    spawnParticles(player.x, player.y, '#33ccff', 15, 200, 0.5, 3);
    beep(660, 0.2, 'sine', 0.2, 400);
  }
}

// ===== FIRE WEAPON =====
function fireWeapon(wkey, dt) {
  const w = WEAPONS[wkey];
  if (!w) return;
  if (!player.cooldowns[wkey]) player.cooldowns[wkey] = 0;
  player.cooldowns[wkey] -= dt;
  if (player.cooldowns[wkey] > 0) return;
  
  const target = nearestEnemy(player.x, player.y, 700);
  const needTarget = ['chain','blackhole','ballLightning','mine'].includes(w.type);
  const noDirection = ['orbit','blades','nuke'].includes(w.type);
  
  if (needTarget && !target) return;
  if (noDirection && w.type !== 'nuke') return;
  
  player.cooldowns[wkey] = w.cd / player.fireRateMul;
  const dmgMul = player.dmgMul;
  
  let ang;
  if (isPC && mouse.active && !needTarget) {
    const mw = screenToWorld(mouse.x, mouse.y);
    ang = Math.atan2(mw.y - player.y, mw.x - player.x);
  } else {
    ang = target ? Math.atan2(target.y-player.y, target.x-player.x) : 0;
  }
  
  const bulletTypes = ['bullet','rocket','plasma','ice','fire','poison','saw','homing'];
  if (bulletTypes.includes(w.type)) {
    const cnt = w.count || 1;
    const spread = w.spread || 0.03;
    for (let i=0;i<cnt;i++) {
      const sp = (i - (cnt-1)/2) * spread;
      const a = ang + sp + rnd(-spread*0.2, spread*0.2);
      game.bullets.push({
        x:player.x, y:player.y, vx:Math.cos(a)*w.spd*60, vy:Math.sin(a)*w.spd*60,
        r:w.size, dmg:w.dmg*dmgMul, color:w.color, life:1.6,
        type:w.type, pierce: w.pierce || (w.type==='rocket'?0:1),
        splash: w.splash, dot: w.dot, trail:[],
      });
    }
    beep(w.type==='rocket'?120:660, 0.05, 'square', 0.08, -200);
  } else if (w.type === 'grenade' || w.type === 'mine') {
    const d = target ? dist(player, target) : 300;
    const dx = Math.cos(ang)*Math.min(d*0.7, 300);
    const dy = Math.sin(ang)*Math.min(d*0.7, 300);
    game.bullets.push({
      x:player.x, y:player.y, tx:player.x+dx, ty:player.y+dy, 
      vx:0, vy:0, r:w.size, dmg:w.dmg*dmgMul, color:w.color,
      life: w.type==='mine'? 6 : 1.2, type:w.type, splash:w.splash, trail:[],
      timer: 5, px:player.x, py:player.y, progress:0,
    });
    beep(300, 0.08, 'square', 0.08, -50);
  } else if (w.type === 'laser') {
    fireLaser(ang, w, dmgMul);
    beep(880, 0.08, 'sawtooth', 0.12, -400);
  } else if (w.type === 'laserFan') {
    for (let i=-1;i<=1;i++) fireLaser(ang + i*w.spread, w, dmgMul);
    beep(880, 0.12, 'sawtooth', 0.12, -400);
  } else if (w.type === 'chain') {
    fireChain(target, w, dmgMul);
    beep(1200, 0.12, 'sawtooth', 0.1, -800);
  } else if (w.type === 'ballLightning') {
    for (let i=0;i<w.count;i++) {
      const a = rnd(0,TAU);
      game.bullets.push({
        x:player.x+Math.cos(a)*30, y:player.y+Math.sin(a)*30,
        vx:Math.cos(a)*300, vy:Math.sin(a)*300,
        r:8, dmg:w.dmg*dmgMul, color:w.color, life:2, type:'ballLightning',
        pierce:999, trail:[],
      });
    }
  } else if (w.type === 'blackhole') {
    if (target) {
      game.particles.push({blackhole:true, x:target.x, y:target.y, r:0, maxR:140, life:1.8, maxLife:1.8, color:w.color, dmg:w.dmg*dmgMul});
      beep(60, 0.7, 'sine', 0.25, -20);
    }
  } else if (w.type === 'nuke') {
    game.particles.push({nuke:true, x:player.x, y:player.y, r:0, maxR:w.splash, life:1.2, maxLife:1.2, color:w.color, dmg:w.dmg*dmgMul, hit:false});
    game.flash = 0.3;
    beep(40, 0.7, 'sine', 0.4, -10);
  } else if (w.type === 'boomerang') {
    game.bullets.push({
      x:player.x, y:player.y, vx:Math.cos(ang)*w.spd*60, vy:Math.sin(ang)*w.spd*60,
      r:w.size, dmg:w.dmg*dmgMul, color:w.color, life:1.5, type:'boomerang',
      pierce:999, trail:[], origin:{x:player.x,y:player.y}, t:0,
    });
  } else if (w.type === 'harpoon') {
    game.bullets.push({
      x:player.x, y:player.y, vx:Math.cos(ang)*w.spd*60, vy:Math.sin(ang)*w.spd*60,
      r:w.size, dmg:w.dmg*dmgMul, color:w.color, life:1.2, type:'harpoon',
      pierce:1, trail:[], pull:true,
    });
  }
}

function fireLaser(ang, w, dmgMul) {
  const len = 800;
  const ex = player.x + Math.cos(ang)*len;
  const ey = player.y + Math.sin(ang)*len;
  for (const e of game.enemies) {
    const t = ((e.x-player.x)*Math.cos(ang) + (e.y-player.y)*Math.sin(ang)) / len;
    if (t < 0 || t > 1) continue;
    const px = player.x + Math.cos(ang)*len*t;
    const py = player.y + Math.sin(ang)*len*t;
    if (Math.hypot(e.x-px, e.y-py) < e.r + 10) damageEnemy(e, w.dmg*dmgMul);
  }
  game.particles.push({laser:true, x1:player.x,y1:player.y,x2:ex,y2:ey,life:0.1,maxLife:0.1,color:w.color,width:w.width||3});
}

function fireChain(target, w, dmgMul) {
  let cur = target, from = {x:player.x,y:player.y};
  const hits = new Set();
  for (let i=0;i<w.chains && cur;i++) {
    hits.add(cur);
    damageEnemy(cur, w.dmg*dmgMul);
    game.particles.push({lightning:true, x1:from.x,y1:from.y,x2:cur.x,y2:cur.y,life:0.15,maxLife:0.15,color:w.color});
    from = cur;
    let nxt = null, nd = 200*200;
    for (const e of game.enemies) if (!hits.has(e)) { const d = dist2(from,e); if (d<nd) {nd=d;nxt=e;} }
    cur = nxt;
  }
}

function updateOrbits(dt) {
  if (player.weapons.includes('orbit')) {
    const w = WEAPONS.orbit;
    const cnt = 2 + Math.floor(player.level/3);
    const radius = 60 + player.level*2;
    if (!player.orbitAngles.orbit) player.orbitAngles.orbit = 0;
    player.orbitAngles.orbit += dt * 2.5;
    for (let i=0;i<cnt;i++) {
      const a = player.orbitAngles.orbit + i*TAU/cnt;
      const ox = player.x + Math.cos(a)*radius;
      const oy = player.y + Math.sin(a)*radius;
      for (const e of game.enemies) {
        if (dist2({x:ox,y:oy},e) < (e.r + 8)**2) {
          if (!e._orbitCd || e._orbitCd <= 0) { damageEnemy(e, w.dmg*player.dmgMul); e._orbitCd = 0.3; }
        }
      }
    }
  }
  if (player.weapons.includes('blades')) {
    const w = WEAPONS.blades;
    const cnt = 3 + Math.floor(player.level/2);
    const radius = 80 + player.level*2;
    if (!player.orbitAngles.blades) player.orbitAngles.blades = 0;
    player.orbitAngles.blades += dt * 4;
    for (let i=0;i<cnt;i++) {
      const a = player.orbitAngles.blades + i*TAU/cnt;
      const ox = player.x + Math.cos(a)*radius;
      const oy = player.y + Math.sin(a)*radius;
      for (const e of game.enemies) {
        if (dist2({x:ox,y:oy},e) < (e.r + 12)**2) {
          if (!e._bladeCd || e._bladeCd <= 0) { damageEnemy(e, w.dmg*player.dmgMul); e._bladeCd = 0.4; }
        }
      }
    }
  }
}

function screenToWorld(sx, sy) {
  return { x: sx - W/2 + game.camera.x, y: sy - H/2 + game.camera.y };
}

// ===== HUD =====
const hpFill = document.getElementById('hpFill');
const hpLabel = document.getElementById('hpLabel');
const xpFill = document.getElementById('xpFill');
const xpLabel = document.getElementById('xpLabel');
const scoreTxt = document.getElementById('scoreTxt');
const killsTxt = document.getElementById('killsTxt');

function updateHud() {
  hpFill.style.width = (player.hp / player.maxHp * 100) + '%';
  hpLabel.textContent = Math.ceil(player.hp) + ' / ' + player.maxHp;
  xpFill.style.width = (player.xp / player.xpNext * 100) + '%';
  xpLabel.textContent = 'LV ' + player.level;
  scoreTxt.textContent = game.score;
  killsTxt.textContent = '☠ ' + game.kills;
}

let weaponBoxDirty = true;
function updateWeaponBox() {
  if (!weaponBoxDirty) return;
  weaponBoxDirty = false;
  const box = document.getElementById('weaponBox');
  box.innerHTML = '';
  const shown = player.weapons.slice(-5);
  for (const key of shown) {
    const w = WEAPONS[key];
    const slot = document.createElement('div');
    slot.className = 'wpn-slot';
    slot.style.borderColor = w.color + '33';
    const iconDiv = document.createElement('div');
    iconDiv.className = 'wpn-icon';
    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = 22; iconCanvas.height = 22;
    drawWeaponIcon(iconCanvas.getContext('2d'), key, 22);
    iconDiv.appendChild(iconCanvas);
    const nameDiv = document.createElement('div');
    nameDiv.className = 'wpn-name';
    nameDiv.textContent = w.name;
    slot.appendChild(iconDiv);
    slot.appendChild(nameDiv);
    box.appendChild(slot);
  }
}

// ===== RENDER =====
function render() {
  ctx.fillStyle = '#05010f';
  ctx.fillRect(0,0,W,H);
  
  const sx = game.shake > 0.5 ? rnd(-game.shake, game.shake) : 0;
  const sy = game.shake > 0.5 ? rnd(-game.shake, game.shake) : 0;
  
  ctx.save();
  ctx.translate(W/2 - game.camera.x + sx, H/2 - game.camera.y + sy);
  
  drawGrid();
  
  // ===== CULLING — рисуем только то, что в кадре =====
  const viewL = game.camera.x - W/2 - 100;
  const viewR = game.camera.x + W/2 + 100;
  const viewT = game.camera.y - H/2 - 100;
  const viewB = game.camera.y + H/2 + 100;
  const inView = (x, y) => x >= viewL && x <= viewR && y >= viewT && y <= viewB;
  
  // hazards
  for (const h of game.hazards) {
    if (!inView(h.x, h.y)) continue;
    ctx.save();
    ctx.globalAlpha = 0.4 * (h.life/h.maxLife);
    ctx.fillStyle = '#88ff44';
    ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fill();
    ctx.restore();
  }
  
  // pickups
  for (const p of game.pickups) {
    if (!inView(p.x, p.y)) continue;
    const pulse = 1 + Math.sin(game.t*8)*0.15;
    ctx.save();
    const color = p.type === 'xp' ? '#33ccff' : p.type === 'hp' ? '#ff4488' : p.type === 'arrow' ? '#ffcc00' : '#aa44ff';
    ctx.shadowColor = color; ctx.shadowBlur = 10;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r*pulse, 0, TAU); ctx.fill();
    if (p.type === 'arrow') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x-4, p.y+4); ctx.lineTo(p.x+4, p.y-4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x+4, p.y-4); ctx.lineTo(p.x+2, p.y-2); ctx.moveTo(p.x+4, p.y-4); ctx.lineTo(p.x+6, p.y-6); ctx.stroke();
    }
    ctx.restore();
  }
  
  // enemy bullets
  for (const b of game.eBullets) {
    if (!inView(b.x, b.y)) continue;
    ctx.save();
    ctx.shadowColor = b.color; ctx.shadowBlur = 8;
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
    ctx.restore();
  }
  
  // bullets
  for (const b of game.bullets) {
    if (!inView(b.x, b.y)) continue;
    ctx.save();
    ctx.shadowColor = b.color; ctx.shadowBlur = 8;
    ctx.fillStyle = b.color;
    if (b.trail && b.trail.length > 1 && currentQuality > 0.6) {
      ctx.strokeStyle = b.color; ctx.lineWidth = b.r*0.6; ctx.globalAlpha = 0.4;
      ctx.beginPath();
      for (let i=0;i<b.trail.length;i++) {
        const t = b.trail[i];
        if (i===0) ctx.moveTo(t.x, t.y); else ctx.lineTo(t.x, t.y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
    ctx.restore();
  }
  
  // enemies
  for (const e of game.enemies) {
    if (!inView(e.x, e.y)) continue;
    drawEnemy(e);
  }
  
  // particles (только в кадре)
  const noShadow = currentQuality < 0.8;
  for (const p of game.particles) {
    if (p.blackhole) {
      if (!inView(p.x, p.y)) continue;
      const g = ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,p.r);
      g.addColorStop(0,'rgba(200,68,255,1)');
      g.addColorStop(0.5,'rgba(100,20,150,0.6)');
      g.addColorStop(1,'rgba(20,0,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,TAU); ctx.fill();
      continue;
    }
    if (p.nuke) {
      if (!inView(p.x, p.y)) continue;
      const a = p.life/p.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      if (!noShadow) { ctx.shadowColor = p.color; ctx.shadowBlur = 30; }
      ctx.strokeStyle = p.color; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,TAU); ctx.stroke();
      ctx.fillStyle = p.color.replace(')', ',0.15)').replace('rgb','rgba');
      ctx.fillStyle = 'rgba(255,0,68,0.15)';
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (p.enemyLaser) {
      const a = p.life/p.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      if (!noShadow) { ctx.shadowColor = p.color; ctx.shadowBlur = 20; }
      ctx.strokeStyle = p.color; ctx.lineWidth = 6;
      const ex = p.x+Math.cos(p.ang)*p.len;
      const ey = p.y+Math.sin(p.ang)*p.len;
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(ex,ey); ctx.stroke();
      ctx.restore();
      continue;
    }
    if (p.laser) {
      const a = p.life/p.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      if (!noShadow) { ctx.shadowColor = p.color; ctx.shadowBlur = 15; }
      ctx.strokeStyle = p.color; ctx.lineWidth = p.width || 4;
      ctx.beginPath(); ctx.moveTo(p.x1,p.y1); ctx.lineTo(p.x2,p.y2); ctx.stroke();
      ctx.restore();
      continue;
    }
    if (p.lightning) {
      const a = p.life/p.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      if (!noShadow) { ctx.shadowColor = p.color; ctx.shadowBlur = 15; }
      ctx.strokeStyle = p.color; ctx.lineWidth = 3;
      ctx.beginPath();
      const steps = 4;
      for (let i=0;i<=steps;i++) {
        const tt = i/steps;
        const xx = lerp(p.x1,p.x2,tt) + (i>0&&i<steps ? rnd(-10,10) : 0);
        const yy = lerp(p.y1,p.y2,tt) + (i>0&&i<steps ? rnd(-10,10) : 0);
        if (i===0) ctx.moveTo(xx,yy); else ctx.lineTo(xx,yy);
      }
      ctx.stroke();
      ctx.restore();
      continue;
    }
    if (!inView(p.x, p.y)) continue;
    const a = p.life / p.maxLife;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x-p.size/2, p.y-p.size/2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  
  // orbits
  if (player.weapons.includes('orbit')) {
    const w = WEAPONS.orbit;
    const cnt = 2 + Math.floor(player.level/3);
    const radius = 60 + player.level*2;
    const a0 = player.orbitAngles.orbit || 0;
    for (let i=0;i<cnt;i++) {
      const a = a0 + i*TAU/cnt;
      const ox = player.x + Math.cos(a)*radius;
      const oy = player.y + Math.sin(a)*radius;
      ctx.save();
      ctx.shadowColor = w.color; ctx.shadowBlur = 15;
      ctx.fillStyle = w.color;
      ctx.beginPath(); ctx.arc(ox,oy,7,0,TAU); ctx.fill();
      ctx.restore();
    }
  }
  if (player.weapons.includes('blades')) {
    const w = WEAPONS.blades;
    const cnt = 3 + Math.floor(player.level/2);
    const radius = 80 + player.level*2;
    const a0 = player.orbitAngles.blades || 0;
    for (let i=0;i<cnt;i++) {
      const a = a0 + i*TAU/cnt;
      const ox = player.x + Math.cos(a)*radius;
      const oy = player.y + Math.sin(a)*radius;
      ctx.save();
      ctx.translate(ox, oy); ctx.rotate(a + game.t*10);
      ctx.shadowColor = w.color; ctx.shadowBlur = 15;
      ctx.fillStyle = w.color;
      ctx.fillRect(-2, -9, 4, 18);
      ctx.restore();
    }
  }
  
  // stand behind player
  if (player.stand) {
    const stand = STANDS[player.stand];
    ctx.save();
    ctx.globalAlpha = 0.6 + Math.sin(game.t*3)*0.15;
    ctx.shadowColor = stand.color; ctx.shadowBlur = 20;
    ctx.fillStyle = stand.color;
    ctx.beginPath(); ctx.arc(player.x, player.y - 30, 20, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(stand.icon, player.x, player.y - 30);
    ctx.restore();
  }
  
  drawPlayer();
  
  for (const f of game.floaters) {
    ctx.save();
    ctx.globalAlpha = f.life / f.maxLife;
    ctx.fillStyle = f.color;
    ctx.font = `bold ${f.size}px sans-serif`;
    ctx.textAlign = 'center';
    if (f.crit) { ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeText(f.text, f.x, f.y); }
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }
  
  ctx.restore();
  
  // vignette (только на высоком качестве)
  if (currentQuality > 0.6) {
    const vg = ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.3,W/2,H/2,Math.max(W,H)*0.7);
    vg.addColorStop(0,'rgba(0,0,0,0)');
    vg.addColorStop(1,'rgba(5,1,15,0.7)');
    ctx.fillStyle = vg;
    ctx.fillRect(0,0,W,H);
  }
  
  // time stop overlay
  if (game.timeStop > 0) {
    ctx.fillStyle = `rgba(150,100,255,${Math.min(0.3, game.timeStop*0.15)})`;
    ctx.fillRect(0,0,W,H);
  }
  
  // crosshair
  if (isPC && mouse.active && game.state === 'playing') {
    ctx.save();
    ctx.strokeStyle = '#33ccff';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#33ccff';
    ctx.shadowBlur = 6;
    const mx = mouse.x, my = mouse.y;
    ctx.beginPath(); ctx.arc(mx, my, 10, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(mx, my, 2, 0, TAU); ctx.fillStyle = '#33ccff'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(mx-16, my); ctx.lineTo(mx-6, my);
    ctx.moveTo(mx+6, my); ctx.lineTo(mx+16, my);
    ctx.moveTo(mx, my-16); ctx.lineTo(mx, my-6);
    ctx.moveTo(mx, my+6); ctx.lineTo(mx, my+16);
    ctx.stroke();
    ctx.restore();
  }
  
  if (player.hitFlash > 0) {
    ctx.fillStyle = `rgba(255,50,100,${player.hitFlash*0.4})`;
    ctx.fillRect(0,0,W,H);
  }
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${game.flash})`;
    ctx.fillRect(0,0,W,H);
  }
}

function drawGrid() {
  const size = 60;
  const camx = game.camera.x, camy = game.camera.y;
  const startX = Math.floor((camx - W/2) / size) * size;
  const startY = Math.floor((camy - H/2) / size) * size;
  const endX = camx + W/2 + size;
  const endY = camy + H/2 + size;
  ctx.strokeStyle = 'rgba(51,204,255,0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x=startX; x<=endX; x+=size) { ctx.moveTo(x, startY); ctx.lineTo(x, endY); }
  for (let y=startY; y<=endY; y+=size) { ctx.moveTo(startX, y); ctx.lineTo(endX, y); }
  ctx.stroke();
}

function drawPlayer() {
  for (const t of player.trail) {
    const a = t.life / t.maxLife;
    ctx.globalAlpha = a * 0.3;
    ctx.fillStyle = '#33ccff';
    ctx.beginPath(); ctx.arc(t.x, t.y, player.r * a * 0.8, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  
  ctx.save();
  ctx.translate(player.x, player.y);
  const pulse = 1 + Math.sin(game.t*4)*0.1;
  ctx.shadowColor = player.invuln > 0 ? '#ffffff' : '#33ccff';
  ctx.shadowBlur = 20 * pulse;
  const grad = ctx.createRadialGradient(0,0,0,0,0,player.r*1.5);
  grad.addColorStop(0, player.invuln > 0 ? '#ffffff' : '#aaffff');
  grad.addColorStop(0.5, player.invuln > 0 ? '#cccccc' : '#33ccff');
  grad.addColorStop(1, '#0066aa');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0,0,player.r*pulse,0,TAU); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(0,0,player.r*0.35,0,TAU); ctx.fill();
  ctx.restore();
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  const flash = e.hitFlash > 0;
  const color = flash ? '#ffffff' : e.color;
  if (currentQuality > 0.7) { ctx.shadowColor = color; ctx.shadowBlur = 10; }
  
  const isBoss = e.type.startsWith('boss') || e.type === 'standUser';
  
  if (isBoss) {
    ctx.rotate(e.t * 0.4);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i=0;i<8;i++) {
      const a = i*TAU/8;
      const x = Math.cos(a)*e.r, y = Math.sin(a)*e.r;
      if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0,0,e.r*0.3,0,TAU); ctx.fill();
  } else if (e.ai === 'shooter' || e.ai === 'turret') {
    ctx.fillStyle = color;
    ctx.fillRect(-e.r*0.8, -e.r*0.5, e.r*1.6, e.r);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-e.r*0.3, -e.r*0.3, e.r*0.6, e.r*0.6);
    // пушка
    const ang = Math.atan2(player.y - e.y, player.x - e.x);
    ctx.rotate(ang);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, -2, e.r*1.2, 4);
  } else if (e.ai === 'standUser') {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0,0,e.r,0,TAU); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0,0,e.r+3,0,TAU); ctx.stroke();
  } else if (e.ai === 'ghost' || e.ai === 'invisible') {
    ctx.globalAlpha = 0.5 + Math.sin(e.t*5)*0.3;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0,0,e.r,0,TAU); ctx.fill();
  } else if (e.shield) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0,0,e.r,0,TAU); ctx.fill();
    ctx.strokeStyle = '#aaddff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0,0,e.r+3,0,TAU); ctx.stroke();
  } else if (e.explode) {
    const p = 1 + Math.sin(e.t*10)*0.15;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0,0,e.r*p,0,TAU); ctx.fill();
  } else {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0,0,e.r,0,TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(-e.r*0.3,-e.r*0.3,e.r*0.3,0,TAU); ctx.fill();
  }
  ctx.restore();
  
  if (e.maxHp > 50) {
    const w = e.r*2.2, h = 4;
    const pct = e.hp / e.maxHp;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(e.x-w/2, e.y-e.r-10, w, h);
    ctx.fillStyle = pct > 0.5 ? '#ff3366' : '#ffaa33';
    ctx.fillRect(e.x-w/2, e.y-e.r-10, w*pct, h);
  }
}

// ===== UPGRADES =====
const UPGRADE_POOL = [
  { id:'dmg',   name:'Урон +20%',   desc:'Все оружия сильнее', icon:'⚔', color:'#ff3366', apply:()=>player.dmgMul *= 1.2 },
  { id:'rate',  name:'Скорострельность +15%', desc:'Стреляешь чаще', icon:'⚡', color:'#ffaa33', apply:()=>player.fireRateMul *= 1.15 },
  { id:'speed', name:'Скорость +15%', desc:'Двигаешься быстрее', icon:'💨', color:'#33ccff', apply:()=>player.spdMul *= 1.15 },
  { id:'hp',    name:'Макс. HP +30', desc:'Восстановление 30 HP', icon:'❤', color:'#ff4488', apply:()=>{player.maxHp+=30;player.hp+=30;} },
  { id:'magnet',name:'Магнит XP +60%', desc:'Больше радиус', icon:'🧲', color:'#aa44ff', apply:()=>player.magnet *= 1.6 },
  { id:'crit',  name:'Крит +10%', desc:'Шанс крита', icon:'✴', color:'#ffff44', apply:()=>player.critChance = Math.min(0.8, player.critChance+0.1) },
  { id:'critM', name:'Крит-урон x3', desc:'Криты сильнее', icon:'💥', color:'#ff8844', apply:()=>player.critMult = 3 },
  { id:'life',  name:'Вампиризм 5%', desc:'Урон → HP', icon:'🩸', color:'#ff0044', apply:()=>player.lifesteal = Math.min(0.3, player.lifesteal+0.05) },
  { id:'heal',  name:'Полное лечение', desc:'Всё HP', icon:'💊', color:'#66ff99', apply:()=>player.hp = player.maxHp },
  { id:'regen', name:'Регенерация', desc:'+1 HP/сек', icon:'🌿', color:'#88ff88', apply:()=>player.regen = (player.regen||0)+1 },
];
// Добавляем все оружия
for (const key of Object.keys(WEAPONS)) {
  if (key === 'pistol') continue;
  const w = WEAPONS[key];
  UPGRADE_POOL.push({ id:'w_'+key, name:w.name, desc:'Новое оружие', icon:'🔫', color:w.color, apply:()=>addWeapon(key) });
}

function addWeapon(key) {
  if (!player.weapons.includes(key)) {
    player.weapons.push(key);
    weaponBoxDirty = true;
  }
}

function showUpgrades() {
  game.state = 'upgrade';
  const modal = document.getElementById('upgradeModal');
  const pool = UPGRADE_POOL.filter(u => !(u.id.startsWith('w_') && player.weapons.includes(u.id.slice(2))));
  const picks = [];
  const used = new Set();
  const weaponUpgrades = pool.filter(u=>u.id.startsWith('w_'));
  const statUpgrades = pool.filter(u=>!u.id.startsWith('w_'));
  
  if (player.weapons.length < 8 && weaponUpgrades.length) {
    const w = weaponUpgrades[rndInt(0,weaponUpgrades.length-1)];
    picks.push(w); used.add(w.id);
  }
  while (picks.length < 3) {
    const src = (statUpgrades.length && picks.length > 1) ? statUpgrades : pool;
    const p = src[rndInt(0,src.length-1)];
    if (used.has(p.id)) continue;
    used.add(p.id); picks.push(p);
  }
  
  modal.querySelectorAll('.upgrade-card').forEach(n=>n.remove());
  for (const up of picks) {
    const card = document.createElement('div');
    card.className = 'upgrade-card';
    card.style.borderColor = up.color + '66';
    card.innerHTML = `
      <div class="up-icon" style="background:${up.color}22;color:${up.color}">${up.icon}</div>
      <div class="up-info">
        <div class="up-name" style="color:${up.color}">${up.name}</div>
        <div class="up-desc">${up.desc}</div>
      </div>
    `;
    card.onclick = () => {
      up.apply();
      beep(880, 0.15, 'sine', 0.25, 300);
      spawnParticles(player.x, player.y, up.color, 15, 200, 0.5, 3);
      modal.classList.remove('show');
      game.state = 'playing';
      startWave(game.wave + 1);
    };
    modal.appendChild(card);
  }
  modal.classList.add('show');
}

// ===== GAME FLOW =====
function startGame() {
  initAudio();
  document.getElementById('overlay').classList.add('hide');
  game.state = 'playing';
  paused = false;
  game.t = 0; game.score = 0; game.kills = 0; game.wave = 0;
  game.enemies = []; game.bullets = []; game.eBullets = []; game.particles = []; game.pickups = []; game.floaters = []; game.hazards = [];
  game.spawnQueue = []; game.spawnTimer = 0; game.waveTimer = 0;
  game.shake = 0; game.flash = 0; game.timeStop = 0;
  
  player.x = 0; player.y = 0; player.hp = 100; player.maxHp = 100;
  player.level = 1; player.xp = 0; player.xpNext = 10;
  player.weapons = ['pistol'];
  player.cooldowns = {}; player.fireRateMul = 1; player.dmgMul = 1; player.spdMul = 1;
  player.critChance = 0; player.critMult = 2; player.lifesteal = 0; player.regen = 0;
  player.magnet = 60; player.invuln = 0; player.trail = []; player.orbitAngles = {};
  player.stand = null; player.standCd = [0,0,0];
  player.arrowUsed = false; player.arrowAvailable = true;
  player.dodgeTimer = 0;
  game.camera.x = 0; game.camera.y = 0;
  weaponBoxDirty = true;
  updateWeaponBox();
  updateStandSkillsUI();
  
  startWave(1);
  updateHud();
}

function gameOver() {
  game.state = 'gameover';
  beep(200, 0.5, 'sawtooth', 0.4, -150);
  spawnParticles(player.x, player.y, '#33ccff', 30, 350, 0.8, 5);
  game.shake = 18;
  setTimeout(() => {
    const ov = document.getElementById('overlay');
    ov.querySelector('h1').textContent = 'GAME OVER';
    ov.querySelectorAll('p').forEach((p,i)=>{
      if (i===0) p.innerHTML = `Волна: <span style="color:#ff3366">${game.wave}</span>`;
      if (i===1) p.innerHTML = `Счёт: <span style="color:#33ccff">${game.score}</span> &nbsp;|&nbsp; Убийств: <span style="color:#ffaa33">${game.kills}</span>`;
      if (i===2) p.style.display = 'none';
    });
    document.getElementById('startBtn').textContent = 'ЕЩЁ РАЗ';
    ov.classList.remove('hide');
  }, 800);
}

document.getElementById('startBtn').onclick = startGame;

let paused = false;
function togglePause() {
  if (game.state !== 'playing') return;
  paused = !paused;
  document.getElementById('pauseBtn').textContent = paused ? '▶' : '❚❚';
}
document.getElementById('pauseBtn').onclick = togglePause;

// ===== LOOP с FPS-контролем =====
function loop(ts) {
  const dtRaw = (ts - game.last) / 1000 || 0;
  game.last = ts;
  const dt = Math.min(dtRaw, 0.05);
  
  // FPS-контроль
  if (dtRaw > 0) {
    fpsBuffer.push(1/dtRaw);
    if (fpsBuffer.length > 30) fpsBuffer.shift();
    if (ts - lastFpsCheck > 3000) {
      lastFpsCheck = ts;
      const avgFps = fpsBuffer.reduce((a,b)=>a+b,0) / fpsBuffer.length;
      if (avgFps < 40 && currentQuality > 0.4) {
        currentQuality = Math.max(0.4, currentQuality - 0.2);
        DPR = Math.max(0.7, DPR - 0.2);
        resize();
      } else if (avgFps > 55 && currentQuality < 1) {
        currentQuality = Math.min(1, currentQuality + 0.1);
      }
    }
  }
  
  if (game.state === 'playing' && !paused) {
    update(dt);
    updateWeaponBox();
  } else {
    for (const p of game.particles) if (!p.laser && !p.lightning && !p.blackhole && !p.nuke && !p.enemyLaser) { p.x += p.vx*dt; p.y += p.vy*dt; p.life -= dt; }
    game.particles = game.particles.filter(p=>{if(p.life<=0){releaseParticle(p);return false}return true});
    game.shake = Math.max(0, game.shake - dt*30);
    if (game.flash > 0) game.flash -= dt;
  }
  
  if (game.state === 'playing' || game.state === 'upgrade' || game.state === 'gameover' || game.state === 'roulette') render();
  else { ctx.fillStyle = '#05010f'; ctx.fillRect(0,0,W,H); }
  
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

document.addEventListener('touchmove', e=>{ if (e.target.closest('#upgradeModal,#rouletteModal,#overlay')) return; e.preventDefault(); }, {passive:false});

})();