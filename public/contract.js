// 海盜合約：先宣告要贏幾輪，再跟花色比大小，剛好達到才得高分。規則、計分、電腦玩家，伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Contract = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const suit = c => c & 3, SPADE = 3;
  const val = c => ((c >> 2) + 1) % 13;     // 0~12：2 最小，A 最大
  const sort = h => h.sort((a, b) => [0, 1, 3, 2].indexOf(suit(a)) - [0, 1, 3, 2].indexOf(suit(b)) || val(a) - val(b));

  // 要跟同花色；沒有那個花色時什麼都可以出
  function legal(hand, trick) {
    if (!trick.length) return hand;
    const s = suit(trick[0].card), follow = hand.filter(c => suit(c) === s);
    return follow.length ? follow : hand;
  }
  // b 有沒有贏過 a（a 是目前最大的）：同花色比大小，黑桃贏其他花色
  const beats = (b, a) => (suit(b) === suit(a) ? val(b) > val(a) : suit(b) === SPADE);
  const best = trick => trick.reduce((a, b) => (beats(b.card, a.card) ? b : a));
  // 剛好：10 分加上宣告的 2 倍；差一輪扣 3 分
  const score = (bid, won) => (bid === won ? 10 + bid * 2 : -3 * Math.abs(bid - won));

  function start(deck, shuffled, round) {
    return {
      hands: [0, 1, 2, 3].map(i => sort(deck.slice(i * 13, i * 13 + 13))),
      g: { bids: null, won: [0, 0, 0, 0], trick: [], tricks: 0, lastTrick: null, gone: [], voids: [[], [], [], []], lead: round % 4, passing: { picks: [null, null, null, null] } },
      first: null,
    };
  }
  // 宣告：大家同時選，都選好才公開
  function pick(g, hands, seat, bid) {
    if (!g.passing || g.passing.picks[seat]) return { err: '已經宣告了' };
    if (!Number.isInteger(bid) || bid < 0 || bid > 13) return { err: '請選 0 到 13' };
    g.passing.picks[seat] = [bid];   // 包一層，宣告 0 才不會被當成還沒選
    if (g.passing.picks.some(x => !x)) return { done: false };
    g.bids = g.passing.picks.map(x => x[0]);
    g.passing = null;
    return { done: true, first: g.lead };
  }
  function move(g, hands, seat, act, card) {
    if (act !== 'play') return { err: '請出一張牌' };
    if (!legal(hands[seat], g.trick).includes(card)) return { err: '要跟同花色' };
    if (g.trick.length && suit(card) !== suit(g.trick[0].card) && !g.voids[seat].includes(suit(g.trick[0].card))) g.voids[seat].push(suit(g.trick[0].card));
    hands[seat] = hands[seat].filter(c => c !== card);
    g.trick = g.trick.concat({ seat, card });
    if (g.trick.length < 4) return { ev: { kind: 'throw' }, over: false, next: (seat + 1) % 4 };
    const winner = best(g.trick).seat;
    g.won[winner]++;
    g.gone.push(...g.trick.map(t => t.card));
    g.lastTrick = { cards: g.trick, winner };
    g.trick = [];
    g.tricks++;
    return { ev: { kind: 'trick', winner }, over: g.tricks === 13, next: winner };
  }
  const finish = g => ({ delta: g.bids.map((b, i) => score(b, g.won[i])), pts: g.won.slice(), show: [[], [], [], []], note: g.bids.slice() });
  const view = (g, you) => ({
    bids: g.bids, won: g.won, trick: g.trick, tricks: g.tricks, lastTrick: g.lastTrick, gone: g.gone, voids: g.voids,
    passing: g.passing ? { done: g.passing.picks.map(Boolean) } : null, mine: g.passing && you >= 0 && g.passing.picks[you] ? g.passing.picks[you][0] : null,
  });

  // ===== 電腦：只用自己的牌、出過的牌、誰沒有哪個花色 =====
  // 粗估這手牌能贏幾輪
  function estimate(hand) {
    const by = [[], [], [], []];
    for (const c of hand) by[suit(c)].push(val(c));
    let n = 0;
    const sp = by[3].length;
    for (const v of by[3]) n += v === 12 ? 1 : v === 11 ? (sp > 1 ? 0.9 : 0.5) : v === 10 ? (sp > 2 ? 0.7 : 0.3) : v === 9 ? (sp > 3 ? 0.45 : 0.15) : 0;
    n += Math.max(0, sp - 3) * 0.75;
    for (let s = 0; s < 3; s++) {
      const k = by[s].length;
      for (const v of by[s]) n += v === 12 ? (k > 6 ? 0.6 : 0.85) : v === 11 ? (k > 1 && k < 6 ? 0.6 : 0.25) : v === 10 ? (k > 2 && k < 6 ? 0.25 : 0.05) : 0;
      if (sp && sp <= 3) n += k === 0 ? 0.7 : k === 1 ? 0.35 : 0;
    }
    return n;
  }
  // 直覺打法：還差幾輪就想辦法贏，夠了就想辦法輸。left[花色] 是外面還有的最大一張（-1 沒有了）
  function quick(hand, trick, need, top) {
    if (!trick.length) {
      let low = -1, boss = -1;
      for (const c of hand) {
        const s = suit(c), v = val(c);
        if (v > top[s] && (boss < 0 || (s === SPADE) < (suit(boss) === SPADE))) boss = c;
        if (low < 0 || v + (s === SPADE ? 6 : 0) < val(low) + (suit(low) === SPADE ? 6 : 0)) low = c;
      }
      return need > 0 && boss >= 0 ? boss : low;
    }
    const s0 = suit(trick[0].card), now = best(trick).card, last = trick.length === 3;
    let has = false;
    for (const c of hand) if (suit(c) === s0) { has = true; break; }
    let wLow = -1, wHigh = -1, lLow = -1, lHigh = -1;
    for (const c of hand) {
      if (has && suit(c) !== s0) continue;
      if (beats(c, now)) { if (wLow < 0 || val(c) < val(wLow)) wLow = c; if (wHigh < 0 || val(c) > val(wHigh)) wHigh = c; } else {
        if (lLow < 0 || val(c) < val(lLow)) lLow = c;
        if (lHigh < 0 || val(c) > val(lHigh)) lHigh = c;
      }
    }
    if (need > 0) return wLow < 0 ? lLow : last || suit(wLow) !== s0 ? wLow : val(wHigh) >= top[s0] ? wHigh : lLow >= 0 && val(wHigh) < 8 ? lLow : wHigh;
    return lHigh >= 0 ? lHigh : last ? wHigh : wLow;
  }

  // 把沒看過的牌分給別人，已經知道誰沒有哪個花色
  function dealer(v, random) {
    const seen = new Uint8Array(52);
    for (const c of v.hand) seen[c] = 1;
    for (const c of v.gone) seen[c] = 1;
    for (const t of v.trick) seen[t.card] = 1;
    const pool = [];
    for (let c = 0; c < 52; c++) if (!seen[c]) pool.push(c);
    const size = [0, 1, 2, 3].map(i => 13 - v.tricks - (v.trick.some(t => t.seat === i) ? 1 : 0));
    return () => {
      for (let tryNo = 0; ; tryNo++) {
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
        const hands = [[], [], [], []];
        hands[v.seat] = v.hand;
        let ok = true;
        // 能拿的人越少的花色越先發
        const many = [0, 1, 2, 3].map(s => [0, 1, 2, 3].filter(i => i !== v.seat && !v.voids[i].includes(s)).length);
        const order = tryNo > 5 ? pool : pool.slice().sort((a, b) => many[suit(a)] - many[suit(b)]);
        for (const c of order) {
          let who = -1, room = 0;
          for (let i = 0; i < 4; i++) {
            if (i === v.seat || hands[i].length >= size[i] || (tryNo <= 5 && v.voids[i].includes(suit(c)))) continue;
            const r = (size[i] - hands[i].length) * (0.3 + random());
            if (r > room) { room = r; who = i; }
          }
          if (who < 0) { ok = hands.every((h, i) => i === v.seat || h.length >= size[i]); break; }
          hands[who].push(c);
        }
        if (ok) return hands;
      }
    };
  }
  // 從現在打到底（或只打完這一輪），回傳各家贏幾輪
  function playout(hands, bids, won, trick, turn, out, oneTrick) {
    const h = hands.map(x => x.slice()), w = won.slice(), t = trick.slice();
    let left = h[0].length + h[1].length + h[2].length + h[3].length;
    const alive = new Uint8Array(52);
    for (const x of h) for (const c of x) alive[c] = 1;
    while (left > 0) {
      const mine = h[turn], top = [-1, -1, -1, -1];
      for (let s = 0; s < 4; s++) for (let v = 12; v >= 0; v--) { const c = ((v + 12) % 13) * 4 + s; if (alive[c] && !mine.includes(c)) { top[s] = v; break; } }
      const c = mine.length === 1 ? mine[0] : quick(mine, t, bids[turn] - w[turn], top);
      mine.splice(mine.indexOf(c), 1); alive[c] = 0; left--;
      t.push({ seat: turn, card: c });
      if (t.length === 4) { turn = best(t).seat; w[turn]++; t.length = 0; if (oneTrick) break; } else turn = (turn + 1) & 3;
    }
    for (let i = 0; i < 4; i++) out[i] = w[i];
  }

  // 會規劃的電腦：每一種出法都用很多種可能的發牌試打到最後，選平均最好的
  // v：{ hand, seat, bids, won, trick, tricks, gone, voids }，全部是看得到的資訊
  function think(v, samples = 60, random = Math.random) {
    const ok = legal(v.hand, v.trick), out = [0, 0, 0, 0];
    if (ok.length === 1) return { step: () => true, best: () => ok[0] };
    const deal = dealer(v, random);
    let arms = ok.map(c => ({ c, s: 0, rest: v.hand.filter(x => x !== c) })), n = 0;
    const next = (v.seat + 1) & 3;
    return {
      step(ms) {
        const end = ms === undefined ? Infinity : Date.now() + ms;
        while (n < samples) {
          const hands = deal();
          for (const a of arms) {
            hands[v.seat] = a.rest;
            const t = v.trick.concat({ seat: v.seat, card: a.c });
            let w = v.won, turn = next, tr = t;
            if (t.length === 4) { const q = best(t).seat; w = w.slice(); w[q]++; turn = q; tr = []; }
            playout(hands, v.bids, w, tr, turn, out);
            for (let i = 0; i < 4; i++) a.s += score(v.bids[i], out[i]) * (i === v.seat ? 1 : -0.15);
          }
          n++;
          if (n === Math.round(samples * 0.35) && arms.length > 4) arms = arms.sort((a, b) => b.s - a.s).slice(0, Math.ceil(arms.length / 2));
          if (Date.now() >= end) break;
        }
        return n >= samples;
      },
      best: () => arms.reduce((x, y) => (y.s > x.s ? y : x)).c,
    };
  }
  // 宣告：在粗估的附近，試打看看哪個數字平均得分最高
  function adviseBid(hand, seat, samples = 40, random = Math.random) {
    const e = estimate(hand), lo = Math.max(0, Math.floor(e) - 1), tries = [lo, lo + 1, lo + 2, lo + 3].filter(x => x <= 13).map(b => ({ b, s: 0 })), out = [0, 0, 0, 0];
    const deal = dealer({ hand, seat, gone: [], trick: [], tricks: 0, voids: [[], [], [], []] }, random);
    for (let k = 0; k < samples; k++) {
      const hands = deal(), bids = hands.map(h => Math.round(estimate(h))), lead = k & 3;
      for (const t of tries) { bids[seat] = t.b; playout(hands, bids, [0, 0, 0, 0], [], lead, out); t.s += score(t.b, out[seat]); }
    }
    return tries.reduce((x, y) => (y.s > x.s ? y : x)).b;
  }

  const advisePick = (hand, g, seat) => adviseBid(hand, seat);
  // 分小段想，畫面才不會卡
  const mind = (g, hands, seat) => { const m = think({ ...view(g, seat), hand: hands[seat], seat }, 80); return { step: m.step, best: () => ({ act: 'play', card: m.best() }) }; };
  const auto = (g, hands, seat) => { const m = think({ ...view(g, seat), hand: hands[seat], seat }); m.step(); return { act: 'play', card: m.best() }; };

  return { name: '海盜合約', slow: g => (g.trick.length || !g.tricks ? 0.75 : 1.6), suit, val, legal, beats, best, score, start, pick, move, finish, view, estimate, quick, dealer, playout, think, adviseBid, advisePick, mind, auto };
});
