(() => {
  const $ = id => document.getElementById(id);
  const R = window.Rules, Sfx = window.Sfx, P = window.RedTen, V = window.Sevens;
  const KIND = { bigtwo: '大老二', redten: '撿紅點', sevens: '排七' };
  const store = {
    get(k) { try { return localStorage.getItem('bigtwo.' + k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('bigtwo.' + k, v); } catch {} },
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  // 這支手機的身分：斷線或重開網頁時用它拿回原本的座位和牌
  let token = store.get('token');
  if (!token) {
    token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    store.set('token', token);
  }

  const LAN = !!window.BIGTWO.lan;
  document.querySelectorAll(LAN ? '[data-web]' : '[data-lan]').forEach(e => e.remove());

  let net = null, mode = null, room = null, roomOnline = false, S = null, deadline = 0;
  let kind = 'bigtwo';               // 首頁選的遊戲；進房間後以房主的為準
  const selected = new Set();
  let bySuit = store.get('sort') === 'suit';
  let hints = null, hintAt = 0;      // 「提示」連按會換下一種出法
  let lastEv = -1, lastTurnId = -1, lastTick = -1;

  // ===== 連線：實際怎麼傳在 net.js =====
  const callbacks = {
    message(m) {
      if (!net) return;
      if (m.t === 'error') toast(m.msg);
      else if (m.t === 'state') onState(m);
    },
    status(text) {   // 斷線提示一直留著，直到連上
      lostText = text;
      if (text) toast(text, 1e9); else if ($('toast').dataset.lost) $('toast').hidden = true;
      $('toast').dataset.lost = text ? '1' : '';
    },
    room(r, on) { room = r; roomOnline = on; if (S && S.phase === 'lobby') drawLobby(); },
    end(why) { backToStart(); toast(why, 5000); },
  };
  let lostText = null;
  function sendMsg(m) { if (net) net.send(m); }

  let toastTimer;
  function toast(text, ms = 1800) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { if (lostText) $('toast').textContent = lostText; else $('toast').hidden = true; }, Math.min(ms, 2 ** 31 - 1));
  }

  // ===== 收到新狀態 =====
  function onState(m) {
    if (!S) { $('toast').hidden = true; keepAwake(); }
    const fresh = lastEv >= 0 && m.ev.n > lastEv;   // 剛連上時不補播舊的音效
    S = m;
    lastEv = m.ev.n;
    deadline = performance.now() + m.timeLeft;
    for (const c of [...selected]) if (!m.hand.includes(c)) selected.delete(c);
    if (m.turnId !== lastTurnId) { hints = null; lastTick = -1; }
    kind = m.kind;
    $('game').dataset.kind = kind;

    show(null);
    $('lobby').hidden = m.phase !== 'lobby';
    $('game').hidden = m.phase === 'lobby';
    if (m.phase !== 'ended' && $('endDlg').open) $('endDlg').close();
    if (m.phase === 'lobby') {
      selected.clear();
      for (const d of ['menuDlg', 'confirmDlg']) if ($(d).open) $(d).close();
      drawLobby();
    } else {
      if (fresh && m.ev.kind === 'deal') selected.clear();
      drawGame(fresh);
    }
    if (fresh) react(m.ev);
    if (m.phase === 'playing' && m.turn === m.you && m.turnId !== lastTurnId) {
      Sfx.turn();
      if (navigator.vibrate) navigator.vibrate(60);
    }
    lastTurnId = m.turnId;
    if (m.phase === 'ended') setTimeout(showEnd, !fresh ? 0 : m.kind === 'redten' ? 2300 : 900);
  }

  function react(ev) {
    const name = ev.seat >= 0 ? S.seats[ev.seat].name : '';
    if (ev.kind === 'deal') Sfx.deal();
    if (ev.kind === 'pass' || ev.kind === 'cover') Sfx.pass();
    if (ev.kind === 'lay') Sfx.play(1);
    if (ev.kind === 'play') {
      const bomb = ev.type === 'four' || ev.type === 'sf';
      if (bomb) { Sfx.bomb(); toast(`${name} ${R.TYPE_NAME[ev.type]}！`); } else Sfx.play(S.shown.cards.length);
      if (ev.left === 1) { Sfx.last(); toast(`${name} 剩最後一張！`); }
    }
    if (ev.timeout && ev.seat === S.you && kind !== 'bigtwo') toast('時間到，由電腦代出');
    else if (ev.timeout && ev.seat === S.you) toast(ev.kind === 'pass' ? '時間到，自動 Pass' : '時間到，自動出最小的牌');
    if (ev.kind === 'end') setTimeout(() => { if (S && S.result) (S.result.winners.includes(S.you) ? Sfx.win : Sfx.lose)(); }, kind === 'redten' ? 2000 : 0);
  }

  // ===== 大廳 =====
  function drawLobby() {
    // 房主可以換遊戲，其他人只看到現在是哪一個
    $('lobbyTitle').hidden = S.isHost;
    $('lobbyTitle').textContent = KIND[S.kind];
    $('kindTabs').hidden = !S.isHost;
    $('kindTabs').replaceChildren(...Object.entries(KIND).map(([k, name]) => {
      const b = el('button', '', name);
      b.setAttribute('aria-pressed', k === S.kind);
      b.onclick = () => sendMsg({ t: 'game', kind: k });
      return b;
    }));
    $('lobbySeats').replaceChildren(...S.seats.map((s, i) => {
      const b = el('button', 'lseat' + (s.taken ? '' : ' empty') + (i === S.you ? ' mine' : ''));
      b.append(el('b', '', s.taken ? s.name : '空位'));
      const info = !s.taken ? (S.you < 0 ? '點這裡坐下' : '電腦補位') : !s.online ? '離線' : [i === S.hostSeat && '房主', i === S.you && '你', `${s.score} 分`].filter(Boolean).join(' · ');
      b.append(el('small', '', info));
      b.disabled = false;
      b.onclick = () => { if (!s.taken) sendMsg({ t: 'sit', seat: i }); };
      return b;
    }));
    const host = S.hostSeat >= 0 ? S.seats[S.hostSeat].name : '房主';
    $('lobbyNote').textContent = (S.isHost ? '空位會由電腦補上，一個人也能開始。' : `等 ${host} 開始。點空位可以換座位。`) +
      (S.waiting.length ? ` 候補：${S.waiting.join('、')}` : '');
    $('startBtn').hidden = $('resetBtn').hidden = !S.isHost;
    $('inviteBtn').hidden = mode === 'solo';
    $('roomLine').hidden = !room;
    if (room) $('roomLine').replaceChildren('房號', el('b', '', room), mode === 'host' && !roomOnline ? '正在連線，要能上網朋友才進得來' : '');
  }

  // ===== 牌桌 =====
  function cardEl(c, tag = 'div') {
    const s = R.suit(c), e = el(tag, 'card' + (s === 1 || s === 2 ? ' red' : ''));
    const label = ['梅花', '方塊', '紅心', '黑桃'][s] + R.RANKS[R.rank(c)];
    e.setAttribute('aria-label', label);
    if (tag === 'div') e.setAttribute('role', 'img');
    // \uFE0E：避免手機把花色顯示成表情符號
    e.append(el('span', 'r', R.RANKS[R.rank(c)]), el('span', 's', R.SUITS[s] + '\uFE0E'), el('span', 'big', R.SUITS[s] + '\uFE0E'));
    return e;
  }

  const base = () => (S.you >= 0 ? S.you : 0);           // 自己永遠在下方；旁觀者看 0 號座位的角度
  const posOf = seat => (seat - base() + 4) % 4;
  const myTurn = () => S.phase === 'playing' && S.you >= 0 && S.turn === S.you;

  function drawSeats() {
    document.querySelectorAll('[data-pos]').forEach(box => {
      const i = (base() + Number(box.dataset.pos)) % 4, s = S.seats[i];
      box.classList.toggle('turn', S.turn === i);
      box.classList.toggle('passed', s.passed);
      const who = el('div', 'who');
      who.append(el('b', '', s.name));
      const now = kind === 'redten' ? `撿到 ${S.g.pts[i]} 分` : kind === 'sevens' ? `蓋 ${S.g.covered[i]} 張` : `${s.bot ? '電腦 · ' : ''}${s.score} 分`;
      who.append(el('small', '', s.passed ? 'Pass' : !s.online ? (kind === 'bigtwo' ? '離線，電腦代打' : '離線代打') : now));
      const kids = [who];
      if (i !== S.you) {
        const n = el('div', 'count' + (kind === 'bigtwo' && s.count <= 2 && s.count > 0 ? ' low' : ''), s.count);
        n.setAttribute('aria-label', `剩 ${s.count} 張`);
        kids.unshift(n);
      }
      // 電腦想得很快，不顯示倒數
      if (S.turn === i && !s.bot && s.online) kids.push(el('div', 'clock'), el('div', 'fuse'));
      box.replaceChildren(...kids);
    });
  }

  function drawGame(fresh) {
    drawSeats();
    if (kind === 'redten') drawRedTen(fresh);
    else if (kind === 'sevens') drawSevens(fresh);
    else drawPlayed(fresh);
    drawHand();
    const h = $('hand');
    h.classList.remove('deal');
    if (fresh && S.ev.kind === 'deal') { void h.offsetWidth; h.classList.add('deal'); }
    drawActions();
    $('toLobbyBtn').hidden = !S.isHost;
  }

  // 大老二：桌上最後一手牌
  function drawPlayed(fresh) {
    const box = $('played');
    box.className = '';
    box.style.removeProperty('--s');
    box.classList.toggle('over', !!S.shown && !S.table && S.phase === 'playing');
    box.replaceChildren(...(S.shown ? S.shown.cards.map(c => cardEl(c)) : []));
    if (fresh && S.ev.kind === 'play') {
      const from = [['0', '90px'], ['160px', '0'], ['0', '-90px'], ['-160px', '0']][posOf(S.ev.seat)];
      box.style.setProperty('--fx', from[0]);
      box.style.setProperty('--fy', from[1]);
      void box.offsetWidth;
      box.classList.add('toss');
    }
  }

  // ===== 撿紅點：桌上的牌和牌堆。每一手分兩步播給大家看：先出手牌，再翻牌堆 =====
  let stepTimers = [], step = null;    // step：正在播的那一步的說明文字
  function drawRedTen(fresh) {
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    step = null;
    const { table, stock, last } = S.g;
    if (!fresh || !last || !['pick', 'end'].includes(S.ev.kind)) { layTable(table, stock); return; }
    const name = last.seat === S.you ? '你' : S.seats[last.seat].name;
    const gain = (c, took) => { const n = P.sum([c, ...took]); return `撿 ${took.map(cardName).join('、')}${n ? `，得 ${n} 分` : ''}`; };
    const mid = last.before.filter(c => !last.took.includes(c)).concat(last.took.length ? [] : last.card);
    const frame = (cards, card, took, left, text) => {
      step = text;
      layTable(cards.concat(card), left, card, took);
      drawActions();
      if (took.length) Sfx.take(P.sum([card, ...took]) > 0); else Sfx.play(1);
    };
    frame(last.before, last.card, last.took, stock + 1, `${name}出 ${cardName(last.card)}${last.took.length ? '，' + gain(last.card, last.took) : '，沒撿到'}`);
    stepTimers.push(setTimeout(() => frame(mid, last.flip, last.flipTook, stock, `翻到 ${cardName(last.flip)}${last.flipTook.length ? '，' + gain(last.flip, last.flipTook) : '，沒撿到'}`), 1000));
    stepTimers.push(setTimeout(() => { step = null; layTable(table, stock); drawActions(); }, 2000));
  }
  const cardName = c => R.SUITS[R.suit(c)] + '\uFE0E' + R.RANKS[R.rank(c)];
  function layTable(cards, stock, played, took = []) {
    const box = $('played');
    box.className = 'table';
    const back = el('div', 'card back');
    back.append(el('b', '', stock));
    back.setAttribute('aria-label', `牌堆剩 ${stock} 張`);
    const chosen = selected.size === 1 ? P.takes([...selected][0], cards) : [];
    box.replaceChildren(back, ...cards.map(c => {
      const e = cardEl(c);
      if (c === played) e.classList.add('new');
      if (played === undefined ? chosen.includes(c) : took.length && (c === played || took.includes(c))) e.classList.add('hit');
      const n = P.points(c);
      if (n) e.append(el('em', '', n));
      return e;
    }));
    fitCards(box, cards.length + 1);
  }
  // 依桌面空間算出最大的牌：張數多時自動縮小、換行
  function fitCards(box, n) {
    const W = $('center').clientWidth - 4, H = $('center').clientHeight - $('msg').offsetHeight - 8;
    const ch = $('hand').clientHeight - 16;
    let s = 1;
    for (; s > 0.36; s -= 0.02) {
      const h = ch * s, per = Math.max(1, Math.floor((W + 5) / (h * 0.7 + 5)));
      if (Math.ceil(n / per) * (h + 5) <= H) break;
    }
    box.style.setProperty('--s', s.toFixed(2));
  }

  // ===== 排七：四個花色各一排，A 到 K =====
  function drawSevens(fresh) {
    const box = $('played'), { piles, last } = S.g, can = myTurn() ? V.legal(piles, S.hand) : [];
    box.className = 'rows';
    box.style.removeProperty('--s');
    box.replaceChildren(...[3, 2, 1, 0].map(s => {
      const row = el('div', 'srow' + (s === 1 || s === 2 ? ' red' : ''));
      row.append(el('span', 'suit', R.SUITS[s] + '\uFE0E'));
      for (let v = 1; v <= 13; v++) {
        const c = (v === 1 ? 11 : v === 2 ? 12 : v - 3) * 4 + s, on = piles[s] && v >= piles[s][0] && v <= piles[s][1];
        const cell = el('span', 'cell' + (on ? ' on' : can.includes(c) ? ' can' : '') + (c === last ? ' last' : '') + (fresh && c === last && S.ev.kind === 'lay' ? ' pop' : ''), on || can.includes(c) || v === 7 ? R.RANKS[R.rank(c)] : '');
        if (can.includes(c)) cell.onclick = () => choose(c);
        row.append(cell);
      }
      return row;
    }));
  }

  function drawHand() {
    const val = kind === 'bigtwo' ? c => c : c => P.val(c) * 4 + R.suit(c);   // 撿紅點、排七：A 最小
    const can = !myTurn() || kind === 'bigtwo' ? null : kind === 'sevens' ? V.legal(S.g.piles, S.hand) : S.hand.filter(c => P.takes(c, S.g.table).length);
    const cards = S.hand.slice().sort((a, b) => (bySuit ? R.suit(a) - R.suit(b) || val(a) - val(b) : val(a) - val(b)));
    $('hand').replaceChildren(...cards.map((c, i) => {
      const slot = el('div', 'slot'), b = cardEl(c, 'button');
      slot.style.setProperty('--i', i);
      b.dataset.c = c;
      b.setAttribute('aria-pressed', selected.has(c));
      if (can && can.length && !can.includes(c)) b.classList.add('dim');   // 不能接（撿不到）的牌變暗
      slot.append(b);
      return slot;
    }));
    $('sortBtn').textContent = bySuit ? '按大小排' : '按花色排';
  }

  const must = () => (S.mustClub3 ? R.CLUB3 : null);
  const pick = () => (selected.size ? R.classify([...selected]) : null);

  function drawActions() {
    const big = kind === 'bigtwo';
    $('passBtn').hidden = kind === 'redten';
    $('passBtn').textContent = big ? 'Pass' : '蓋牌';
    if (!big) return drawModActions();
    const mine = myTurn(), p = pick();
    const ok = mine && p && (!S.table || R.beats(p, S.table)) && (!S.mustClub3 || selected.has(R.CLUB3));
    $('actions').hidden = S.you < 0;
    $('playBtn').disabled = !ok;
    $('passBtn').disabled = !mine || !S.table;
    $('hintBtn').disabled = !mine;

    const msg = $('msg'), name = S.turn >= 0 ? S.seats[S.turn].name : '';
    let text = '';
    if (S.phase === 'playing') {
      const on = S.table ? `${S.table.seat === S.you ? '你' : S.seats[S.table.seat].name}的${R.TYPE_NAME[S.table.type]}` : '';
      if (mine) {
        if (selected.size && !p) text = '這不是可以出的牌型';
        else if (S.mustClub3 && !(p && selected.has(R.CLUB3))) text = '你先出，要包含梅花 3';
        else if (p && S.table && !R.beats(p, S.table)) text = `壓不過${on}`;
        else if (p) text = R.TYPE_NAME[p.type];
        else if (!S.table) text = '你先出，牌型不限';
        else text = getHints().plays.length ? `輪到你，壓${on}` : `沒有牌能壓${on}，請按 Pass`;
      } else text = on ? `${on}，輪到 ${name}` : `${name} 先出`;
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    msg.textContent = text;
    msg.classList.toggle('mine', mine);
  }

  // 撿紅點、排七：一次只選一張
  function drawModActions() {
    const mine = myTurn(), c = [...selected][0], name = S.turn >= 0 ? S.seats[S.turn].name : '';
    const can = kind === 'sevens' ? V.legal(S.g.piles, S.hand) : S.hand;
    $('actions').hidden = S.you < 0;
    $('playBtn').disabled = !mine || c === undefined || !can.includes(c);
    $('passBtn').disabled = !mine || c === undefined || can.length > 0;
    $('hintBtn').disabled = !mine;
    let text = '';
    if (S.phase === 'playing') {
      if (!mine) text = `輪到 ${name}`;
      else if (kind === 'redten') {
        const took = c === undefined ? null : P.takes(c, S.g.table);
        text = !took ? '輪到你，選一張牌出' : took.length ? `可以撿 ${took.map(cardName).join('、')}，共 ${P.sum([c, ...took])} 分` : '這張撿不到，會留在桌上';
      } else if (!can.length) text = c === undefined ? '沒有牌能接，選一張蓋起來' : `蓋 ${cardName(c)}，扣 ${V.val(c)} 分`;
      else if (c !== undefined && !can.includes(c)) text = `${cardName(c)} 現在還不能接`;
      else text = S.g.piles.some(Boolean) ? '輪到你，選一張接上去' : '你先出，要出黑桃 7';
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    $('msg').textContent = step || text;
    $('msg').classList.toggle('mine', mine && !step);
    if (kind === 'redten') fitCards($('played'), $('played').children.length);   // 說明文字變兩行時，牌要跟著縮
  }
  function choose(c) {
    const on = selected.has(c);
    selected.clear();
    if (!on) selected.add(c);
    $('hand').querySelectorAll('.card').forEach(b => b.setAttribute('aria-pressed', selected.has(Number(b.dataset.c))));
    if (kind === 'redten' && !step) layTable(S.g.table, S.g.stock);
    drawActions();
  }

  // ===== 選牌：點一下選一張，按住滑過可以連選（大老二） =====
  let paint = null, painted = null;
  function mark(btn) {
    const c = Number(btn.dataset.c);
    if (paint) selected.add(c); else selected.delete(c);
    btn.setAttribute('aria-pressed', paint);
    drawActions();
  }
  const cardAt = (x, y) => { const e = document.elementFromPoint(x, y); return e && e.closest('#hand .card'); };
  $('hand').addEventListener('pointerdown', e => {
    const b = e.target.closest('.card');
    if (!b) return;
    if (kind !== 'bigtwo') return choose(Number(b.dataset.c));
    paint = !selected.has(Number(b.dataset.c));
    painted = new Set([b.dataset.c]);
    mark(b);
  });
  addEventListener('pointermove', e => {
    if (!painted) return;
    const b = cardAt(e.clientX, e.clientY);
    if (b && !painted.has(b.dataset.c)) { painted.add(b.dataset.c); mark(b); }
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { painted = null; });
  $('hand').addEventListener('click', e => {   // 鍵盤操作
    const b = e.target.closest('.card');
    if (b && e.detail === 0 && kind !== 'bigtwo') choose(Number(b.dataset.c));
    else if (b && e.detail === 0) { paint = !selected.has(Number(b.dataset.c)); mark(b); }
  });

  function getHints() {
    if (!hints) {
      hints = R.advise(S.hand, S.table, must(), S.seats.filter((_, i) => i !== S.you).map(s => s.count));
      hintAt = 0;
      // 同牌型、同點數的只留最好的一種，連按時不會一直看到差不多的牌
      const seen = new Set();
      hints.plays = hints.plays.filter(p => {
        const k = p.type + p.cards.map(R.rank);
        return !seen.has(k) && seen.add(k);
      });
    }
    return hints;
  }
  $('hintBtn').onclick = () => {
    if (kind !== 'bigtwo') {
      if (!hints) { hints = kind === 'sevens' ? V.advise(S.hand, S.g.piles) : P.advise(S.hand, S.g.table, []); hintAt = 0; }
      selected.clear();
      choose(hints[hintAt++ % hints.length].card);
      return;
    }
    const h = getHints();
    selected.clear();
    if (h.plays.length) {
      if (h.pass && hintAt === 0) toast('可以壓，但先 Pass 留牌可能比較好');
      for (const c of h.plays[hintAt++ % h.plays.length].cards) selected.add(c);
    }
    drawHand();
    drawActions();
  };
  $('sortBtn').onclick = () => { bySuit = !bySuit; store.set('sort', bySuit ? 'suit' : 'rank'); drawHand(); };
  $('playBtn').onclick = () => { $('playBtn').disabled = true; sendMsg({ t: 'play', cards: [...selected], turnId: S.turnId }); };
  $('passBtn').onclick = () => { const cards = [...selected]; $('passBtn').disabled = true; selected.clear(); drawHand(); sendMsg({ t: 'pass', cards, turnId: S.turnId }); };

  // ===== 倒數 =====
  setInterval(() => {
    if (!S || S.phase !== 'playing') return;
    const left = Math.max(0, deadline - performance.now()), sec = Math.ceil(left / 1000);
    const clock = document.querySelector('.turn .clock'), fuse = document.querySelector('.turn .fuse');
    if (!clock) return;
    clock.textContent = sec;
    fuse.style.transform = `scaleX(${left / S.turnTime})`;
    fuse.classList.toggle('late', sec <= 5);
    if (myTurn() && sec <= 5 && sec > 0 && sec !== lastTick) { lastTick = sec; Sfx.tick(); }
  }, 200);

  // ===== 結算 =====
  function showEnd() {
    if (S.phase !== 'ended') return;
    const r = S.result, sign = n => (n > 0 ? '+' : '') + n;
    const wins = r.winners || [r.winner];
    $('endTitle').textContent = wins.length === 1 && wins[0] === S.you ? '你贏了！' : `${wins.map(i => (i === S.you ? '你' : r.rows[i].name)).join('、')} 贏了這局`;
    $('endRows').replaceChildren(...r.rows.slice().sort((a, b) => b.delta - a.delta).map(x => {
      const row = el('div', 'erow' + (wins.includes(x.seat) ? ' win' : '')), cards = el('div', 'left-cards');
      if (kind === 'redten') cards.append(el('b', '', `${x.pts} 分　`));
      else if (kind === 'sevens') cards.textContent = x.hand.length ? '蓋了 ' : '沒有蓋牌';
      else if (!x.left) cards.textContent = '出完了';
      for (const c of x.hand) cards.append(el(R.suit(c) === 1 || R.suit(c) === 2 ? 'i' : 'span', '', R.SUITS[R.suit(c)] + '\uFE0E' + R.RANKS[R.rank(c)]), ' ');
      row.append(el('b', '', x.name + (x.seat === S.you ? '（你）' : '')), cards, el('div', 'delta', sign(x.delta)), el('div', 'total', `共 ${x.total}`));
      return row;
    }));
    $('nextBtn').hidden = $('endLobbyBtn').hidden = !S.isHost;
    $('endWait').hidden = S.isHost;
    for (const d of ['menuDlg', 'confirmDlg']) if ($(d).open) $(d).close();
    if (!$('endDlg').open) $('endDlg').showModal();
  }
  $('endDlg').addEventListener('cancel', e => e.preventDefault());

  // ===== 按鈕 =====
  $('startBtn').onclick = $('nextBtn').onclick = () => sendMsg({ t: 'start' });
  $('endLobbyBtn').onclick = () => sendMsg({ t: 'lobby' });
  $('resetBtn').onclick = () => sendMsg({ t: 'resetScore' });
  function confirmThen(text, yes, act) {
    $('confirmText').textContent = text;
    $('confirmYes').textContent = yes;
    $('confirmYes').onclick = () => { $('confirmDlg').close(); act(); };
    $('confirmDlg').showModal();
  }
  $('toLobbyBtn').onclick = () => {
    $('menuDlg').close();
    confirmThen('這一局會中止，不計分，所有人回到大廳。', '回大廳', () => sendMsg({ t: 'lobby' }));
  };
  const muteLabel = () => { $('muteBtn').textContent = Sfx.muted ? '開啟音效' : '關閉音效'; };
  $('menuBtn').onclick = () => {
    muteLabel();
    const b = document.querySelector('#menuDlg .leaveBtn');
    if (b) b.textContent = { solo: '離開（下次可以接著打）', host: '關閉房間', guest: '離開房間' }[mode];
    $('menuDlg').showModal();
  };
  $('muteBtn').onclick = () => { Sfx.toggle(); muteLabel(); };
  document.querySelectorAll('.rulesBtn').forEach(b => {
    b.onclick = () => {
      $('rulesTitle').textContent = `${KIND[kind]}規則`;
      document.querySelectorAll('[data-rules]').forEach(e => { e.hidden = e.dataset.rules !== kind; });
      $('rulesDlg').showModal();
    };
  });
  addEventListener('resize', () => { if (S && S.phase !== 'lobby' && kind === 'redten' && !step) layTable(S.g.table, S.g.stock); });
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

  const canFull = !!document.documentElement.requestFullscreen;
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
  async function goFull() {
    try {
      await document.documentElement.requestFullscreen();
      await screen.orientation.lock('landscape');
    } catch { /* 有些手機不允許，就照原本的畫面玩 */ }
  }
  $('fullBtn').hidden = !canFull || installed;
  $('fullBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen(); else goFull();
    $('menuDlg').close();
  };

  // 打牌時螢幕不要自動關掉（房主的螢幕關掉，牌局就會停）
  let wake = null;
  async function keepAwake() {
    try { if (net && navigator.wakeLock && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch {}
  }
  document.addEventListener('visibilitychange', keepAwake);

  // ===== 邀請 =====
  const isLocal = h => ['localhost', '127.0.0.1', '[::1]'].includes(h);
  async function guessAddr() {
    if (!isLocal(location.hostname)) return location.host;
    const port = location.port || '80';
    try {
      const { ips } = await (await fetch('/api/ip')).json();
      if (ips.length) return `${ips[0]}:${port}`;
    } catch {}
    return '192.168.43.1:' + port;   // 安卓熱點常見地址
  }
  const inviteUrl = () => (LAN
    ? `http://${$('qrAddr').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')}/`
    : `${location.origin}${location.pathname}?room=${room}`);
  function drawQR() {
    const qr = qrcode(0, 'M');
    qr.addData(inviteUrl());
    qr.make();
    const n = qr.getModuleCount(), cell = 8, cv = $('qrCanvas'), g = cv.getContext('2d');
    cv.width = cv.height = (n + 4) * cell;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + 2) * cell, (r + 2) * cell, cell, cell);
  }
  $('inviteBtn').onclick = async () => {
    if (LAN) { if (!$('qrAddr').value) $('qrAddr').value = await guessAddr(); } else $('qrRoom').textContent = room;
    drawQR();
    $('qrDlg').showModal();
  };
  if (LAN) $('qrAddr').oninput = drawQR;
  else $('shareBtn').onclick = async () => {
    const url = inviteUrl();
    try {
      if (navigator.share) await navigator.share({ title: '撲克牌', text: `來打${KIND[kind]}，房號 ${room}`, url });
      else { await navigator.clipboard.writeText(url); $('shareBtn').textContent = '已複製連結'; }
    } catch { /* 使用者取消分享 */ }
  };

  // ===== 進場與離開 =====
  const session = {
    get() { try { return JSON.parse(sessionStorage.getItem('bigtwo.in')); } catch { return null; } },
    set(v) { try { if (v) sessionStorage.setItem('bigtwo.in', JSON.stringify(v)); else sessionStorage.removeItem('bigtwo.in'); } catch {} },
  };
  const joinMsg = () => ({ t: 'join', name: store.get('name') || '', token });

  function enter(how, arg) {
    if (net) return;
    mode = how;
    if (how === 'lan') net = window.Net.lan(joinMsg(), callbacks);
    if (how === 'solo' || how === 'host') net = window.Net.host(joinMsg(), callbacks, { online: how === 'host', saved: arg, kind });
    if (how === 'guest') {
      room = arg;
      store.set('room', arg);
      toast(`正在連到房間 ${arg}…`, 1e9);
      net = window.Net.guest(joinMsg(), callbacks, arg);
    }
    session.set({ mode: how, room: how === 'guest' ? arg : null });
  }

  function backToStart() {
    const n = net;
    net = mode = room = S = null;
    if (n) n.leave();
    lostText = null;
    lastEv = lastTurnId = -1;
    selected.clear();
    session.set(null);
    if (wake) { wake.release().catch(() => {}); wake = null; }
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    $('toast').hidden = true;
    stepTimers.forEach(clearTimeout);
    step = null;
    $('lobby').hidden = $('game').hidden = true;
    showStart();
  }

  function takeName() {
    const name = $('nameInput').value.trim();
    if (!name) { toast('請先輸入名字'); $('nameInput').focus(); return false; }
    store.set('name', name);
    if (canFull && !installed && matchMedia('(pointer: coarse)').matches) goFull();
    return true;
  }

  // 首頁有兩層：home 選遊戲，join 輸入名字後開始或加入。null 是都不顯示（進到大廳或牌桌）
  function show(id) { for (const k of ['home', 'join']) if ($(k)) $(k).hidden = k !== id; }
  function showStart() {
    if (LAN) { show('join'); return; }
    if (invited) { showJoin(true); return; }
    const save = window.Net.savedGame();
    $('resumeBtn').hidden = !save;
    if (save) $('resumeBtn').textContent = save.room ? `回到房間 ${save.room}` : `接著上次的${KIND[save.game.kind || 'bigtwo']}`;
    show('home');
  }
  function showJoin(byCode) {
    $('joinTitle').textContent = byCode ? '加入房間' : KIND[kind];
    $('mainBtns').hidden = byCode;
    $('guestBtns').hidden = !byCode;
    show('join');
  }

  // 結束遊戲：網頁不一定能關掉自己（iPhone、一般瀏覽器分頁會被擋），關不掉就告訴使用者怎麼關
  if (!LAN) $('quitBtn').onclick = async () => {
    if (net) backToStart();
    session.set(null);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    window.close();
    setTimeout(() => { if (!window.closed && document.visibilityState === 'visible') toast('這裡無法自動關閉，請按返回鍵或滑掉 App', 4000); }, 500);
  };

  let invited = null;
  $('nameInput').value = store.get('name') || '';
  if (!LAN) $('iosHint').hidden = !/iPhone|iPad/.test(navigator.userAgent) || installed;

  if (LAN) {
    show('join');
    $('joinForm').onsubmit = e => { e.preventDefault(); if (takeName()) enter('lan'); };
    if (session.get() && store.get('name')) enter('lan');
  } else {
    const q = new URLSearchParams(location.search).get('room');
    if (/^\d{5}$/.test(q || '')) {
      invited = q;
      history.replaceState(null, '', location.pathname);
    }
    $('roomInput').value = invited || store.get('room') || '';
    document.querySelectorAll('.pick').forEach(b => { b.onclick = () => { kind = b.dataset.kind; showJoin(false); }; });
    $('codeBtn').onclick = () => showJoin(true);
    $('backBtn').onclick = () => { if (net) backToStart(); invited = null; showStart(); };
    $('joinForm').onsubmit = e => {
      e.preventDefault();
      if ($('guestBtns').hidden) { $('hostBtn').click(); return; }   // 在名字欄按 Enter
      const r = $('roomInput').value.trim();
      if (!/^\d{5}$/.test(r)) { toast('請輸入 5 位數房號'); $('roomInput').focus(); return; }
      if (takeName()) { invited = null; enter('guest', r); }
    };
    $('soloBtn').onclick = () => { if (takeName()) { enter('solo'); sendMsg({ t: 'start' }); } };
    $('hostBtn').onclick = () => { if (takeName()) enter('host'); };
    const resume = () => { const s = window.Net.savedGame(); if (s) enter(s.room ? 'host' : 'solo', s); };
    $('resumeBtn').onclick = () => { if (store.get('name')) resume(); };
    document.querySelectorAll('.leaveBtn').forEach(b => {
      b.onclick = () => {
        if ($('menuDlg').open) $('menuDlg').close();
        if (mode === 'solo') backToStart();
        else if (mode === 'host') confirmThen('房間會關閉，所有人都會離開，分數不保留。', '關閉房間', backToStart);
        else confirmThen('離開後由電腦代打。用同一個房號可以再回來。', '離開房間', backToStart);
      };
    });
    showStart();
    // 同一個分頁重新整理：直接回到剛才的牌局
    const was = session.get();
    if (was && !invited && store.get('name')) { if (was.mode === 'guest') enter('guest', was.room); else resume(); }

    // 安裝成 App
    let prompt = null;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('installBtn').hidden = false; });
    addEventListener('appinstalled', () => { $('installBtn').hidden = true; });
    $('installBtn').onclick = async () => { $('installBtn').hidden = true; if (prompt) { prompt.prompt(); prompt = null; } };
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
