// 十三張：牌型比較、最佳排法、計分。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色。這裡 A 最大、2 最小
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Thirteen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const val = c => { const r = c >> 2; return r === 12 ? 2 : r + 3; };   // 2~14
  const TYPES = ['單張', '一對', '兩對', '三條', '順子', '同花', '葫蘆', '鐵支', '同花順'];
  const SIZE = [3, 5, 5];

  // 牌型大小，數字越大越強。前面三張只有單張、一對、三條。花色不比大小
  function power(cards) {
    const n = {};
    for (const c of cards) n[val(c)] = (n[val(c)] || 0) + 1;
    const g = Object.entries(n).map(([v, k]) => [k, Number(v)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    let v = g.map(x => x[1]), type;
    const [a, b] = [g[0][0], g[1] ? g[1][0] : 0];
    if (a === 4) type = 7;
    else if (a === 3) type = b === 2 ? 6 : 3;
    else if (a === 2) type = b === 2 ? 2 : 1;
    else {
      type = 0;
      if (cards.length === 5) {
        const flush = cards.every(c => (c & 3) === (cards[0] & 3));
        const low = v[0] === 14 && v[1] === 5, run = low || v[0] - v[4] === 4;   // A2345 是最小的順子
        if (low) v = [5, 4, 3, 2, 1];
        type = flush && run ? 8 : flush ? 5 : run ? 4 : 0;
      }
    }
    let p = type;
    for (let i = 0; i < 5; i++) p = p * 15 + (v[i] || 0);
    return p;
  }
  const typeOf = p => Math.floor(p / 759375);   // 15 的 5 次方
  const highOf = p => Math.floor(p / 50625) % 15;
  const typeName = cards => TYPES[typeOf(power(cards))];

  const legal = sets => { const p = sets.map(power); return p[0] <= p[1] && p[1] <= p[2]; };

  // 每一組大約贏別人的機率：WIN[組][牌型 * 13 + 最大點數 - 2]，用幾萬局自己對打算出來的
  const WIN = [
    [0,0,0,0,0,1,1,2,2,4,7,13,30,44,46,48,51,54,58,62,66,70,75,81,88,96,99,99,99,99,99,99,99,99,99,99,99,99,99,99,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100],
    [0,0,0,0,0,0,0,0,0,0,0,0,1,2,2,3,4,5,7,9,11,13,17,21,26,34,38,38,39,40,42,43,46,48,52,56,60,63,64,65,66,67,68,69,70,71,72,73,74,74,75,75,75,75,75,76,78,81,82,84,86,88,89,91,92,93,93,93,93,93,93,93,93,93,94,96,97,99,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100,100],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,2,2,3,3,3,4,4,5,6,7,9,10,12,13,15,15,15,15,15,15,15,15,15,16,16,16,16,16,16,16,16,16,17,18,20,22,24,26,28,30,32,35,36,36,36,36,36,36,36,37,38,39,43,49,59,67,69,71,73,75,78,80,82,85,87,90,92,95,97,97,97,97,97,98,98,98,98,98,99,99,99,99,99,99,99,99,99,99,100,100,100,100,100,100]];
  function chance(k, p) { return WIN ? WIN[k][typeOf(p) * 13 + highOf(p) - 2] / 100 : Math.min(1, (typeOf(p) + highOf(p) / 15) / [2.2, 5, 7.5][k]); }

  // 13 張排成 3、5、5 的所有方法，選平均得分最高的
  let PARTS = null;   // [前, 中, 後, 前, 中, 後, …]，每個數字的 13 個位元代表哪幾張
  function tables() {
    const fives = [], threes = [], out = [];
    for (let m = 0; m < 8192; m++) { let n = 0; for (let x = m; x; x &= x - 1) n++; if (n === 5) fives.push(m); else if (n === 3) threes.push(m); }
    for (const f of threes) for (const m of fives) if (!(m & f)) out.push(f, m, 8191 & ~f & ~m);
    PARTS = { fives, threes, all: Int16Array.from(out) };
  }
  function arrange(hand) {
    if (!PARTS) tables();
    const cards = hand.slice().sort((a, b) => val(b) - val(a) || a - b), of = m => cards.filter((_, i) => m >> i & 1);
    const pow = new Float64Array(8192), mid = new Float64Array(8192), back = new Float64Array(8192), front = new Float64Array(8192);
    for (const m of PARTS.fives) { const p = power(of(m)); pow[m] = p; mid[m] = chance(1, p); back[m] = chance(2, p); }
    for (const m of PARTS.threes) { const p = power(of(m)); pow[m] = p; front[m] = chance(0, p); }
    let best = -Infinity, pick = null;
    const all = PARTS.all;
    for (let i = 0; i < all.length; i += 3) {
      const f = all[i], m = all[i + 1], b = all[i + 2];
      if (pow[f] > pow[m] || pow[m] > pow[b]) continue;
      const pf = front[f], pm = mid[m], pb = back[b];
      // 每贏一組 +1、輸一組 -1，三組全贏或全輸再多 3 分；同樣好時選牌力大的
      const v = 2 * (pf + pm + pb) + 3 * pf * pm * pb - 3 * (1 - pf) * (1 - pm) * (1 - pb) + (pow[f] + pow[m] + pow[b]) * 1e-10;
      if (v > best) { best = v; pick = [f, m, b]; }
    }
    return pick.map(of);
  }

  // a 對 b：三組各比一次，全贏叫打槍，算 6 分
  function versus(a, b) {
    const s = a.map((x, k) => Math.sign(x - b[k])), n = s[0] + s[1] + s[2];
    return { s, n: Math.abs(n) === 3 ? n * 2 : n };
  }

  // ===== 牌局 =====
  function start(deck) {
    return { hands: [0, 1, 2, 3].map(i => deck.slice(i * 13, i * 13 + 13).sort((a, b) => val(a) - val(b) || a - b)), g: { passing: { picks: [null, null, null, null] }, sets: null }, first: null };
  }
  function pick(g, hands, seat, sets) {
    if (g.passing.picks[seat]) return { err: '已經送出了' };
    if (!Array.isArray(sets) || sets.length !== 3 || !sets.every((s, k) => Array.isArray(s) && s.length === SIZE[k])) return { err: '要排成 3、5、5 張' };
    const all = sets.flat();
    if (new Set(all).size !== 13 || !all.every(c => hands[seat].includes(c))) return { err: '請重新排牌' };
    if (!legal(sets)) return { err: '後面的牌不能比前面小' };
    g.passing.picks[seat] = sets.map(s => s.slice());
    if (g.passing.picks.some(x => !x)) return { done: false };
    g.sets = g.passing.picks;
    g.passing = null;
    return { done: true, over: true };
  }
  function finish(g) {
    const p = g.sets.map(s => s.map(power)), delta = [0, 0, 0, 0], each = p.map(() => [0, 0, 0]), shots = p.map(() => []);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      if (a === b) continue;
      const v = versus(p[a], p[b]);
      delta[a] += v.n;
      v.s.forEach((x, k) => { each[a][k] += x; });
      if (v.n === 6) shots[a].push(b);
    }
    return { delta, pts: delta, show: g.sets.map(s => s.flat()), note: each.map((e, i) => ({ each: e, shots: shots[i] })) };
  }
  // 大家都送出之前，只看得到自己排的和誰排好了
  const view = (g, you) => ({
    passing: g.passing ? { done: g.passing.picks.map(Boolean) } : null,
    mine: g.passing && you >= 0 ? g.passing.picks[you] : null,
    sets: g.sets,
  });

  return { name: '十三張', slow: 1, long: 3, SIZE, TYPES, val, power, typeOf, highOf, typeName, legal, arrange, versus, start, pick, finish, view, advisePick: arrange };
});
