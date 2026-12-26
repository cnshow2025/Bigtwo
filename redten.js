// 撿紅點：規則、計分、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RedTen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BASE = 70;   // 全部 280 分，四個人平均 70 分
  // 點數 1~13（A 是 1，J Q K 是 11 12 13）
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };
  const suit = c => c & 3;
  const same = v => v === 5 || v >= 10;   // 5、10、J、Q、K 是同點數相配，其他湊成 10

  // 每張牌值幾分：紅 A 20、紅 9~K 10、紅 2~8 照點數；黑桃 A 30、梅花 A 40、其他黑牌 0
  function points(c) {
    const v = val(c), s = suit(c);
    if (s === 1 || s === 2) return v === 1 ? 20 : v >= 9 ? 10 : v;
    return v === 1 ? (s === 3 ? 30 : 40) : 0;
  }
  const sum = cards => cards.reduce((n, c) => n + points(c), 0);
  const match = (a, b) => (same(val(a)) ? val(a) === val(b) : val(a) + val(b) === 10);

  // 這張牌可以撿桌上哪些牌：有兩張可選時撿分數高的；桌上已有三張同點數就全收
  function takes(card, table) {
    const m = table.filter(c => match(card, c));
    if (m.length === 3 && same(val(card))) return m;
    return m.length ? [m.reduce((a, b) => (points(b) > points(a) ? b : a))] : [];
  }

  function start(deck, shuffle) {
    // 桌上一開始就有四張同點數（永遠撿不走）時重洗
    while (same(val(deck[24])) && deck.slice(24, 28).every(c => val(c) === val(deck[24]))) deck = shuffle();
    return {
      hands: [0, 1, 2, 3].map(i => deck.slice(i * 6, i * 6 + 6).sort((a, b) => val(a) - val(b) || a - b)),
      g: { table: deck.slice(24, 28), stock: deck.slice(28), got: [[], [], [], []], last: null },
      first: null,   // 誰先出由核心決定
    };
  }

  // 把一張牌放到桌上：撿到就收走，沒撿到就留著
  function put(g, seat, card) {
    const took = takes(card, g.table);
    if (took.length) {
      g.table = g.table.filter(c => !took.includes(c));
      g.got[seat].push(card, ...took);
    } else g.table = g.table.concat(card);
    return took;
  }

  function move(g, hands, seat, act, card) {
    if (act !== 'play') return { err: '請出一張牌' };
    const before = g.table;
    hands[seat] = hands[seat].filter(c => c !== card);
    const took = put(g, seat, card);
    const flip = g.stock.pop();
    const flipTook = put(g, seat, flip);
    g.last = { seat, before, card, took, flip, flipTook };
    const over = hands.every(h => !h.length);
    return { ev: { kind: 'pick', gain: (took.length ? sum([card, ...took]) : 0) + (flipTook.length ? sum([flip, ...flipTook]) : 0) }, over };
  }

  function finish(g) {
    const pts = g.got.map(sum);
    // 結算畫面只列有分數的牌，大的在前
    const show = g.got.map(cs => cs.filter(c => points(c)).sort((a, b) => points(b) - points(a) || a - b));
    return { delta: pts.map(p => p - BASE), pts, show };
  }

  // 大家都看得到的資料（牌堆的牌不能傳出去，只給張數）
  const view = g => ({ table: g.table, stock: g.stock.length, last: g.last, pts: g.got.map(sum), taken: g.got.map(c => c.length) });

  // 電腦：能撿就撿分數高的；不能撿就丟對別人最沒用的。只用看得到的牌判斷
  function advise(hand, table, gone) {
    const seen = new Set([...hand, ...table, ...gone]);
    const unseen = Array.from({ length: 52 }, (_, i) => i).filter(c => !seen.has(c));
    return hand.map(card => {
      const took = takes(card, table);
      if (took.length) return { card, score: sum([card, ...took]) + 1 };
      const danger = unseen.filter(c => match(c, card));
      const best = danger.length ? Math.max(...danger.map(points)) : 0;
      return { card, score: -(points(card) * 0.7 + best * 0.3) * (danger.length ? 1 : 0.2) - 0.5 };
    }).sort((a, b) => b.score - a.score);
  }
  const auto = (g, hands, seat) => ({ act: 'play', card: advise(hands[seat], g.table, g.got.flat())[0].card });

  return { name: '撿紅點', slow: 1.9, BASE, val, points, sum, match, takes, start, move, finish, view, advise, auto };
});
