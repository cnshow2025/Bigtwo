// 二十一點：點數、莊家、輸贏、下注限制、補分、兩種莊家
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const T = require('../public/twentyone.js');
const { createGame } = require('../public/engine.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c);
const shuffle = () => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };

test('點數和黑傑克', () => {
  for (const [h, n] of [['CA SK', 21], ['CA DA', 12], ['CA DA H9', 21], ['CA H5 SK', 16], ['CK DQ H2', 22], ['C2 D3', 5], ['HA H2 H3 H4', 20]]) assert.equal(T.total(cs(h)), n, h);
  assert(T.natural(cs('CA S10')) && !T.natural(cs('C7 D7 H7')));
});

test('輸贏：黑傑克 1.5 倍、平手、爆牌先輸、莊家黑傑克', () => {
  const g = (hands, dealer, seat = -1) => ({ hands: hands.map(h => (h ? cs(h) : [])), bets: [10, 5, 20, seat === 3 ? 0 : 50], dealer: { seat, cards: cs(dealer) } });
  assert.deepEqual(T.finish(g(['CA SK', 'DA HK', 'CK D8', 'CK D7 H9'], 'H8 S10')).delta, [15, 8, 0, -50]);
  assert.deepEqual(T.finish(g(['CA SK', 'C7 D7 H7', 'CK DQ', 'CK D7'], 'HA S10')).delta, [0, -5, -20, -50], '莊家黑傑克：只有黑傑克平手，21 點也輸');
  assert.deepEqual(T.finish(g(['CK D2', 'CK D8 H9', 'CK DQ', 'CK D7'], 'H6 S10 HK')).delta, [10, -5, 20, 50], '莊家爆牌，先爆的人還是輸');
  const f = T.finish(g(['CA SK', 'CK D8 H9', 'CK DQ', ''], 'H9 S10', 3));
  assert.deepEqual([f.delta, f.note[3]], [[15, -5, 20, -30], 'banker'], '輪流當莊：莊家賠給大家');
});

test('下注、加倍的限制；莊家 16 拿 17 停；蓋著的牌不外傳', () => {
  for (let i = 0; i < 3000; i++) {
    const turn = i % 2 === 0, { g } = T.start(shuffle(), null, i, { banker: turn ? 'turn' : 'bot', chips: [100, 30, 8, 100] });
    const hands = [[], [], [], []], d = g.dealer.seat;
    assert.equal(d, turn ? i % 4 : -1);
    if (d >= 0) assert(T.pick(g, hands, d, 5).err, '莊家不下注');
    if (d !== 2) for (const b of [10, 7, '5', -5, NaN, undefined]) assert(T.pick(g, hands, 2, b).err);
    let r;
    for (let s = 0; s < 4; s++) if (s !== d) r = T.pick(g, hands, s, s === 1 ? 20 : 5);
    assert(r.done);
    let t = r.first, over = r.over;
    while (!over) {
      assert.notEqual(t, d);
      const v = T.view(g);
      assert.equal(v.dealer.cards.length, 1); assert(!('deck' in v)); assert(!JSON.stringify(v).includes('picks'));
      if (t === 1 || t === 2) assert(T.move(g, hands, t, 'play', -1, { do: 'double' }).err, '分數不夠');
      const m = T.move(g, hands, t, 'play', -1, T.auto(g, hands, t));
      assert(!m.err, m.err); t = m.next; over = m.over;
    }
    const all = [...g.hands.flat(), ...g.dealer.cards, ...g.deck];
    assert.equal(new Set(all).size, 52); assert.equal(all.length, 52);
    const m = T.total(g.dealer.cards);
    if (g.dealer.cards.length > 2) assert(m >= 17 && T.total(g.dealer.cards.slice(0, -1)) < 17);
    const f = T.finish(g);
    if (turn) assert.equal(f.delta.reduce((a, b) => a + b, 0), 0, '輪流當莊時總和是 0');
  }
});

test('電腦的打法接近基本打法的合理水準', () => {
  let sum = 0, n = 0;
  for (let i = 0; i < 60000; i++) {
    const { g } = T.start(shuffle(), null, i, {}), hands = [[], [], [], []];
    let r; for (let s = 0; s < 4; s++) r = T.pick(g, hands, s, 10);
    let t = r.first, over = r.over;
    while (!over) { const m = T.move(g, hands, t, 'play', -1, T.auto(g, hands, t)); t = m.next; over = m.over; }
    for (const x of T.finish(g).delta) { sum += x / 10; n++; }
  }
  console.log(`二十一點每押 1 分平均 ${(sum / n).toFixed(4)}`);
  assert(sum / n > -0.03 && sum / n < 0.02);
});

function room(opts) {
  const S = [], link = [];
  const game = createGame({ kind: 'twentyone', config: { TURN_TIME: 40, BOT_DELAY: 1 }, ...opts });
  for (const i of [0, 1]) {
    link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = m; else S[i].err = m.msg; }, isOpen: () => true, close() {} });
    link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i });
  }
  const until = async f => { for (let i = 0; i < 1500 && !f(); i++) await new Promise(r => setTimeout(r, 4)); assert(f()); };
  return { S, link, game, until };
}

test('牌局：兩種莊家、逾時押最少、莊家的牌保密、存檔', async () => {
  const { S, link, game, until } = room();
  assert.deepEqual([S[0].banker, S[0].seats[0].score], ['bot', 100]);
  link[1].message({ t: 'banker', banker: 'turn' });
  assert.equal(S[0].banker, 'bot', '不是房主不能改');
  link[0].message({ t: 'start' });
  assert.deepEqual(S[0].g.passing.done, [false, false, true, true]);
  link[0].message({ t: 'pick', cards: 20, turnId: S[0].turnId });
  assert.equal(S[1].g.bets[0], 20);
  await until(() => S[0].phase === 'ended');
  assert([5, 10].includes(S[0].g.bets[1]), '逾時押最少（可能再加倍）');
  for (const r of S[0].result.rows) assert.equal(r.total, 100 + r.delta);
  link[0].message({ t: 'lobby' });
  link[0].message({ t: 'banker', banker: 'turn' });
  assert.equal(S[1].banker, 'turn');
  for (let k = 0; k < 5; k++) {
    link[0].message({ t: 'start' });
    const d = S[0].g.dealer.seat;
    assert.equal(d, (k + 1) % 4);
    await until(() => S[0].phase === 'ended');
    assert.equal(S[0].result.rows.reduce((n, r) => n + r.delta, 0), 0);
  }
  assert.equal(game.save().banker, 'turn');
  link[0].message({ t: 'lobby' }); link[0].message({ t: 'resetScore' });
  assert.equal(S[0].seats[0].score, 100);
  game.stop();
});

test('分數用完自動補 100，排名扣掉補的分數；真人當莊、其他都是電腦時直接開始', async () => {
  const saved = {
    people: [{ token: 'token-0000', name: 'P0', scores: { twentyone: 3 } }], played: { twentyone: 1 }, botScores: [{}, { twentyone: -250 }, {}, {}],
    seats: [0, 1, 2, 3].map(i => ({ token: i ? null : 'token-0000', bot: false, hand: [], passed: false })),
    kind: 'twentyone', banker: 'turn', g: null, host: 'token-0000', phase: 'lobby', round: 4, turn: -1, turnId: 1, table: null, shown: null, mustClub3: false, finished: [], result: null, evN: 1,
  };
  let s;
  const game = createGame({ saved, config: { TURN_TIME: 5000, BOT_DELAY: 1 } });
  const link = game.attach({ send: m => { s = m; }, isOpen: () => true, close() {} });
  link.message({ t: 'join', token: 'token-0000', name: 'P0' });
  link.message({ t: 'start' });
  assert.deepEqual([s.g.dealer.seat, s.g.passing, s.g.refilled], [0, null, [0, 1]]);
  assert.deepEqual(s.g.chips, [103, 50, 100, 100]);
  for (let i = 0; i < 500 && s.phase !== 'ended'; i++) await new Promise(r => setTimeout(r, 4));
  const row = s.boards[0].rows.find(r => r.you);
  assert.deepEqual([row.score, row.refill], [3 + s.result.rows[0].delta, 1]);
  game.stop();
});
