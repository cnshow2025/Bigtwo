// 九九：規則、計分、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Nines = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX = 99, SPADE_A = 11 * 4 + 3;
  const PRIZE = [3, 1, -1, -3];   // 第一名到第四名
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };
  const NOTE = { 4: '迴轉', 5: '指定', 11: 'Pass', 13: '變 99' };
  const note = c => (c === SPADE_A ? '歸零' : val(c) === 10 ? '±10' : val(c) === 12 ? '±20' : NOTE[val(c)] || '');

  // 出這張牌之後的點數；不能出是 null。sign 只對 10 和 Q 有用：1 加、-1 減
  function after(total, c, sign = 1) {
    const v = val(c);
    if (c === SPADE_A) return 0;
    if (v === 4 || v === 5 || v === 11) return total;
    if (v === 13) return MAX;
    const n = v === 10 || v === 12 ? (v === 10 ? 10 : 20) * sign : v;
    return total + n > MAX ? null : Math.max(0, total + n);
  }
  const twoWay = c => val(c) === 10 || val(c) === 12;
  const canPlay = (total, c) => after(total, c) !== null || (twoWay(c) && after(total, c, -1) !== null);
  const legal = (total, hand) => hand.filter(c => canPlay(total, c));
  const sort = h => h.sort((a, b) => val(a) - val(b) || a - b);

  function start(deck) {
    return {
      hands: [0, 1, 2, 3].map(i => sort(deck.slice(i * 5, i * 5 + 5))),
      g: { total: 0, dir: 1, stock: deck.slice(20), pile: [], out: [], last: null },
      first: null,
    };
  }

  function nextFrom(g, seat) {
    let n = seat;
    do n = (n + g.dir + 4) % 4; while (g.out.includes(n));
    return n;
  }

  function move(g, hands, seat, act, card, opt = {}, shuffle) {
    const v = val(card), sign = opt.sign === -1 ? -1 : 1;
    if (act !== 'play') return { err: '請出一張牌' };
    const total = after(g.total, card, sign);
    if (total === null) return { err: twoWay(card) ? '加上去會超過 99，請選減' : '出這張會超過 99' };
    const others = [0, 1, 2, 3].filter(i => i !== seat && !g.out.includes(i));
    let to = null;
    if (v === 5) {
      to = others.length === 1 ? others[0] : opt.to;
      if (!others.includes(to)) return { err: '請點要指定的人' };
    }
    const from = g.total;
    g.total = total;
    if (v === 4) g.dir = -g.dir;
    hands[seat] = hands[seat].filter(c => c !== card);
    g.pile.push(card);
    const draw = () => {
      if (!g.stock.length) { const top = g.pile.pop(); g.stock = shuffle(g.pile); g.pile = [top]; }
      return g.stock.pop();
    };
    hands[seat] = sort(hands[seat].concat(draw()));
    g.last = { seat, card, from, to: total, sign: twoWay(card) ? sign : 0, target: to };

    // 輪到的人沒有牌能出就出局，再換下一家，直到有人能出或只剩一個人
    let next = to === null ? nextFrom(g, seat) : to;
    const gone = [];
    while (g.out.length < 3 && !legal(g.total, hands[next]).length) {
      gone.push(next);
      g.out.push(next);
      g.pile.unshift(...hands[next]);
      hands[next] = [];
      if (g.out.length < 3) next = nextFrom(g, next);
    }
    return { ev: { kind: 'add', gone }, over: g.out.length === 3, next };
  }

  function finish(g) {
    const place = [0, 0, 0, 0];   // 最後留下的是第 1 名，最早出局的是第 4 名
    g.out.forEach((s, i) => { place[s] = 4 - i; });
    place[[0, 1, 2, 3].find(i => !g.out.includes(i))] = 1;
    return { delta: place.map(p => PRIZE[p - 1]), pts: place, show: [[], [], [], []] };
  }

  const view = g => ({ total: g.total, dir: g.dir, stock: g.stock.length, out: g.out, last: g.last });

  // 電腦：先出大的加點數，手上有保命牌就把點數推到 99 逼別人，歸零和減留到最後
  // （故意打得積極：太保守的話一局會拖到一百多手）
  function advise(hand, total, out, seat) {
    const safe = hand.filter(c => note(c)).length;
    const others = [0, 1, 2, 3].filter(i => i !== seat && !out.includes(i));
    const list = [];
    for (const card of hand) {
      const v = val(card);
      for (const sign of twoWay(card) ? [1, -1] : [1]) {
        const t = after(total, card, sign);
        if (t === null) continue;
        let score;
        if (card === SPADE_A) score = 0;
        else if (v === 13) score = total === MAX ? 24 : safe >= 2 ? 70 : 8;
        else if (v === 4 || v === 5 || v === 11) score = 20 + (v === 5 ? 1 : 0);
        else if (twoWay(card)) score = sign === 1 ? 60 : 1;
        else score = 45 + v;
        list.push({ card, sign, to: others[Math.floor(Math.random() * others.length)], score });
      }
    }
    return list.sort((a, b) => b.score - a.score);
  }
  const auto = (g, hands, seat) => ({ act: 'play', ...advise(hands[seat], g.total, g.out, seat)[0] });

  return { name: '九九', slow: () => 1.2, MAX, SPADE_A, val, note, after, twoWay, legal, start, move, finish, view, advise, auto };
});
