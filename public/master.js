// 大老二「高手」電腦：把還沒出現的牌隨機分給其他三家，用快速打法試打很多局，選平均名次分最高的出法
// 只用牌桌上看得到的資訊：自己的手牌、已經出過的牌、每家剩幾張、誰 Pass 了
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.Master = factory(root.Rules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  // 牌組：t 0 單張、1 對子、2 順子、3 葫蘆、4 鐵支、5 同花順；k 比大小用（和 rules.js 的 key 相同）；n 張數
  const T = { single: 0, pair: 1, straight: 2, full: 3, four: 4, sf: 5 };
  const RUNS = [[11, 12, 0, 1, 2]];
  for (let i = 0; i <= 7; i++) RUNS.push([i, i + 1, i + 2, i + 3, i + 4]);
  RUNS.push([12, 0, 1, 2, 3]);
  const TOP = RUNS.map((r, i) => (i === 0 ? 2 : i === 9 ? 12 : r[4]));
  const BITS = Array.from({ length: 16 }, (_, m) => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3 & 1));
  const LOW = m => 31 - Math.clz32(m & -m), HIGH = m => 31 - Math.clz32(m);
  const SCORE = [3, 2, 1, 0];

  const masks = cards => { const m = new Uint8Array(13); for (const c of cards) m[c >> 2] |= 1 << (c & 3); return m; };

  // 沒有湊成五張的牌要花多少「手數」；大牌比較容易出掉，所以便宜一點
  function looseCost(m) {
    let c = 0;
    for (let r = 0; r < 13; r++) {
      const n = BITS[m[r]];
      if (n === 1) c += 1.1 - r * 0.055;
      else if (n === 2) c += 1.05 - r * 0.045;
      else if (n === 3) c += 2.15 - r * 0.1;
      else if (n === 4) c += 2.1 - r * 0.09;
    }
    return c;
  }

  // 把一手牌拆成牌組，讓總手數最少。回傳 { cost, list }
  function split(m, total) {
    let best = looseCost(m), list = null;
    if (total >= 5) {
      const again = total >= 10;
      const take = (used, price, group) => {
        for (let i = 0; i < 5; i++) m[used[i] >> 2] ^= 1 << (used[i] & 3);
        if (again) {
          const s = split(m, total - 5);
          if (price + s.cost < best) { best = price + s.cost; list = s.five.concat(group); }
        } else {
          const c = price + looseCost(m);
          if (c < best) { best = c; list = [group]; }
        }
        for (let i = 0; i < 5; i++) m[used[i] >> 2] ^= 1 << (used[i] & 3);
      };
      for (let i = 0; i < 10; i++) {
        const r = RUNS[i];
        if (!m[r[0]] || !m[r[1]] || !m[r[2]] || !m[r[3]] || !m[r[4]]) continue;
        const f = m[r[0]] & m[r[1]] & m[r[2]] & m[r[3]] & m[r[4]];
        if (f) { const s = HIGH(f), u = r.map(x => x * 4 + s); take(u, 0.1, { t: 5, k: i * 4 + s, n: 5, u }); }
        const u = r.map(x => x * 4 + (x === TOP[i] ? HIGH(m[x]) : LOW(m[x])));
        const s0 = u[0] & 3;
        if (u.every(c => (c & 3) === s0)) continue;
        take(u, 0.95 - i * 0.03, { t: 2, k: i * 4 + HIGH(m[TOP[i]]), n: 5, u });
      }
      for (let a = 0; a < 13; a++) {
        const n = BITS[m[a]];
        if (n < 3) continue;
        const three = [];
        for (let s = 0; s < 4 && three.length < 3; s++) if (m[a] >> s & 1) three.push(a * 4 + s);
        for (let b = 0; b < 13; b++) {
          if (b === a || !m[b]) continue;
          const lo = LOW(m[b]);
          if (BITS[m[b]] >= 2) { const u = [...three, b * 4 + lo, b * 4 + LOW(m[b] & ~(1 << lo))]; take(u, 0.85 - a * 0.04, { t: 3, k: a, n: 5, u }); }
          if (n === 4) { const u = [a * 4, a * 4 + 1, a * 4 + 2, a * 4 + 3, b * 4 + lo]; take(u, 0.15, { t: 4, k: a, n: 5, u }); }
        }
      }
    }
    return { cost: best, five: list || [] };
  }

  // 拆成牌組清單；單張、對子由小到大
  function groupsOf(cards) {
    const m = masks(cards), s = split(m, cards.length), out = s.five.slice();
    for (const g of s.five) for (const c of g.u) m[c >> 2] ^= 1 << (c & 3);
    for (let r = 0; r < 13; r++) {
      let x = m[r];
      while (BITS[x] >= 2) { const a = LOW(x); x &= ~(1 << a); const b = LOW(x); x &= ~(1 << b); out.push({ t: 1, k: r * 4 + b, n: 2, lo: r * 4 + a }); }
      if (x) out.push({ t: 0, k: r * 4 + LOW(x), n: 1 });
    }
    out.cost = s.cost;
    return out;
  }

  const over = (g, t, k) => (g.t > 3 || t > 3 ? g.t > t || (g.t === t && g.k > k) : g.t === t && g.k > k);

  // ===== 試打時用的快速打法 =====
  // 回傳要出的牌組在 gs 的位置；-1 = Pass；-2 = 拆對子出單張（拆的位置放在 split1）
  let split1 = 0;
  function follow(gs, t, k, danger) {
    let pick = -1, bomb = -1;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      if (g.t === t && g.k > k) { if (pick < 0 || g.k < gs[pick].k) pick = i; }
      else if (g.t > 3 && over(g, t, k) && (bomb < 0 || g.t < gs[bomb].t || (g.t === gs[bomb].t && g.k < gs[bomb].k))) bomb = i;
    }
    if (pick >= 0) return pick;
    if (t === 0) {
      split1 = -1;
      for (let i = 0; i < gs.length; i++) {
        const g = gs[i];
        if (g.t === 1 && g.k > k && (g.k >= 44 || danger <= 2) && (split1 < 0 || g.k > gs[split1].k)) split1 = i;
      }
      if (split1 >= 0) return -2;
    }
    if (bomb >= 0 && (gs.length <= 3 || danger <= 4)) return bomb;
    return -1;
  }
  function lead(gs, nextLeft, rnd) {
    const n = gs.length;
    if (n === 1) return 0;
    let five = -1, pair = -1, one = -1, topOne = -1, big = -1;
    for (let i = 0; i < n; i++) {
      const g = gs[i];
      if (g.t > 3) { big = i; continue; }
      if (g.t > 1) { if (five < 0 || g.t < gs[five].t || (g.t === gs[five].t && g.k < gs[five].k)) five = i; }
      else if (g.t === 1) { if (pair < 0 || g.k < gs[pair].k) pair = i; }
      else { if (one < 0 || g.k < gs[one].k) one = i; if (topOne < 0 || g.k > gs[topOne].k) topOne = i; }
    }
    if (n === 2) {   // 剩兩手：先出別人壓不過的，再出另一手
      if (big >= 0) return big;
      if (topOne >= 0 && gs[topOne].k >= 48) return topOne;
      if (pair >= 0 && gs[pair].k >= 48) return pair;
    }
    if (five >= 0 && (rnd < 0.95 || (one < 0 && pair < 0))) return five;
    if (nextLeft === 1) return pair >= 0 ? pair : five >= 0 ? five : topOne >= 0 ? topOne : big;
    if (pair >= 0 && one >= 0) return (gs[pair].k >> 2) <= (gs[one].k >> 2) + (rnd < 0.7 ? 5 : 1) ? pair : one;
    return pair >= 0 ? pair : one >= 0 ? one : five >= 0 ? five : big;
  }

  // 兩人一隊時，桌上是隊友的牌：能一手出完就出；下一家快出完就擋；只有很小的牌才順便出，其他都讓他
  function help(gs, t, k, nextLeft, mateLeft) {
    let pick = -1, top = -1;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i];
      if (g.t !== t || g.k <= k) { if (gs.length === 1 && over(g, t, k)) return i; continue; }
      if (pick < 0 || g.k < gs[pick].k) pick = i;
      if (top < 0 || g.k > gs[top].k) top = i;
    }
    if (pick < 0) return -1;
    if (gs.length === 1) return pick;
    if (t < 2 && nextLeft === t + 1 && k < 40) return top;
    return t < 2 && k < 24 && gs[pick].k < 40 && mateLeft > 3 ? pick : -1;
  }
  // 隊友剩一張：出最小的單張送他；沒有單張回傳 -1
  function feed(gs) {
    let one = -1;
    for (let i = 0; i < gs.length; i++) if (gs[i].t === 0 && (one < 0 || gs[i].k < gs[one].k)) one = i;
    return one >= 0 && gs[one].k < 32 ? one : -1;
  }

  // 從某個局面快速打到底，回傳 me 的名次分。gs：四家的牌組（會被改掉）；left：四家剩幾張
  // team：兩人一隊，對面是隊友；first：第一個出完的座位（還沒有就是 -1）。回傳我們這隊贏（正）或輸（負）幾分
  function playout(gs, left, passed, me, turn, owner, t, k, done, random, team, first) {
    for (let guard = 0; guard < 400; guard++) {
      let danger = 13;
      for (let i = 0; i < 4; i++) if (i !== turn && left[i] && left[i] < danger && !(team && i === (turn ^ 2))) danger = left[i];
      const mine = gs[turn];
      let next = (turn + 1) & 3;
      let i;
      if (t < 0) { let nx = next; while (!left[nx]) nx = (nx + 1) & 3; i = team && left[turn ^ 2] === 1 && danger > 1 ? feed(mine) : -1; if (i < 0) i = lead(mine, left[nx], random()); } else if (team && owner === (turn ^ 2)) i = help(mine, t, k, left[next], left[owner]); else i = follow(mine, t, k, danger);
      if (i === -1) passed |= 1 << turn;
      else {
        if (i === -2) {
          const p = mine[split1];
          mine[split1] = { t: 0, k: p.lo, n: 1 };
          t = 0; k = p.k; left[turn]--;
        } else {
          const p = mine[i];
          mine[i] = mine[mine.length - 1]; mine.pop();
          t = p.t; k = p.k; left[turn] -= p.n;
        }
        owner = turn;
        if (!left[turn]) {
          if (team) {
            done++;
            if (first < 0) first = turn;
            else if (turn === (first ^ 2) || done === 3) { const pts = turn === (first ^ 2) ? 5 - done : 1; return ((first ^ me) & 1) ? -pts : pts; }
          } else {
            if (turn === me) return SCORE[done];
            if (++done === 3) return 0;
          }
        }
      }
      while (next !== owner && ((passed >> next & 1) || !left[next])) next = (next + 1) & 3;
      if (next === owner) { if (team && !left[next]) next ^= 2; while (!left[next]) next = (next + 1) & 3; t = -1; passed = 0; }
      turn = next;
    }
    return 0;
  }

  // ===== 選牌 =====
  // v：{ hand, table, must, seat, counts, passed, gone, team, finished }，全部是看得到的資訊
  // 回傳 { step, best }：step(毫秒) 想一小段時間，想完回傳 true；best() 目前最好的出法，null = Pass
  function think(v, opts = {}) {
    const random = opts.random || Math.random, MAX = opts.samples || 900, KEEP = 14;
    const { hand, table, seat, counts } = v, team = !!v.team, first0 = team && v.finished.length ? v.finished[0] : -1;
    const legal = R.legalPlays(hand, table, v.must);
    const win = legal.find(p => p.cards.length === hand.length);
    const fixed = x => ({ step: () => true, best: () => x, samples: 0 });
    if (win) return fixed(win.cards);
    if (!legal.length) return fixed(null);

    const cands = legal.map(p => {
      const rest = hand.filter(c => !p.cards.includes(c)), m = masks(rest);
      return { p, rest, prior: split(m, rest.length).cost + p.key * 0.001 - (table ? 0 : p.cards.length * 0.08) };
    }).sort((a, b) => a.prior - b.prior);
    let arms = cands.slice(0, KEEP);
    for (const type of ['single', 'pair', 'straight', 'full']) {   // 每種牌型至少留一個來比
      const c = cands.find(x => x.p.type === type);
      if (c && !arms.includes(c)) arms.push(c);
    }
    if (table) arms.push({ p: null, rest: hand, prior: split(masks(hand), hand.length).cost + 0.05 });
    if (arms.length === 1) return fixed(arms[0].p.cards);
    for (const a of arms) { a.gs = groupsOf(a.rest); a.sum = 0; a.n = 0; }

    const known = new Set([...hand, ...v.gone]);
    const unseen = [];
    for (let c = 0; c < 52; c++) if (!known.has(c)) unseen.push(c);
    const done0 = counts.filter(n => !n).length;
    const passed0 = v.passed.reduce((b, p, i) => b | (p ? 1 << i : 0), 0);
    const owner0 = table ? table.seat : seat;

    function sample() {
      const deck = unseen;
      let at = 0;
      const deal = [null, null, null, null];
      for (let s = 0; s < 4; s++) {
        if (s === seat) continue;
        const h = [];
        for (let j = 0; j < counts[s]; j++, at++) {
          const x = at + Math.floor(random() * (deck.length - at)), c = deck[x];
          deck[x] = deck[at]; deck[at] = c;
          h.push(c);
        }
        deal[s] = groupsOf(h);
      }
      for (const a of arms) {
        const gs = deal.map((d, i) => (i === seat ? a.gs : d).slice()), left = counts.slice();
        let passed = passed0, owner = owner0, t, k, next = (seat + 1) & 3;
        if (a.p) { left[seat] = a.rest.length; owner = seat; t = T[a.p.type]; k = a.p.key; } else { passed |= 1 << seat; t = T[table.type]; k = table.key; }
        while (next !== owner && ((passed >> next & 1) || !left[next])) next = (next + 1) & 3;
        if (next === owner) { if (team && !left[next]) next ^= 2; while (!left[next]) next = (next + 1) & 3; t = -1; passed = 0; }
        a.sum += playout(gs, left, passed, seat, next, owner, t, k, done0, random, team, first0);
        a.n++;
      }
    }
    // 平均分數；差不多時選手數比較省的
    const value = a => a.sum / (a.n || 1) - a.prior * 0.03;
    const cuts = [0.12, 0.25, 0.45, 0.7].map(x => Math.round(MAX * x));
    let n = 0;
    return {
      step(ms) {
        const end = ms === undefined ? Infinity : Date.now() + ms;
        while (n < MAX && arms.length > 1) {
          sample();
          n++;
          if (cuts.includes(n)) arms = arms.sort((a, b) => value(b) - value(a)).slice(0, Math.max(2, Math.ceil(arms.length / 2)));
          if (Date.now() >= end) break;
        }
        return n >= MAX || arms.length < 2;
      },
      best() { const a = arms.reduce((x, y) => (value(y) > value(x) ? y : x)); return a.p ? a.p.cards : null; },
    };
  }

  return { think, groupsOf };
});
