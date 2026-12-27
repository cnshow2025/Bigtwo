// 海盜搶寶：規則、計分、電腦玩家。伺服器和手機共用
// 牌的編號和 rules.js 一樣：點數 * 4 + 花色（0 梅花 1 方塊 2 紅心 3 黑桃）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pirate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const val = c => { const r = c >> 2; return r === 11 ? 1 : r === 12 ? 2 : r + 3; };   // A 最小、K 最大
  const red = c => (c & 3) === 1 || (c & 3) === 2;
  const worth = c => (red(c) ? 1 : -1) * Math.min(10, val(c));   // 紅色寶物加分，黑色炸彈扣分
  const sum = cards => cards.reduce((n, c) => n + worth(c), 0);
  const GOLD = 6, BOMB = 4, ROUNDS = GOLD + BOMB, HAND = 10;

  // 每一局固定 6 張寶物、4 顆炸彈，順序打亂；其他的牌每人發 10 張
  function start(deck, shuffled) {
    const gold = deck.filter(red).slice(0, GOLD), bomb = deck.filter(c => !red(c)).slice(0, BOMB), prize = gold.concat(bomb);
    const mix = shuffled(), order = prize.slice().sort((a, b) => mix.indexOf(a) - mix.indexOf(b));
    const rest = deck.filter(c => !prize.includes(c));
    return {
      hands: [0, 1, 2, 3].map(i => rest.slice(i * HAND, i * HAND + HAND).sort((a, b) => val(a) - val(b) || a - b)),
      g: { prize: order, at: 0, pot: [order[0]], flags: [true, true, true, true], score: [0, 0, 0, 0], seen: [], last: null, passing: { picks: [null, null, null, null] } },
      first: null,
    };
  }

  // 誰拿走：同點數互相抵銷，剩下的人裡，合計是正的由最大的拿，負的由最小的拿。沒有人就是 -1
  function taker(vals, total) {
    let who = -1;
    for (let i = 0; i < 4; i++) {
      if (vals.some((v, j) => j !== i && v === vals[i])) continue;
      if (who < 0 || (total >= 0 ? vals[i] > vals[who] : vals[i] < vals[who])) who = i;
    }
    return who;
  }

  // choice：[牌, 要不要插海盜旗]
  function pick(g, hands, seat, choice) {
    const p = g.passing;
    if (p.picks[seat]) return { err: '已經出牌了' };
    if (!Array.isArray(choice) || !hands[seat].includes(choice[0])) return { err: '請選一張牌' };
    if (choice[1] && !g.flags[seat]) return { err: '海盜旗已經用過了' };
    p.picks[seat] = [choice[0], !!choice[1]];
    if (p.picks.some(x => !x)) return { done: false };

    const cards = p.picks.map(x => x[0]), flags = p.picks.map(x => x[1]), total = sum(g.pot), who = taker(cards.map(val), total);
    const gain = who < 0 ? 0 : total * (flags[who] ? 2 : 1);
    if (who >= 0) g.score[who] += gain;
    cards.forEach((c, i) => { hands[i] = hands[i].filter(x => x !== c); if (flags[i]) g.flags[i] = false; });
    g.seen.push(...cards);
    g.last = { pot: g.pot.slice(), total, cards, flags, who, gain };
    g.at++;
    if (g.at >= g.prize.length) { g.passing = null; g.pot = []; return { done: true, over: true }; }
    g.pot = (who < 0 ? g.pot : []).concat(g.prize[g.at]);   // 全部撞牌：留到下一輪一起算
    g.passing = { picks: [null, null, null, null] };
    return { done: true, over: false, first: -1 };
  }
  function finish(g) {
    return { delta: g.score.map(n => 3 - g.score.filter(x => x > n).length), pts: g.score.slice(), show: [[], [], [], []] };
  }
  // 別人出了什麼要等大家都出好才看得到；自己選的可以看到
  const view = (g, you) => ({
    pot: g.pot, next: g.at + 1 < g.prize.length ? g.prize[g.at + 1] : null, at: g.at, rounds: g.prize.length,
    flags: g.flags, score: g.score, last: g.last, known: g.seen.concat(g.prize.slice(0, g.at + 2)),
    left: g.prize.slice(g.at + 2).reduce((n, c) => (red(c) ? [n[0] + 1, n[1]] : [n[0], n[1] + 1]), [0, 0]),
    passing: g.passing ? { done: g.passing.picks.map(Boolean) } : null, mine: g.passing && you >= 0 ? g.passing.picks[you] : null,
  });

  // ===== 電腦 =====
  // 一般人的直覺：大寶物出大牌，小寶物丟小牌，炸彈出中間偏大的牌
  function quick(hand, total, rnd) {
    const n = hand.length, big = Math.abs(total) >= 6;
    const at = total >= 0 ? (big ? n - 1 - rnd * rnd * n * 0.5 : rnd * n * 0.5) : big ? n * (0.45 + rnd * 0.5) : n * (0.2 + rnd * 0.5);
    return hand[Math.max(0, Math.min(n - 1, Math.floor(at)))];
  }
  // 會想的電腦：把沒看過的牌隨機分給別人，用上面的直覺試打到底，選平均最好的出法
  // v：{ hand, pot, next, at, rounds, flags, score, seat, known, left }，全部是看得到的資訊
  function think(v, samples = 60, exact = false, random = Math.random) {
    const { hand, seat, at, rounds } = v, seenAll = new Set([...hand, ...v.known]);
    const unseen = [];
    for (let c = 0; c < 52; c++) if (!seenAll.has(c)) unseen.push(c);
    // 同點數的牌只試一張
    const arms = [];
    for (const c of hand) if (!arms.some(a => val(a.c) === val(c))) { arms.push({ c, f: false, s: 0 }); if (v.flags[seat]) arms.push({ c, f: true, s: 0 }); }
    if (arms.length === 1) return [arms[0].c, false];
    const others = [0, 1, 2, 3].filter(i => i !== seat);
    for (let k = 0; k < samples; k++) {
      for (let i = 0; i < unseen.length; i++) { const j = i + Math.floor(random() * (unseen.length - i)); const t = unseen[i]; unseen[i] = unseen[j]; unseen[j] = t; }
      // 後面還有幾張寶物、幾顆炸彈是知道的，先從沒看過的牌抽出來
      const need = v.left.slice(), future = v.next === null ? [] : [v.next], rest = [];
      for (const c of unseen) { const b = red(c) ? 0 : 1; if (need[b] > 0) { need[b]--; future.push(c); } else rest.push(c); }
      if (future.length > 2) for (let i = 1; i < future.length; i++) { const j = i + Math.floor(random() * (future.length - i)); const t = future[i]; future[i] = future[j]; future[j] = t; }
      const deal = [null, null, null, null];
      others.forEach((s, x) => { deal[s] = rest.slice(x * hand.length, x * hand.length + hand.length).sort((a, b) => val(a) - val(b)); });
      const rnd = Array.from({ length: (rounds - at) * 4 }, random), fl = Array.from({ length: (rounds - at) * 4 }, random);
      for (const a of arms) {
        const h = deal.map((d, i) => (i === seat ? hand.filter(c => c !== a.c) : d.slice())), score = v.score.slice(), flags = v.flags.slice();
        let pot = sum(v.pot);
        for (let r = 0; r < rounds - at; r++) {
          const vals = [0, 0, 0, 0], use = [false, false, false, false];
          for (let i = 0; i < 4; i++) {
            let c;
            if (r === 0 && i === seat) { c = a.c; use[i] = a.f; } else {
              c = quick(h[i], pot, rnd[r * 4 + i]);
              h[i].splice(h[i].indexOf(c), 1);
              use[i] = flags[i] && pot >= 7 && val(c) >= 11 && fl[r * 4 + i] < 0.5;
            }
            if (use[i]) flags[i] = false;
            vals[i] = val(c);
          }
          const w = taker(vals, pot);
          if (w >= 0) { score[w] += pot * (use[w] ? 2 : 1); pot = 0; }
          if (r + 1 < rounds - at) pot += worth(future[r]);
        }
        // 名次分為主，分數差距為輔
        for (const i of others) a.s += (score[seat] > score[i] ? 1 : score[seat] === score[i] ? 0.5 : 0) + (score[seat] - score[i]) * 0.012;
      }
    }
    // 旗子只有一支：越早用，要好越多才值得。差不多好的出法隨機挑一個，才不會被猜到、也不會老是撞牌
    const KEEP = 0.5, NEAR = 0.12;
    for (const a of arms) a.v = a.s / samples - (a.f ? KEEP * (rounds - at - 1) / (rounds - 1) : 0);
    const top = Math.max(...arms.map(a => a.v)), good = arms.filter(a => a.v >= top - (exact ? 0 : NEAR));
    const best = good[Math.floor(random() * good.length)];
    return [best.c, best.f];
  }
  // 只拿看得到的資訊去想
  function advisePick(hand, g, seat) {
    return think({ ...view(g, seat), hand, seat });
  }

  return { name: '海盜搶寶', val, red, worth, sum, taker, start, pick, finish, view, quick, think, advisePick };
});
