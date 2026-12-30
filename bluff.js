// 吹牛：規則、計分、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色；說的點數是 0~12（0 是 3，11 是 A，12 是 2）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bluff = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const rank = c => c >> 2;
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };
  const MAX = 4;   // 一次最多出幾張

  function start(deck) {
    return {
      hands: [0, 1, 2, 3].map(i => deck.slice(i * 13, i * 13 + 13).sort((a, b) => val(a) - val(b) || a - b)),
      // rank：這一輪說的點數；pile：蓋著的牌，每一筆記得是誰出的；hold：剛出完牌，等大家決定要不要抓
      g: { rank: null, pile: [], hold: null, last: -1, passes: 0, reveal: null, gone: 0, hands: null },
      first: null,
    };
  }
  const piled = g => g.pile.reduce((n, p) => n + p.cards.length, 0);
  const next = i => (i + 1) % 4;

  // opt.cards 出哪幾張；opt.rank 說是什麼（這一輪第一個出的人才要說）
  function move(g, hands, seat, act, card, opt = {}) {
    if (act === 'pass') {
      if (g.rank === null) return { err: '你先出，不能 Pass' };
      g.passes++;
      const to = next(seat);
      if (to !== g.last) return { ev: { kind: 'pass' }, over: false, next: to };
      // 其他三家都 Pass：這疊牌拿掉，由最後出牌的人重新開始
      const n = piled(g);
      g.gone += n; g.pile = []; g.rank = null; g.passes = 0;
      return { ev: { kind: 'pass', clear: n }, over: false, next: to };
    }
    const cards = opt.cards;
    if (!Array.isArray(cards) || cards.length < 1 || cards.length > MAX || new Set(cards).size !== cards.length || !cards.every(c => hands[seat].includes(c))) return { err: `請選 1 到 ${MAX} 張牌` };
    if (g.rank === null) {
      if (!Number.isInteger(opt.rank) || opt.rank < 0 || opt.rank > 12) return { err: '請選要說的點數' };
      g.rank = opt.rank;
    }
    hands[seat] = hands[seat].filter(c => !cards.includes(c));
    g.pile.push({ seat, cards: cards.slice() });
    g.last = seat; g.passes = 0; g.reveal = null;
    g.hold = { seat, let: [0, 1, 2, 3].map(i => i === seat) };
    return { ev: { kind: 'claim', n: cards.length, rank: g.rank }, over: false, hold: true };
  }

  // 剛出完牌的時候，其他人可以抓（catch）或放過（let）。回傳 null 表示還在等別人
  function react(g, hands, seat, what) {
    const h = g.hold;
    if (!h || seat === h.seat || h.let[seat]) return { err: '現在不能抓' };
    if (what !== 'catch') { h.let[seat] = true; return h.let.every(Boolean) ? settle(g, hands) : null; }
    const claim = g.pile[g.pile.length - 1], lied = claim.cards.some(c => rank(c) !== g.rank), loser = lied ? h.seat : seat, n = piled(g);
    hands[loser] = hands[loser].concat(...g.pile.map(p => p.cards)).sort((a, b) => val(a) - val(b) || a - b);
    g.reveal = { catcher: seat, seat: h.seat, cards: claim.cards, rank: g.rank, lied, loser, n };
    g.pile = []; g.rank = null; g.hold = null; g.passes = 0;
    // 抓對了由抓的人先出，抓錯了由被冤枉的人先出
    return { ev: { kind: 'caught', lied, loser, n }, over: !lied && !hands[h.seat].length, next: lied ? seat : h.seat };
  }
  // 沒有人抓：出完的人贏，不然換下一家
  function settle(g, hands) {
    const seat = g.hold.seat;
    g.hold = null;
    return { ev: { kind: 'safe' }, over: !hands[seat].length, next: next(seat) };
  }

  // 照剩下的張數排名：每贏一家少的人得 3、2、1、0 分，同張數同名次
  function finish(g, hands) {
    const left = hands.map(h => h.length);
    return { delta: left.map(n => 3 - left.filter(x => x < n).length), pts: left, show: hands.map(h => h.slice()) };
  }
  // 蓋著的牌只說有幾張，被抓才打開
  const view = g => ({
    rank: g.rank, pile: piled(g), gone: g.gone, last: g.last, reveal: g.reveal,
    claim: g.pile.length ? { seat: g.last, n: g.pile[g.pile.length - 1].cards.length } : null,
    hold: g.hold ? { seat: g.hold.seat, done: g.hold.let } : null,
  });

  // ===== 電腦 =====
  const count = (hand, r) => hand.filter(c => rank(c) === r).length;
  const some = p => Math.random() < p;
  // 最不想留的牌：同點數張數最少的
  const junk = (hand, r) => hand.filter(c => rank(c) !== r).sort((a, b) => count(hand, rank(a)) - count(hand, rank(b)) || Math.random() - 0.5);
  function auto(g, hands, seat, timeout) {
    const hand = hands[seat];
    if (g.rank === null) {
      const groups = [...new Set(hand.map(rank))].map(r => ({ r, n: count(hand, r) })).sort((a, b) => b.n - a.n || Math.random() - 0.5);
      const { r, n } = groups[0], cards = hand.filter(c => rank(c) === r);
      if (!timeout && n < 3 && hand.length > n && some(0.3)) cards.push(junk(hand, r)[0]);   // 偶爾夾一張別的
      return { act: 'play', card: -1, cards, rank: r };
    }
    const mine = hand.filter(c => rank(c) === g.rank);
    if (mine.length) {
      if (!timeout && mine.length < 3 && hand.length > mine.length && some(0.2)) mine.push(junk(hand, g.rank)[0]);
      return { act: 'play', card: -1, cards: mine };
    }
    if (timeout || !some(hand.length <= 3 ? 0.6 : piled(g) > 8 ? 0.12 : 0.28)) return { act: 'pass', card: -1 };
    return { act: 'play', card: -1, cards: junk(hand, g.rank).slice(0, some(0.3) ? 2 : 1) };
  }
  // 要不要抓：只看自己的牌、自己出過的牌和大家說過的張數
  function doubt(g, hands, seat) {
    const h = g.hold, claim = g.pile[g.pile.length - 1];
    const own = count(hands[seat], g.rank) + g.pile.filter(p => p.seat === seat).reduce((n, p) => n + count(p.cards, g.rank), 0);
    const said = g.pile.filter(p => p.seat !== seat).reduce((n, p) => n + p.cards.length, 0), left = hands[h.seat].length;
    if (own + claim.cards.length > 4) return true;           // 一定說謊
    if (!left) return some(0.75);                            // 不抓他就贏了
    let p = own + said > 4 ? 0.08 + 0.08 * (own + said - 4) : 0.01 + 0.03 * own + 0.04 * (claim.cards.length - 1);
    if (left <= 2) p *= 1.6;
    if (hands[seat].length <= 3) p *= 0.6;                   // 自己快贏了，不冒險
    return some(p);
  }

  return { name: '吹牛', noCard: true, slow: g => (g.reveal ? 3 : 1.2), MAX, rank, val, start, move, react, settle, finish, view, auto, doubt };
});
