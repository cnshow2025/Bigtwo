// 大老二規則：伺服器和手機共用同一份，避免兩邊判斷不一致
// 牌的編號 0~51 = 點數 * 4 + 花色；編號越大牌越大
//   點數 0~12 = 3 4 5 6 7 8 9 10 J Q K A 2；花色 0~3 = 梅花 方塊 紅心 黑桃
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
  const SUITS = ['♣', '♦', '♥', '♠'];
  const TYPE_NAME = { single: '單張', pair: '對子', straight: '順子', full: '葫蘆', four: '鐵支', sf: '同花順' };
  const CLUB3 = 0, SPADE2 = 51;
  const rank = c => c >> 2;
  const suit = c => c & 3;

  // 順子的點數組合，由小到大：A2345 最小、34567 … 10JQKA、23456 最大
  // top 是用來比花色的那張（A2345 看 5，23456 看 2，其他看最大的一張）
  const STRAIGHTS = [{ ranks: [11, 12, 0, 1, 2], top: 2 }];
  for (let i = 0; i <= 7; i++) STRAIGHTS.push({ ranks: [i, i + 1, i + 2, i + 3, i + 4], top: i + 4 });
  STRAIGHTS.push({ ranks: [12, 0, 1, 2, 3], top: 12 });
  const STRAIGHT_BY_KEY = new Map(STRAIGHTS.map((s, i) => [s.ranks.slice().sort((a, b) => a - b).join(), i]));

  // 判斷牌型；不是合法牌型回傳 null。cards 會排成適合顯示的順序
  function classify(input) {
    const cards = input.slice().sort((a, b) => a - b);
    const n = cards.length;
    if (n === 1) return { type: 'single', key: cards[0], cards };
    if (n === 2) return rank(cards[0]) === rank(cards[1]) ? { type: 'pair', key: cards[1], cards } : null;
    if (n !== 5) return null;

    const s = STRAIGHT_BY_KEY.get(cards.map(rank).join());
    if (s !== undefined) {
      const st = STRAIGHTS[s];
      const top = cards.find(c => rank(c) === st.top);
      const flush = cards.every(c => suit(c) === suit(cards[0]));
      return { type: flush ? 'sf' : 'straight', key: s * 4 + suit(top), cards: st.ranks.map(r => cards.find(c => rank(c) === r)) };
    }
    const groups = new Map();
    for (const c of cards) groups.set(rank(c), (groups.get(rank(c)) || []).concat(c));
    const g = [...groups.values()].sort((a, b) => b.length - a.length);
    if (g[0].length === 4) return { type: 'four', key: rank(g[0][0]), cards: g.flat() };
    if (g[0].length === 3 && g.length === 2) return { type: 'full', key: rank(g[0][0]), cards: g.flat() };
    return null;
  }

  const BOMB = { four: 1, sf: 2 };
  // a 能不能壓過 b
  function beats(a, b) {
    const ba = BOMB[a.type] || 0, bb = BOMB[b.type] || 0;
    if (ba !== bb) return ba > bb;
    return a.type === b.type && a.key > b.key;
  }

  // 列出手牌所有合法出法。table：桌上要壓的牌（null = 自己先出）；must：一定要包含的牌
  function legalPlays(hand, table, must) {
    const out = [];
    const add = cards => {
      if (must !== undefined && must !== null && !cards.includes(must)) return;
      const p = classify(cards);
      if (p && (!table || beats(p, table))) out.push(p);
    };
    const h = hand.slice().sort((a, b) => a - b), n = h.length;
    for (let i = 0; i < n; i++) {
      add([h[i]]);
      for (let j = i + 1; j < n; j++) {
        if (rank(h[i]) === rank(h[j])) add([h[i], h[j]]);
        for (let k = j + 1; k < n; k++) for (let l = k + 1; l < n; l++) for (let m = l + 1; m < n; m++) add([h[i], h[j], h[k], h[l], h[m]]);
      }
    }
    return out;
  }

  // ===== 電腦玩家與「提示」 =====
  // 估計一手牌還要多「費力」才出得完：越低越好。只看點數，拆成五張組合、對子、單張
  function makeCost() {
    const memo = new Map();
    return function cost(cnt) {
      const id = cnt.join('');
      const hit = memo.get(id);
      if (hit !== undefined) return hit;
      let loose = 0, total = 0;
      for (let r = 0; r < 13; r++) {
        total += cnt[r];
        const pair = 1.05 - r * 0.045, single = 1.1 - r * 0.055;
        loose += [0, single, pair, pair + single, 0.3 + single * 0.5][cnt[r]];
      }
      let best = loose;
      if (total >= 5) {
        const take = (list, price) => {
          const c = cnt.slice();
          for (const [r, k] of list) c[r] -= k;
          best = Math.min(best, price + cost(c));
        };
        STRAIGHTS.forEach((s, i) => { if (s.ranks.every(r => cnt[r])) take(s.ranks.map(r => [r, 1]), 0.95 - i * 0.03); });
        for (let a = 0; a < 13; a++) {
          if (cnt[a] >= 3) for (let b = 0; b < 13; b++) if (b !== a && cnt[b] >= 2) take([[a, 3], [b, 2]], 0.85 - a * 0.04);
          if (cnt[a] === 4) for (let b = 0; b < 13; b++) if (b !== a && cnt[b]) take([[a, 4], [b, 1]], 0.15);
        }
      }
      memo.set(id, best);
      return best;
    };
  }

  // 把合法出法由好到壞排序。others：其他三家剩下的張數（只用公開資訊，不會偷看牌）
  // 回傳 { plays, pass }；pass = true 表示建議先 Pass
  function advise(hand, table, must, others) {
    const legal = legalPlays(hand, table, must);
    if (!legal.length) return { plays: [], pass: true };
    const cost = makeCost();
    const counts = cards => { const c = new Array(13).fill(0); for (const x of cards) c[rank(x)]++; return c; };
    const least = Math.min(...others.filter(n => n > 0));   // 0 張是已經出完的人
    const now = cost(counts(hand));
    const maxCard = Math.max(...hand);
    for (const p of legal) {
      const rest = hand.filter(c => !p.cards.includes(c));
      if (!rest.length) { p.score = -100; continue; }
      p.score = cost(counts(rest)) + p.key * 0.001;
      if (!table) p.score -= p.cards.length * 0.08;
      if (BOMB[p.type]) p.score += least > 5 ? 0.6 : 0;
      // 有人只剩一張：盡量不出單張，要出就出最大的
      if (least === 1 && p.type === 'single') p.score += (maxCard - p.key) * 0.08 + (table ? 0 : 1.5);
      if (least === 2 && p.type === 'pair' && !table) p.score += 0.5;
    }
    legal.sort((a, b) => a.score - b.score);
    const slack = least <= 2 ? 3 : least <= 5 ? 0.6 : 0.12;
    return { plays: legal, pass: !!table && legal[0].score > now + slack };
  }

  // 從座位來看該怎麼出。counts：四家剩幾張；team：兩人一隊，對面是隊友
  function adviseSeat(hand, table, must, counts, seat, team) {
    if (!team) return advise(hand, table, must, counts.filter((_, i) => i !== seat));
    const mate = (seat + 2) % 4, foes = [counts[(seat + 1) % 4], counts[(seat + 3) % 4]];
    const a = advise(hand, table, must, foes), top = a.plays[0];
    if (!top || top.cards.length === hand.length) return a;   // 沒得出，或一手就能出完
    if (!table) {
      // 隊友剩一張、對手還沒快出完：出小單張送他
      if (counts[mate] === 1 && Math.min(...foes.filter(n => n)) > 1) {
        const low = a.plays.filter(p => p.type === 'single').sort((x, y) => x.key - y.key)[0];
        if (low) a.plays = [low, ...a.plays.filter(p => p !== low)];
      }
      return a;
    }
    if (table.seat !== mate) return a;
    // 桌上是隊友的牌：通常讓他。下一家可能就要出完時幫忙擋；很小的單張、對子可以順便出
    const n = table.cards.length, next = counts[(seat + 1) % 4];
    const guard = next === n && n <= 2 && rank(table.key) < 10;
    const cheap = n <= 2 && rank(table.key) < 6 && rank(top.key) < 10 && counts[mate] > 3;
    if (!guard && !(cheap && !a.pass)) a.pass = true;
    else if (guard) a.pass = false;
    return a;
  }

  // 最佳排法：把手牌拆成最省手數的組合，同樣手數時把大牌留在外面單獨用
  // 回傳一組一組的牌：五張的在前，再來對子、單張，各自由小到大
  function arrange(hand) {
    const price = p => ({ sf: 0.1, four: 0.15, full: 0.85 - p.key * 0.04, straight: 0.95 - p.key * 0.0075 }[p.type]);
    const fives = legalPlays(hand, null, null).filter(p => p.cards.length === 5);
    const bits = cards => { let lo = 0, hi = 0; for (const c of cards) if (c < 26) lo |= 1 << c; else hi |= 1 << (c - 26); return [lo, hi]; };
    for (const p of fives) { p.price = price(p); p.bits = bits(p.cards); }
    // 剩下的牌拆成對子和單張；三張同點數時，最小的兩張成對，大的留單張
    const loose = rest => {
      const groups = [];
      let cost = 0;
      for (let r = 0; r < 13; r++) {
        const same = rest.filter(c => rank(c) === r);
        while (same.length >= 2) { const two = same.splice(0, 2); groups.push(two); cost += 1.05 - two[1] * 0.01125; }
        if (same.length) { groups.push(same); cost += 1.1 - same[0] * 0.01375; }
      }
      return { groups, cost };
    };
    let best = null;
    const consider = used => {
      const taken = new Set(used.flatMap(p => p.cards));
      const l = loose(hand.filter(c => !taken.has(c)).sort((a, b) => a - b));
      // 先比手數（權重遠大於其他），手數一樣才比哪種拆法留下的牌比較大
      const cost = (l.groups.length + used.length) * 100 + l.cost + used.reduce((n, p) => n + p.price, 0);
      if (!best || cost < best.cost - 1e-9) best = { cost, used, groups: l.groups };
    };
    consider([]);
    fives.forEach((a, i) => {
      consider([a]);
      if (hand.length >= 10) for (let j = i + 1; j < fives.length; j++) {
        const b = fives[j];
        if (!(a.bits[0] & b.bits[0]) && !(a.bits[1] & b.bits[1])) consider([a, b]);
      }
    });
    const five = best.used.sort((a, b) => (beats(a, b) ? 1 : beats(b, a) ? -1 : a.type < b.type ? 1 : -1)).map(p => p.cards);
    const pairs = best.groups.filter(x => x.length === 2), singles = best.groups.filter(x => x.length === 1);
    return [...five, ...pairs, ...singles];
  }

  return { RANKS, SUITS, TYPE_NAME, CLUB3, SPADE2, rank, suit, classify, beats, legalPlays, advise, adviseSeat, arrange };
});
