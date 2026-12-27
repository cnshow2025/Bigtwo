// 二十一點：規則、計分、莊家、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TwentyOne = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BETS = [5, 10, 20, 50];
  const STAKE = 100;   // 一開始的分數，也是每次補分的數量
  const val = c => { const r = c >> 2; return r === 11 ? 11 : r === 12 ? 2 : Math.min(10, r + 3); };   // A 先當 11

  // 點數；soft：有一張 A 當 11 點
  function count(cards) {
    let n = 0, aces = 0;
    for (const c of cards) { n += val(c); if (val(c) === 11) aces++; }
    while (n > 21 && aces) { n -= 10; aces--; }
    return { n, soft: aces > 0 };
  }
  const total = cards => count(cards).n;
  const natural = cards => cards.length === 2 && total(cards) === 21;

  // opt.banker：'turn' 四個人輪流當莊，其他是電腦當莊；opt.chips：每個座位現在有幾分
  function start(deck, shuffle, round, opt = {}) {
    const seat = opt.banker === 'turn' ? round % 4 : -1;
    const g = {
      deck: deck.slice(), chips: opt.chips || [STAKE, STAKE, STAKE, STAKE], refilled: opt.refilled || [],
      dealer: { seat, cards: [], open: false }, first: seat < 0 ? round % 4 : (seat + 1) % 4,
      hands: [[], [], [], []], bets: [0, 0, 0, 0], done: [false, false, false, false], last: null,
      // 下注：大家同時選。莊家不用下注
      passing: { picks: [0, 1, 2, 3].map(i => (i === seat ? -1 : 0)) },
    };
    return { hands: g.hands.slice(), g, first: null };
  }

  function pick(g, hands, seat, bet) {
    const p = g.passing;
    if (p.picks[seat]) return { err: seat === g.dealer.seat ? '你是莊家，不用下注' : '已經下注了' };
    if (!BETS.includes(bet)) return { err: '請選要押多少' };
    if (bet > g.chips[seat]) return { err: `你只剩 ${g.chips[seat]} 分` };
    p.picks[seat] = g.bets[seat] = bet;
    if (p.picks.some(x => !x)) return { done: false };
    // 都下好了：每人兩張，莊家一張打開、一張蓋住
    g.passing = null;
    const order = [0, 1, 2, 3].map(i => (g.first + i) % 4).filter(i => i !== g.dealer.seat);
    for (let k = 0; k < 2; k++) {
      for (const i of order) g.hands[i].push(g.deck.pop());
      g.dealer.cards.push(g.deck.pop());
    }
    g.done = [0, 1, 2, 3].map(i => i === g.dealer.seat || natural(g.hands[i]));
    g.hands.forEach((h, i) => { hands[i] = h.slice(); });
    if (natural(g.dealer.cards) || g.done.every(Boolean)) { reveal(g); return { done: true, over: true }; }
    return { done: true, first: nextFrom(g, g.first) };
  }
  function nextFrom(g, from) {
    for (let k = 0; k < 4; k++) if (!g.done[(from + k) % 4]) return (from + k) % 4;
    return -1;
  }

  const canDouble = (g, seat) => g.hands[seat].length === 2 && g.chips[seat] >= g.bets[seat] * 2;

  // opt.do：hit 要牌、stand 停牌、double 加倍
  function move(g, hands, seat, act, card, opt = {}) {
    const what = opt.do, h = g.hands[seat];
    if (!['hit', 'stand', 'double'].includes(what)) return { err: '請選要牌或停牌' };
    if (what === 'double') {
      if (h.length !== 2) return { err: '拿過牌就不能加倍' };
      if (!canDouble(g, seat)) return { err: '分數不夠加倍' };
      g.bets[seat] *= 2;
    }
    if (what !== 'stand') h.push(g.deck.pop());
    const n = total(h);
    if (what !== 'hit' || n >= 21) g.done[seat] = true;   // 到 21 點或爆牌就自動停
    hands[seat] = h.slice();
    g.last = { seat, what };
    const ev = { kind: 'draw', what, total: n, bust: n > 21 }, next = nextFrom(g, g.first);
    if (next >= 0) return { ev, over: false, next };
    reveal(g);
    return { ev, over: true };
  }

  // 莊家翻牌：16 點以下一定要拿，17 點以上一定要停。沒有人要比時就不用拿
  function reveal(g) {
    const d = g.dealer;
    d.open = true;
    if (!g.hands.some((h, i) => i !== d.seat && total(h) <= 21 && !natural(h))) return;
    while (total(d.cards) < 17) d.cards.push(g.deck.pop());
  }

  // 每家的結果：blackjack、win、push、lose、bust，莊家是 banker
  function outcome(g, i) {
    const h = g.hands[i], d = g.dealer.cards, n = total(h), m = total(d);
    if (i === g.dealer.seat) return 'banker';
    if (n > 21) return 'bust';
    if (natural(h)) return natural(d) ? 'push' : 'blackjack';
    if (natural(d)) return 'lose';
    return m > 21 || n > m ? 'win' : n === m ? 'push' : 'lose';
  }
  function finish(g) {
    const note = [0, 1, 2, 3].map(i => outcome(g, i));
    const delta = note.map((x, i) => (x === 'blackjack' ? Math.ceil(g.bets[i] * 1.5) : x === 'win' ? g.bets[i] : x === 'lose' || x === 'bust' ? -g.bets[i] : 0));
    if (g.dealer.seat >= 0) delta[g.dealer.seat] = 0 - delta.reduce((a, b) => a + b, 0);
    return { delta, pts: g.hands.map(total), show: g.hands.map((h, i) => (i === g.dealer.seat ? g.dealer.cards : h)), note };
  }

  // 莊家蓋著的牌和牌堆不傳出去
  const view = g => ({
    dealer: { seat: g.dealer.seat, open: g.dealer.open, cards: g.dealer.open ? g.dealer.cards : g.dealer.cards.slice(0, 1) },
    hands: g.hands, bets: g.bets, chips: g.chips, done: g.done, last: g.last, refilled: g.refilled,
    passing: g.passing ? { done: g.passing.picks.map(Boolean) } : null,
  });

  // 常用的基本打法：看自己的點數和莊家打開的那張
  function advise(cards, up, dbl) {
    const { n, soft } = count(cards), d = val(up);
    const two = soft ? (n === 17 || n === 18 ? d >= 3 && d <= 6 : n >= 13 && n <= 16 && d >= 5 && d <= 6)
      : n === 11 ? d <= 10 : n === 10 ? d <= 9 : n === 9 && d >= 3 && d <= 6;
    if (dbl && two) return 'double';
    if (soft) return n >= 19 || (n === 18 && d <= 8) ? 'stand' : 'hit';
    if (n >= 17) return 'stand';
    if (n >= 13) return d <= 6 ? 'stand' : 'hit';
    return n === 12 && d >= 4 && d <= 6 ? 'stand' : 'hit';
  }
  const auto = (g, hands, seat) => ({ act: 'play', card: -1, do: advise(g.hands[seat], g.dealer.cards[0], canDouble(g, seat)) });
  // 電腦隨意押；真人逾時或斷線時押最少的
  function advisePick(hand, g, seat, human) {
    if (human) return BETS[0];
    const can = [5, 10, 10, 20].filter(b => b <= g.chips[seat]);
    return can[Math.floor(Math.random() * can.length)] || BETS[0];
  }

  return { name: '二十一點', slow: 1, noCard: true, STAKE, BETS, val, count, total, natural, start, pick, move, finish, view, canDouble, advise, auto, advisePick };
});
