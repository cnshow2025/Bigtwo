// 高手電腦：出的牌一定合規則、看得到的資訊才拿來用、整局跑得完
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const M = require('../public/master.js');
const { createGame } = require('../public/engine.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c).sort((a, b) => a - b);

test('拆牌組：每張牌剛好用一次', () => {
  for (let i = 0; i < 500; i++) {
    const deck = Array.from({ length: 52 }, (_, x) => x).sort(() => Math.random() - 0.5), hand = deck.slice(0, 1 + i % 13);
    const used = M.groupsOf(hand).flatMap(g => (g.n === 5 ? g.u : g.n === 2 ? [g.lo, g.k] : [g.k]));
    assert.deepEqual(used.sort((a, b) => a - b), hand.sort((a, b) => a - b));
  }
});

test('能一手出完就出完；剩最大的單張和小單張時先出最大的', () => {
  const v = (hand, counts, gone = []) => ({ hand: cs(hand), table: null, must: null, seat: 0, counts, passed: [false, false, false, false], gone });
  let t = M.think(v('C3 D3', [2, 5, 5, 5]));
  t.step();
  assert.deepEqual(t.best(), cs('C3 D3'));
  t = M.think(v('C3 S2', [2, 1, 1, 1], Array.from({ length: 46 }, (_, i) => i + 1)));
  t.step();
  assert.deepEqual(t.best(), cs('S2'));
});

test('房主選高手後，電腦自己打完一局；別人不能改，存檔會記得', async () => {
  const S = [], link = [];
  const game = createGame({ config: { TURN_TIME: 1, BOT_DELAY: 1 } });
  for (const i of [0, 1]) {
    link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = m; }, isOpen: () => true, close() {} });
    link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i });
  }
  assert.equal(S[0].level, 'normal');
  link[1].message({ t: 'level', level: 'master' });
  assert.equal(S[0].level, 'normal');
  link[0].message({ t: 'level', level: 'master' });
  assert.equal(S[1].level, 'master');
  link[0].message({ t: 'start' });
  for (let i = 0; i < 1500 && S[0].phase !== 'ended'; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(S[0].phase, 'ended');
  assert.equal(S[0].result.rows.reduce((n, r) => n + r.delta, 0), 6);
  const d = game.save();
  assert.equal(d.level, 'master');
  assert.equal(d.gone.length + d.seats.reduce((n, s) => n + s.hand.length, 0), 52);
  assert(!('gone' in S[0]), '不傳給手機');
  game.stop();
});
