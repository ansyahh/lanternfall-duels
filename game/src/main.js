// Lanternfall Duels — an original three-lane card battler.
// You and a keeper AI each hold a hand of Ember / Tide / Leaf / Star cards.
// Spend lanterns to place allies in the Harbour, the Rooftops and the
// Observatory, chain same-suit combos, then ring the bell: the keeper
// answers, the lanes clash, and whatever gets through burns the keeper
// on the other side. Beat three keepers before your own light goes out.

import { SUITS, CARD_BY_ID, buildDeck, LANES, KEEPERS, BOONS } from './cards.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

// ---------- deterministic random ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(Number(params.get('seed')) || (Date.now() % 2147483647));
const sleep = (ms) => new Promise((r) => setTimeout(r, SHOT ? Math.min(ms, 30) : ms));

// ---------- sound: tiny synthesized plucks, no audio files ----------
let audio = null, muted = false;
function tone(freq, dur = 0.16, type = 'triangle', gain = 0.06, when = 0) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime + when;
    const osc = audio.createOscillator(), g = audio.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch { /* sound is decoration; never break the duel for it */ }
}
const sfx = {
  play: () => { tone(523, 0.14); tone(784, 0.18, 'triangle', 0.05, 0.07); },
  combo: () => { tone(659, 0.12); tone(880, 0.14, 'triangle', 0.05, 0.06); tone(1175, 0.2, 'triangle', 0.05, 0.12); },
  clash: () => tone(150, 0.22, 'sawtooth', 0.045),
  hurt: () => tone(220, 0.25, 'square', 0.035),
  bell: () => { tone(1047, 0.5, 'sine', 0.07); tone(1568, 0.4, 'sine', 0.04, 0.02); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.06, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.06, i * 0.16)),
};

// ---------- game state ----------
const S = {
  phase: 'title', // title | play | keeper | clash | boon | win | lose
  help: false,
  keeperIndex: 0,
  round: 1,
  score: 0,
  boons: [],
  you: null, foe: null,
  selected: -1,       // index into your hand
  laneCursor: 1,
  lastSuit: null, combo: 0,
  log: [],
  floaters: [], particles: [], shake: 0, banner: null,
  boonChoices: [],
  hover: { x: -1, y: -1 },
  time: 0,
};

function duellist(name, life, shield) {
  return {
    name, life, maxLife: life, shield,
    deck: buildDeck(rng), hand: [], lanes: [null, null, null],
    energy: 0, maxEnergy: 0, fatigue: 0,
  };
}

function logLine(text) {
  S.log.unshift(text);
  S.log = S.log.slice(0, 7);
}

function drawCards(who, n, quiet = false) {
  for (let i = 0; i < n; i++) {
    if (who.hand.length >= 8) { logLine(`${who.name}'s hand is full.`); return; }
    if (!who.deck.length) {
      who.fatigue += 1;
      hurtKeeper(who, who.fatigue, 'fatigue');
      logLine(`${who.name} is out of cards — fatigue ${who.fatigue}!`);
      continue;
    }
    who.hand.push(who.deck.pop());
  }
  if (!quiet && n > 0 && who === S.you) logLine(`You draw ${n}.`);
}

function hurtKeeper(who, amount, why = '') {
  if (amount <= 0) return 0;
  const soaked = Math.min(who.shield, amount);
  who.shield -= soaked;
  const through = amount - soaked;
  who.life -= through;
  if (who === S.foe && through > 0) S.score += through * 10;
  if (through > 0) addFloater(who === S.you ? 1155 : 120, who === S.you ? 470 : 52,
    `-${through}`, who === S.you ? '#ff6b6b' : '#ffd94d', 30);
  if (why) logLine(`${who.name} takes ${through}${soaked ? ` (${soaked} shielded)` : ''}.`);
  return through;
}

function mendKeeper(who, amount) {
  const healed = Math.min(who.maxLife - who.life, amount);
  who.life += healed;
  if (healed > 0) addFloater(who === S.you ? 1155 : 120, who === S.you ? 470 : 52,
    `+${healed}`, '#8be26b', 24);
  return healed;
}

function addFloater(x, y, text, color = '#fff', size = 22) {
  S.floaters.push({ x, y, text, color, size, born: S.time, life: SHOT ? 999 : 1.5 });
}
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 40 + rng() * 160;
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      born: S.time, life: 0.7 + rng() * 0.6, color, r: 2 + rng() * 3.5 });
  }
}

// ---------- duel flow ----------
function startCampaign() {
  S.keeperIndex = 0; S.score = 0; S.boons = [];
  startDuel();
}

function startDuel() {
  const keeper = KEEPERS[S.keeperIndex];
  const hearth = S.boons.includes('hearth') ? 4 : 0;
  S.you = duellist('You', 20 + hearth, 0);
  S.foe = duellist(keeper.name, keeper.life, keeper.shield);
  S.round = 0;
  S.log = [];
  logLine(`${keeper.name} takes the far side of the table.`);
  logLine(keeper.blurb);
  drawCards(S.you, 5, true);
  drawCards(S.foe, 5, true);
  beginRound();
}

function beginRound() {
  S.round += 1;
  S.phase = 'play';
  S.selected = -1; S.lastSuit = null; S.combo = 0;
  const wick = S.boons.includes('wick') ? 1 : 0;
  S.you.maxEnergy = Math.min(3 + S.round - 1 + wick, 8);
  S.you.energy = S.you.maxEnergy;
  S.foe.maxEnergy = Math.min(3 + S.round - 1 + S.keeperIndex, 8);
  S.foe.energy = S.foe.maxEnergy;
  if (S.round > 1) {
    drawCards(S.you, 2 + (S.boons.includes('satchel') ? 1 : 0), true);
    drawCards(S.foe, 2, true);
  }
  S.banner = { text: `Round ${S.round}`, sub: 'Spend your lanterns, then ring the bell (E).', born: S.time };
  logLine(`— Round ${S.round}: ${S.you.energy} lanterns lit.`);
}

function suitAdvantage(attackerSuit, defenderSuit) {
  return SUITS[attackerSuit].beats === defenderSuit;
}

// Play a card for `who`. lane is required for allies and targeted spells.
function playCard(who, handIndex, lane) {
  const card = who.hand[handIndex];
  if (!card || card.cost > who.energy) return false;
  const foe = who === S.you ? S.foe : S.you;
  if (card.type === 'ally' && who.lanes[lane]) return false;
  who.hand.splice(handIndex, 1);
  who.energy -= card.cost;

  // Same-suit chain: the second and later cards of a suit in one round
  // arrive stronger (allies) or replace themselves (spells).
  let chained = false;
  if (who === S.you) {
    chained = S.lastSuit === card.suit;
    S.combo = chained ? S.combo + 1 : 1;
    S.lastSuit = card.suit;
    if (chained) { S.score += 15 * S.combo; sfx.combo(); logLine(`Suit combo ×${S.combo}!`); }
  }

  if (card.type === 'ally') {
    const ally = { ...card, hp: card.health, shield: 0, born: S.time };
    if (card.ability === 'guard') ally.shield = 2;
    if (card.ability === 'guard3') ally.shield = 3;
    if (card.suit === 'star') ally.shield += 1;
    if (chained) { ally.power += 1; ally.hp += 1; }
    if (who === S.you && S.boons.includes('edge')) ally.power += 1;
    who.lanes[lane] = ally;
    const p = laneSlot(who === S.you, lane);
    burst(p.x + 59, p.y + 75, SUITS[card.suit].color, 14);
    logLine(`${who.name} plays ${card.name} to ${LANES[lane].name}.`);
  } else {
    logLine(`${who.name} casts ${card.name}.`);
    const p = lane != null ? laneSlot(who !== S.you, lane) : { x: 580, y: 300 };
    burst(p.x + 59, p.y + 75, SUITS[card.suit].color, 22);
    if (chained && who === S.you) drawCards(who, 1, true);
  }
  applyAbility(who, foe, card, lane);
  if (who === S.you) sfx.play();
  return true;
}

function applyAbility(who, foe, card, lane) {
  switch (card.ability) {
    case 'spark': hurtKeeper(foe, 1); break;
    case 'spark2': hurtKeeper(foe, 2); break;
    case 'draw': drawCards(who, 1, true); break;
    case 'mend': mendKeeper(who, 3); break;
    case 'mend4': mendKeeper(who, 4); break;
    case 'grow': who.lanes.forEach((a) => { if (a) a.hp += 1; }); break;
    case 'energy': who.energy += 1; break;
    case 'volley': {
      const target = foe.lanes[lane];
      if (target) damageAlly(foe, lane, 3);
      else hurtKeeper(foe, 3);
      break;
    }
    case 'favour': drawCards(who, 2, true); mendKeeper(who, 2); break;
    case 'bloom': who.lanes.forEach((a) => { if (a) { a.power += 1; a.hp += 2; } }); break;
    case 'starfall': [0, 1, 2].forEach((l) => { if (foe.lanes[l]) damageAlly(foe, l, 2); }); break;
    case 'rite': who.energy += 2; mendKeeper(who, 2); break;
    default: break; // swift / thorns / guard resolve in the clash
  }
}

function damageAlly(owner, lane, amount) {
  const ally = owner.lanes[lane];
  if (!ally || amount <= 0) return 0;
  const soaked = Math.min(ally.shield, amount);
  ally.shield -= soaked;
  const through = amount - soaked;
  ally.hp -= through;
  const p = laneSlot(owner === S.you, lane);
  addFloater(p.x + 59, p.y + 60, `-${amount}`, '#ff8a5c', 26);
  if (ally.hp <= 0) {
    const excess = -ally.hp;
    owner.lanes[lane] = null;
    burst(p.x + 59, p.y + 75, SUITS[ally.suit].color, 24);
    logLine(`${ally.name} is snuffed out.`);
    if (owner === S.foe) S.score += 25;
    return excess;
  }
  return 0;
}

// ---------- the keeper AI ----------
// Greedy but not blind: it prices every card it can afford in every lane,
// favouring suit advantage, empty lanes it can burn through, and lethal.
function keeperMoveValue(card, lane) {
  const mine = S.foe.lanes[lane], theirs = S.you.lanes[lane];
  let v = card.cost * 1.6 + rng() * 0.8;
  if (card.type === 'ally') {
    if (mine) return -Infinity;
    v += card.power * 1.5 + card.health;
    if (theirs) {
      if (suitAdvantage(card.suit, theirs.suit)) v += 4;
      if (suitAdvantage(theirs.suit, card.suit)) v -= 3;
      if (card.power >= theirs.hp + theirs.shield) v += 3; // a clean trade
    } else {
      v += card.power * 1.2; // unopposed: straight at your life
      if (card.power >= S.you.life + S.you.shield) v += 100;
    }
    if (LANES[lane].bonus === 'power') v += 1;
  } else if (card.ability === 'volley') {
    v += theirs ? Math.min(3, theirs.hp) * 1.8 : 4.5;
    if (!theirs && 3 >= S.you.life + S.you.shield) v += 100;
  } else if (card.ability === 'starfall') {
    v += S.you.lanes.filter(Boolean).length * 3;
  } else if (card.ability === 'bloom') {
    v += S.foe.lanes.filter(Boolean).length * 2.6;
  } else {
    v += 2.2; // draw / mend / rite are fine whenever affordable
  }
  return v;
}

async function keeperTurn() {
  S.phase = 'keeper';
  S.selected = -1;
  S.banner = { text: `${S.foe.name} answers…`, sub: '', born: S.time };
  await sleep(650);
  for (let guard = 0; guard < 8; guard++) {
    let best = null;
    S.foe.hand.forEach((card, i) => {
      if (card.cost > S.foe.energy) return;
      for (let lane = 0; lane < 3; lane++) {
        const v = keeperMoveValue(card, lane);
        if (!best || v > best.v) best = { i, lane, v };
      }
    });
    if (!best || best.v < 2.4) break;
    playCard(S.foe, best.i, best.lane);
    sfx.play();
    await sleep(620);
    if (checkDuelEnd()) return;
  }
  await clash();
}

// ---------- the clash ----------
function clashPower(ally, lane, defender) {
  let p = ally.power;
  if (LANES[lane].bonus === 'power') p += 1;
  if (defender && suitAdvantage(ally.suit, defender.suit)) p += 2;
  return p;
}

async function clash() {
  S.phase = 'clash';
  S.banner = { text: 'The lanes clash!', sub: 'Ember scorches Leaf · Leaf drinks Tide · Tide douses Ember', born: S.time };
  sfx.bell();
  await sleep(700);
  for (let lane = 0; lane < 3; lane++) {
    const mine = S.you.lanes[lane], theirs = S.foe.lanes[lane];
    if (!mine && !theirs) continue;
    const p = laneSlot(true, lane);
    burst(p.x + 59, p.y - 30, '#ffd94d', 10);
    sfx.clash();
    S.shake = Math.max(S.shake, 4);
    await sleep(420);

    if (mine && !theirs) {
      const dmg = clashPower(mine, lane, null);
      const through = hurtKeeper(S.foe, dmg);
      logLine(`${mine.name} burns through ${LANES[lane].name} for ${dmg}.`);
      if (LANES[lane].bonus === 'draw' && through > 0) drawCards(S.you, 1, true);
      if (LANES[lane].bonus === 'mend') mine.hp = Math.min(mine.hp + 2, mine.health + 4);
    } else if (theirs && !mine) {
      const dmg = clashPower(theirs, lane, null);
      hurtKeeper(S.you, dmg);
      sfx.hurt();
      logLine(`${theirs.name} burns through ${LANES[lane].name} for ${dmg}.`);
      if (LANES[lane].bonus === 'mend') theirs.hp = Math.min(theirs.hp + 2, theirs.health + 4);
    } else if (mine && theirs) {
      const myHit = clashPower(mine, lane, theirs);
      const theirHit = clashPower(theirs, lane, mine);
      const mySwift = mine.ability === 'swift', theirSwift = theirs.ability === 'swift';
      const strike = (owner, targetLane, amount, source) => {
        const excess = damageAlly(owner, targetLane, amount);
        if (source.ability === 'thorns') { /* thorns belong to the defender */ }
        return excess;
      };
      let excessToFoe = 0, excessToYou = 0;
      if (mySwift && !theirSwift) {
        excessToFoe = strike(S.foe, lane, myHit, mine);
        if (S.foe.lanes[lane]) excessToYou = strike(S.you, lane, theirHit, theirs);
      } else if (theirSwift && !mySwift) {
        excessToYou = strike(S.you, lane, theirHit, theirs);
        if (S.you.lanes[lane]) excessToFoe = strike(S.foe, lane, myHit, mine);
      } else {
        excessToFoe = strike(S.foe, lane, myHit, mine);
        excessToYou = strike(S.you, lane, theirHit, theirs);
      }
      // Thorns bite whoever swung at them, if that swinger still stands.
      if (theirs.ability === 'thorns' && S.you.lanes[lane]) damageAlly(S.you, lane, 1);
      if (mine.ability === 'thorns' && S.foe.lanes[lane]) damageAlly(S.foe, lane, 1);
      if (excessToFoe > 0) {
        hurtKeeper(S.foe, excessToFoe);
        if (LANES[lane].bonus === 'draw') drawCards(S.you, 1, true);
      }
      if (excessToYou > 0) hurtKeeper(S.you, excessToYou);
      const survivor = S.you.lanes[lane] || S.foe.lanes[lane];
      if (survivor && LANES[lane].bonus === 'mend') {
        survivor.hp = Math.min(survivor.hp + 2, survivor.health + 4);
      }
      logLine(`${LANES[lane].name}: ${mine.name} ${myHit} ⚔ ${theirHit} ${theirs.name}.`);
    }
    await sleep(560);
    if (checkDuelEnd()) return;
  }
  if (S.round >= 12) {
    logLine('Dawn breaks over the harbour — the brighter lantern wins.');
    if (S.you.life >= S.foe.life) return duelWon();
    return duelLost();
  }
  beginRound();
}

function checkDuelEnd() {
  if (S.foe.life <= 0 && S.you.life > 0) { duelWon(); return true; }
  if (S.you.life <= 0) { duelLost(); return true; }
  return false;
}

function duelWon() {
  S.score += 200 + S.you.life * 5;
  sfx.win();
  burst(640, 320, '#ffd94d', 60);
  if (S.keeperIndex >= KEEPERS.length - 1) {
    S.phase = 'win';
    logLine('The last lantern is yours. The harbour glows again.');
  } else {
    S.phase = 'boon';
    const pool = BOONS.filter((b) => !S.boons.includes(b.id) || b.id === 'hearth');
    S.boonChoices = [...pool].sort(() => rng() - 0.5).slice(0, 3);
    logLine(`${S.foe.name} bows out. Choose a boon.`);
  }
}

function duelLost() {
  S.phase = 'lose';
  sfx.lose();
  logLine('Your lantern gutters and goes dark…');
}

function pickBoon(boon) {
  S.boons.push(boon.id);
  S.keeperIndex += 1;
  startDuel();
  if (boon.id === 'hearth') mendKeeper(S.you, 8);
  logLine(`Boon taken: ${boon.name}.`);
}

// ---------- layout ----------
const LANE_X = [252, 512, 772];
const LANE_W = 232;
function laneSlot(mine, lane) {
  return { x: LANE_X[lane] + 57, y: mine ? 330 : 108, w: 118, h: 152 };
}
function handCardRect(i, count) {
  const w = 138, h = 188;
  const spread = Math.min(148, 880 / Math.max(count, 1));
  const total = spread * (count - 1) + w;
  const x = 512 - total / 2 + i * spread;
  const lift = i === S.selected ? 34 : 0;
  return { x, y: 592 - lift, w, h };
}
const END_BTN = { x: 1052, y: 560, w: 196, h: 56 };

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color = '#f4ead2', align = 'left', weight = '600') {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, align = 'left', lh = 1.25) {
  ctx.font = `500 ${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxW && line) {
      text(line, x, yy, size, color, align, '500');
      line = word; yy += size * lh;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) text(line, x, yy, size, color, align, '500');
  return yy;
}

// Suit glyphs drawn as shapes, so no font or image asset is needed.
function suitGlyph(suit, x, y, r) {
  const c = SUITS[suit].color;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = c;
  ctx.beginPath();
  if (suit === 'ember') { // flame
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.9, -r * 0.2, r * 0.7, r * 0.7, 0, r);
    ctx.bezierCurveTo(-r * 0.7, r * 0.7, -r * 0.9, -r * 0.2, 0, -r);
  } else if (suit === 'tide') { // droplet
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(r * 0.85, r * 0.15, r * 0.75, r * 0.85, 0, r);
    ctx.bezierCurveTo(-r * 0.75, r * 0.85, -r * 0.85, r * 0.15, 0, -r);
  } else if (suit === 'leaf') { // leaf
    ctx.moveTo(-r * 0.8, r * 0.8);
    ctx.bezierCurveTo(-r * 0.8, -r * 0.7, r * 0.2, -r, r * 0.9, -r * 0.9);
    ctx.bezierCurveTo(r * 0.9, r * 0.4, r * 0.1, r * 0.9, -r * 0.8, r * 0.8);
  } else { // star
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

// Little geometric portraits: each creature kind is a few shapes and a
// pair of eyes, tinted by its suit.
function portrait(card, x, y, w, h) {
  const suit = SUITS[card.suit];
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, suit.deep);
  grad.addColorStop(1, '#141c2e');
  ctx.fillStyle = grad;
  rr(x, y, w, h, 8); ctx.fill();
  // drifting sparks / bubbles / motes behind the creature
  ctx.fillStyle = 'rgba(255,235,190,0.5)';
  for (let i = 0; i < 7; i++) {
    const px = x + ((i * 37 + card.name.length * 13) % Math.max(w - 12, 1)) + 6;
    const py = y + ((i * 23 + card.cost * 7) % Math.max(h - 12, 1)) + 6;
    ctx.beginPath(); ctx.arc(px, py, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  const cx = x + w / 2, cy = y + h / 2 + 4, r = Math.min(w, h) * 0.3;
  ctx.fillStyle = suit.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  const body = (rx, ry, dy = 0) => {
    ctx.beginPath(); ctx.ellipse(cx, cy + dy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };
  const ear = (dx, dy, s = 1) => {
    ctx.beginPath();
    ctx.moveTo(cx + dx - 7 * s, cy + dy);
    ctx.lineTo(cx + dx, cy + dy - 18 * s);
    ctx.lineTo(cx + dx + 7 * s, cy + dy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  switch (card.kind) {
    case 'kite': case 'moth': case 'page':
      ctx.beginPath(); // wings
      ctx.ellipse(cx - r, cy, r * 0.95, r * 0.5, -0.6, 0, Math.PI * 2);
      ctx.ellipse(cx + r, cy, r * 0.95, r * 0.5, 0.6, 0, Math.PI * 2);
      ctx.fill(); body(r * 0.45, r * 0.85); break;
    case 'fox': case 'cat': case 'imp':
      ear(-r * 0.62, -r * 0.55); ear(r * 0.62, -r * 0.55);
      body(r * 0.95, r * 0.8); break;
    case 'owl': case 'heron':
      body(r * 0.8, r * 1.0);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx - r * 0.34, cy - r * 0.3, r * 0.3, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.34, cy - r * 0.3, r * 0.3, 0, Math.PI * 2);
      ctx.fill(); break;
    case 'whale': case 'eel':
      body(r * 1.35, r * 0.62);
      ctx.beginPath();
      ctx.moveTo(cx + r * 1.25, cy);
      ctx.lineTo(cx + r * 1.8, cy - r * 0.55);
      ctx.lineTo(cx + r * 1.8, cy + r * 0.55);
      ctx.closePath(); ctx.fill(); break;
    case 'golem': case 'warden': case 'willow':
      rr(cx - r * 0.85, cy - r * 0.95, r * 1.7, r * 1.9, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      rr(cx - r * 0.85, cy + r * 0.25, r * 1.7, 5, 2); ctx.fill(); break;
    case 'boar': case 'cub':
      body(r * 1.05, r * 0.78);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.28, r * 0.42, r * 0.3, 0, 0, Math.PI * 2); ctx.fill(); break;
    default: // spells: a big suit glyph over a ring
      ctx.strokeStyle = suit.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, r * 1.05, 0, Math.PI * 2); ctx.stroke();
      suitGlyph(card.suit, cx, cy, r * 0.8);
      return;
  }
  // eyes (owl/heron already wear white discs)
  ctx.fillStyle = '#17202e';
  ctx.beginPath();
  ctx.arc(cx - r * 0.34, cy - r * 0.28, Math.max(2.4, r * 0.11), 0, Math.PI * 2);
  ctx.arc(cx + r * 0.34, cy - r * 0.28, Math.max(2.4, r * 0.11), 0, Math.PI * 2);
  ctx.fill();
  suitGlyph(card.suit, x + w - 15, y + 15, 9);
}

// One card face, used for hand cards and board allies alike. Board allies
// pass their live hp/shield/power so damage is readable at a glance.
function drawCard(card, x, y, w, h, opts = {}) {
  const suit = SUITS[card.suit];
  const affordable = opts.affordable !== false;
  ctx.save();
  if (opts.glow) { ctx.shadowColor = suit.color; ctx.shadowBlur = 22; }
  ctx.fillStyle = affordable ? '#f7ecd2' : '#b9ac8f';
  rr(x, y, w, h, 12); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = suit.deep; ctx.lineWidth = opts.glow ? 4 : 2.5;
  rr(x, y, w, h, 12); ctx.stroke();
  // cost lantern, top-left
  ctx.fillStyle = '#23304a';
  ctx.beginPath(); ctx.arc(x + 17, y + 17, 14, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2; ctx.stroke();
  text(String(card.cost), x + 17, y + 18, 17, '#ffd94d', 'center', '700');
  // name
  const nameSize = w > 125 ? 14.5 : 12.5;
  text(card.name, x + w / 2 + 8, y + 17, nameSize, '#2a2118', 'center', '700');
  portrait(card, x + 8, y + 32, w - 16, h * 0.42);
  // suit + type line
  suitGlyph(card.suit, x + 16, y + 42 + h * 0.42, 8);
  text(`${suit.label} ${card.type === 'ally' ? 'ally' : 'spell'}`,
    x + 28, y + 42 + h * 0.42, 12, suit.deep, 'left', '700');
  if (!opts.compact) {
    wrap(card.text, x + 9, y + 58 + h * 0.42, w - 18, 11.5, '#463a28', 'left', 1.22);
  } else {
    text(card.ability === 'swift' ? 'Swift' : card.ability === 'thorns' ? 'Thorns'
      : card.ability.startsWith('guard') ? 'Guard' : SUITS[card.suit].label,
      x + w / 2, y + 58 + h * 0.42, 12, '#463a28', 'center', '700');
  }
  if (card.type === 'ally') {
    const power = opts.power ?? card.power;
    const hp = opts.hp ?? card.health;
    // power (sword side, bottom-left) and health (bottom-right)
    ctx.fillStyle = '#8a2c12';
    ctx.beginPath(); ctx.arc(x + 18, y + h - 18, 15, 0, Math.PI * 2); ctx.fill();
    text(String(power), x + 18, y + h - 17, 17, '#ffe9d2', 'center', '700');
    ctx.fillStyle = hp < card.health ? '#b3232a' : '#2e5c1e';
    ctx.beginPath(); ctx.arc(x + w - 18, y + h - 18, 15, 0, Math.PI * 2); ctx.fill();
    text(String(hp), x + w - 18, y + h - 17, 17, '#eaffea', 'center', '700');
    if (opts.shield > 0) {
      ctx.fillStyle = '#39b8d8';
      ctx.beginPath(); ctx.arc(x + w - 18, y + h - 48, 12, 0, Math.PI * 2); ctx.fill();
      text(String(opts.shield), x + w - 18, y + h - 47, 13, '#06222e', 'center', '700');
    }
  }
  ctx.restore();
}

function drawCardBack(x, y, w, h) {
  ctx.fillStyle = '#23304a';
  rr(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = '#c9a44d'; ctx.lineWidth = 2;
  rr(x + 4, y + 4, w - 8, h - 8, 7); ctx.stroke();
  suitGlyph('star', x + w / 2, y + h / 2, Math.min(w, h) * 0.24);
}

// ---------- scene ----------
function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0d1526');
  grad.addColorStop(0.55, '#16233d');
  grad.addColorStop(1, '#0a101d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // stars
  ctx.fillStyle = 'rgba(255,240,200,0.75)';
  for (let i = 0; i < 90; i++) {
    const x = (i * 149) % W, y = (i * 83) % 300;
    ctx.globalAlpha = 0.25 + ((i * 7) % 10) / 16;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // moon
  ctx.fillStyle = '#f4e3b2';
  ctx.beginPath(); ctx.arc(1196, 58, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d1526';
  ctx.beginPath(); ctx.arc(1208, 50, 22, 0, Math.PI * 2); ctx.fill();
  // harbour rooftops silhouette
  ctx.fillStyle = '#0a0f1a';
  ctx.beginPath();
  ctx.moveTo(0, 800);
  const roofs = [760, 712, 744, 700, 736, 708, 752, 718, 746, 704, 738, 714, 758];
  roofs.forEach((y, i) => { ctx.lineTo(i * 110, y); ctx.lineTo(i * 110 + 55, y - 26); });
  ctx.lineTo(W, 800);
  ctx.closePath(); ctx.fill();
  // lit windows
  ctx.fillStyle = 'rgba(255,205,110,0.85)';
  for (let i = 0; i < 46; i++) {
    const x = (i * 97) % W, y = 716 + ((i * 41) % 66);
    if ((i * 13) % 5) ctx.fillRect(x, y, 5, 7);
  }
  // hanging lanterns along the top
  for (let i = 0; i < 9; i++) {
    const x = 90 + i * 140, sway = Math.sin(S.time * 0.9 + i * 1.7) * 4;
    ctx.strokeStyle = 'rgba(220,190,130,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + sway, 34); ctx.stroke();
    const glow = ctx.createRadialGradient(x + sway, 46, 2, x + sway, 46, 30);
    glow.addColorStop(0, 'rgba(255,205,110,0.55)');
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x + sway, 46, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i % 3 === 0 ? '#ff9a4d' : i % 3 === 1 ? '#ffd94d' : '#7ec8e3';
    rr(x + sway - 8, 34, 16, 22, 7); ctx.fill();
  }
}

function lifePill(x, y, who, align = 'left') {
  const w = 210;
  const bx = align === 'left' ? x : x - w;
  ctx.fillStyle = 'rgba(10,16,29,0.82)';
  rr(bx, y, w, 52, 12); ctx.fill();
  ctx.strokeStyle = '#c9a44d'; ctx.lineWidth = 1.5; rr(bx, y, w, 52, 12); ctx.stroke();
  text(who.name, bx + 14, y + 16, 14.5, '#f4ead2', 'left', '700');
  // life bar
  ctx.fillStyle = '#3a2430';
  rr(bx + 14, y + 30, w - 28, 12, 6); ctx.fill();
  const frac = Math.max(0, who.life) / who.maxLife;
  ctx.fillStyle = frac > 0.35 ? '#8be26b' : '#ff6b6b';
  if (frac > 0) { rr(bx + 14, y + 30, (w - 28) * frac, 12, 6); ctx.fill(); }
  text(`♥ ${Math.max(0, who.life)}/${who.maxLife}${who.shield ? ` +${who.shield} shield` : ''}`,
    bx + w / 2, y + 36, who.shield ? 12 : 13, '#101828', 'center', '700');
}

function drawTable() {
  // felt
  const felt = ctx.createLinearGradient(0, 84, 0, 560);
  felt.addColorStop(0, '#1d3a34');
  felt.addColorStop(1, '#14291f');
  ctx.fillStyle = felt;
  rr(228, 84, 800, 486, 22); ctx.fill();
  ctx.strokeStyle = '#8a6d2f'; ctx.lineWidth = 3;
  rr(228, 84, 800, 486, 22); ctx.stroke();
  ctx.strokeStyle = 'rgba(244,234,210,0.14)'; ctx.lineWidth = 1.5;
  rr(240, 96, 776, 462, 18); ctx.stroke();

  for (let lane = 0; lane < 3; lane++) {
    const x = LANE_X[lane];
    const targeted = S.phase === 'play' && S.selected >= 0 && canPlaySelectedIn(lane);
    ctx.fillStyle = targeted ? 'rgba(255,217,77,0.13)' : 'rgba(255,255,255,0.035)';
    rr(x, 96, LANE_W, 462, 16); ctx.fill();
    if (targeted) {
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.5;
      rr(x, 96, LANE_W, 462, 16); ctx.stroke();
    }
    if (lane === S.laneCursor && S.phase === 'play') {
      ctx.strokeStyle = 'rgba(244,234,210,0.35)'; ctx.lineWidth = 1.5;
      rr(x + 3, 99, LANE_W - 6, 456, 14); ctx.stroke();
    }
    // lane name + bonus, between the two slots
    text(LANES[lane].name, x + LANE_W / 2, 282, 16, '#f4ead2', 'center', '700');
    text(LANES[lane].hint, x + LANE_W / 2, 302, 11.5, 'rgba(244,234,210,0.72)', 'center', '500');
    // empty-slot ghosts
    for (const mine of [false, true]) {
      if ((mine ? S.you : S.foe).lanes[lane]) continue;
      const p = laneSlot(mine, lane);
      ctx.strokeStyle = 'rgba(244,234,210,0.28)';
      ctx.setLineDash([6, 6]); ctx.lineWidth = 2;
      rr(p.x, p.y, p.w, p.h, 12); ctx.stroke();
      ctx.setLineDash([]);
      suitGlyph(['tide', 'ember', 'star'][lane], p.x + p.w / 2, p.y + p.h / 2, 17);
    }
    // clash arrows in the middle
    ctx.fillStyle = 'rgba(255,217,77,0.5)';
    text('⚔', x + LANE_W / 2, 262, 17, 'rgba(255,217,77,0.65)', 'center');
  }

  // board allies
  for (let lane = 0; lane < 3; lane++) {
    const theirs = S.foe.lanes[lane], mine = S.you.lanes[lane];
    if (theirs) {
      const p = laneSlot(false, lane);
      drawCard(theirs, p.x, p.y, p.w, p.h, { power: theirs.power, hp: theirs.hp, shield: theirs.shield, compact: true });
    }
    if (mine) {
      const p = laneSlot(true, lane);
      drawCard(mine, p.x, p.y, p.w, p.h, { power: mine.power, hp: mine.hp, shield: mine.shield, compact: true });
    }
  }
}

function drawSidePanels() {
  // keeper header (left) + their hand backs
  lifePill(18, 66, S.foe);
  text(`Keeper ${S.keeperIndex + 1} of ${KEEPERS.length}`, 18, 138, 13, 'rgba(244,234,210,0.75)');
  text(`Deck ${S.foe.deck.length} · Hand ${S.foe.hand.length}`, 18, 160, 13, 'rgba(244,234,210,0.75)');
  S.foe.hand.forEach((_, i) => drawCardBack(24 + i * 34, 182, 30, 44));
  text('The keeper\'s hand', 18, 242, 12, 'rgba(244,234,210,0.6)', 'left', '500');

  // suit wheel reminder, left column
  text('Suit wheel', 18, 286, 15, '#ffd94d', 'left', '700');
  const wheel = [['ember', 'leaf', 'scorches'], ['leaf', 'tide', 'drinks'], ['tide', 'ember', 'douses']];
  wheel.forEach(([a, b, verb], i) => {
    const y = 312 + i * 30;
    suitGlyph(a, 30, y, 10);
    text(`${SUITS[a].label} ${verb}`, 48, y, 13.5, '#f4ead2');
    suitGlyph(b, 168, y, 10);
    text(SUITS[b].label, 184, y, 13.5, '#f4ead2');
  });
  text('Winner clashes at +2 power.', 18, 408, 12, 'rgba(244,234,210,0.7)', 'left', '500');
  text('Star never gains it, but', 18, 428, 12, 'rgba(244,234,210,0.7)', 'left', '500');
  text('arrives with 1 shield.', 18, 448, 12, 'rgba(244,234,210,0.7)', 'left', '500');
  text('Chain one suit in a round:', 18, 484, 12.5, '#ffd94d', 'left', '700');
  text('allies +1/+1, spells draw 1.', 18, 504, 12, 'rgba(244,234,210,0.8)', 'left', '500');

  // right panel: you, lanterns, combo, score, log, bell
  lifePill(1040, 66, S.you);
  text(`Round ${S.round} · Score ${S.score}`, 1040, 138, 14, '#ffd94d', 'left', '700');
  text('Lanterns', 1040, 164, 13, 'rgba(244,234,210,0.8)', 'left', '700');
  for (let i = 0; i < Math.max(S.you.maxEnergy, 1); i++) {
    const x = 1052 + i * 24, lit = i < S.you.energy;
    const glow = ctx.createRadialGradient(x, 190, 2, x, 190, 17);
    glow.addColorStop(0, lit ? 'rgba(255,205,110,0.8)' : 'rgba(255,205,110,0)');
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, 190, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = lit ? '#ffb84d' : '#3d465c';
    rr(x - 7, 180, 14, 20, 6); ctx.fill();
  }
  text(`${S.you.energy} / ${S.you.maxEnergy}`, 1040, 216, 13, 'rgba(244,234,210,0.8)');
  if (S.combo > 1) {
    text(`Suit combo ×${S.combo}`, 1040, 242, 16, SUITS[S.lastSuit].color, 'left', '700');
  } else if (S.lastSuit) {
    text(`Last suit: ${SUITS[S.lastSuit].label}`, 1040, 242, 13, 'rgba(244,234,210,0.75)');
  }
  text(`Your deck ${S.you.deck.length} · Keeper deck ${S.foe.deck.length}`, 1040, 268, 12,
    'rgba(244,234,210,0.7)', 'left', '500');
  if (S.boons.length) {
    text('Boons', 1040, 294, 13, '#ffd94d', 'left', '700');
    S.boons.forEach((id, i) => {
      const boon = BOONS.find((b) => b.id === id);
      text(`• ${boon.name}`, 1040, 316 + i * 20, 12.5, '#f4ead2', 'left', '500');
    });
  }
  // duel log
  const logY = 392;
  ctx.fillStyle = 'rgba(10,16,29,0.72)';
  rr(1040, logY - 18, 222, 158, 12); ctx.fill();
  text('Duel log', 1054, logY, 13, '#ffd94d', 'left', '700');
  let logCursor = logY + 24;
  S.log.slice(0, 6).forEach((line, i) => {
    if (logCursor > logY + 128) return;
    logCursor = wrap(line, 1054, logCursor, 196, 11.5,
      i === 0 ? '#f4ead2' : 'rgba(244,234,210,0.62)', 'left', 1.15) + 19;
  });

  // ring-the-bell button
  const active = S.phase === 'play';
  ctx.fillStyle = active ? '#c98a1d' : '#3d465c';
  rr(END_BTN.x, END_BTN.y, END_BTN.w, END_BTN.h, 14); ctx.fill();
  ctx.strokeStyle = active ? '#ffd94d' : '#5a657d'; ctx.lineWidth = 2;
  rr(END_BTN.x, END_BTN.y, END_BTN.w, END_BTN.h, 14); ctx.stroke();
  text(active ? '🔔 Ring the Bell' : S.phase === 'keeper' ? 'Keeper is thinking…' : 'The lanes clash…',
    END_BTN.x + END_BTN.w / 2, END_BTN.y + 20, 16, active ? '#241703' : '#c8cfdd', 'center', '700');
  text(active ? 'End round (E)' : '', END_BTN.x + END_BTN.w / 2, END_BTN.y + 40, 12,
    active ? '#4a3205' : '#c8cfdd', 'center', '500');
  text('H help · M sound · R restart', 1040, 648, 12, 'rgba(244,234,210,0.6)', 'left', '500');
  text('Keys 1–8 pick a card, ←/→ lane,', 1040, 670, 12, 'rgba(244,234,210,0.6)', 'left', '500');
  text('Enter plays it.', 1040, 690, 12, 'rgba(244,234,210,0.6)', 'left', '500');
}

function drawHand() {
  text('Your hand — click a card, then a glowing lane', 512, 578, 14,
    'rgba(244,234,210,0.85)', 'center', '700');
  S.you.hand.forEach((card, i) => {
    const r = handCardRect(i, S.you.hand.length);
    const affordable = card.cost <= S.you.energy && S.phase === 'play';
    drawCard(card, r.x, r.y, r.w, r.h, { affordable, glow: i === S.selected });
    text(String(i + 1), r.x + r.w - 13, r.y + 17, 12, 'rgba(42,33,24,0.55)', 'center', '700');
  });
  if (!S.you.hand.length) {
    text('No cards in hand — ring the bell and draw next round.', 512, 680, 16,
      'rgba(244,234,210,0.7)', 'center', '500');
  }
}

function panel(w, h) {
  const x = (W - w) / 2, y = (H - h) / 2;
  ctx.fillStyle = 'rgba(8,12,22,0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#182238';
  rr(x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = '#c9a44d'; ctx.lineWidth = 2.5;
  rr(x, y, w, h, 22); ctx.stroke();
  return { x, y };
}

function drawTitle() {
  drawBackground();
  // a fan of the four suits behind the title
  ['ember', 'tide', 'leaf', 'star'].forEach((suit, i) => {
    const sample = Object.values(CARD_BY_ID).find((c) => c.suit === suit && c.type === 'ally' && c.cost >= 3);
    ctx.save();
    ctx.translate(400 + i * 160, 470);
    ctx.rotate((i - 1.5) * 0.09);
    drawCard(sample, -69, -94, 138, 188, {});
    ctx.restore();
  });
  text('LANTERNFALL', W / 2, 128, 84, '#ffd94d', 'center', '700');
  text('D U E L S', W / 2, 192, 40, '#f4ead2', 'center', '700');
  text('A three-lane card duel against the keepers of the harbour lights.',
    W / 2, 238, 19, 'rgba(244,234,210,0.9)', 'center', '500');
  text('Spend lanterns, chain suits, ring the bell — and keep your light burning.',
    W / 2, 266, 17, 'rgba(244,234,210,0.75)', 'center', '500');
  const btn = { x: W / 2 - 170, y: 612, w: 340, h: 64 };
  ctx.fillStyle = '#c98a1d';
  rr(btn.x, btn.y, btn.w, btn.h, 16); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.5;
  rr(btn.x, btn.y, btn.w, btn.h, 16); ctx.stroke();
  text('▶  Light the First Lantern', W / 2, btn.y + 32, 22, '#241703', 'center', '700');
  text('Click or press Enter · H for how to play · mouse + keyboard',
    W / 2, 712, 15, 'rgba(244,234,210,0.7)', 'center', '500');
  S.titleBtn = btn;
}

function drawHelp() {
  const { x, y } = panel(860, 620);
  text('How to play Lanternfall Duels', W / 2, y + 46, 30, '#ffd94d', 'center', '700');
  const lines = [
    ['Goal', 'Reduce each keeper\'s life (♥) to zero before yours goes out. Beat all three keepers to relight the harbour.'],
    ['Your round', 'You gain lanterns (energy) and draw 2. Click a card in your hand, then a glowing lane to play it. Allies need an empty slot on your side; spells strike the enemy in the lane you pick.'],
    ['Ring the bell', 'Press E or the bell button to end your round. The keeper plays their answer, then the three lanes clash left to right.'],
    ['The clash', 'Allies deal their power (red disc) to the ally opposite; damage past its health and shield burns the keeper behind it. An unopposed ally hits the keeper for full power. Survivors stay for the next round.'],
    ['Suit wheel', 'Ember scorches Leaf, Leaf drinks Tide, Tide douses Ember — the winning suit clashes at +2 power. Star is neutral but arrives with 1 shield.'],
    ['Combos', 'Play two or more cards of one suit in a round: chained allies arrive +1/+1, chained spells draw a card.'],
    ['Lanes', 'Harbour survivors mend 2 · Rooftops: hitting a keeper draws 1 · Observatory allies clash at +1 power.'],
    ['Keys', '1–8 select card · ←/→ choose lane · Enter play · E ring bell · H help · M sound · R restart.'],
  ];
  let yy = y + 92;
  for (const [head, body] of lines) {
    text(head, x + 44, yy, 16, '#ffd94d', 'left', '700');
    yy = wrap(body, x + 196, yy, 610, 15, '#f4ead2', 'left', 1.3) + 30;
  }
  text('Click anywhere or press H to return to the duel.', W / 2, y + 578, 15,
    'rgba(244,234,210,0.7)', 'center', '500');
}

function drawBoon() {
  const { x, y } = panel(920, 460);
  text('🏆 Keeper defeated!', W / 2, y + 58, 38, '#ffd94d', 'center', '700');
  text(`${S.foe.name} bows out. The next keeper is already shuffling — choose one boon.`,
    W / 2, y + 104, 17, '#f4ead2', 'center', '500');
  text(`Score ${S.score} · Your life ${Math.max(0, S.you.life)}/${S.you.maxLife}`,
    W / 2, y + 134, 15, 'rgba(244,234,210,0.75)', 'center', '500');
  S.boonRects = S.boonChoices.map((boon, i) => {
    const bx = x + 50 + i * 280, by = y + 170, bw = 256, bh = 220;
    ctx.fillStyle = '#f7ecd2';
    rr(bx, by, bw, bh, 16); ctx.fill();
    ctx.strokeStyle = '#c98a1d'; ctx.lineWidth = 3;
    rr(bx, by, bw, bh, 16); ctx.stroke();
    suitGlyph(['star', 'tide', 'ember'][i], bx + bw / 2, by + 52, 26);
    text(boon.name, bx + bw / 2, by + 104, 22, '#2a2118', 'center', '700');
    wrap(boon.text, bx + bw / 2, by + 140, bw - 40, 15, '#463a28', 'center', 1.35);
    text(`Press ${i + 1}`, bx + bw / 2, by + bh - 26, 13, 'rgba(42,33,24,0.6)', 'center', '700');
    return { x: bx, y: by, w: bw, h: bh, boon };
  });
}

function drawEnd(won) {
  const { y } = panel(820, 470);
  text(won ? '🏆 The Harbour Glows Again' : '🌑 Your Lantern Goes Dark',
    W / 2, y + 76, 40, won ? '#ffd94d' : '#aeb8cc', 'center', '700');
  const lines = won
    ? ['The Last Lamplighter hands you the master key,',
       'and one by one the harbour lights come back on.',
       'Every keeper beaten, every lane held. Well played.']
    : [`${S.foe.name} keeps the light this time.`,
       'The tide goes out, the cards go back in the box —',
       'but the harbour always deals another hand.'];
  lines.forEach((line, i) =>
    text(line, W / 2, y + 140 + i * 32, 19, '#f4ead2', 'center', '500'));
  text(`Final score ${S.score} · Keepers beaten ${won ? 3 : S.keeperIndex} of 3 · Rounds ${S.round}`,
    W / 2, y + 262, 17, '#ffd94d', 'center', '700');
  const btn = { x: W / 2 - 170, y: y + 310, w: 340, h: 60 };
  ctx.fillStyle = '#c98a1d';
  rr(btn.x, btn.y, btn.w, btn.h, 16); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.5;
  rr(btn.x, btn.y, btn.w, btn.h, 16); ctx.stroke();
  text(won ? '▶  Duel Again' : '▶  Relight and Retry', W / 2, btn.y + 30, 21, '#241703', 'center', '700');
  text('Click or press Enter', W / 2, btn.y + 92, 14, 'rgba(244,234,210,0.65)', 'center', '500');
  S.endBtn = btn;
}

function drawFx() {
  for (const p of S.particles) {
    const age = S.time - p.born;
    if (age > p.life) continue;
    ctx.globalAlpha = 1 - age / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 130 * age * age, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  S.particles = S.particles.filter((p) => S.time - p.born <= p.life);
  for (const f of S.floaters) {
    const age = S.time - f.born;
    if (age > f.life) continue;
    ctx.globalAlpha = Math.min(1, (f.life - age) * 2);
    text(f.text, f.x, f.y - age * 44, f.size, f.color, 'center', '700');
  }
  ctx.globalAlpha = 1;
  S.floaters = S.floaters.filter((f) => S.time - f.born <= f.life);
  if (S.banner && S.time - S.banner.born < 2.1 && !SHOT) {
    const age = S.time - S.banner.born;
    ctx.globalAlpha = age < 0.25 ? age / 0.25 : age > 1.7 ? (2.1 - age) / 0.4 : 1;
    ctx.fillStyle = 'rgba(8,12,22,0.55)';
    rr(390, 492, 500, S.banner.sub ? 74 : 52, 16); ctx.fill();
    text(S.banner.text, W / 2, 518, 27, '#ffd94d', 'center', '700');
    if (S.banner.sub) text(S.banner.sub, W / 2, 546, 14, '#f4ead2', 'center', '500');
    ctx.globalAlpha = 1;
  }
}

function render() {
  ctx.save();
  if (S.shake > 0.2) {
    ctx.translate((rng() - 0.5) * S.shake, (rng() - 0.5) * S.shake);
    S.shake *= 0.82;
  }
  if (S.phase === 'title') {
    drawTitle();
  } else {
    drawBackground();
    drawTable();
    drawSidePanels();
    drawHand();
    if (S.phase === 'boon') drawBoon();
    if (S.phase === 'win') drawEnd(true);
    if (S.phase === 'lose') drawEnd(false);
  }
  if (S.help) drawHelp();
  drawFx();
  ctx.restore();
}

// ---------- input ----------
function canPlaySelectedIn(lane) {
  const card = S.you.hand[S.selected];
  if (!card || card.cost > S.you.energy) return false;
  if (card.type === 'ally') return !S.you.lanes[lane];
  return true; // spells may target any lane (volley) or ignore it
}

function tryPlaySelected(lane) {
  if (S.phase !== 'play' || S.selected < 0) return;
  const card = S.you.hand[S.selected];
  if (!card) return;
  if (card.cost > S.you.energy) { logLine(`Not enough lanterns for ${card.name}.`); return; }
  if (card.type === 'ally' && S.you.lanes[lane]) {
    logLine(`${LANES[lane].name} is already held by ${S.you.lanes[lane].name}.`);
    return;
  }
  const index = S.selected;
  S.selected = -1;
  playCard(S.you, index, lane);
  checkDuelEnd();
}

function endRound() {
  if (S.phase !== 'play') return;
  sfx.bell();
  keeperTurn();
}

function inRect(x, y, r) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  S.hover = { x: (e.clientX - rect.left) * W / rect.width, y: (e.clientY - rect.top) * H / rect.height };
});

canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * W / rect.width;
  const y = (e.clientY - rect.top) * H / rect.height;
  if (S.help) { S.help = false; return; }
  if (S.phase === 'title') { if (inRect(x, y, S.titleBtn)) startCampaign(); return; }
  if (S.phase === 'win' || S.phase === 'lose') {
    if (inRect(x, y, S.endBtn)) startCampaign();
    return;
  }
  if (S.phase === 'boon') {
    const hit = (S.boonRects || []).find((r) => inRect(x, y, r));
    if (hit) pickBoon(hit.boon);
    return;
  }
  if (S.phase !== 'play') return;
  if (inRect(x, y, END_BTN)) { endRound(); return; }
  // hand first (topmost card wins when they overlap)
  for (let i = S.you.hand.length - 1; i >= 0; i--) {
    if (inRect(x, y, handCardRect(i, S.you.hand.length))) {
      S.selected = S.selected === i ? -1 : i;
      tone(440, 0.08, 'triangle', 0.03);
      return;
    }
  }
  for (let lane = 0; lane < 3; lane++) {
    if (x >= LANE_X[lane] && x <= LANE_X[lane] + LANE_W && y >= 96 && y <= 558) {
      S.laneCursor = lane;
      tryPlaySelected(lane);
      return;
    }
  }
});

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'h') { S.help = !S.help; return; }
  if (key === 'm') { muted = !muted; logLine(muted ? 'Sound off.' : 'Sound on.'); return; }
  if (S.help) return;
  if (key === 'r' && S.phase !== 'title') { startCampaign(); return; }
  if (S.phase === 'title' && (key === 'enter' || key === ' ')) { startCampaign(); return; }
  if ((S.phase === 'win' || S.phase === 'lose') && key === 'enter') { startCampaign(); return; }
  if (S.phase === 'boon' && ['1', '2', '3'].includes(key)) {
    const boon = S.boonChoices[Number(key) - 1];
    if (boon) pickBoon(boon);
    return;
  }
  if (S.phase !== 'play') return;
  if (key >= '1' && key <= '8') {
    const i = Number(key) - 1;
    if (i < S.you.hand.length) S.selected = S.selected === i ? -1 : i;
  } else if (key === 'arrowleft') S.laneCursor = Math.max(0, S.laneCursor - 1);
  else if (key === 'arrowright') S.laneCursor = Math.min(2, S.laneCursor + 1);
  else if (key === 'enter') tryPlaySelected(S.laneCursor);
  else if (key === 'e') endRound();
  else if (key === 'escape') S.selected = -1;
});

// ---------- screenshot staging (real renders of this same code) ----------
function stageShot() {
  if (!SHOT || SHOT === 'title') return;
  startCampaign();
  const put = (who, lane, id, hp, shield = 0) => {
    const card = { ...CARD_BY_ID[id], uid: `shot-${id}` };
    who.lanes[lane] = { ...card, hp: hp ?? card.health, shield, born: 0 };
  };
  if (SHOT === 'battle' || SHOT === 'clash') {
    S.round = 4;
    S.you.life = 16; S.foe.life = 13; S.foe.shield = 2;
    S.you.maxEnergy = 6; S.you.energy = 5;
    S.score = 340; S.combo = 2; S.lastSuit = 'ember';
    put(S.you, 0, 'lantern-eel', 3, 2);
    put(S.you, 1, 'ash-fox', 3);
    put(S.foe, 0, 'mossback-cub', 2);
    put(S.foe, 1, 'kiln-imp', 2);
    put(S.foe, 2, 'comet-cat', 3, 1);
    S.you.hand = ['furnace-boar', 'tides-favour', 'starling-page', 'sudden-bloom', 'cinder-kite']
      .map((id) => ({ ...CARD_BY_ID[id], uid: `hand-${id}` }));
    S.foe.hand = S.foe.hand.slice(0, 4);
    S.selected = 0;
    S.laneCursor = 2;
    S.log = [
      'Suit combo ×2!',
      'You play Ash Fox to The Rooftops.',
      'Pell, Dockside Riddler plays Comet Cat to The Observatory.',
      '— Round 4: 6 lanterns lit.',
      'Lantern Eel burns through The Harbour for 2.',
    ];
    if (SHOT === 'clash') {
      S.phase = 'clash';
      S.selected = -1;
      put(S.you, 2, 'furnace-boar', 4);
      S.you.hand = S.you.hand.slice(1);
      addFloater(368, 230, '-2', '#ff8a5c', 32);
      addFloater(628, 230, '-4', '#ff8a5c', 32);
      addFloater(888, 230, '-6', '#ffd94d', 36);
      addFloater(628, 430, '-3', '#ff6b6b', 30);
      burst(628, 300, '#ff7a3c', 26);
      burst(888, 300, '#ffd94d', 26);
      S.log = [
        'The Rooftops: Ash Fox 4 ⚔ 3 Kiln Imp.',
        'Comet Cat falls; 3 burns through to the keeper.',
        'The lanes clash!',
        'Suit combo ×2!',
      ];
    }
  } else if (SHOT === 'victory') {
    S.keeperIndex = 2;
    S.you.life = 11; S.foe.life = 0; S.score = 1480; S.round = 9;
    S.boons = ['wick', 'edge'];
    S.phase = 'win';
  } else if (SHOT === 'defeat') {
    S.you.life = 0; S.foe.life = 7; S.score = 420; S.round = 6;
    S.phase = 'lose';
  }
}
stageShot();

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  S.time += Math.min((now - last) / 1000, 0.1);
  last = now;
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
