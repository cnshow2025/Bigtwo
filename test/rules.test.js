const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');

// 'S2' = 黑桃 2，'C10' = 梅花 10
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const P = s => R.classify(s.split(' ').map(c));
const type = s => (P(s) || {}).type;
const beats = (a, b) => R.beats(P(a), P(b));

test('牌型判斷', () => {
  assert.equal(c('C3'), R.CLUB3);
  assert.equal(type('S2'), 'single');
  assert.equal(type('S9 H9'), 'pair');
  assert.equal(type('S9 H8'), undefined);
  assert.equal(type('S9 H9 D9'), undefined, '不能出三條');
  assert.equal(type('S9 H9 D9 C9'), undefined, '鐵支要帶一張');
  assert.equal(type('S9 H9 D9 C9 C3'), 'four');
  assert.equal(type('S9 H9 D9 C3 S3'), 'full');
  assert.equal(type('S9 H9 D9 C3 S4'), undefined);
  assert.equal(type('S3 S5 S7 S9 SJ'), undefined, '不能出單純同花');
  assert.equal(type('S3 H4 D5 C6 S7'), 'straight');
  assert.equal(type('S10 HJ DQ CK SA'), 'straight');
  assert.equal(type('SA H2 D3 C4 S5'), 'straight');
  assert.equal(type('S2 H3 D4 C5 S6'), 'straight');
  for (const bad of ['SJ HQ DK CA S2', 'SQ HK DA C2 S3', 'SK HA D2 C3 S4']) assert.equal(type(bad), undefined, bad);
  assert.equal(type('S3 S4 S5 S6 S7'), 'sf');
});

test('大小比較', () => {
  assert(beats('C2', 'SA'));
  assert(beats('S3', 'H3') && beats('H3', 'D3') && beats('D3', 'C3'));
  assert(beats('S9 C9', 'H9 D9'));
  assert(!beats('S9 C9', 'H8'));
  assert(beats('S2 H3 D4 C5 S6', 'S10 HJ DQ CK SA'), '23456 最大');
  assert(beats('S3 H4 D5 C6 C7', 'SA H2 D3 C4 S5'), 'A2345 最小');
  assert(beats('D3 H4 D5 C6 S7', 'S3 S4 S5 S6 H7'));
  assert(beats('S4 H4 D4 C3 S3', 'C3 D3 H3 S2 H2'), '葫蘆比三條');
  assert(!beats('S4 H4 D4 C3 S3', 'S3 H4 D5 C6 S7') && !beats('S3 H4 D5 C6 S7', 'S4 H4 D4 C3 S3'), '順子和葫蘆不能互壓');
});

test('鐵支和同花順可以壓任何牌型', () => {
  for (const x of ['S2', 'S2 H2', 'S2 H3 D4 C5 S6', 'S2 H2 D2 SA HA']) {
    assert(beats('S3 H3 D3 C3 S4', x), x);
    assert(beats('C3 C4 C5 C6 C7', x), x);
    assert(!R.beats(P(x), P('S3 H3 D3 C3 S4')), x);
  }
  assert(beats('C3 C4 C5 C6 C7', 'S2 H2 D2 C2 S4'));
  assert(!beats('S2 H2 D2 C2 S4', 'C3 C4 C5 C6 C7'));
  assert(beats('S4 H4 D4 C4 S3', 'S3 H3 D3 C3 S2'));
});

test('計分', () => {
  assert.deepEqual([1, 9, 10, 12, 13].map(R.penalty), [1, 9, 20, 24, 39]);
});

test('第一手一定含梅花 3；沒牌可壓時建議 Pass', () => {
  const hand = 'C3 D3 S5 H6 D7 C9 S9 H10 SJ CQ SK DA S2'.split(' ').map(c);
  const a = R.advise(hand, null, R.CLUB3, [13, 13, 13]);
  assert(a.plays.length > 1 && a.plays.every(p => p.cards.includes(R.CLUB3)) && !a.pass);
  assert.deepEqual(R.advise(['C3', 'D4'].map(c), P('S2'), null, [5, 5, 5]), { plays: [], pass: true });
});

// 用規則引擎自己打：電腦要明顯贏過「永遠出最小的」對手，而且每局都能打完
function selfPlay(brains) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  const h = [0, 1, 2, 3].map(i => d.slice(i * 13, i * 13 + 13).sort((a, b) => a - b));
  let t = h.findIndex(x => x.includes(0)), table = null, must = 0, passes = [false, false, false, false], owner = -1;
  for (let step = 0; step < 500; step++) {
    const others = h.filter((_, i) => i !== t).map(x => x.length);
    const play = brains[t](h[t], table, must, others);
    if (play) {
      assert(!table || R.beats(play, table));
      h[t] = h[t].filter(x => !play.cards.includes(x)); table = play; owner = t; must = null;
      if (!h[t].length) return t;
    } else { assert(table, '先出的人不能 Pass'); passes[t] = true; }
    do t = (t + 1) % 4; while (passes[t] && t !== owner);
    if (t === owner) { table = null; passes = [false, false, false, false]; }
  }
  assert.fail('牌局沒有結束');
}
test('電腦自己對打', () => {
  const smart = (...a) => { const r = R.advise(...a); return r.pass ? null : r.plays[0]; };
  const simple = (h, t, m) => R.legalPlays(h, t, m).sort((a, b) => a.key - b.key)[0] || null;
  let win = 0;
  const N = 400;
  for (let i = 0; i < N; i++) if (selfPlay([smart, simple, simple, simple]) === 0) win++;
  console.log(`電腦對三個簡單對手勝率 ${(win / N * 100).toFixed(0)}%（平均水準是 25%）`);
  assert(win / N > 0.32);
});

test('最佳排法：牌不多不少，拆成最少手數', () => {
  const show = s => R.arrange(cs(s)).map(g => g.map(x => 'CDHS'[x & 3] + R.RANKS[x >> 2]).join(' '));
  function cs(s) { return s.split(' ').map(c); }
  assert.deepEqual(show('C3 D4 H5 S6 C7 D9 H9 S9 CJ DJ HK SA S2'), ['C3 D4 H5 S6 C7', 'D9 H9 S9 CJ DJ', 'HK', 'SA', 'S2']);
  assert.deepEqual(show('S5 S6 S7 S8 S9 C4 D4 H4 S4 C3 HK DK C2'), ['C3 C4 D4 H4 S4'.split(' ').slice(1).join(' ') + ' C3', 'S5 S6 S7 S8 S9', 'DK HK', 'C2']);
  assert.deepEqual(show('C3'), ['C3']);
  assert.deepEqual(R.arrange([]), []);
  // 和「試過所有拆法」的最少手數比對
  const least = hand => {
    const f = R.legalPlays(hand, null, null).filter(p => p.cards.length === 5);
    const loose = h => { const n = {}; h.forEach(x => { n[x >> 2] = (n[x >> 2] || 0) + 1; }); return Object.values(n).reduce((a, k) => a + Math.ceil(k / 2), 0); };
    const go = (h, d) => Math.min(loose(h), ...(d && h.length >= 5 ? f.filter(p => p.cards.every(x => h.includes(x))).map(p => 1 + go(h.filter(x => !p.cards.includes(x)), d - 1)) : []));
    return go(hand, 2);
  };
  let slow = 0;
  for (let i = 0; i < 300; i++) {
    const d = Array.from({ length: 52 }, (_, k) => k);
    for (let k = 51; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [d[k], d[j]] = [d[j], d[k]]; }
    const hand = d.slice(0, 1 + (i % 13));
    const t0 = performance.now(), g = R.arrange(hand);
    slow = Math.max(slow, performance.now() - t0);
    assert.deepEqual(g.flat().sort((a, b) => a - b), hand.slice().sort((a, b) => a - b));
    assert(g.every(x => R.classify(x)));
    assert.equal(g.length, least(hand), hand.join());
  }
  console.log(`最佳排法最久 ${slow.toFixed(0)} 毫秒`);
});
