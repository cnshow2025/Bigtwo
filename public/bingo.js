// 賓果：每人一張 5×5 的盤子，1 到 25 各一格。輪流喊號碼，四家一起劃掉，先連成 3 條線的人贏
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bingo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const SIZE = 5, GOAL = 3, LINES = [];
  const five = [0, 1, 2, 3, 4];
  for (const i of five) LINES.push(five.map(j => i * SIZE + j), five.map(j => j * SIZE + i));   // 橫、直
  LINES.push(five.map(i => i * 6), five.map(i => i * 4 + 4));   // 兩條斜線

  const hits = (board, called, line) => line.filter(c => called.includes(board[c])).length;
  const full = (board, called) => LINES.filter(l => hits(board, called, l) === SIZE);
  const count = (board, called) => full(board, called).length;
  // 再喊一個號碼就會贏：把每個還沒喊的號碼試一次
  const reach = (board, called) => count(board, called) < GOAL && board.some(n => !called.includes(n) && count(board, [...called, n]) >= GOAL);

  // shuffled：引擎給的公平洗牌（0 到 51），取其中 25 個當盤子
  const newBoard = shuffled => shuffled().filter(c => c < 25).map(c => c + 1);

  function start(deck, shuffled, round) {
    const g = { boards: five.slice(0, 4).map(() => newBoard(shuffled)), called: [], first: round % 4, last: null, passing: { picks: [null, null, null, null] }, spare: five.slice(0, 4).map(() => shuffledList(shuffled)) };
    return { g, hands: [[], [], [], []], first: g.first };
  }
  // 開始前可以換盤子；先準備好幾張，用完就從第一張再輪
  const shuffledList = shuffled => Array.from({ length: 12 }, () => newBoard(shuffled));

  // 開打前：'swap' 換一張盤子，'ok' 準備好了
  function pick(g, hands, seat, what) {
    if (g.passing.picks[seat]) return { err: '你已經準備好了' };
    if (what === 'swap') { g.spare[seat].push(g.boards[seat]); g.boards[seat] = g.spare[seat].shift(); return { done: false }; }
    if (what !== 'ok') return { err: '請按開始' };
    g.passing.picks[seat] = true;
    if (!g.passing.picks.every(Boolean)) return { done: false };
    g.passing = null;
    g.spare = null;
    return { done: true, first: g.first };
  }

  function move(g, hands, seat, act, n) {
    if (act !== 'play' || !Number.isInteger(n) || n < 1 || n > 25) return { err: '請點一個號碼' };
    if (g.called.includes(n)) return { err: '這個號碼喊過了' };
    const before = g.boards.map(b => count(b, g.called));
    g.called.push(n);
    g.last = { seat, n };
    const now = g.boards.map(b => count(b, g.called));
    return { ev: { kind: 'call', n, gain: now.map((x, i) => x - before[i]) }, over: now.some(x => x >= GOAL) };
  }

  // 連成 3 條的人各得 3 分（可能不只一個人），其他人連幾條就得幾分
  function finish(g) {
    const pts = g.boards.map(b => count(b, g.called));
    return { pts, delta: pts.map(n => Math.min(n, GOAL)), show: [[], [], [], []] };
  }

  // 別人的盤子不傳出去，只看得到連了幾條、是不是差一格就贏
  const view = (g, you) => ({
    board: you >= 0 ? g.boards[you] : null, called: g.called, last: g.last,
    lines: g.boards.map(b => count(b, g.called)), reach: g.boards.map(b => reach(b, g.called)),
    passing: g.passing ? { done: g.passing.picks.map(Boolean) } : null,
  });

  // 每個號碼對自己多有用：越接近連成的線分數越高
  const WORTH = [1, 2, 5, 17, 65];
  function advise(board, called) {
    return board.filter(n => !called.includes(n)).map(n => {
      const c = board.indexOf(n);
      return { n, score: LINES.reduce((s, l) => (l.includes(c) ? s + WORTH[hits(board, called, l)] : s), 0) };
    }).sort((a, b) => b.score - a.score);
  }
  function auto(g, hands, seat) {
    const a = advise(g.boards[seat], g.called), top = a.filter(x => x.score === a[0].score);
    return { act: 'play', card: top[Math.floor(Math.random() * top.length)].n };
  }

  return { name: '賓果', slow: 1.2, noCard: true, SIZE, GOAL, LINES, count, full, reach, start, pick, move, finish, view, advise, auto, advisePick: () => 'ok' };
});
