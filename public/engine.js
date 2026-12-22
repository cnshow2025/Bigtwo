// 牌局核心：座位、發牌、輪流、計時、計分、斷線代打。不管資料怎麼傳，所以兩種玩法共用：
//   server.js（Termux，區域網路）和 net.js（PWA，房主的手機當伺服器）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.Engine = factory(root.Rules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  // 遊戲參數（毫秒）
  const DEFAULTS = {
    TURN_TIME: 30000,   // 每手限時
    BOT_DELAY: 1300,    // 電腦思考時間
    AWAY_DELAY: 4000,   // 斷線的人輪到時，等多久由電腦代打
    SEAT_HOLD: 20000,   // 大廳裡斷線後座位（和房主）保留多久
  };
  const BOT_NAMES = ['阿福', '小梅', '老陳', '阿珠'];

  // 0 ~ n-1 的公平亂數
  function randomInt(n) {
    const limit = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
    do globalThis.crypto.getRandomValues(a); while (a[0] >= limit);
    return a[0] % n;
  }

  // opts.onChange：狀態每次改變時呼叫；opts.saved：save() 存下來的牌局
  function createGame(opts = {}) {
    const { TURN_TIME, BOT_DELAY, AWAY_DELAY, SEAT_HOLD } = { ...DEFAULTS, ...opts.config };

    // ===== 狀態 =====
    // people：每支手機一個人，用手機裡存的 token 認人，斷線重連才能拿回原本的牌
    const people = new Map();   // token -> { token, name, conn, goneAt, score }
    // 座位：person 是真人；開局時沒有真人的座位由電腦坐（bot = true）
    const newSeat = () => ({ person: null, bot: false, hand: [], passed: false, botScore: 0 });
    const seats = [newSeat(), newSeat(), newSeat(), newSeat()];
    let host = null;            // person
    let phase = 'lobby';        // lobby | playing | ended
    let round = 0;
    let turn = -1;              // 輪到哪個座位
    let turnId = 0;             // 每換一手就加一，避免慢到的訊息出錯牌
    let deadline = 0;
    let table = null;           // 桌上要壓的牌 { seat, type, key, cards }
    let shown = null;           // 畫面上最後一手牌（一輪結束後還留著給大家看）
    let mustClub3 = false;      // 開局第一手一定要有梅花 3
    let result = null;
    let ev = { n: 0 };          // 最近發生的事，給手機播音效和動畫
    let turnTimer = null;

    const online = p => !!p && !!p.conn && p.conn.isOpen();
    const anyOnline = () => [...people.values()].some(online);
    const seatOf = p => seats.findIndex(s => s.person === p);
    const nameOf = i => (seats[i].person ? seats[i].person.name : BOT_NAMES[i]);
    const scoreOf = i => (seats[i].person ? seats[i].person.score : seats[i].botScore);
    const waiting = () => [...people.values()].filter(p => online(p) && seatOf(p) < 0);

    function send(p, msg) { if (online(p)) p.conn.send(msg); }
    function event(kind, seat, extra) { ev = { n: ev.n + 1, kind, seat, ...extra }; }

    // 每個人只會收到自己的牌；別人的牌只有張數，不會傳出去
    function stateFor(p) {
      const you = seatOf(p);
      return {
        t: 'state', phase, round, you, isHost: p === host, hostSeat: host ? seatOf(host) : -1,
        seats: seats.map((s, i) => ({
          taken: !!s.person || s.bot, name: s.person || s.bot ? nameOf(i) : '', bot: s.bot, online: s.bot || online(s.person),
          count: s.hand.length, passed: s.passed, score: s.person || s.bot ? scoreOf(i) : 0,
        })),
        hand: you >= 0 ? seats[you].hand : [],
        turn, turnId, timeLeft: Math.max(0, deadline - Date.now()), turnTime: TURN_TIME,
        table, shown, mustClub3, result, ev,
        waiting: waiting().map(w => w.name),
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
        s.person = p; s.bot = false; s.botScore = 0;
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
      const deck = shuffled();
      seats.forEach((s, i) => {
        s.bot = !s.person;
        s.passed = false;
        s.hand = deck.slice(i * 13, i * 13 + 13).sort((a, b) => a - b);
      });
      phase = 'playing';
      round++;
      table = shown = result = null;
      mustClub3 = true;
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
      turnTimer = null;
      if (phase !== 'playing') return;
      const s = seats[turn];
      const human = !s.bot && online(s.person);
      const wait = human ? TURN_TIME : s.bot ? BOT_DELAY * (0.7 + Math.random() * 0.6) : AWAY_DELAY;
      deadline = Date.now() + wait;
      if (!anyOnline()) return;   // 大家都斷線就暫停，等有人回來
      turnTimer = setTimeout(() => {
        // 手機切到別的 App 時計時器會停住；回來時已經超過很久，就重新計時，不要直接判逾時
        if (Date.now() - deadline > 3000) { schedule(); broadcast(); } else if (human) timeUp(); else autoPlay();
      }, wait);
    }

    function timeUp() {
      if (table) doPass(turn, true);
      else doPlay(turn, [seats[turn].hand[0]], true);   // 手牌由小到大，第一張就是最小的
    }

    function autoPlay() {
      const others = seats.filter((_, i) => i !== turn).map(s => s.hand.length);
      const a = R.advise(seats[turn].hand, table, mustClub3 ? R.CLUB3 : null, others);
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
      mustClub3 = false;
      table = shown = { seat, type: p.type, key: p.key, cards: p.cards };
      event('play', seat, { type: p.type, left: s.hand.length, timeout: !!timeout });
      if (!s.hand.length) endRound(seat);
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
      let next = from;
      do next = (next + 1) % 4; while (seats[next].passed && next !== table.seat);
      if (next === table.seat) {   // 其他三家都 Pass 了：這一輪結束，由他重新先出
        table = null;
        for (const s of seats) s.passed = false;
      }
      beginTurn(next);
    }

    function endRound(winner) {
      clearTimeout(turnTimer);
      phase = 'ended';
      turn = -1;
      const delta = seats.map((s, i) => (i === winner ? 0 : -R.penalty(s.hand.length)));
      delta[winner] = -delta.reduce((a, b) => a + b, 0);
      seats.forEach((s, i) => { if (s.person) s.person.score += delta[i]; else s.botScore += delta[i]; });
      result = {
        winner,
        rows: seats.map((s, i) => ({ seat: i, name: nameOf(i), bot: s.bot, left: s.hand.length, hand: s.hand, delta: delta[i], total: scoreOf(i) })),
      };
      event('end', winner);
      broadcast();
    }

    function toLobby() {
      clearTimeout(turnTimer);
      phase = 'lobby';
      turn = -1;
      table = shown = result = null;
      for (const s of seats) Object.assign(s, { bot: false, hand: [], passed: false, botScore: 0 });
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
          p = { token, name: '', conn: null, goneAt: 0, score: 0 };
          people.set(token, p);
        }
        const old = p.conn;
        p.conn = conn;
        if (old && old !== conn) old.close('replaced');   // 同一支手機開了第二個分頁，舊的停用
        p.name = [...String(m.name || '').trim()].slice(0, 8).join('') || p.name || '玩家';
        me = p;
        if (phase === 'lobby') fillSeats();
        pickHost();
        // 回來時正好輪到自己，或大家都斷線後第一個回來：重新計時
        if (phase === 'playing' && (seatOf(p) === turn || !turnTimer)) schedule();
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
            if (phase !== 'playing' || seat !== turn || m.turnId !== turnId) return send(me, stateFor(me));
            err = m.t === 'play' ? doPlay(seat, m.cards) : doPass(seat);
            break;
          case 'sit': {   // 大廳裡換到別的空位
            const to = seats[m.seat];
            if (phase !== 'lobby' || !to || to.person) return;
            if (seat >= 0) seats[seat].person = null;
            to.person = me;
            broadcast();
            break;
          }
          case 'start':
            if (me === host && phase !== 'playing') startRound();
            break;
          case 'lobby':
            if (me === host && phase !== 'lobby') toLobby();
            break;
          case 'resetScore':
            if (me !== host || phase !== 'lobby') return;
            for (const p of people.values()) p.score = 0;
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
        if (phase === 'playing' && (seatOf(me) === turn || !anyOnline())) schedule();
        broadcast();
      }
      return { message, closed };
    }

    const housekeeping = setInterval(() => {
      const a = phase === 'lobby' && tidyLobby();
      const b = pickHost();
      if (a || b) broadcast();
    }, 1000);

    // ===== 存檔：房主的 App 被系統關掉時，可以接著打 =====
    function save() {
      return {
        people: [...people.values()].map(p => ({ token: p.token, name: p.name, score: p.score })),
        seats: seats.map(s => ({ token: s.person ? s.person.token : null, bot: s.bot, hand: s.hand, passed: s.passed, botScore: s.botScore })),
        host: host ? host.token : null, phase, round, turn, turnId, table, shown, mustClub3, result, evN: ev.n,
      };
    }
    function load(d) {
      for (const p of d.people) people.set(p.token, { ...p, conn: null, goneAt: Date.now() });
      d.seats.forEach((s, i) => Object.assign(seats[i], { person: people.get(s.token) || null, bot: s.bot, hand: s.hand, passed: s.passed, botScore: s.botScore }));
      host = people.get(d.host) || null;
      ({ phase, round, turn, turnId, table, shown, mustClub3, result } = d);
      ev = { n: d.evN };
    }
    if (opts.saved) load(opts.saved);

    function stop() { clearTimeout(turnTimer); clearInterval(housekeeping); phase = 'stopped'; }

    return { attach, save, stop };
  }

  return { createGame };
});
