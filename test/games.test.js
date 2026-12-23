const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const P = require('../public/redten.js');
const V = require('../public/sevens.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c);
function shuffle() {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
function play(mod, brains) {
  const { hands, g, first } = mod.start(shuffle(), shuffle);
  let t = first === null ? 0 : first;
  for (let n = 0; n < 60; n++, t = (t + 1) % 4) {
    const a = brains[t] ? brains[t](g, hands, t) : mod.auto(g, hands, t);
    const r = mod.move(g, hands, t, a.act, a.card);
    assert(!r.err, r.err);
    if (r.over) return { g, f: mod.finish(g), n: n + 1 };
  }
  assert.fail('牌局沒有結束');
}

test('撿紅點：分數與撿牌', () => {
  const all = Array.from({ length: 52 }, (_, i) => i);
  assert.equal(P.sum(all), 280);
  assert.deepEqual(cs('HA DA H9 DK H8 D2 SA CA S9 CK').map(P.points), [20, 20, 10, 10, 8, 2, 30, 40, 0, 0]);
  assert.deepEqual(P.takes(c('S9'), cs('HA SA H9 D3')), cs('SA'), '兩張可選時撿分數高的');
  assert.deepEqual(P.takes(c('S5'), cs('H5 C4 D6')), cs('H5'));
  assert.deepEqual(P.takes(c('SK'), cs('HK DK CK H3')), cs('HK DK CK'), '三張同點數全收');
  assert.deepEqual(P.takes(c('SQ'), cs('HK HJ H10')), []);
  assert.deepEqual(P.takes(c('S10'), cs('H10 C9')), cs('H10'));
});
test('撿紅點：每局 24 手、牌全部撿完、總分 280', () => {
  for (let i = 0; i < 500; i++) {
    const { g, f, n } = play(P, []);
    assert.equal(n, 24);
    assert.equal(g.table.length, 0);
    assert.equal(new Set(g.got.flat()).size, 52);
    assert.equal(f.pts.reduce((a, b) => a + b), 280);
    assert.equal(f.delta.reduce((a, b) => a + b), 0);
  }
});
test('排七：能不能接', () => {
  const none = [null, null, null, null], p = [null, null, [6, 8], [7, 7]];
  assert.deepEqual(V.legal(none, cs('H7 S7 S6')), cs('S7'));
  assert.deepEqual(V.legal(p, cs('H5 H9 H4 S8 S5 D7 D8 C6')), cs('H5 H9 S8 D7'));
  const hands = [cs('H5 D3'), [], [], []], g = { piles: p, cover: [[], [], [], []] };
  assert(V.move(g, hands, 0, 'pass', c('D3')).err, '有牌可出不能蓋');
  assert(V.move(g, hands, 0, 'play', c('D3')).err);
  assert(!V.move(g, hands, 0, 'play', c('H5')).err);
  assert.deepEqual(g.piles[2], [5, 8]);
  assert(!V.move(g, hands, 0, 'pass', c('D3')).err);
  assert.deepEqual(V.finish(g).delta[0], -3);
});
test('排七：每局 52 手，出的牌加蓋的牌剛好一副', () => {
  for (let i = 0; i < 500; i++) {
    const { g, n } = play(V, []);
    assert.equal(n, 52);
    assert.equal(g.piles.reduce((a, p) => a + (p ? p[1] - p[0] + 1 : 0), 0) + g.cover.flat().length, 52);
  }
});
test('電腦贏過亂出的對手', () => {
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const dumbP = (g, h, t) => ({ act: 'play', card: rnd(h[t]) });
  const dumbV = (g, h, t) => { const ok = V.legal(g.piles, h[t]); return ok.length ? { act: 'play', card: rnd(ok) } : { act: 'pass', card: rnd(h[t]) }; };
  let a = 0, b = 0;
  for (let i = 0; i < 800; i++) {
    a += play(P, [null, dumbP, dumbP, dumbP]).f.delta[0] / 800;
    const d = play(V, [null, dumbV, dumbV, dumbV]).f.delta;
    b += (d[0] - (d[1] + d[2] + d[3]) / 3) / 800;
  }
  console.log(`平均每局：撿紅點 +${a.toFixed(1)}，排七比對手少扣 ${b.toFixed(1)}`);
  assert(a > 10 && b > 5);
});
