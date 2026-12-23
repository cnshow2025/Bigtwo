// 排七：規則、計分、電腦玩家。伺服器和手機共用
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sevens = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };   // A 是 1，K 是 13
  const suit = c => c & 3;
  const SPADE7 = 4 * 4 + 3;

  // piles[花色] = [最小, 最大]，還沒出 7 是 null
  function canPlay(piles, card) {
    const v = val(card), p = piles[suit(card)];
    if (!piles.some(Boolean)) return card === SPADE7;   // 第一張一定是黑桃 7
    return v === 7 || (!!p && (v === p[0] - 1 || v === p[1] + 1));
  }
  const legal = (piles, hand) => hand.filter(c => canPlay(piles, c));
  const sum = cards => cards.reduce((n, c) => n + val(c), 0);

  function start(deck) {
    const hands = [0, 1, 2, 3].map(i => deck.slice(i * 13, i * 13 + 13).sort((a, b) => suit(a) - suit(b) || val(a) - val(b)));
    return { hands, g: { piles: [null, null, null, null], cover: [[], [], [], []], last: null }, first: hands.findIndex(h => h.includes(SPADE7)) };
  }

  function move(g, hands, seat, act, card) {
    const ok = legal(g.piles, hands[seat]);
    if (act === 'play') {
      if (!ok.includes(card)) return { err: g.piles.some(Boolean) ? '這張現在還不能接' : '第一張要出黑桃 7' };
      const s = suit(card), v = val(card), p = g.piles[s];
      g.piles[s] = p ? [Math.min(p[0], v), Math.max(p[1], v)] : [7, 7];
      g.last = card;
    } else {
      if (ok.length) return { err: '有牌可以出，不能蓋牌' };
      g.cover[seat].push(card);
    }
    hands[seat] = hands[seat].filter(c => c !== card);
    return { ev: { kind: act === 'play' ? 'lay' : 'cover', left: hands[seat].length }, over: hands.every(h => !h.length) };
  }

  function finish(g) {
    const pts = g.cover.map(sum);
    return { delta: pts.map(p => -p), pts, show: g.cover.map(c => c.slice().sort((a, b) => val(b) - val(a))) };
  }

  // 別人蓋了什麼牌不能傳出去，只給張數；自己蓋的自己看得到
  const view = (g, you) => ({ piles: g.piles, last: g.last, covered: g.cover.map(c => c.length), mine: you >= 0 ? g.cover[you] : [] });

  // 同花色、比這張更外側的點數（這張不出，外側的都接不上）
  const outer = v => (v === 7 ? [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13] : Array.from({ length: v < 7 ? v - 1 : 13 - v }, (_, i) => (v < 7 ? i + 1 : v + 1 + i)));

  // 電腦：先出能幫自己後面的牌開路的；對自己沒幫助的先扣著。沒牌出時蓋損失最小的
  function advise(hand, piles) {
    const ok = legal(piles, hand);
    const mine = (c, v) => hand.some(x => suit(x) === suit(c) && val(x) === v);
    if (ok.length) {
      return ok.map(card => {
        let score = 0;
        for (const v of outer(val(card))) score += mine(card, v) ? 2 + v * 0.15 : -0.7;
        return { act: 'play', card, score };
      }).sort((a, b) => b.score - a.score);
    }
    return hand.map(card => {
      let loss = val(card);
      for (const v of outer(val(card))) if (mine(card, v)) loss += v * 0.8;
      return { act: 'pass', card, score: -loss };
    }).sort((a, b) => b.score - a.score);
  }
  const auto = (g, hands, seat) => advise(hands[seat], g.piles)[0];

  return { name: '排七', slow: 1, SPADE7, val, suit, canPlay, legal, sum, start, move, finish, view, advise, auto };
});
