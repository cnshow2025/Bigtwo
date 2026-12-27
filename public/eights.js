// 瘋狂八點：規則、計分、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Eights = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const EIGHT = 5;   // 8 的點數編號
  const rank = c => c >> 2, suit = c => c & 3, wild = c => rank(c) === EIGHT;
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };
  const points = c => (wild(c) ? 50 : Math.min(10, val(c)));
  const sum = cards => cards.reduce((n, c) => n + points(c), 0);

  // 現在能出的牌：同花色、同點數，或 8。top 是桌上的牌，need 是現在的花色
  const legal = (hand, top, need) => hand.filter(c => wild(c) || suit(c) === need || rank(c) === rank(top));

  function start(deck) {
    const d = deck.slice(), hands = [0, 1, 2, 3].map(() => d.splice(0, 7).sort((a, b) => val(a) - val(b) || a - b));
    const i = d.findIndex(c => !wild(c)), top = d.splice(i, 1)[0];   // 翻開的第一張不用 8
    return { hands, g: { stock: d, pile: [top], suit: suit(top), drew: -1, drawn: null, idle: 0, last: null }, first: null };
  }
  const topOf = g => g.pile[g.pile.length - 1];

  // act：play 出牌（出 8 要帶 opt.suit），pass 抽一張；抽過了再 pass 就是換下一家
  function move(g, hands, seat, act, card, opt = {}, shuffle = x => x) {
    const nextSeat = (seat + 1) % 4;
    if (act === 'pass') {
      if (g.drew === seat) {
        g.drew = -1; g.drawn = null;
        return { ev: { kind: 'pass' }, over: false, next: nextSeat };
      }
      if (!g.stock.length && g.pile.length > 1) {   // 牌堆沒了：出過的牌洗一洗再用
        g.stock = shuffle(g.pile.slice(0, -1));
        g.pile = g.pile.slice(-1);
      }
      if (!g.stock.length) {
        g.idle++;
        return { ev: { kind: 'pass' }, over: g.idle >= 4, next: nextSeat };   // 四家都不能動就結束
      }
      const c = g.stock.pop(), can = legal(hands[seat].concat(c), topOf(g), g.suit).length > 0;
      hands[seat] = hands[seat].concat(c).sort((a, b) => val(a) - val(b) || a - b);
      g.idle = 0;
      g.drew = can ? seat : -1;
      g.drawn = can ? c : null;
      return { ev: { kind: 'take', can }, over: false, next: can ? seat : nextSeat };
    }
    if (!hands[seat].includes(card)) return { err: '請先選一張牌' };
    if (!legal([card], topOf(g), g.suit).length) return { err: '要出同花色、同點數，或 8' };
    if (wild(card) && ![0, 1, 2, 3].includes(opt.suit)) return { err: '請指定花色' };
    hands[seat] = hands[seat].filter(c => c !== card);
    g.pile.push(card);
    g.suit = wild(card) ? opt.suit : suit(card);
    g.drew = -1; g.drawn = null; g.idle = 0; g.last = seat;
    return { ev: { kind: 'put', wild: wild(card), left: hands[seat].length }, over: !hands[seat].length, next: nextSeat };
  }

  // 手上剩的點數越少名次越高，得 3、2、1、0 分，一樣多就同分
  function finish(g, hands) {
    const p = hands.map(sum);
    return { delta: p.map(n => 3 - p.filter(x => x < n).length), pts: p, show: hands.map(h => h.slice()) };
  }
  // 抽到什麼只有自己看得到
  const view = (g, you) => ({ top: topOf(g), suit: g.suit, stock: g.stock.length, drew: g.drew, drawn: g.drew === you && you >= 0 ? g.drawn : null, last: g.last });

  // 手上最多的花色（不算 8）
  function bestSuit(hand) {
    const n = [0, 0, 0, 0];
    for (const c of hand) if (!wild(c)) n[suit(c)] += 10 + points(c) / 10;
    return n.indexOf(Math.max(...n));
  }
  // 由好到壞：出了以後手上還接得下去、先丟點數大的；8 盡量留到沒牌出
  function advise(hand, top, need) {
    const score = c => {
      if (wild(c)) return -100;
      const rest = hand.filter(x => x !== c && !wild(x));
      return rest.filter(x => suit(x) === suit(c)).length * 3 + rest.filter(x => rank(x) === rank(c)).length * 2 + points(c) * 0.4;
    };
    return legal(hand, top, need).sort((a, b) => score(b) - score(a)).map(card => ({ card }));
  }
  function auto(g, hands, seat) {
    const hand = hands[seat], a = advise(hand, topOf(g), g.suit)[0];
    if (!a) return { act: 'pass', card: -1 };
    return { act: 'play', card: a.card, suit: bestSuit(hand.filter(c => c !== a.card)) };
  }

  return { name: '瘋狂八點', noCard: true, slow: 1, rank, suit, val, wild, points, sum, legal, start, move, finish, view, bestSuit, advise, auto };
});
