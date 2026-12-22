// 四人大老二 —— 區域網路伺服器
// 執行：node server.js   然後其他手機用瀏覽器開 http://<本機IP>:3000

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const R = require('./public/rules.js');

const PORT = Number(process.env.PORT) || 3000;

// ===== 遊戲參數（毫秒） =====
const TURN_TIME = Number(process.env.TURN_TIME) || 30000;   // 每手限時
const BOT_DELAY = Number(process.env.BOT_DELAY) || 1300;    // 電腦思考時間
const AWAY_DELAY = Number(process.env.AWAY_DELAY) || 4000;  // 斷線的人輪到時，等多久由電腦代打
const SEAT_HOLD = Number(process.env.SEAT_HOLD) || 20000;   // 大廳裡斷線後座位（和房主）保留多久
const BOT_NAMES = ['阿福', '小梅', '老陳', '阿珠'];

// ===== 靜態檔案 =====
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.json': 'application/manifest+json; charset=utf-8',
};

function localIPs() {
  const ips = [];
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
    }
  } catch { /* Termux 在新版安卓可能無權讀取網卡資訊 */ }
  return ips;
}

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (p === '/api/ip') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ips: localIPs(), port: PORT }));
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || file.includes('\0')) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ===== 狀態 =====
// people：每支手機一個人，用手機裡存的 token 認人，斷線重連才能拿回原本的牌
const people = new Map();   // token -> { token, name, ws, goneAt, score }
// 座位：person 是真人；開局時沒有真人的座位由電腦坐（bot = true）
const newSeat = () => ({ person: null, bot: false, hand: [], passed: false, botScore: 0 });
const seats = [newSeat(), newSeat(), newSeat(), newSeat()];
let host = null;            // person
let phase = 'lobby';        // lobby | playing | ended
let round = 0;
let turn = -1;              // 輪到哪個座位
let turnId = 0;             // 每換一手就加一，避免慢到的訊息出錯牌
let deadline = 0;
let table = null;           // 桌上要壓的牌 { seat, type, key, cards }
let shown = null;           // 畫面上最後一手牌（一輪結束後還留著給大家看）
let mustClub3 = false;      // 開局第一手一定要有梅花 3
let result = null;
let ev = { n: 0 };          // 最近發生的事，給手機播音效和動畫
let turnTimer = null;

const online = p => !!p && !!p.ws && p.ws.readyState === 1;
const anyOnline = () => [...people.values()].some(online);
const seatOf = p => seats.findIndex(s => s.person === p);
const nameOf = i => (seats[i].person ? seats[i].person.name : BOT_NAMES[i]);
const scoreOf = i => (seats[i].person ? seats[i].person.score : seats[i].botScore);
const waiting = () => [...people.values()].filter(p => online(p) && seatOf(p) < 0);

function send(p, msg) { if (online(p)) p.ws.send(JSON.stringify(msg)); }
function event(kind, seat, extra) { ev = { n: ev.n + 1, kind, seat, ...extra }; }

// 每個人只會收到自己的牌；別人的牌只有張數，不會傳出去
function stateFor(p) {
  const you = seatOf(p);
  return {
    t: 'state', phase, round, you, isHost: p === host, hostSeat: host ? seatOf(host) : -1,
    seats: seats.map((s, i) => ({
      taken: !!s.person || s.bot, name: s.person || s.bot ? nameOf(i) : '', bot: s.bot, online: s.bot || online(s.person),
      count: s.hand.length, passed: s.passed, score: s.person || s.bot ? scoreOf(i) : 0,
    })),
    hand: you >= 0 ? seats[you].hand : [],
    turn, turnId, timeLeft: Math.max(0, deadline - Date.now()), turnTime: TURN_TIME,
    table, shown, mustClub3, result, ev,
    waiting: waiting().map(w => w.name),
  };
}
function broadcast() { for (const p of people.values()) if (online(p)) send(p, stateFor(p)); }

function pickHost() {
  if (host && (online(host) || Date.now() - host.goneAt < SEAT_HOLD)) return false;
  const old = host;
  const seated = seats.map(s => s.person).find(online);
  host = seated || [...people.values()].find(online) || null;
  return host !== old;
}

// 把還沒座位的人安排進座位。先坐空位或電腦的位子，再坐離開很久的人的位子
function fillSeats() {
  let changed = false;
  for (const p of waiting()) {
    const s = seats.find(x => !x.person) ||
      seats.find(x => !online(x.person) && Date.now() - x.person.goneAt > SEAT_HOLD);
    if (!s) break;
    s.person = p; s.bot = false; s.botScore = 0;
    changed = true;
  }
  return changed;
}

// ===== 牌局 =====
function shuffled() {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function startRound() {
  fillSeats();
  const deck = shuffled();
  seats.forEach((s, i) => {
    s.bot = !s.person;
    s.passed = false;
    s.hand = deck.slice(i * 13, i * 13 + 13).sort((a, b) => a - b);
  });
  phase = 'playing';
  round++;
  table = shown = result = null;
  mustClub3 = true;
  event('deal', -1);
  beginTurn(seats.findIndex(s => s.hand.includes(R.CLUB3)));
}

function beginTurn(seat) {
  turn = seat;
  turnId++;
  schedule();
  broadcast();
}

// 設定這一手的時限。真人有 30 秒；電腦和斷線的人由電腦出牌
function schedule() {
  clearTimeout(turnTimer);
  turnTimer = null;
  if (phase !== 'playing') return;
  const s = seats[turn];
  const human = !s.bot && online(s.person);
  const wait = human ? TURN_TIME : s.bot ? BOT_DELAY * (0.7 + Math.random() * 0.6) : AWAY_DELAY;
  deadline = Date.now() + wait;
  if (!anyOnline()) return;   // 大家都斷線就暫停，等有人回來
  turnTimer = setTimeout(human ? timeUp : autoPlay, wait);
}

function timeUp() {
  if (table) doPass(turn, true);
  else doPlay(turn, [seats[turn].hand[0]], true);   // 手牌由小到大，第一張就是最小的
}

function autoPlay() {
  const others = seats.filter((_, i) => i !== turn).map(s => s.hand.length);
  const a = R.advise(seats[turn].hand, table, mustClub3 ? R.CLUB3 : null, others);
  if (a.pass) doPass(turn);
  else doPlay(turn, a.plays[0].cards);
}

// 出牌；不合規則時回傳錯誤訊息
function doPlay(seat, cards, timeout) {
  const s = seats[seat];
  if (!Array.isArray(cards) || !cards.length || new Set(cards).size !== cards.length || !cards.every(c => s.hand.includes(c))) return '請重新選牌';
  const p = R.classify(cards);
  if (!p) return '這不是可以出的牌型';
  if (mustClub3 && !cards.includes(R.CLUB3)) return '第一手一定要包含梅花 3';
  if (table && !R.beats(p, table)) return `壓不過桌上的${R.TYPE_NAME[table.type]}`;

  s.hand = s.hand.filter(c => !cards.includes(c));
  mustClub3 = false;
  table = shown = { seat, type: p.type, key: p.key, cards: p.cards };
  event('play', seat, { type: p.type, left: s.hand.length, timeout: !!timeout });
  if (!s.hand.length) endRound(seat);
  else advance(seat);
  return null;
}

function doPass(seat, timeout) {
  if (!table) return '輪到你先出，不能 Pass';
  seats[seat].passed = true;
  event('pass', seat, { timeout: !!timeout });
  advance(seat);
  return null;
}

function advance(from) {
  let next = from;
  do next = (next + 1) % 4; while (seats[next].passed && next !== table.seat);
  if (next === table.seat) {   // 其他三家都 Pass 了：這一輪結束，由他重新先出
    table = null;
    for (const s of seats) s.passed = false;
  }
  beginTurn(next);
}

function endRound(winner) {
  clearTimeout(turnTimer);
  phase = 'ended';
  turn = -1;
  const delta = seats.map((s, i) => (i === winner ? 0 : -R.penalty(s.hand.length)));
  delta[winner] = -delta.reduce((a, b) => a + b, 0);
  seats.forEach((s, i) => { if (s.person) s.person.score += delta[i]; else s.botScore += delta[i]; });
  result = {
    winner,
    rows: seats.map((s, i) => ({ seat: i, name: nameOf(i), bot: s.bot, left: s.hand.length, hand: s.hand, delta: delta[i], total: scoreOf(i) })),
  };
  event('end', winner);
  broadcast();
}

function toLobby() {
  clearTimeout(turnTimer);
  phase = 'lobby';
  turn = -1;
  table = shown = result = null;
  for (const s of seats) Object.assign(s, { bot: false, hand: [], passed: false, botScore: 0 });
  tidyLobby();
  event('lobby', -1);
  broadcast();
}

// 大廳裡離開太久的人讓出座位，候補的人遞補
function tidyLobby() {
  let changed = false;
  for (const s of seats) {
    if (s.person && !online(s.person) && Date.now() - s.person.goneAt > SEAT_HOLD) { s.person = null; changed = true; }
  }
  return fillSeats() || changed;
}

// ===== 連線 =====
const wss = new WebSocketServer({ server, maxPayload: 4096 });

function join(ws, m) {
  const token = String(m.token || '');
  if (!/^[\w-]{8,64}$/.test(token)) return null;
  let p = people.get(token);
  if (!p) {
    p = { token, name: '', ws: null, goneAt: 0, score: 0 };
    people.set(token, p);
  }
  const old = p.ws;
  p.ws = ws;
  if (old && old !== ws) old.close(4001, 'replaced');   // 同一支手機開了第二個分頁，舊的停用
  p.name = [...String(m.name || '').trim()].slice(0, 8).join('') || p.name || '玩家';
  if (phase === 'lobby') fillSeats();
  pickHost();
  // 回來時正好輪到自己，或大家都斷線後第一個回來：重新計時
  if (phase === 'playing' && old !== ws && (seatOf(p) === turn || !turnTimer)) schedule();
  broadcast();
  return p;
}

wss.on('connection', ws => {
  let me = null;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join') { if (!me) me = join(ws, m); return; }
    if (!me || me.ws !== ws) return;
    const seat = seatOf(me);
    let err = null;
    switch (m.t) {
      case 'play':
      case 'pass':
        if (phase !== 'playing' || seat !== turn || m.turnId !== turnId) return send(me, stateFor(me));
        err = m.t === 'play' ? doPlay(seat, m.cards) : doPass(seat);
        break;
      case 'sit': {   // 大廳裡換到別的空位
        const to = seats[m.seat];
        if (phase !== 'lobby' || !to || to.person) return;
        if (seat >= 0) seats[seat].person = null;
        to.person = me;
        broadcast();
        break;
      }
      case 'start':
        if (me === host && phase !== 'playing') startRound();
        break;
      case 'lobby':
        if (me === host && phase !== 'lobby') toLobby();
        break;
      case 'resetScore':
        if (me !== host || phase !== 'lobby') return;
        for (const p of people.values()) p.score = 0;
        round = 0;
        broadcast();
        break;
    }
    if (err) send(me, { t: 'error', msg: err });
  });
  ws.on('close', () => {
    if (!me || me.ws !== ws) return;
    me.ws = null;
    me.goneAt = Date.now();
    if (phase === 'playing' && (seatOf(me) === turn || !anyOnline())) schedule();
    broadcast();
  });
});

// 手機鎖螢幕或走遠時不一定會通知斷線，所以定期確認
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 6000);
setInterval(() => {
  const a = phase === 'lobby' && tidyLobby();
  const b = pickHost();
  if (a || b) broadcast();
}, 1000);

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `連接埠 ${PORT} 已被使用，可能遊戲已經在執行。也可以改用：PORT=3001 npm start` : e.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`大老二伺服器已啟動，連接埠 ${PORT}`);
  const ips = localIPs();
  for (const ip of ips) console.log(`  其他手機用瀏覽器開： http://${ip}:${PORT}`);
  if (!ips.length) {
    console.log(`  讀不到 IP。安卓熱點通常是 http://192.168.43.1:${PORT}`);
    console.log('  （或在 設定 > 熱點 裡查看本機 IP）');
  }
  console.log(`  這支手機自己玩：開 http://localhost:${PORT}`);
});
