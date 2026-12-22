(() => {
  const $ = id => document.getElementById(id);
  const R = window.Rules, Sfx = window.Sfx;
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

  let ws = null, joined = false, S = null, deadline = 0;
  const selected = new Set();
  let bySuit = store.get('sort') === 'suit';
  let hints = null, hintAt = 0;      // 「提示」連按會換下一種出法
  let lastEv = -1, lastTurnId = -1, lastTick = -1;

  // ===== 連線 =====
  function connect() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    ws.onopen = () => sendMsg({ t: 'join', name: store.get('name') || '', token });
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'error') { toast(m.msg); return; }
      if (m.t === 'state') onState(m);
    };
    ws.onclose = e => {
      if (e.code === 4001) { toast('已在另一個分頁開啟，這一頁停用。重新整理可以拿回來。', 1e9); return; }
      toast('連線中斷，正在重新連線…', 1e9);
      setTimeout(connect, 1200);
    };
  }
  function sendMsg(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

  let toastTimer;
  function toast(text, ms = 1800) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, Math.min(ms, 2 ** 31 - 1));
  }

  // ===== 收到新狀態 =====
  function onState(m) {
    if (!S) $('toast').hidden = true;
    const fresh = lastEv >= 0 && m.ev.n > lastEv;   // 剛連上時不補播舊的音效
    const reconnected = $('toast').textContent.startsWith('連線中斷');
    if (reconnected) { $('toast').textContent = ''; $('toast').hidden = true; }
    S = m;
    lastEv = m.ev.n;
    deadline = performance.now() + m.timeLeft;
    for (const c of [...selected]) if (!m.hand.includes(c)) selected.delete(c);
    if (m.turnId !== lastTurnId) { hints = null; lastTick = -1; }

    $('join').hidden = true;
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
    if (m.phase === 'ended') setTimeout(showEnd, fresh ? 900 : 0);
  }

  function react(ev) {
    const name = ev.seat >= 0 ? S.seats[ev.seat].name : '';
    if (ev.kind === 'deal') Sfx.deal();
    if (ev.kind === 'pass') Sfx.pass();
    if (ev.kind === 'play') {
      const bomb = ev.type === 'four' || ev.type === 'sf';
      if (bomb) { Sfx.bomb(); toast(`${name} ${R.TYPE_NAME[ev.type]}！`); } else Sfx.play(S.shown.cards.length);
      if (ev.left === 1) { Sfx.last(); toast(`${name} 剩最後一張！`); }
    }
    if (ev.timeout && ev.seat === S.you) toast(ev.kind === 'pass' ? '時間到，自動 Pass' : '時間到，自動出最小的牌');
    if (ev.kind === 'end') (ev.seat === S.you ? Sfx.win : Sfx.lose)();
  }

  // ===== 大廳 =====
  function drawLobby() {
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
      who.append(el('small', '', s.passed ? 'Pass' : !s.online ? '離線，電腦代打' : `${s.bot ? '電腦 · ' : ''}${s.score} 分`));
      const kids = [who];
      if (i !== S.you) {
        const n = el('div', 'count' + (s.count <= 2 && s.count > 0 ? ' low' : ''), s.count);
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
    const box = $('played');
    box.classList.remove('toss');
    box.classList.toggle('over', !!S.shown && !S.table && S.phase === 'playing');
    box.replaceChildren(...(S.shown ? S.shown.cards.map(c => cardEl(c)) : []));
    if (fresh && S.ev.kind === 'play') {
      const from = [['0', '90px'], ['160px', '0'], ['0', '-90px'], ['-160px', '0']][posOf(S.ev.seat)];
      box.style.setProperty('--fx', from[0]);
      box.style.setProperty('--fy', from[1]);
      void box.offsetWidth;
      box.classList.add('toss');
    }
    drawHand();
    const h = $('hand');
    h.classList.remove('deal');
    if (fresh && S.ev.kind === 'deal') { void h.offsetWidth; h.classList.add('deal'); }
    drawActions();
    $('toLobbyBtn').hidden = !S.isHost;
  }

  function drawHand() {
    const cards = S.hand.slice().sort((a, b) => (bySuit ? R.suit(a) - R.suit(b) || a - b : a - b));
    $('hand').replaceChildren(...cards.map((c, i) => {
      const slot = el('div', 'slot'), b = cardEl(c, 'button');
      slot.style.setProperty('--i', i);
      b.dataset.c = c;
      b.setAttribute('aria-pressed', selected.has(c));
      slot.append(b);
      return slot;
    }));
    $('sortBtn').textContent = bySuit ? '按大小排' : '按花色排';
  }

  const must = () => (S.mustClub3 ? R.CLUB3 : null);
  const pick = () => (selected.size ? R.classify([...selected]) : null);

  function drawActions() {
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

  // ===== 選牌：點一下選一張，按住滑過可以連選 =====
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
    if (b && e.detail === 0) { paint = !selected.has(Number(b.dataset.c)); mark(b); }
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
  $('passBtn').onclick = () => { $('passBtn').disabled = true; selected.clear(); drawHand(); sendMsg({ t: 'pass', turnId: S.turnId }); };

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
    $('endTitle').textContent = r.winner === S.you ? '你贏了！' : `${r.rows[r.winner].name} 贏了這局`;
    $('endRows').replaceChildren(...r.rows.slice().sort((a, b) => b.delta - a.delta).map(x => {
      const row = el('div', 'erow' + (x.seat === r.winner ? ' win' : '')), cards = el('div', 'left-cards');
      if (!x.left) cards.textContent = '出完了';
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
  $('endLobbyBtn').onclick = $('confirmYes').onclick = () => sendMsg({ t: 'lobby' });
  $('resetBtn').onclick = () => sendMsg({ t: 'resetScore' });
  $('toLobbyBtn').onclick = () => { $('menuDlg').close(); $('confirmDlg').showModal(); };
  const muteLabel = () => { $('muteBtn').textContent = Sfx.muted ? '開啟音效' : '關閉音效'; };
  $('menuBtn').onclick = () => { muteLabel(); $('menuDlg').showModal(); };
  $('muteBtn').onclick = () => { Sfx.toggle(); muteLabel(); };
  document.querySelectorAll('.rulesBtn').forEach(b => { b.onclick = () => $('rulesDlg').showModal(); });
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

  const canFull = !!document.documentElement.requestFullscreen;
  async function goFull() {
    try {
      await document.documentElement.requestFullscreen();
      await screen.orientation.lock('landscape');
    } catch { /* 有些手機不允許，就照原本的畫面玩 */ }
  }
  $('fullBtn').hidden = !canFull;
  $('fullBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen(); else goFull();
    $('menuDlg').close();
  };

  // ===== 邀請 QR code =====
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
  function drawQR() {
    const addr = $('qrAddr').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const qr = qrcode(0, 'M');
    qr.addData(`http://${addr}/`);
    qr.make();
    const n = qr.getModuleCount(), cell = 8, cv = $('qrCanvas'), g = cv.getContext('2d');
    cv.width = cv.height = (n + 4) * cell;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) g.fillRect((k + 2) * cell, (r + 2) * cell, cell, cell);
  }
  $('inviteBtn').onclick = async () => {
    if (!$('qrAddr').value) $('qrAddr').value = await guessAddr();
    drawQR();
    $('qrDlg').showModal();
  };
  $('qrAddr').oninput = drawQR;

  // ===== 進場：輸入過名字的人直接回到牌桌 =====
  function enter() { if (!joined) { joined = true; connect(); } }
  $('nameInput').value = store.get('name') || '';
  $('joinForm').onsubmit = e => {
    e.preventDefault();
    const name = $('nameInput').value.trim();
    if (!name) { toast('請先輸入名字'); $('nameInput').focus(); return; }
    store.set('name', name);
    sessionStorage.setItem('bigtwo.in', '1');
    if (canFull && matchMedia('(pointer: coarse)').matches) goFull();
    enter();
  };
  $('iosHint').hidden = !/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone === true;
  // 同一個分頁重新整理時不用再按一次「進入大廳」
  if (sessionStorage.getItem('bigtwo.in') && store.get('name')) enter();
})();
