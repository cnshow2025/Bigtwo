const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const P = require('../public/redten.js');
const V = require('../public/sevens.js');
const N = require('../public/nines.js');
const H = require('../public/hearts.js');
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

const mix = list => { const d = list.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };
function playN(brains) {
  const { hands, g } = N.start(shuffle());
  let t = 0;
  for (let n = 1; n < 2000; n++) {
    const a = brains[t] ? brains[t](g, hands, t) : N.auto(g, hands, t);
    const r = N.move(g, hands, t, a.act, a.card, a, mix);
    assert(!r.err, r.err);
    assert(g.total >= 0 && g.total <= 99);
    assert.equal(new Set([...hands.flat(), ...g.stock, ...g.pile]).size, 52);
    assert.equal(hands.flat().length + g.stock.length + g.pile.length, 52);
    if (r.over) return { f: N.finish(g), n };
    assert(!g.out.includes(r.next) && N.legal(g.total, hands[r.next]).length);
    t = r.next;
  }
  assert.fail('牌局沒有結束');
}
test('九九：每張牌的效果', () => {
  assert.equal(N.after(50, c('SA')), 0);
  assert.equal(N.after(50, c('HA')), 51);
  for (const x of ['H4', 'H5', 'HJ']) assert.equal(N.after(99, c(x)), 99);
  assert.equal(N.after(12, c('HK')), 99);
  assert.equal(N.after(95, c('H10')), null);
  assert.equal(N.after(95, c('H10'), -1), 85);
  assert.equal(N.after(5, c('HQ'), -1), 0);
  assert.equal(N.after(90, c('H9')), 99);
  assert.equal(N.after(91, c('H9')), null);
  const make = total => ({ total, dir: 1, stock: cs('C2 C3 C6 C7'), pile: [], out: [], last: null });
  let g = make(10), h = [cs('H4 H5'), cs('H2'), cs('H3'), cs('H6')];
  assert.equal(N.move(g, h, 0, 'play', c('H4'), {}, mix).next, 3, '迴轉後換成另一邊');
  assert(N.move(g, h, 0, 'play', c('H5'), { to: 0 }, mix).err && N.move(g, h, 0, 'play', c('H5'), { to: '1' }, mix).err);
  assert.equal(N.move(g, h, 0, 'play', c('H5'), { to: 2 }, mix).next, 2);
  g = make(80); h = [cs('HK'), cs('H2 D2'), cs('HJ'), cs('H6')];
  const r = N.move(g, h, 0, 'play', c('HK'), {}, mix);
  assert.deepEqual([r.ev.gone, r.next, r.over], [[1], 2, false], '沒牌能出就出局，換下一家');
  assert.deepEqual(N.finish({ out: [1, 3, 0] }), { delta: [1, -3, 3, -1], pts: [2, 4, 1, 3], show: [[], [], [], []] });
});
test('九九：每局都會結束', () => {
  let most = 0, sumN = 0;
  for (let i = 0; i < 1000; i++) { const { f, n } = playN([]); most = Math.max(most, n); sumN += n; assert.equal(f.delta.reduce((a, b) => a + b), 0); }
  console.log(`九九平均 ${(sumN / 1000).toFixed(0)} 手，最長 ${most} 手`);
});

function playH(brains, round = 0) {
  const { hands, g, first } = H.start(shuffle(), shuffle, round);
  let t = first;
  if (g.passing) for (let s = 0; s < 4; s++) { const r = H.pick(g, hands, s, brains[s] ? hands[s].slice(0, 3) : H.advisePick(hands[s])); assert(!r.err); if (r.done) t = r.first; }
  assert.equal(new Set(hands.flat()).size, 52);
  for (let n = 1; n <= 52; n++) {
    const a = brains[t] ? brains[t](g, hands, t) : H.auto(g, hands, t);
    const r = H.move(g, hands, t, a.act, a.card);
    assert(!r.err, r.err);
    if (r.over) { assert.equal(n, 52); return H.finish(g); }
    t = r.next;
  }
  assert.fail('牌局沒有結束');
}
test('傷心小棧：跟牌規則', () => {
  const t = s => cs(s).map((card, seat) => ({ seat, card }));
  assert.deepEqual(H.legal(cs('C2 H3'), [], false, true), cs('C2'));
  assert.deepEqual(H.legal(cs('C5 H3'), t('C2'), false, true), cs('C5'));
  assert.deepEqual(H.legal(cs('H3 SQ D4'), t('C2'), false, true), cs('D4'), '第一輪不能出有分數的牌');
  assert.deepEqual(H.legal(cs('H3 SQ'), t('C2'), false, true), cs('H3 SQ'));
  assert.deepEqual(H.legal(cs('H3 D4'), [], false, false), cs('D4'));
  assert.deepEqual(H.legal(cs('H3 D4'), [], true, false), cs('H3 D4'));
  assert.deepEqual(H.legal(cs('H3 H4'), [], false, false), cs('H3 H4'));
  const g = { trick: t('D9 DA H2'), broken: true, got: [[], [], [], []], tricks: 3 };
  const r = H.move(g, [[], [], [], cs('SQ')], 3, 'play', c('SQ'));
  assert.deepEqual([r.next, r.ev.pts, g.got[1].length], [1, 14, 4], '同花色最大的人吃');
});
test('傷心小棧：傳牌與計分', () => {
  for (let round = 0; round < 4; round++) {
    const { hands, g } = H.start(shuffle(), shuffle, round);
    if (round === 3) { assert.equal(g.passing, null); continue; }
    const from = hands.map(h => h.slice(0, 3)), to = [1, 3, 2][round];
    assert(H.pick(g, hands, 0, from[1]).err && H.pick(g, hands, 0, [from[0][0], from[0][0], from[0][1]]).err);
    for (let s = 0; s < 4; s++) H.pick(g, hands, s, from[s]);
    for (let s = 0; s < 4; s++) { assert.equal(hands[s].length, 13); assert(from[s].every(x => hands[(s + to) % 4].includes(x))); }
  }
  const all = Array.from({ length: 52 }, (_, i) => i);
  assert.equal(H.sum(all), 26);
  assert.deepEqual(H.finish({ got: [[], all, [], []] }).delta, [-26, 0, -26, -26], '一個人全吃');
  assert.deepEqual(H.finish({ got: [cs('SQ H2'), all.filter(x => !cs('SQ H2').includes(x)), [], []] }).delta, [-14, -12, 0, 0]);
  for (let i = 0; i < 400; i++) { const s = playH([], i).pts.reduce((a, b) => a + b); assert(s === 26 || s === 78); }
});
test('九九、傷心小棧的電腦贏過亂出的對手', () => {
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const dumbN = (g, h, t) => { const card = rnd(N.legal(g.total, h[t])), sign = N.after(g.total, card) === null ? -1 : 1; return { act: 'play', card, sign, to: rnd([0, 1, 2, 3].filter(i => i !== t && !g.out.includes(i))) }; };
  const dumbH = (g, h, t) => ({ act: 'play', card: rnd(H.legal(h[t], g.trick, g.broken, !g.tricks)) });
  let a = 0, b = 0;
  for (let i = 0; i < 1500; i++) {
    a += playN([null, dumbN, dumbN, dumbN]).f.delta[0] / 1500;
    const d = playH([null, dumbH, dumbH, dumbH], i).delta;
    b += (d[0] - (d[1] + d[2] + d[3]) / 3) / 1500;
  }
  console.log(`平均每局：九九 +${a.toFixed(1)}，傷心小棧比對手少扣 ${b.toFixed(1)}`);
  assert(a > 0.8 && b > 3);
});
