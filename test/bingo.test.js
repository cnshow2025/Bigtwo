// 賓果：盤子、換一張、連線、計分、保密、整局跑得完
const test = require('node:test');
const assert = require('node:assert');
const B = require('../public/bingo.js');
const { createGame } = require('../public/engine.js');
const shuffled = () => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };
const range = Array.from({ length: 25 }, (_, i) => i + 1);

test('賓果：12 條線、連線數、差一格', () => {
  assert.equal(B.LINES.length, 12);
  assert.equal(B.count(range, range), 12);
  assert.deepEqual([B.count(range, [1, 2, 3, 4, 5]), B.count(range, [1, 7, 13, 19, 25]), B.count(range, [5, 9, 13, 17, 21]), B.count(range, [1, 6, 11, 16, 21])], [1, 1, 1, 1]);
  assert.equal(B.count(range, [1, 2, 3, 4, 6]), 0);
  const two = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.deepEqual([B.count(range, two), B.reach(range, two)], [2, false]);
  assert.equal(B.reach(range, [...two, 11, 12, 13, 14]), true);
  assert.equal(B.reach(range, [1, 2, 3, 4, 10, 15, 20, 25, 9, 13, 17, 21]), true, '一格同時連成三條');
});

test('賓果：換一張、都準備好才開始、喊號碼四家一起劃、先連 3 條結束', () => {
  const { g, hands } = B.start(null, shuffled, 6);
  for (const b of g.boards) assert.deepEqual(b.slice().sort((x, y) => x - y), range);
  const old = g.boards[1].slice();
  assert(!B.pick(g, hands, 1, 'swap').err); assert.notDeepEqual(g.boards[1], old); assert.deepEqual(g.boards[1].slice().sort((x, y) => x - y), range);
  assert(B.pick(g, hands, 1, 'x').err);
  for (const i of [0, 1, 2]) assert.equal(B.pick(g, hands, i, 'ok').done, false);
  assert(B.pick(g, hands, 1, 'swap').err, '準備好就不能換');
  assert.deepEqual(B.pick(g, hands, 3, 'ok'), { done: true, first: 2 });
  g.boards = [range, range.slice().reverse(), shuffled().filter(c => c < 25).map(c => c + 1), shuffled().filter(c => c < 25).map(c => c + 1)];
  for (const bad of [0, 26, 1.5, '3', null, -1]) assert(B.move(g, hands, 0, 'play', bad).err);
  let m;
  for (const n of [1, 2, 3, 4, 5]) m = B.move(g, hands, 0, 'play', n);
  assert.deepEqual([m.ev.gain[0], m.ev.gain[1], m.over], [1, 1, false]);
  assert(B.move(g, hands, 0, 'play', 5).err, '不能喊兩次');
  g.boards[2] = g.boards[3] = range.map(n => (n * 7) % 25 + 1);
  for (const n of [6, 7, 8, 9, 10, 11, 12, 13, 14, 15]) if (!m.over) m = B.move(g, hands, 0, 'play', n);
  assert.equal(m.over, true);
  const f = B.finish(g);
  assert.deepEqual([f.delta[0], f.delta[1]], [3, 3], '同時連成的都算贏');
  assert(f.delta.every((d, i) => d === Math.min(3, f.pts[i])));
});

test('賓果：看不到別人的盤子；在牌局核心裡打完；電腦比亂喊強', async () => {
  const S = [], link = [], game = createGame({ kind: 'bingo', config: { TURN_TIME: 400, BOT_DELAY: 2 } });
  for (const i of [0, 1]) {
    link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = JSON.parse(JSON.stringify(m)); }, isOpen: () => true, close() {} });
    link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i });
  }
  link[0].message({ t: 'start' });
  assert.deepEqual([S[0].g.passing.done, S[0].turn], [[false, false, true, true], -1]);
  assert(!('boards' in S[0].g) && !('spare' in S[0].g));
  const was = S[0].g.board, other = S[1].g.board;
  link[0].message({ t: 'pick', cards: 'swap', turnId: S[0].turnId });
  assert.notDeepEqual(S[0].g.board, was); assert.deepEqual(S[1].g.board, other);
  for (const i of [0, 1]) link[i].message({ t: 'pick', cards: 'ok', turnId: S[i].turnId });
  assert.equal(S[0].turn, 0);
  link[0].message({ t: 'play', cards: [7], turnId: S[0].turnId });
  assert.deepEqual([S[1].g.called, S[1].g.last, S[1].ev.kind, S[1].turn], [[7], { seat: 0, n: 7 }, 'call', 1]);
  for (let i = 0; i < 4000 && S[0].phase !== 'ended'; i++) {
    for (const p of [0, 1]) if (S[p].turn === p && S[p].phase === 'playing') link[p].message({ t: 'play', cards: [B.advise(S[p].g.board, S[p].g.called)[0].n], turnId: S[p].turnId });
    await new Promise(r => setTimeout(r, 2));
  }
  assert.equal(S[0].phase, 'ended');
  assert(S[0].result.winners.every(i => S[0].g.lines[i] >= 3));
  assert(S[0].result.rows.every(r => r.pts === S[0].g.lines[r.seat] && r.delta === Math.min(3, r.pts)));
  const again = createGame({ saved: JSON.parse(JSON.stringify(game.save())) }); again.stop(); game.stop();
  let mine = 0, calls = 0; const N = 3000;
  for (let k = 0; k < N; k++) {
    const { g, hands } = B.start(null, shuffled, k); let t = k % 4, over = false;
    while (!over) { const left = range.filter(n => !g.called.includes(n)); over = B.move(g, hands, t, 'play', t === 0 ? B.auto(g, hands, 0).card : left[Math.floor(Math.random() * left.length)]).over; t = (t + 1) % 4; }
    calls += g.called.length; const f = B.finish(g); if (f.delta[0] === 3) mine += 1 / f.delta.filter(d => d === 3).length;
  }
  console.log(`賓果：電腦對三個亂喊的贏 ${(100 * mine / N).toFixed(0)}%（平均是 25%），平均喊 ${(calls / N).toFixed(1)} 個號碼`);
  assert(mine / N > 0.4);
});
