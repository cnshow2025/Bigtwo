const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const WebSocket = require('ws');
const R = require('../public/rules.js');

const PORT = 3917;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(f, what, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = f(); if (v) return v; await sleep(10); }
  assert.fail('等不到：' + what);
}
function client(name) {
  const c = { name, s: null, errors: [], auto: false, token: 'token-' + name };
  c.send = m => c.ws.send(JSON.stringify(m));
  c.move = () => {
    const s = c.s;
    const a = R.advise(s.hand, s.table, s.mustClub3 ? 0 : null, s.seats.filter((_, i) => i !== s.you).map(x => x.count));
    c.send(a.pass ? { t: 'pass', turnId: s.turnId } : { t: 'play', cards: a.plays[0].cards, turnId: s.turnId });
  };
  c.open = () => new Promise(ok => {
    c.ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    c.ws.on('open', () => { c.send({ t: 'join', name, token: c.token }); ok(); });
    c.ws.on('message', d => {
      const m = JSON.parse(d);
      if (m.t === 'error') { c.errors.push(m.msg); return; }
      c.raw = String(d);
      c.s = m;
      if (c.auto && m.phase === 'playing' && m.turn === m.you) c.move();
    });
  });
  return c;
}

test('四人連線整套流程', async t => {
  const srv = spawn('node', [path.join(__dirname, '../server.js')], {
    env: { ...process.env, PORT, TURN_TIME: 600, BOT_DELAY: 5, AWAY_DELAY: 50, SEAT_HOLD: 300 }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(() => srv.kill());
  await new Promise(ok => srv.stdout.once('data', ok));

  const cs = ['甲', '乙', '丙', '丁', '戊'].map((n, i) => { const c = client(n); c.token = 'token-000' + i; return c; });
  const [a, b, c, d, e] = cs;
  for (const x of cs) { await x.open(); await until(() => x.s, x.name + ' 進大廳'); }
  await until(() => a.s.waiting.length === 1, '第五人候補');
  assert.deepEqual(cs.map(x => x.s.you), [0, 1, 2, 3, -1]);
  assert(a.s.isHost && !b.s.isHost);

  b.send({ t: 'start' });
  await sleep(50);
  assert.equal(a.s.phase, 'lobby', '不是房主不能開始');
  a.send({ t: 'start' });
  await until(() => cs.every(x => x.s.phase === 'playing'), '開始');

  // 發牌：四家共 52 張不重複；別人的牌不會傳出去
  const four = [a, b, c, d];
  assert.equal(new Set(four.flatMap(x => x.s.hand)).size, 52);
  assert.deepEqual(e.s.hand, []);
  for (const x of cs) {
    assert(!x.raw.includes('token'), '不能洩漏 token');
    assert(x.s.seats.every(s => !('hand' in s)), '不能洩漏手牌');
  }
  // 梅花 3 的人先出；不合法的出牌會被擋
  const first = four[a.s.turn], other = four[(a.s.turn + 1) % 4];
  assert(first.s.hand.includes(0) && first.s.mustClub3);
  other.send({ t: 'play', cards: [other.s.hand[0]], turnId: other.s.turnId });
  first.send({ t: 'pass', turnId: first.s.turnId });
  first.send({ t: 'play', cards: [first.s.hand[1]], turnId: first.s.turnId });
  first.send({ t: 'play', cards: [0, 0], turnId: first.s.turnId });
  first.send({ t: 'play', cards: [other.s.hand[0]], turnId: first.s.turnId });
  first.send({ t: 'play', cards: 'x', turnId: first.s.turnId });
  await until(() => first.errors.length === 5, '五個錯誤');
  assert(four.every(x => x.s.hand.length === 13));

  // 逾時：先出的人自動出梅花 3，下一家自動 Pass
  await until(() => a.s.shown, '逾時自動出牌');
  assert.deepEqual(a.s.shown.cards, [0]);
  await until(() => a.s.ev.kind === 'pass' && a.s.ev.timeout, '逾時自動 Pass');

  // 斷線：電腦代打；重連後拿回原本的座位和牌
  const left = c.s.hand.slice();
  c.ws.terminate();
  await until(() => a.s.seats[2].online === false, '看到丙斷線');
  await c.open();
  await until(() => a.s.seats[2].online, '丙重連');
  await until(() => c.s.you === 2 && c.s.hand.length && c.s.hand.every(x => left.includes(x)), '丙拿回原本的牌');

  // 打完
  let sawOut = false;
  a.ws.on('message', () => { const s = a.s; if (s.phase === 'playing' && s.finished.length) { sawOut = true; assert(!s.finished.includes(s.turn), '出完的人不會再輪到'); } });
  for (const x of four) { x.auto = true; if (x.s.turn === x.s.you) x.move(); }
  await until(() => a.s.phase === 'ended', '打完一局', 20000);
  const rows = a.s.result.rows;
  assert.deepEqual(rows.map(r => r.pts).sort(), [1, 2, 3, 4]);
  for (const r of rows) {
    assert.equal(r.delta, 4 - r.pts, '3、2、1、0 分');
    assert.equal(r.left > 0, r.pts === 4, '只有第四名還有牌');
  }
  assert.equal(rows[a.s.result.winner].pts, 1);
  assert(sawOut, '有人出完後繼續打');

  // 有人離開很久，下一局由候補的人坐下
  b.ws.terminate();
  await sleep(400);
  const total = a.s.result.rows[0].total;
  a.send({ t: 'start' });
  await until(() => e.s.you === 1 && e.s.phase === 'playing', '戊遞補');
  e.auto = true; if (e.s.turn === 1) e.move();
  await until(() => a.s.phase === 'ended' && a.s.round === 2, '第二局打完', 20000);
  assert.equal(a.s.result.rows[0].total, total + a.s.result.rows[0].delta, '分數累計');

  // 房主離開，換人當房主；大家都離開時暫停，回來後繼續
  a.ws.terminate();
  await until(() => e.s.isHost, '座位在前面的戊接手房主');
  e.send({ t: 'start' });
  await until(() => c.s.round === 3, '第三局');
  for (const x of [c, d, e]) x.ws.terminate();
  await sleep(300);
  await c.open();
  await until(() => c.s.phase === 'ended', '全員斷線後繼續', 20000);
  await until(() => c.s.isHost, '丙接手房主');
  c.send({ t: 'lobby' });
  await until(() => c.s.phase === 'lobby' && c.s.seats.filter(s => s.taken).length === 1, '回大廳並清掉離開的人');

  // 一個人和三個電腦打
  c.send({ t: 'sit', seat: 0 });
  await until(() => c.s.you === 0, '換座位');
  c.send({ t: 'start' });
  await until(() => c.s.phase === 'ended', '單人局', 20000);
  assert.equal(c.s.result.rows.filter(r => r.bot).length, 3);

  // 換遊戲：只有房主在大廳可以換；分數分開；牌堆和別人蓋的牌不能傳出去
  c.auto = false;
  c.send({ t: 'game', kind: 'redten' });
  await sleep(50);
  assert.equal(c.s.kind, 'bigtwo', '牌局中不能換');
  c.send({ t: 'lobby' });
  await d.open();
  await until(() => c.s.phase === 'lobby' && d.s.phase === 'lobby' && d.s.you >= 0, '丁回來');
  d.auto = false;
  const big = c.s.seats[c.s.you].score;
  d.send({ t: 'game', kind: 'sevens' }); c.send({ t: 'game', kind: 'constructor' });
  await sleep(50);
  assert.equal(c.s.kind, 'bigtwo');
  for (const kind of ['redten', 'sevens', 'nines', 'hearts']) {
    c.send({ t: 'game', kind });
    await until(() => d.s.kind === kind, '換成 ' + kind);
    assert.equal(d.s.seats[c.s.you].score, 0, '分數分開');
    c.send({ t: 'start' });
    await until(() => d.s.phase === 'playing' && c.s.phase === 'playing', '開始 ' + kind);
    let acted = -1, picked = 0;
    const mod = require(`../public/${kind}.js`);
    await until(() => {
      for (const x of [c, d]) {
        const s = x.s;
        if (s.phase !== 'playing') continue;
        if (kind === 'redten') assert.equal(typeof s.g.stock, 'number');
        else if (kind === 'nines') { assert.equal(typeof s.g.stock, 'number'); assert(!('pile' in s.g)); }
        else if (kind === 'hearts') {
          assert(!('got' in s.g));
          if (s.g.passing) {   // 傳牌：只看得到自己選的
            assert(!('picks' in s.g.passing));
            if (!s.g.passing.done[s.you] && acted !== s.turnId * 10 + s.you) { acted = s.turnId * 10 + s.you; picked++; x.send({ t: 'pick', cards: s.hand.slice(0, 3), turnId: s.turnId }); }
            continue;
          }
        }
        else { assert(!('cover' in s.g)); assert.equal(s.g.mine.length, s.g.covered[s.you]); }
        if (s.turn === s.you && s.turnId !== acted) {
          acted = s.turnId;
          const a = kind === 'redten' ? { act: 'play', card: s.hand[0] } : kind === 'sevens' ? mod.advise(s.hand, s.g.piles)[0]
            : kind === 'nines' ? { act: 'play', ...mod.advise(s.hand, s.g.total, s.g.out, s.you)[0] } : mod.advise(s.hand, s.g.trick, s.g.broken, !s.g.tricks, [])[0];
          x.send({ t: a.act, cards: [a.card], turnId: s.turnId, sign: a.sign, to: a.to });
        }
      }
      return c.s.phase === 'ended' && d.s.phase === 'ended';
    }, kind + ' 打完', 60000);
    if (kind === 'hearts') assert.equal(picked, 2);
    c.send({ t: 'lobby' });
    await until(() => c.s.phase === 'lobby', '回大廳');
  }
  c.send({ t: 'game', kind: 'bigtwo' });
  await until(() => c.s.kind === 'bigtwo', '換回大老二');
  assert.equal(c.s.seats[c.s.you].score, big);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/%E0%A4%A`)).status, 400);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/..%2fserver.js`)).status, 403);
  assert.equal(srv.exitCode, null);
});
