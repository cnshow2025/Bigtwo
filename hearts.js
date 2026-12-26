// 傷心小棧：規則、計分、電腦玩家。伺服器和手機共用
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Hearts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const suit = c => c & 3;                  // 0 梅花 1 方塊 2 紅心 3 黑桃
  const val = c => ((c >> 2) + 1) % 13;     // 0~12：2 最小，A 最大
  const CLUB2 = 12 * 4, SPADE_Q = 9 * 4 + 3, HEART = 2;
  const points = c => (c === SPADE_Q ? 13 : suit(c) === HEART ? 1 : 0);
  const sum = cards => cards.reduce((n, c) => n + points(c), 0);
  const sort = h => h.sort((a, b) => [0, 1, 3, 2].indexOf(suit(a)) - [0, 1, 3, 2].indexOf(suit(b)) || val(a) - val(b));
  const PASS = [{ to: 1, name: '右家' }, { to: 3, name: '左家' }, { to: 2, name: '對家' }, null];   // 第四局不傳

  // trick：這一輪已經出的牌 [{ seat, card }]
  function legal(hand, trick, broken, firstTrick) {
    if (!trick.length) {
      if (firstTrick) return hand.filter(c => c === CLUB2);
      const plain = broken ? hand : hand.filter(c => suit(c) !== HEART);
      return plain.length ? plain : hand;
    }
    const follow = hand.filter(c => suit(c) === suit(trick[0].card));
    if (follow.length) return follow;
    const clean = firstTrick ? hand.filter(c => !points(c)) : hand;
    return clean.length ? clean : hand;
  }
  const best = trick => trick.filter(t => suit(t.card) === suit(trick[0].card)).reduce((a, b) => (val(b.card) > val(a.card) ? b : a));

  function start(deck, shuffle, round) {
    const hands = [0, 1, 2, 3].map(i => sort(deck.slice(i * 13, i * 13 + 13)));
    const dir = PASS[round % 4];
    return {
      hands,
      g: { trick: [], broken: false, got: [[], [], [], []], tricks: 0, lastTrick: null, passing: dir ? { to: dir.to, name: dir.name, picks: [null, null, null, null] } : null, received: null },
      first: hands.findIndex(h => h.includes(CLUB2)),
    };
  }

  // 傳牌：每個人先選好三張，四個人都選完才一起換
  function pick(g, hands, seat, cards) {
    if (!g.passing || g.passing.picks[seat]) return { err: '已經選好了' };
    if (!Array.isArray(cards) || cards.length !== 3 || new Set(cards).size !== 3 || !cards.every(c => hands[seat].includes(c))) return { err: '請選 3 張牌' };
    g.passing.picks[seat] = cards;
    if (g.passing.picks.some(p => !p)) return { done: false };
    const { picks, to } = g.passing;
    g.received = [0, 1, 2, 3].map(s => picks[(s - to + 4) % 4]);
    for (let s = 0; s < 4; s++) hands[s] = sort(hands[s].filter(c => !picks[s].includes(c)).concat(g.received[s]));
    g.passing = null;
    return { done: true, first: hands.findIndex(h => h.includes(CLUB2)) };
  }

  function move(g, hands, seat, act, card) {
    if (act !== 'play') return { err: '請出一張牌' };
    if (!legal(hands[seat], g.trick, g.broken, !g.tricks).includes(card)) {
      if (!g.trick.length) return { err: g.tricks ? '還沒有人出過紅心，不能用紅心開頭' : '第一張要出梅花 2' };
      return { err: hands[seat].some(c => suit(c) === suit(g.trick[0].card)) ? '要跟同花色' : '第一輪不能出紅心和黑桃 Q' };
    }
    hands[seat] = hands[seat].filter(c => c !== card);
    if (suit(card) === HEART) g.broken = true;
    g.trick = g.trick.concat({ seat, card });
    if (g.trick.length < 4) return { ev: { kind: 'throw' }, over: false, next: (seat + 1) % 4 };
    const winner = best(g.trick).seat, cards = g.trick.map(t => t.card);
    g.got[winner].push(...cards);
    g.lastTrick = { cards: g.trick, winner, pts: sum(cards) };
    g.trick = [];
    g.tricks++;
    return { ev: { kind: 'trick', winner, pts: g.lastTrick.pts }, over: g.tricks === 13, next: winner };
  }

  function finish(g) {
    let pts = g.got.map(sum);
    const moon = pts.indexOf(26);   // 一個人全吃：自己不扣，其他人各扣 26
    if (moon >= 0) pts = pts.map((_, i) => (i === moon ? 0 : 26));
    const show = g.got.map(cs => cs.filter(points).sort((a, b) => points(b) - points(a) || val(b) - val(a)));
    return { delta: pts.map(p => (p ? -p : 0)), pts, show, moon };
  }

  // 別人傳了什麼牌不能傳出去；自己選的和收到的自己看得到
  const view = (g, you) => ({
    trick: g.trick, broken: g.broken, tricks: g.tricks, pts: g.got.map(sum), lastTrick: g.lastTrick,
    passing: g.passing ? { to: g.passing.to, name: g.passing.name, done: g.passing.picks.map(Boolean), mine: you >= 0 ? g.passing.picks[you] : null } : null,
    received: g.received && you >= 0 ? g.received[you] : null,
  });

  // ===== 電腦玩家：只用自己的牌和已經出過的牌判斷 =====
  function advisePick(hand) {
    const spades = hand.filter(c => suit(c) === 3).length;
    const danger = c => {
      const s = suit(c), v = val(c), n = hand.filter(x => suit(x) === s).length;
      if (c === SPADE_Q) return spades >= 5 ? 5 : 40;
      if (s === 3) return v > 10 && spades < 5 ? 30 : 0;      // 黑桃 K、A 容易吃到 Q
      if (s === HEART) return v * 1.3 + 2;
      return v + (n <= 2 ? 5 : 0);                            // 快斷門的花色先送走，之後可以墊牌
    };
    return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3);
  }
  function advise(hand, trick, broken, firstTrick, gone) {
    const ok = legal(hand, trick, broken, firstTrick), queenOut = gone.includes(SPADE_Q) || trick.some(t => t.card === SPADE_Q);
    const n = c => hand.filter(x => suit(x) === suit(c)).length;
    const score = c => {
      const s = suit(c), v = val(c);
      if (!trick.length) {   // 先出：出小的；黑桃 Q 還在外面時不出黑桃 K、A
        let x = -v - (s === HEART ? 2 : 0) - gone.filter(q => suit(q) === s).length * 0.6;
        if (s === 3 && !queenOut) x -= v > 9 ? 20 : hand.includes(SPADE_Q) ? 6 : -3;
        return x;
      }
      if (s !== suit(trick[0].card)) {   // 墊牌：先丟最危險的
        if (c === SPADE_Q) return 100;
        return (s === 3 && !queenOut && v > 10 ? 50 : 0) + (s === HEART ? 20 : 0) + v + (n(c) === 1 ? 3 : 0);
      }
      const top = best(trick), pts = sum(trick.map(t => t.card)), last = trick.length === 3;
      if (v < val(top.card)) return 50 + v + (c === SPADE_Q ? 60 : 0);   // 能躲就出躲得掉的最大一張
      if (c === SPADE_Q) return -100;
      if (last) return (pts ? 0 : 30) + v;                               // 一定會吃，順便把大牌清掉
      if (firstTrick) return 20 + v;                                     // 第一輪沒有分數
      return 20 - v - (s === 3 && !queenOut && v > 10 ? 15 : 0);
    };
    return ok.map(card => ({ act: 'play', card, score: score(card) })).sort((a, b) => b.score - a.score);
  }
  const auto = (g, hands, seat) => advise(hands[seat], g.trick, g.broken, !g.tricks, g.got.flat())[0];

  // 一輪剛結束時多等一下，讓大家看清楚是誰吃的
  return { name: '傷心小棧', slow: g => (g.trick.length || !g.tricks ? 0.75 : 1.9), CLUB2, SPADE_Q, suit, val, points, sum, legal, start, pick, move, finish, view, advisePick, advise, auto };
});
