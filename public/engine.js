// 牌局核心：座位、發牌、輪流、計時、計分、斷線代打。不管資料怎麼傳，所以兩種玩法共用：
//   server.js（Termux，區域網路）和 net.js（PWA，房主的手機當伺服器）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'), require('./redten.js'), require('./sevens.js'), require('./nines.js'), require('./hearts.js'), require('./master.js'), require('./twentyone.js'), require('./bluff.js'), require('./bingo.js'));
  else root.Engine = factory(root.Rules, root.RedTen, root.Sevens, root.Nines, root.Hearts, root.Master, root.TwentyOne, root.Bluff, root.Bingo);
})(typeof self !== 'undefined' ? self : this, function (R, RedTen, Sevens, Nines, Hearts, Master, TwentyOne, Bluff, Bingo) {
  // 所有遊戲共用座位、計時、分數、斷線處理。大老二的牌局寫在下面；其他遊戲照同一套介面寫在自己的檔案：
  //   start 發牌、move 出牌、finish 結算、view 大家看得到的資料、auto 電腦出牌、slow 電腦要想多久（倍數）
  //   傷心小棧、二十一點、賓果多一個 pick：開打前四個人同時選（傳給別人的牌、要押多少、要不要換盤子）
  //   吹牛出完牌後有一小段時間（g.hold），其他人都可以 react（抓、放過）；時間到就 settle
  //   二十一點有 STAKE：每個人一開始就有的分數，用完會補
  const MODS = { bigtwo: null, redten: RedTen, sevens: Sevens, nines: Nines, hearts: Hearts, twentyone: TwentyOne, bluff: Bluff, bingo: Bingo };
  // 遊戲參數（毫秒）
  const DEFAULTS = {
    TURN_TIME: 30000,   // 每手限時
    BOT_DELAY: 1300,    // 電腦思考時間
    AWAY_DELAY: 4000,   // 斷線的人輪到時，等多久由電腦代打
    HOLD: 5000,         // 吹牛出牌後，讓別人決定要不要抓的時間
    SEAT_HOLD: 20000,   // 大廳裡斷線後座位（和房主）保留多久
  };
  const RANK_SCORE = [3, 2, 1, 0];   // 大老二：第一名到第四名各得幾分
  const mateOf = i => (i + 2) % 4;    // 大老二兩人一隊：對面是隊友
  const FACES = 5;                    // 有幾個人頭可以選（圖在 faces.js）
  const BOT_NAMES = ['阿福', '小梅', '老陳', '阿珠'];

  // 0 ~ n-1 的公平亂數
  function randomInt(n) {
    const limit = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
    do globalThis.crypto.getRandomValues(a); while (a[0] >= limit);
    return a[0] % n;
  }

  // opts.kind：一開始玩哪個遊戲；opts.level：大老二電腦的程度；opts.team：大老二兩人一隊；opts.banker：二十一點誰當莊家；opts.onChange：狀態每次改變時呼叫；opts.saved：save() 存下來的牌局
  function createGame(opts = {}) {
    const { TURN_TIME, BOT_DELAY, AWAY_DELAY, HOLD, SEAT_HOLD } = { ...DEFAULTS, ...opts.config };

    // ===== 狀態 =====
    // people：每支手機一個人，用手機裡存的 token 認人，斷線重連才能拿回原本的牌
    const people = new Map();   // token -> { token, name, conn, goneAt, scores: { 遊戲: 分數 } }
    // 座位：person 是真人；開局時沒有真人的座位由電腦坐（bot = true）
    const newSeat = () => ({ person: null, bot: false, hand: [], passed: false });
    const seats = [newSeat(), newSeat(), newSeat(), newSeat()];
    let host = null;            // person
    let kind = opts.kind in MODS ? opts.kind : 'bigtwo';   // 現在玩哪個遊戲
    let level = opts.level === 'master' ? 'master' : 'normal';   // 大老二電腦的程度：普通、高手
    let team = !!opts.team;                              // 大老二兩人一隊，對面是隊友
    let banker = opts.banker === 'turn' ? 'turn' : 'bot';        // 二十一點的莊家：電腦、輪流
    let gone = [];              // 大老二這一局已經出過的牌，給高手電腦記牌
    let g = null;               // 大老二以外的遊戲，牌局資料放這裡
    let phase = 'lobby';        // lobby | playing | ended
    let round = 0;
    let played = {};            // 這個房間每個遊戲打完幾局 { 遊戲: 局數 }
    let botScores = [{}, {}, {}, {}];   // 每個座位的電腦累積的分數，和真人一樣每個遊戲分開
    let turn = -1;              // 輪到哪個座位
    let turnId = 0;             // 每換一手就加一，避免慢到的訊息出錯牌
    let deadline = 0;
    let paused = null;          // 有人按了暫停：{ seat, name }。計時和電腦都停住，誰都可以按繼續
    let table = null;           // 桌上要壓的牌 { seat, type, key, cards }
    let shown = null;           // 畫面上最後一手牌（一輪結束後還留著給大家看）
    let finished = [];          // 大老二已經出完牌的座位，照名次排
    let mustClub3 = false;      // 開局第一手一定要有梅花 3
    let result = null;
    let ev = { n: 0 };          // 最近發生的事，給手機播音效和動畫
    let turnTimer = null, holdTimers = [];
    const limit = () => (g && g.hold ? HOLD : TURN_TIME);   // 現在這一步的限時

    const online = p => !!p && !!p.conn && p.conn.isOpen();
    const anyOnline = () => [...people.values()].some(online);
    const seatOf = p => seats.findIndex(s => s.person === p);
    const faceOf = i => (seats[i].person ? seats[i].person.face || 0 : 'b' + i);   // 'b0' 到 'b3' 是電腦角色
    const nameOf = i => (seats[i].person ? seats[i].person.name : BOT_NAMES[i]);
    const purse = i => (seats[i].person ? seats[i].person.scores : botScores[i]);
    const baseOf = k => (MODS[k] && MODS[k].STAKE) || 0;
    const scoreOf = i => (kind in purse(i) ? purse(i)[kind] : baseOf(kind));
    // 二十一點：分數用完會補，補了幾次記在 refill。手上能押的 = 分數 + 補的，排名只看分數
    const chipsOf = i => scoreOf(i) + (purse(i).refill || 0) * baseOf(kind);
    const addScore = (i, n) => { purse(i)[kind] = scoreOf(i) + n; };
    // 累積分數：這個房間打過的每個遊戲，誰得幾分。坐著的電腦和打過的真人（包括已經離開的）都列進來
    const boards = p => Object.keys(MODS).filter(k => played[k]).map(k => ({
      kind: k, played: played[k],
      rows: [
        ...[...people.values()].filter(x => k in x.scores).map(x => ({ name: x.name, face: x.face || 0, score: x.scores[k], you: x === p, refill: k === 'twentyone' && x.scores.refill || 0 })),
        ...seats.flatMap((s, i) => (!s.person && k in botScores[i] ? [{ name: BOT_NAMES[i], face: 'b' + i, score: botScores[i][k], bot: true, refill: k === 'twentyone' && botScores[i].refill || 0 }] : [])),
      ],
    }));
    const waiting = () => [...people.values()].filter(p => online(p) && seatOf(p) < 0);

    function send(p, msg) { if (online(p)) p.conn.send(msg); }
    function event(kind, seat, extra) { ev = { n: ev.n + 1, kind, seat, ...extra }; }

    // 每個人只會收到自己的牌；別人的牌只有張數，不會傳出去
    function stateFor(p) {
      const you = seatOf(p);
      return {
        t: 'state', kind, level, team, banker, g: g && phase !== 'lobby' ? MODS[kind].view(g, you) : null, phase, round, you, paused, isHost: p === host, hostSeat: host ? seatOf(host) : -1,
        seats: seats.map((s, i) => ({
          taken: !!s.person || s.bot, name: s.person || s.bot ? nameOf(i) : '', face: faceOf(i), bot: s.bot, online: s.bot || online(s.person),
          count: s.hand.length, passed: s.passed, score: s.person || s.bot ? scoreOf(i) : 0,
        })),
        hand: you >= 0 ? seats[you].hand : [],
        turn, turnId, timeLeft: Math.max(0, deadline - Date.now()), turnTime: limit(),
        table, shown, mustClub3, finished, result, ev,
        waiting: waiting().map(w => w.name),
        played: played[kind] || 0, boards: boards(p),
      };
    }
    function broadcast() {
      for (const p of people.values()) if (online(p)) send(p, stateFor(p));
      if (opts.onChange) opts.onChange();
    }

    function pickHost() {
      if (host && (online(host) || Date.now() - host.goneAt < SEAT_HOLD)) return false;
      const old = host;
      const seated = seats.map(s => s.person).find(online);
      host = seated || [...people.values()].find(online) || null;
      return host !== old;
    }

    // 把還沒座位的人安排進座位。先坐空位或電腦的位子，再坐離開很久的人的位子
    function fillSeats() {
      let changed = false;
      for (const p of waiting()) {
        const s = seats.find(x => !x.person) ||
          seats.find(x => !online(x.person) && Date.now() - x.person.goneAt > SEAT_HOLD);
        if (!s) break;
        s.person = p; s.bot = false;
        changed = true;
      }
      return changed;
    }

    // ===== 牌局 =====
    function shuffled() {
      const d = Array.from({ length: 52 }, (_, i) => i);
      for (let i = 51; i > 0; i--) {
        const j = randomInt(i + 1);
        [d[i], d[j]] = [d[j], d[i]];
      }
      return d;
    }

    function startRound() {
      fillSeats();
      const deck = shuffled(), mod = MODS[kind];
      seats.forEach(s => { s.bot = !s.person; s.passed = false; });
      if (mod) {
        const refilled = [];
        if (mod.STAKE) seats.forEach((_, i) => { while (chipsOf(i) < mod.BETS[0]) { purse(i).refill = (purse(i).refill || 0) + 1; if (!refilled.includes(i)) refilled.push(i); } });
        const d = mod.start(deck, shuffled, round, { banker, chips: seats.map((_, i) => chipsOf(i)), refilled });
        g = d.g;
        seats.forEach((s, i) => { s.hand = d.hands[i]; });
        phase = 'playing';
        table = shown = result = null;
        mustClub3 = false;
        event('deal', -1);
        const first = d.first === null ? round % 4 : d.first;   // 撿紅點、九九輪流當第一家
        round++;
        if (g.passing) {
          const hands = seats.map(s => s.hand), r = botsPick(hands);
          if (r && r.done) return picked(r, hands);   // 只有電腦要選（真人當莊家時）
        }
        beginTurn(g.passing ? -1 : first);
        return;
      }
      g = null;
      seats.forEach((s, i) => {
        s.hand = deck.slice(i * 13, i * 13 + 13).sort((a, b) => a - b);
      });
      phase = 'playing';
      round++;
      table = shown = result = null;
      mustClub3 = true;
      finished = [];
      gone = [];
      event('deal', -1);
      beginTurn(seats.findIndex(s => s.hand.includes(R.CLUB3)));
    }

    function beginTurn(seat) {
      turn = seat;
      turnId++;
      schedule();
      broadcast();
    }

    // 設定這一手的時限。真人有 30 秒；電腦和斷線的人由電腦出牌
    function schedule() {
      clearTimeout(turnTimer);
      holdTimers.forEach(clearTimeout);
      holdTimers = [];
      turnTimer = null;
      if (phase !== 'playing' || paused) return;   // 按繼續時會再進來，重新計時
      if (g && g.hold) {   // 吹牛：等其他人決定要不要抓
        deadline = Date.now() + HOLD;
        if (!anyOnline()) return;
        turnTimer = setTimeout(() => {
          if (Date.now() - deadline > 3000) { schedule(); broadcast(); } else held(MODS[kind].settle(g, seats.map(s => s.hand)), g.hold ? g.hold.seat : -1);
        }, HOLD);
        const id = turnId;
        seats.forEach((s, i) => {
          if (g.hold.let[i]) return;
          if (s.bot) holdTimers.push(setTimeout(() => { if (g && g.hold && turnId === id) doReact(i, MODS[kind].doubt(g, seats.map(x => x.hand), i) ? 'catch' : 'let'); }, Math.min(HOLD * 0.8, BOT_DELAY * (0.9 + Math.random() * 1.6))));
          else if (!online(s.person)) holdTimers.push(setTimeout(() => { if (g && g.hold && turnId === id && !online(s.person)) doReact(i, 'let'); }, 50));
        });
        return;
      }
      if (g && g.passing) {   // 傳牌：大家同時選，時間到還沒選的由電腦代選
        deadline = Date.now() + limit();
        if (!anyOnline()) return;
        turnTimer = setTimeout(() => {
          if (Date.now() - deadline > 3000) { schedule(); broadcast(); } else autoPick(() => true);
        }, limit());
        return;
      }
      const s = seats[turn];
      const human = !s.bot && online(s.person);
      const wait = human ? limit() : s.bot ? BOT_DELAY * (0.7 + Math.random() * 0.6) * (!g ? 1 : typeof MODS[kind].slow === 'function' ? MODS[kind].slow(g) : MODS[kind].slow) : AWAY_DELAY;
      deadline = Date.now() + wait;
      if (!anyOnline()) return;   // 大家都斷線就暫停，等有人回來
      if (s.bot && !g && level === 'master') return masterTurn();
      turnTimer = setTimeout(() => {
        // 手機切到別的 App 時計時器會停住；回來時已經超過很久，就重新計時，不要直接判逾時
        if (Date.now() - deadline > 3000) { schedule(); broadcast(); } else if (human) timeUp(); else autoPlay();
      }, wait);
    }

    // 高手電腦：思考時間內分成很多小段計算，畫面才不會卡；只拿得到牌桌上看得到的資訊
    function masterTurn() {
      thinkTurn(Master.think({
        hand: seats[turn].hand, table, must: mustClub3 ? R.CLUB3 : null, seat: turn,
        counts: seats.map(s => s.hand.length), passed: seats.map(s => s.passed), gone, team, finished,
      }), cards => { if (cards) doPlay(turn, cards); else doPass(turn); });
    }
    // mind：{ step(毫秒) 想一小段，想完回傳 true；best() 目前最好的出法 }
    function thinkTurn(mind, act) {
      let ready = false;
      const tick = () => {
        const late = Date.now() - deadline;
        if (late > 3000) { schedule(); broadcast(); return; }
        if (!ready) ready = mind.step(8);
        if (late < 0) { turnTimer = setTimeout(tick, ready ? -late : Math.min(20, -late)); return; }
        act(mind.best());
      };
      turnTimer = setTimeout(tick, 20);
    }

    // 開打前同時選：傷心小棧選三張傳給別人，二十一點下注
    function doPick(seat, cards) {
      const hands = seats.map(s => s.hand), r = MODS[kind].pick(g, hands, seat, cards);
      if (r.err) return r.err;
      if (!r.done) { broadcast(); return null; }
      picked(r, hands);
      return null;
    }
    function botsPick(hands) {
      let r = null;
      seats.forEach((s, i) => { if (s.bot && g.passing && !g.passing.picks[i]) r = MODS[kind].pick(g, hands, i, MODS[kind].advisePick(hands[i], g, i)); });
      return r;
    }
    // 大家都選好了
    function picked(r, hands) {
      seats.forEach((s, i) => { s.hand = hands[i]; });
      event('swap', -1);
      if (r.over) return endMod();
      beginTurn(r.first);
    }
    function autoPick(who) {
      seats.forEach((s, i) => { if (g && g.passing && !g.passing.picks[i] && who(s)) doPick(i, MODS[kind].advisePick(s.hand, g, i, !s.bot)); });
    }

    // 大老二以外的遊戲：出牌或蓋牌。opt：九九的加減（sign）和指定的人（to）
    function doMove(seat, act, card, timeout, opt) {
      const mod = MODS[kind], hands = seats.map(s => s.hand);
      if (!mod.noCard && !hands[seat].includes(card)) return '請先選一張牌';
      const r = mod.move(g, hands, seat, act, card, opt, list => { const d = list.slice(); for (let i = d.length - 1; i > 0; i--) { const j = randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; } return d; });
      if (r.err) return r.err;
      seats.forEach((s, i) => { s.hand = hands[i]; });
      event(r.ev.kind, seat, { ...r.ev, timeout: !!timeout });
      if (r.over) endMod(); else beginTurn(r.hold ? -1 : r.next === undefined ? (seat + 1) % 4 : r.next);
      return null;
    }
    // 吹牛：抓或放過。最快的人算數，其他人來不及的就不用理
    function doReact(seat, what) {
      const hands = seats.map(s => s.hand), r = MODS[kind].react(g, hands, seat, what);
      if (r && r.err) return r.err;
      seats.forEach((s, i) => { s.hand = hands[i]; });
      if (r) held(r, seat); else broadcast();
      return null;
    }
    function held(r, seat) {
      event(r.ev.kind, seat, r.ev);
      if (r.over) endMod(); else beginTurn(r.next);
    }
    function autoMove(timeout) {
      const a = MODS[kind].auto(g, seats.map(s => s.hand), turn, timeout);
      doMove(turn, a.act, a.card, timeout, a);
    }
    function endMod() {
      clearTimeout(turnTimer);
      holdTimers.forEach(clearTimeout);
      phase = 'ended';
      turn = -1;
      const f = MODS[kind].finish(g, seats.map(s => s.hand)), top = Math.max(...f.delta);
      const winners = [0, 1, 2, 3].filter(i => f.delta[i] === top);
      f.delta.forEach((n, i) => addScore(i, n));
      played[kind] = (played[kind] || 0) + 1;
      result = {
        winner: winners[0], winners, moon: f.moon,
        rows: seats.map((s, i) => ({ seat: i, name: nameOf(i), bot: s.bot, left: 0, hand: f.show[i], pts: f.pts[i], note: f.note && f.note[i], delta: f.delta[i], total: scoreOf(i) })),
      };
      event('end', winners[0], { last: ev });
      broadcast();
    }

    function timeUp() {
      if (g) return autoMove(true);
      if (table) doPass(turn, true);
      else doPlay(turn, [seats[turn].hand[0]], true);   // 手牌由小到大，第一張就是最小的
    }

    function autoPlay() {
      if (g) return autoMove(false);
      const a = R.adviseSeat(seats[turn].hand, table, mustClub3 ? R.CLUB3 : null, seats.map(s => s.hand.length), turn, team);
      if (a.pass) doPass(turn);
      else doPlay(turn, a.plays[0].cards);
    }

    // 出牌；不合規則時回傳錯誤訊息
    function doPlay(seat, cards, timeout) {
      const s = seats[seat];
      if (!Array.isArray(cards) || !cards.length || new Set(cards).size !== cards.length || !cards.every(c => s.hand.includes(c))) return '請重新選牌';
      const p = R.classify(cards);
      if (!p) return '這不是可以出的牌型';
      if (mustClub3 && !cards.includes(R.CLUB3)) return '第一手一定要包含梅花 3';
      if (table && !R.beats(p, table)) return `壓不過桌上的${R.TYPE_NAME[table.type]}`;

      s.hand = s.hand.filter(c => !cards.includes(c));
      gone.push(...cards);
      mustClub3 = false;
      table = shown = { seat, type: p.type, key: p.key, cards: p.cards };
      if (!s.hand.length) finished.push(seat);
      // 單張黑桃 2 和含黑桃 2 的一對 2 只有鐵支、同花順壓得過：壓不過的人自動 Pass，不用等他們按
      let top = p.key === R.SPADE2 && (p.type === 'single' || p.type === 'pair');
      if (top) seats.forEach((o, i) => {
        if (i === seat || o.passed || finished.includes(i)) return;
        if (R.legalPlays(o.hand, table).length) top = false; else o.passed = true;
      });
      event('play', seat, { type: p.type, left: s.hand.length, place: s.hand.length ? 0 : finished.length, top, timeout: !!timeout });
      if (finished.length === 3 || (team && finished.includes(seat) && finished.includes(mateOf(seat)))) endRound();   // 剩一個人還有牌，或有一隊都出完了
      else advance(seat);
      return null;
    }

    function doPass(seat, timeout) {
      if (!table) return '輪到你先出，不能 Pass';
      seats[seat].passed = true;
      event('pass', seat, { timeout: !!timeout });
      advance(seat);
      return null;
    }

    function advance(from) {
      const done = i => finished.includes(i);
      let next = from;
      do next = (next + 1) % 4; while (next !== table.seat && (seats[next].passed || done(next)));
      if (next === table.seat) {   // 其他人都 Pass 了：這一輪結束，由他重新先出；他已經出完的話，由下一家先出（兩人一隊時由隊友先出）
        if (team && done(next)) { next = mateOf(next); ev.relay = next; }   // 給手機顯示「隊友接著先出」
        while (done(next)) next = (next + 1) % 4;
        table = null;
        for (const s of seats) s.passed = false;
      }
      beginTurn(next);
    }

    function endRound() {
      clearTimeout(turnTimer);
      phase = 'ended';
      turn = -1;
      finished.push(...[0, 1, 2, 3].filter(i => !finished.includes(i)).sort((a, b) => seats[a].hand.length - seats[b].hand.length));
      const winner = finished[0], winners = team ? [winner, mateOf(winner)] : [winner];
      // 兩人一隊：第一名的隊友是第 2、3、4 名，兩個人各得 3、2、1 分；另一隊 0 分
      const delta = seats.map((_, i) => (!team ? RANK_SCORE[finished.indexOf(i)] : winners.includes(i) ? 4 - finished.indexOf(mateOf(winner)) : 0));
      delta.forEach((n, i) => addScore(i, n));
      played[kind] = (played[kind] || 0) + 1;
      result = {
        winner, winners,
        rows: seats.map((s, i) => ({ seat: i, name: nameOf(i), bot: s.bot, left: s.hand.length, hand: s.hand, pts: finished.indexOf(i) + 1, delta: delta[i], total: scoreOf(i) })),
      };
      event('end', winner);
      broadcast();
    }

    function toLobby() {
      clearTimeout(turnTimer);
      holdTimers.forEach(clearTimeout);
      phase = 'lobby';
      paused = null;
      turn = -1;
      g = null;
      table = shown = result = null;
      for (const s of seats) Object.assign(s, { bot: false, hand: [], passed: false });
      tidyLobby();
      event('lobby', -1);
      broadcast();
    }

    // 大廳裡離開太久的人讓出座位，候補的人遞補
    function tidyLobby() {
      let changed = false;
      for (const s of seats) {
        if (s.person && !online(s.person) && Date.now() - s.person.goneAt > SEAT_HOLD) { s.person = null; changed = true; }
      }
      return fillSeats() || changed;
    }

    // ===== 連線 =====
    // conn：{ send(訊息), isOpen(), close(原因) }。回傳收到訊息和斷線時要呼叫的函式
    function attach(conn) {
      let me = null;

      function join(m) {
        const token = String(m.token || '');
        if (!/^[\w-]{8,64}$/.test(token)) return;
        let p = people.get(token);
        if (!p) {
          p = { token, name: '', conn: null, goneAt: 0, scores: {} };
          people.set(token, p);
        }
        const old = p.conn;
        p.conn = conn;
        if (old && old !== conn) old.close('replaced');   // 同一支手機開了第二個分頁，舊的停用
        p.name = [...String(m.name || '').trim()].slice(0, 8).join('') || p.name || '玩家';
        if (Number.isInteger(m.face) && m.face >= 0 && m.face < FACES) p.face = m.face;
        me = p;
        if (phase === 'lobby') fillSeats();
        pickHost();
        // 回來時正好輪到自己，或大家都斷線後第一個回來：重新計時
        if (phase === 'playing' && ((turn >= 0 && seatOf(p) === turn) || !turnTimer)) schedule();
        broadcast();
      }

      function message(m) {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'join') { if (!me) join(m); return; }
        if (!me || me.conn !== conn) return;
        const seat = seatOf(me);
        let err = null;
        switch (m.t) {
          case 'play':
          case 'pass':
            if (phase !== 'playing' || paused || seat !== turn || m.turnId !== turnId) return send(me, stateFor(me));
            if (g) err = doMove(seat, m.t, Array.isArray(m.cards) && m.cards.length === 1 ? m.cards[0] : -1, false, { sign: m.sign, to: m.to, do: m.do, cards: m.cards, rank: m.rank, suit: m.suit });
            else err = m.t === 'play' ? doPlay(seat, m.cards) : doPass(seat);
            break;
          case 'react':
            if (phase !== 'playing' || paused || seat < 0 || !g || !g.hold || m.turnId !== turnId) return send(me, stateFor(me));
            err = doReact(seat, m.what);
            break;
          case 'pick':
            if (phase !== 'playing' || paused || seat < 0 || !g || !g.passing || m.turnId !== turnId) return send(me, stateFor(me));
            err = doPick(seat, m.cards);
            break;
          case 'pause':   // 坐著的人都可以暫停；回來後誰按繼續都行，免得按的人沒回來大家卡住
            if (phase !== 'playing' || (seat < 0 && me !== host) || typeof m.on !== 'boolean' || m.on === !!paused) return;
            paused = m.on ? { seat, name: me.name } : null;
            event(m.on ? 'pause' : 'resume', seat);
            schedule();
            broadcast();
            break;
          case 'sit': {   // 大廳裡換到別的空位
            const to = seats[m.seat];
            if (phase !== 'lobby' || !to || to.person) return;
            if (seat >= 0) seats[seat].person = null;
            to.person = me;
            broadcast();
            break;
          }
          case 'game':   // 房主在大廳換遊戲
            if (me !== host || phase !== 'lobby' || typeof m.kind !== 'string' || !Object.hasOwn(MODS, m.kind) || m.kind === kind) return;
            kind = m.kind;
            round = 0;
            broadcast();
            break;
          case 'level':   // 房主在大廳選大老二電腦的程度
            if (me !== host || phase !== 'lobby' || (m.level !== 'normal' && m.level !== 'master')) return;
            level = m.level;
            broadcast();
            break;
          case 'team':   // 房主在大廳選大老二各自打或兩人一隊
            if (me !== host || phase !== 'lobby' || typeof m.team !== 'boolean') return;
            team = m.team;
            broadcast();
            break;
          case 'banker':   // 房主在大廳選二十一點誰當莊家
            if (me !== host || phase !== 'lobby' || (m.banker !== 'bot' && m.banker !== 'turn')) return;
            banker = m.banker;
            broadcast();
            break;
          case 'start':
            if (me === host && phase !== 'playing') startRound();
            break;
          case 'lobby':
            if (me === host && phase !== 'lobby') toLobby();
            break;
          case 'resetScore':
            if (me !== host || phase !== 'lobby') return;
            for (const s of [...[...people.values()].map(p => p.scores), ...botScores]) { delete s[kind]; if (kind === 'twentyone') delete s.refill; }
            delete played[kind];
            round = 0;
            broadcast();
            break;
        }
        if (err) send(me, { t: 'error', msg: err });
      }

      function closed() {
        if (!me || me.conn !== conn) return;
        me.conn = null;
        me.goneAt = Date.now();
        if (phase === 'playing' && ((turn >= 0 && seatOf(me) === turn) || !anyOnline())) schedule();
        broadcast();
      }
      return { message, closed };
    }

    const housekeeping = setInterval(() => {
      // 傳牌時斷線的人由電腦代選，不用讓大家等
      if (phase === 'playing' && !paused && g && g.passing && anyOnline()) autoPick(s => s.person && !online(s.person) && Date.now() - s.person.goneAt > AWAY_DELAY);
      const a = phase === 'lobby' && tidyLobby();
      const b = pickHost();
      if (a || b) broadcast();
    }, 1000);

    // ===== 存檔：房主的 App 被系統關掉時，可以接著打 =====
    function save() {
      return {
        people: [...people.values()].map(p => ({ token: p.token, name: p.name, face: p.face || 0, scores: p.scores })),
        seats: seats.map(s => ({ token: s.person ? s.person.token : null, bot: s.bot, hand: s.hand, passed: s.passed })),
        played, botScores, kind, level, team, banker, gone, g, host: host ? host.token : null, paused, phase, round, turn, turnId, table, shown, mustClub3, finished, result, evN: ev.n,
      };
    }
    function load(d) {
      for (const p of d.people) people.set(p.token, { token: p.token, name: p.name, face: p.face || 0, scores: p.scores || { bigtwo: p.score || 0 }, conn: null, goneAt: Date.now() });   // 舊版存檔只有大老二的分數
      d.seats.forEach((s, i) => Object.assign(seats[i], { person: people.get(s.token) || null, bot: s.bot, hand: s.hand, passed: s.passed }));
      host = people.get(d.host) || null;
      kind = d.kind || 'bigtwo';
      if (!Object.hasOwn(MODS, kind)) {   // 已經拿掉的遊戲：回到大廳，換成大老二
        kind = 'bigtwo';
        d = { ...d, g: null, phase: 'lobby', turn: -1, table: null, shown: null, result: null };
        for (const s of seats) Object.assign(s, { bot: false, hand: [], passed: false });
      }
      level = d.level === 'master' ? 'master' : 'normal';
      team = !!d.team;
      banker = d.banker === 'turn' ? 'turn' : 'bot';
      paused = (d.phase === 'playing' && d.paused) || null;
      gone = d.gone || [];
      finished = d.finished || [];
      if (!d.finished) for (const p of people.values()) delete p.scores.bigtwo;   // 舊版是扣分制，和名次分不能加在一起
      g = d.g || null;
      ({ phase, round, turn, turnId, table, shown, mustClub3, result } = d);
      ev = { n: d.evN };
      // 舊版存檔沒有累積局數，電腦的分數記在座位上
      played = d.played || (round > (phase === 'playing' ? 1 : 0) ? { [kind]: round - (phase === 'playing' ? 1 : 0) } : {});
      botScores = d.botScores || d.seats.map(s => (s.bot ? { [kind]: s.botScore || 0 } : {}));
    }
    if (opts.saved) load(opts.saved);

    function stop() { clearTimeout(turnTimer); holdTimers.forEach(clearTimeout); clearInterval(housekeeping); phase = 'stopped'; }

    return { attach, save, stop };
  }

  return { createGame, KINDS: Object.keys(MODS) };
});
