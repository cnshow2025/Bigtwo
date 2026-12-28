(() => {
  const $ = id => document.getElementById(id);
  const R = window.Rules, Sfx = window.Sfx, P = window.RedTen, V = window.Sevens, N = window.Nines, H = window.Hearts, B = window.TwentyOne, L = window.Bluff, C = window.Contract, E = window.Eights;
  const KIND = { bigtwo: '大老二', redten: '撿紅點', sevens: '排七', nines: '九九', hearts: '傷心小棧', twentyone: '二十一點', bluff: '吹牛', contract: '海盜合約', eights: '瘋狂八點' };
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

  let net = null, mode = null, room = null, roomOnline = false, roomFull = false, S = null, deadline = 0;
  let kind = 'bigtwo';               // 首頁選的遊戲；進房間後以房主的為準
  const selected = new Set();
  let bySuit = store.get('sort') === 'suit';
  // 大老二：自己拖動排好的順序；null 是自動排。存起來，重新整理或斷線回來還在
  let order = null;
  try { order = JSON.parse(store.get('order')); } catch {}
  function setOrder(v) { order = v; store.set('order', JSON.stringify(v)); }
  let hints = null, hintAt = 0;      // 「提示」連按會換下一種出法
  let lastEv = -1, lastTurnId = -1, lastTick = -1;

  // ===== 連線：實際怎麼傳在 net.js =====
  const callbacks = {
    message(m) {
      if (!net) return;
      if (m.t === 'error') toast(m.msg);
      else if (m.t === 'state') onState(m);
    },
    version(name, old) {   // 兩支手機的版本不一樣
      if (old) toast(`${name} 的 App 是舊版，畫面會不對。請他完全關掉 App，再打開一次`, 9000);
      checkUpdate();       // 自己是舊的就會更新
    },
    status(text) {   // 斷線提示一直留著，直到連上
      lostText = text;
      if (text) toast(text, 1e9); else if ($('toast').dataset.lost) $('toast').hidden = true;
      $('toast').dataset.lost = text ? '1' : '';
    },
    room(r, on, full) { room = r; roomOnline = on; roomFull = !!full; if (S && S.phase === 'lobby') drawLobby(); },
    end(why, over) { const last = over && S ? S.boards : [], k = kind; backToStart(); if (last.length) finale(last, k, why); else toast(why, 5000); },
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
    if (m.turnId !== lastTurnId) { hints = null; lastTick = -1; for (const d of ['rankDlg', 'suitDlg']) if ($(d).open) $(d).close(); }
    kind = m.kind;
    $('game').dataset.kind = kind;

    show(null);
    $('lobby').hidden = m.phase !== 'lobby';
    $('game').hidden = m.phase === 'lobby';
    if (m.phase !== 'ended' && $('endDlg').open) $('endDlg').close();
    drawPause();
    if (m.phase === 'lobby') {
      selected.clear();
      for (const d of ['menuDlg', 'confirmDlg']) if ($(d).open) $(d).close();
      drawLobby();
    } else {
      if (fresh && m.ev.kind === 'deal') {
        if ($('scoreDlg').open) $('scoreDlg').close();
        selected.clear();
        setOrder(null);
        bid = null;
        if (m.kind === 'bigtwo' && !store.get('dragTip')) { store.set('dragTip', '1'); setTimeout(() => toast('按住牌左右拖動，可以自己排順序', 3500), 700); }
      }
      drawGame(fresh);
    }
    if (fresh) react(m.ev);
    if (m.phase === 'playing' && m.turnId !== lastTurnId && (m.turn === m.you || (m.g && m.g.hold && picking()))) {
      Sfx.turn();
      if (navigator.vibrate) navigator.vibrate(60);
    }
    lastTurnId = m.turnId;
    if (m.phase !== 'ended') { if (partying) Fx.stop(); partying = false; }
    else if (!fresh) { if (!partying) setTimeout(showEnd, 0); }
    else { partying = PARTY.includes(m.kind); setTimeout(partying ? celebrate : showEnd, m.kind === 'twentyone' ? revealTime() + 1300 : m.kind === 'bluff' && m.g.reveal ? 3200 : { redten: 2300, nines: 1500, hearts: 1900, contract: 1900, bigtwo: 1100 }[m.kind] || 900); }
  }

  function react(ev) {
    const name = ev.seat >= 0 ? S.seats[ev.seat].name : '';
    if (ev.kind === 'resume') toast(`${ev.seat === S.you ? '你' : name || '房主'}按了繼續，重新計時`, 2000);
    if (ev.kind === 'deal') Sfx.deal();
    if (ev.kind === 'pass' || ev.kind === 'cover') Sfx.pass();
    if (ev.kind === 'lay' || ev.kind === 'throw') Sfx.play(1);
    if (ev.kind === 'swap' && kind === 'contract') { const n = S.g.bids.reduce((a, b) => a + b); toast(`大家共宣告 ${n} 輪，${n > 13 ? '會搶著贏' : n < 13 ? '有人會多贏' : '剛好 13 輪'}`, 2800); }
    if (ev.kind === 'swap') { Sfx.deal(); if (S.g.received) toast(`收到 ${S.g.received.map(cardName).join('、')}`, 2600); }
    // 一局最後一手的事件放在 last 裡
    const e = ev.kind === 'end' && ev.last ? ev.last : ev;
    if (e.kind === 'add') {
      Sfx.play(1);
      if (S.g && S.g.total === 99 && S.g.last.from !== 99) Sfx.bomb();
      if (e.gone.length) { Sfx.last(); toast(`${e.gone.map(i => (i === S.you ? '你' : S.seats[i].name)).join('、')} 出局！`, 2200); }
    }
    if (ev.kind === 'deal' && S.g && S.g.refilled && S.g.refilled.length) toast(`${S.g.refilled.map(i => (i === S.you ? '你' : S.seats[i].name)).join('、')} 分數不夠押，補 100 分`, 2600);
    if (e.kind === 'draw') {
      if (e.what === 'stand') Sfx.pass(); else Sfx.play(1);
      const who = S.g.last.seat === S.you ? '你' : S.seats[S.g.last.seat].name;
      if (e.bust) { Sfx.last(); toast(`${who} 爆牌了！`); } else if (e.what === 'double') toast(`${who} 加倍！`);
    }
    if (e.kind === 'put') {
      if (e.wild) { Sfx.bomb(); toast(`${ev.seat === S.you ? '你' : name}指定${SUIT[S.g.suit]}`); } else Sfx.play(1);
      if (e.left === 1) { Sfx.last(); toast(`${name} 剩最後一張！`); }
    }
    if (e.kind === 'take') Sfx.play(1);
    if (e.kind === 'claim') { Sfx.play(e.n); if (S.seats[ev.seat].count === 0) { Sfx.last(); toast(`${ev.seat === S.you ? '你' : name} 出完了！要抓嗎？`, 2600); } }
    if (e.kind === 'caught') (e.lied ? Sfx.bomb : Sfx.last)();
    if (e.kind === 'pass' && e.clear) toast(`大家都 Pass，${e.clear} 張牌拿掉`);
    if (e.kind === 'trick') { Sfx.play(1); if (e.pts) setTimeout(() => (e.pts >= 13 ? Sfx.bomb : Sfx.take)(false), 350); }
    if (ev.kind === 'play') {
      const bomb = ev.type === 'four' || ev.type === 'sf';
      if (bomb) { const t = $('game'); t.classList.remove('slam'); void t.offsetWidth; t.classList.add('slam'); setTimeout(() => { if (S) Fx.slam($('played')); }, 380); Sfx.bomb(); toast(`${name} ${R.TYPE_NAME[ev.type]}！`); } else Sfx.play(S.shown.cards.length);
      if (ev.top && S.phase === 'playing') toast(`${ev.type === 'pair' ? '這對 2' : '黑桃 2'} 沒人壓得過，${S.turn === S.you ? '你' : S.seats[S.turn].name}先出`, 2000);
      if (ev.place) { Sfx.win(); toast(`${ev.seat === S.you ? '你' : name} 出完了，第 ${ev.place} 名！`, 2400); }
      if (ev.left === 1) { Sfx.last(); toast(`${name} 剩最後一張！`); }
    }
    if (ev.relay >= 0 && !ev.top) toast(ev.relay === S.you ? '沒人壓隊友的牌，換你先出' : `沒人壓，由${isMate(ev.relay) ? '隊友' : ''} ${S.seats[ev.relay].name} 接著先出`, 2200);
    if (ev.timeout && ev.seat === S.you && kind !== 'bigtwo') toast(kind === 'twentyone' ? '時間到，由電腦決定' : '時間到，由電腦代出');
    else if (ev.timeout && ev.seat === S.you) toast(ev.kind === 'pass' ? '時間到，自動 Pass' : '時間到，自動出最小的牌');
    if (ev.kind === 'end' && !PARTY.includes(kind)) setTimeout(() => { if (S && S.result) ((kind === 'twentyone' ? S.you >= 0 && S.result.rows[S.you].delta >= 0 : S.result.winners.includes(S.you)) ? Sfx.win : Sfx.lose)(); }, kind === 'twentyone' ? revealTime() : kind === 'bluff' && S.g.reveal ? 2800 : { redten: 2000, nines: 1200, hearts: 1600, contract: 1600 }[kind] || 0);
  }

  // 大老二電腦的程度：開始前選，記在手機裡
  let level = store.get('level') === 'master' ? 'master' : 'normal';
  let banker = store.get('banker') === 'turn' ? 'turn' : 'bot';   // 二十一點誰當莊家
  // 開始前的選項：大老二選電腦的程度，二十一點選莊家，其他遊戲沒有
  let team = store.get('team') === '1';   // 大老二兩人一隊（對面是隊友）
  const hasLevels = k => k === 'bigtwo' || k === 'twentyone';
  // now：現在選的 { level, team, banker }；pick(哪一項, 選了什麼)
  function drawLevels(id, k, now, pick) {
    const group = (key, label, title, list, save) => {
      const box = el('div', 'opt');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', title);
      box.append(el('span', '', label), ...list.map(([v, name]) => {
        const b = el('button', '', name);
        b.type = 'button';
        b.setAttribute('aria-pressed', v === now[key]);
        b.onclick = () => { save(v); pick(key, v); };
        return b;
      }));
      return box;
    };
    $(id).replaceChildren(...(k === 'twentyone' ? [group('banker', '莊家', '誰當莊家', [['bot', '電腦'], ['turn', '輪流']], v => { banker = v; store.set('banker', v); })] : [
      group('team', '玩法', '各自打或兩人一隊', [[false, '各自打'], [true, '兩人一隊']], v => { team = v; store.set('team', v ? '1' : '0'); }),
      group('level', '電腦', '電腦程度', [['normal', '普通'], ['master', '高手']], v => { level = v; store.set('level', v); }),
    ]));
  }
  // 兩人一隊：這個座位是不是和下方的人同隊
  const teamed = () => kind === 'bigtwo' && !!S.team;
  const isMate = i => teamed() && S.you >= 0 && i === (S.you + 2) % 4;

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
    // 菱形，和牌桌上的位置一樣：自己在下方，接著是右家、對家、左家
    const desk = el('div', 'desk');
    desk.append(el('b', '', '↺'), el('small', '', '出牌方向'));
    $('lobbySeats').replaceChildren(desk, ...[2, 3, 1, 0].map(pos => {
      const i = (base() + pos) % 4;
      const s = S.seats[i];
      const b = el('button', 'lseat' + (s.taken ? '' : ' empty') + (i === S.you ? ' mine' : '') + (teamed() ? (pos % 2 ? ' foes' : ' allies') : '') + ` at${pos}`);
      b.append(el('b', s.taken && [...s.name].length > 4 ? 'long' : '', s.taken ? s.name : '空位'));
      const info = !s.taken ? (S.you < 0 ? '點這裡坐下' : isMate(i) ? '電腦當隊友' : '電腦補位') : !s.online ? '離線' : [isMate(i) && '隊友', i === S.hostSeat && '房主', i === S.you && '你', `${s.score} 分`].filter(Boolean).join(' · ');
      b.append(el('small', '', info));
      b.disabled = false;
      b.onclick = () => { if (!s.taken) sendMsg({ t: 'sit', seat: i }); };
      return b;
    }));
    const host = S.hostSeat >= 0 ? S.seats[S.hostSeat].name : '房主';
    $('lobbyNote').textContent = (S.isHost ? '空位會由電腦補上，一個人也能開始。' : `等 ${host} 開始。點空位可以換座位。`) +
      (!S.isHost && S.kind === 'bigtwo' && S.level === 'master' ? ' 電腦是高手。' : '') +
      (!S.isHost && S.kind === 'twentyone' ? (S.banker === 'turn' ? ' 輪流當莊家。' : ' 電腦當莊家。') : '') +
      (S.waiting.length ? ` 候補：${S.waiting.join('、')}` : '');
    $('lobbyLevels').hidden = !S.isHost || !hasLevels(S.kind);
    drawLevels('lobbyLevels', S.kind, S, (key, v) => sendMsg({ t: key, [key]: v }));
    $('startBtn').hidden = $('resetBtn').hidden = !S.isHost;
    $('inviteBtn').hidden = mode === 'solo';
    $('inviteBtn').disabled = !LAN && !room;
    $('roomLine').hidden = !room && mode !== 'host';
    if (room) $('roomLine').replaceChildren('房號', el('b', '', room), mode === 'host' && !roomOnline ? '正在連線，要能上網朋友才進得來' : '');
    else $('roomLine').textContent = roomFull ? '1 到 9 號房都有人用，等有空的…' : '正在取得房號，要能上網…';
  }

  // ===== 累積分數 =====
  // 由高到低排，同分同名次
  function ranked(rows) {
    return rows.slice().sort((a, b) => b.score - a.score).map(r => ({ ...r, place: 1 + rows.filter(x => x.score > r.score).length }));
  }
  function rankRow(r) {
    const e = el('div', 'rank' + (r.you ? ' you' : ''));
    e.append(el('i', '', r.place), el('b', '', r.name), el('span', '', r.score));
    return e;
  }
  // 牌桌左邊：打完幾局、四個人的總分。放不下時縮成一行，點一下看全部
  function drawBoard() {
    const rows = ranked(S.seats.map((s, i) => ({ name: s.name, score: s.score, you: i === S.you }))), me = rows.find(r => r.you);
    $('board').replaceChildren(
      el('div', 'cap', `已打 ${S.played} 局`),
      el('div', 'brief', `已打 ${S.played} 局${me && S.played ? `・第 ${me.place} 名` : ''}`),
      ...rows.map(r => rankRow(S.played ? r : { ...r, place: '－' })));
    fitBoard();
  }
  // 直拿看中間剩下的高度夠不夠放牌，橫拿看會不會碰到左家；依序試：完整、緊湊、一行、不顯示
  const ROOM = { bigtwo: 135, redten: 170, sevens: 225, nines: 190, hearts: 190, twentyone: 185, bluff: 170, contract: 190, eights: 150 };
  function fitBoard() {
    const b = $('board'), tall = matchMedia('(orientation: portrait)').matches, left = document.querySelector('.left');
    const fits = need => (tall ? $('center').clientHeight >= need : b.getBoundingClientRect().bottom <= left.getBoundingClientRect().top - 3);
    for (const [size, need] of [['', ROOM[kind]], ['tight', ROOM[kind]], ['mini', ROOM[kind] - 60]]) { b.className = size; if (fits(need)) return; }
    b.className = 'none';
  }
  // 大廳、牌桌、離開房間時共用：這個房間打過的每個遊戲各一張排名
  function showScores(boards, title, note, ok) {
    $('scoreTitle').textContent = title;
    $('scoreNote').hidden = !note;
    $('scoreNote').textContent = note;
    $('scoreRows').replaceChildren(...boards.map(b => {
      const box = el('section', 'board');
      box.append(el('h3', '', `${KIND[b.kind]}　已打 ${b.played} 局`), ...ranked(b.rows).map(r => rankRow({ ...r, name: r.name + (r.you ? '（你）' : '') + (r.refill ? `（補 ${r.refill} 次）` : '') })));
      return box;
    }));
    $('scoreOk').textContent = ok;
    if (!$('scoreDlg').open) $('scoreDlg').showModal();
  }
  $('scoreBtn').onclick = $('board').onclick = () => {
    const now = S.boards.slice().sort((a, b) => (b.kind === S.kind) - (a.kind === S.kind));   // 現在玩的遊戲排最前面
    showScores(now, '累積分數', now.length ? '' : '還沒有打完任何一局。', '關閉');
  };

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
  // 傷心小棧傳牌、二十一點下注：四個人同時選，沒有輪到誰
  const passing = () => (S.phase === 'playing' && (['hearts', 'twentyone', 'contract'].includes(kind) ? S.g.passing : kind === 'bluff' ? S.g.hold : null)) || null;   // 吹牛出牌後，大家同時決定要不要抓
  const picking = () => !!passing() && S.you >= 0 && !passing().done[S.you];

  function drawSeats() {
    document.querySelectorAll('[data-pos]').forEach(box => {
      const i = (base() + Number(box.dataset.pos)) % 4, s = S.seats[i];
      const wait = S.turn === i || (!!passing() && !passing().done[i]), out = kind === 'nines' ? S.g.out.indexOf(i) : -1;
      const place = kind === 'bigtwo' && S.phase === 'playing' ? (S.finished || []).indexOf(i) + 1 : 0;   // 大老二已經出完的名次
      box.classList.toggle('turn', wait);
      box.classList.toggle('passed', (s.passed && !place) || out >= 0);
      box.classList.toggle('done', place > 0);
      box.classList.toggle('ally', isMate(i));
      const aim = aiming() && i !== S.you && out < 0;   // 九九出 5：點這個人指定他
      box.classList.toggle('aim', aim);
      box.onclick = aim ? () => playCard({ to: i }) : null;
      const who = el('div', 'who');
      who.append(el('b', '', s.name));
      if (isMate(i)) who.firstChild.prepend(el('i', 'tag', '隊友'));
      const now = kind === 'bluff' ? (passing() ? (passing().seat === i ? '剛出牌' : passing().done[i] ? '放過' : '考慮中') : `${s.score} 分`) : kind === 'contract' ? contractNote(i) : kind === 'twentyone' ? jackNote(i) : kind === 'redten' ? `撿到 ${S.g.pts[i]} 分` : kind === 'sevens' ? `蓋 ${S.g.covered[i]} 張` : out >= 0 ? `第 ${4 - out} 名出局` : kind === 'nines' ? (aim ? '點我指定' : `${s.score} 分`) :
        passing() ? (S.g.passing.done[i] ? '選好了' : '選牌中') : kind === 'hearts' ? `吃 ${S.g.pts[i]} 分` : `${s.bot ? '電腦 · ' : ''}${s.score} 分`;
      who.append(el('small', '', place ? `第 ${place} 名` : s.passed ? 'Pass' : !s.online ? (kind === 'bigtwo' ? '離線，電腦代打' : '離線代打') : now));
      const kids = [who];
      if (i !== S.you && kind !== 'twentyone') {
        const n = el('div', 'count' + (['bigtwo', 'bluff', 'eights'].includes(kind) && s.count <= 2 && s.count > 0 ? ' low' : ''), s.count);
        n.setAttribute('aria-label', `剩 ${s.count} 張`);
        n.style.setProperty('--n', s.count);
        kids.unshift(n);
      }
      // 電腦想得很快，不顯示倒數
      if (wait && !s.bot && s.online) kids.push(el('div', 'clock'), el('div', 'fuse'));
      box.replaceChildren(...kids);
    });
  }

  function drawGame(fresh) {
    drawSeats();
    drawBoard();
    if (kind === 'redten') drawRedTen(fresh);
    else if (kind === 'sevens') drawSevens(fresh);
    else if (kind === 'nines') drawNines(fresh);
    else if (kind === 'hearts') drawHearts(fresh);
    else if (kind === 'twentyone') drawJack(fresh);
    else if (kind === 'bluff') drawBluff(fresh);
    else if (kind === 'contract') drawContract(fresh);
    else if (kind === 'eights') drawEights(fresh);
    else drawPlayed(fresh);
    drawHand(fresh);
    const h = $('hand');
    h.classList.remove('deal');
    if (fresh && S.ev.kind === (kind === 'twentyone' ? 'swap' : 'deal')) { void h.offsetWidth; h.classList.add('deal'); }
    drawActions();
    fitBoard();   // 按鈕列的高度可能變了，排名再量一次
    $('toLobbyBtn').hidden = !S.isHost;
  }

  // 大老二：桌上最後一手牌
  function drawPlayed(fresh) {
    const box = $('played');
    box.className = '';
    box.style.removeProperty('--s');
    box.classList.toggle('over', !!S.shown && !S.table && S.phase === 'playing');
    box.replaceChildren(...(S.shown ? S.shown.cards.map((c, i) => { const e = cardEl(c); e.style.setProperty('--i', i); return e; }) : []));
    if (fresh && S.shown && ['play', 'end'].includes(S.ev.kind)) {
      const from = [['0px', '32dvh'], ['26vw', '0px'], ['0px', '-22dvh'], ['-26vw', '0px']][posOf(S.shown.seat)];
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

  // ===== 九九：目前點數、方向、剛出的牌 =====
  // 選了 5，而且還有兩個以上的對手：要點對手的框來指定
  const aiming = () => kind === 'nines' && myTurn() && selected.size === 1 && N.val([...selected][0]) === 5 && S.g.out.length < 2;
  function drawNines(fresh) {
    const box = $('played'), { total, dir, stock, last } = S.g, moved = fresh && last && ['add', 'end'].includes(S.ev.kind);
    box.className = 'nines';
    box.style.removeProperty('--s');
    const back = el('div', 'card back');
    back.append(el('b', '', stock));
    back.setAttribute('aria-label', `牌堆剩 ${stock} 張`);
    const num = el('div', 'total' + (total >= 90 ? ' hot' : '') + (moved ? ' pop' : ''));
    num.append(el('b', '', total), el('small', '', dir === 1 ? '↺ 逆時針' : '↻ 順時針'));
    const kids = [back, num];
    if (last) {
      const c = cardEl(last.card), n = N.note(last.card);
      if (moved) c.classList.add('new');
      if (n) c.append(el('em', '', last.sign ? `${last.sign > 0 ? '+' : '−'}${n.slice(1)}` : n));
      kids.push(c);
    } else kids.push(el('div', 'card ghost'));
    box.replaceChildren(...kids);
  }

  // ===== 傷心小棧：四家出的牌放在各自的方向 =====
  function fitCross() {
    const ch = $('hand').clientHeight - 16, room = $('center').clientHeight - $('msg').offsetHeight - 8;
    $('played').style.setProperty('--s', Math.max(0.42, Math.min(0.95, room / 2 / ch - 0.02)).toFixed(2));
  }
  function drawHearts(fresh) {
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    step = null;
    const box = $('played'), { trick, lastTrick } = S.g;
    const lay = (cards, winner, pop) => {
      box.className = 'cross';
      box.replaceChildren(...cards.map((t, i) => {
        const c = cardEl(t.card);
        c.classList.add('p' + posOf(t.seat));
        if (t.seat === winner) c.classList.add('hit');
        if (pop && i === cards.length - 1) c.classList.add('new');
        return c;
      }));
      fitCross();
    };
    // 一輪剛結束：先讓大家看清楚是誰吃的，再收走
    if (fresh && lastTrick && !trick.length && ['trick', 'end'].includes(S.ev.kind)) {
      const name = lastTrick.winner === S.you ? '你' : S.seats[lastTrick.winner].name;
      step = kind === 'contract' ? `${name}贏了這一輪（${S.g.won[lastTrick.winner]}／${S.g.bids[lastTrick.winner]}）` : `${name}吃下這一輪${lastTrick.pts ? `，${lastTrick.pts} 分` : ''}`;
      lay(lastTrick.cards, lastTrick.winner, true);
      stepTimers.push(setTimeout(() => { step = null; if (S && S.phase === 'playing') { lay([], -1); drawActions(); } }, 1500));
    } else lay(trick, -1, fresh && S.ev.kind === 'throw');
  }

  // ===== 二十一點：上面是莊家，下面是其他三家的牌；自己的牌在最下面 =====
  function jackNote(i) {
    const g = S.g, p = g.passing;
    if (i === g.dealer.seat) return '莊家';
    if (p) return p.done[i] ? `押 ${g.bets[i]} 分` : i === S.you ? `有 ${g.chips[i]} 分` : '下注中';
    return i === S.you ? `${B.total(g.hands[i])} 點・押 ${g.bets[i]}` : `押 ${g.bets[i]} 分`;
  }
  // 莊家翻牌的動畫要多久：先翻蓋著的牌，再一張一張拿
  const revealTime = () => (S.g ? 800 * (S.g.dealer.cards.length - 1) : 0);
  function drawJack(fresh) {
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    step = null;
    const { dealer, hands, last } = S.g, n = dealer.cards.length;
    const hit = fresh && last && last.what !== 'stand' && ['draw', 'end'].includes(S.ev.kind) ? last.seat : -1;
    if (fresh && S.ev.kind === 'end') {
      const name = dealer.seat < 0 ? '莊家' : dealer.seat === S.you ? '你' : S.seats[dealer.seat].name;
      layJack(1, hit);
      step = `${name}翻牌`;
      for (let k = 2; k <= n; k++) stepTimers.push(setTimeout(() => {
        const t = B.total(dealer.cards.slice(0, k));
        step = k < n ? `${name} ${t} 點，要再拿` : t > 21 ? `${name} ${t} 點，爆牌！` : B.natural(dealer.cards) ? `${name}黑傑克！` : `${name} ${t} 點`;
        layJack(k, -1, true);
        Sfx.play(1);
        drawActions();
      }, 800 * (k - 1)));
      return;
    }
    layJack(n, hit);
    // show：莊家打開幾張；hitSeat：剛拿牌的人
    function layJack(show, hitSeat, pop) {
      const box = $('played'), hole = n && show < 2;
      box.className = 'jack';
      const spot = (cls, name, pts, cards, isNew, extra) => {
        const e = el('div', cls), row = el('div', 'jcards'), cap = el('small');
        cap.append(el('span', '', name), el('b', '', pts));
        cards.forEach((c, i) => { const x = cardEl(c); if (isNew && i === cards.length - 1) x.classList.add('new'); row.append(x); });
        if (extra) row.append(extra);
        e.append(cap, row);
        return e;
      };
      const seen = dealer.cards.slice(0, show);
      const back = hole ? el('div', 'card back') : null;
      if (back) back.setAttribute('aria-label', '蓋著的牌');
      const who = dealer.seat < 0 ? '莊家' : `莊家 ${dealer.seat === S.you ? '你' : S.seats[dealer.seat].name}`;
      const others = [3, 2, 1].map(pos => (base() + pos) % 4).filter(i => i !== dealer.seat);
      box.replaceChildren(
        spot('banker', who, n && !hole ? `${B.total(seen)} 點` : '', seen, pop, back),
        ...(n ? others.map(i => {
          const t = B.total(hands[i]);
          const e = spot('spot' + (t > 21 ? ' bust' : '') + (S.turn === i ? ' on' : ''), S.seats[i].name, t > 21 ? '爆牌' : B.natural(hands[i]) ? '黑傑克' : `${t} 點`, hands[i], i === hitSeat);
          return e;
        }) : []));
      box.style.setProperty('--n', others.length);
      box.classList.toggle('empty', !n);
      fitJack();
    }
  }
  // 依中間的空間決定牌的大小；張數多的那一家自己重疊
  function fitJack() {
    const box = $('played'), H = $('center').clientHeight - $('msg').offsetHeight - 8, ch = $('hand').clientHeight - 16;
    if (matchMedia('(orientation: landscape)').matches) {   // 橫拿：莊家和其他三家排成一排，一格至少放得下兩張
      const spot = box.querySelector('.spot') || box.firstChild, s = Math.min(0.9, (H - 22) / ch, (spot.clientWidth / 2 - 3) / 0.7 / ch).toFixed(3);
      box.style.setProperty('--s', s);
      box.style.setProperty('--s2', s);
    } else {
      const room = Math.max(60, H - 44);   // 兩行名字
      box.style.setProperty('--s', Math.min(0.8, room * 0.56 / ch).toFixed(3));
      box.style.setProperty('--s2', Math.min(0.62, room * 0.44 / ch).toFixed(3));
    }
    box.querySelectorAll('.jcards').forEach(r => {
      const n = r.children.length, w = n && parseFloat(getComputedStyle(r.firstChild).width), W = r.getBoundingClientRect().width;
      r.style.setProperty('--gap', `${n > 1 ? Math.min(4, (W - w * n) / (n - 1)) : 0}px`);
    });
  }
  function drawJackHand(fresh) {
    const cards = S.g.hands[base()] || [];
    $('hand').replaceChildren(...cards.map((c, i) => {
      const slot = el('div', 'slot' + (i === cards.length - 1 ? ' end' : '')), b = cardEl(c);
      slot.style.setProperty('--i', i);
      slot.append(b);
      return slot;
    }));
    if (fresh && S.g.last && S.g.last.seat === base() && S.g.last.what !== 'stand' && ['draw', 'end'].includes(S.ev.kind)) $('hand').lastChild.firstChild.classList.add('new');
  }
  function drawJackActions() {
    const g = S.g, bet = passing(), mine = myTurn();
    for (const id of ['sortBtn', 'bestBtn']) $(id).hidden = true;
    for (const id of ['hintBtn', 'passBtn', 'playBtn', 'dblBtn']) $(id).hidden = !!bet;
    $('actions').hidden = S.you < 0 || S.you === g.dealer.seat;
    $('bets').hidden = !bet;
    if (bet) $('bets').replaceChildren(...B.BETS.map(n => {
      const b = el('button', S.g.bets[S.you] === n ? 'primary' : '', `押 ${n}`);
      b.disabled = !picking() || n > g.chips[S.you];
      b.onclick = () => { $('bets').querySelectorAll('button').forEach(x => { x.disabled = true; }); sendMsg({ t: 'pick', cards: n, turnId: S.turnId }); };
      return b;
    }));
    $('passBtn').textContent = '停牌';
    $('playBtn').textContent = '要牌';
    $('passBtn').disabled = $('playBtn').disabled = $('hintBtn').disabled = !mine;
    $('dblBtn').disabled = !mine || g.hands[S.you].length !== 2 || g.chips[S.you] < g.bets[S.you] * 2;
    let text = '';
    if (S.phase === 'playing') {
      const me = S.you >= 0 ? g.hands[S.you] : [], t = B.total(me);
      if (bet) text = S.you < 0 ? '大家正在下注' : S.you === g.dealer.seat ? '這局你當莊家，等大家下注' : picking() ? `你有 ${g.chips[S.you]} 分，要押多少？` : `押了 ${g.bets[S.you]} 分，等其他人`;
      else if (mine) text = `你 ${B.count(me).soft && t < 21 ? `${t - 10} 或 ${t}` : t} 點，要牌還是停牌？`;
      else text = `輪到 ${S.seats[S.turn].name}`;
      if (!bet && !mine && S.you >= 0 && S.you !== g.dealer.seat) text += t > 21 ? '，你爆牌了' : B.natural(me) ? '，你是黑傑克！' : '';
      if (!bet && S.you >= 0 && S.you === g.dealer.seat) text += '，最後由你翻牌';
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    $('msg').textContent = step || text;
    $('msg').classList.toggle('mine', (mine || picking()) && !step);
    fitJack();
  }

  // ===== 吹牛 =====
  const say = r => R.RANKS[r];
  const NUM = ['', '一', '兩', '三', '四'];
  function drawBluff(fresh) {
    const box = $('played'), { pile, claim, rank, reveal } = S.g, who = i => (i === S.you ? '你' : S.seats[i].name);
    box.className = 'bluff';
    fitBluff();
    if (reveal) {   // 剛剛有人抓：把那一手翻開給大家看，直到下一個人出牌
      const row = el('div', 'open'), text = el('div', 'verdict' + (reveal.lied ? ' lie' : ''));
      for (const c of reveal.cards) { const x = cardEl(c); if (L.rank(c) !== reveal.rank) x.classList.add('hit'); if (fresh && ['caught', 'end'].includes(S.ev.kind)) x.classList.add('new'); row.append(x); }
      text.append(el('b', '', reveal.lied ? '說謊！' : '是真的！'), el('small', '', `${who(reveal.catcher)}抓${who(reveal.seat)}，${who(reveal.loser)}收 ${reveal.n} 張`));
      box.replaceChildren(row, text);
      return;
    }
    const back = el('div', 'card back' + (pile ? '' : ' ghost') + (fresh && S.ev.kind === 'claim' ? ' new' : ''));
    if (pile) back.append(el('b', '', pile));
    back.setAttribute('aria-label', `桌上蓋著 ${pile} 張`);
    const talk = el('div', 'talk');
    if (claim) talk.append(el('small', '', `${who(claim.seat)}說`), el('b', '', `${NUM[claim.n]}張 ${say(rank)}`));
    else talk.append(el('small', '', S.turn >= 0 ? `${who(S.turn)}先出，說什麼都可以` : ''));
    box.replaceChildren(back, talk);
  }
  function fitBluff() {
    const H = $('center').clientHeight - $('msg').offsetHeight - 8, ch = $('hand').clientHeight - 16, n = S.g.reveal ? S.g.reveal.cards.length : 1;
    $('played').style.setProperty('--s', Math.max(0.35, Math.min(0.72, H / ch, ($('center').clientWidth - 150) / n / 0.75 / ch)).toFixed(2));
  }
  function drawBluffActions() {
    const hold = passing(), g = S.g, mine = myTurn(), lead = mine && g.rank === null, n = selected.size;
    $('actions').hidden = S.you < 0;
    $('sortBtn').hidden = $('hintBtn').hidden = !!hold;
    $('passBtn').hidden = false;
    $('passBtn').textContent = hold ? '放過' : 'Pass';
    $('playBtn').textContent = hold ? '抓！' : '出牌';
    $('playBtn').classList.toggle('grab', !!hold);
    $('passBtn').disabled = hold ? !picking() : !mine || lead;
    $('playBtn').disabled = hold ? !picking() : !mine || !n;
    $('hintBtn').disabled = !mine;
    let text = '';
    if (S.phase === 'playing') {
      const name = i => (i === S.you ? '你' : S.seats[i].name);
      if (hold) text = hold.seat === S.you ? '等大家決定要不要抓你' : picking() ? `要抓${name(hold.seat)}嗎？` : S.you < 0 ? '大家正在決定要不要抓' : '放過了，等其他人';
      else if (!mine) text = `輪到 ${name(S.turn)}${g.rank === null ? '，重新開始' : `，要跟 ${say(g.rank)}`}`;
      else if (lead) text = n ? `出這 ${n} 張，按「出牌」再選要說什麼` : '你先出，選 1 到 4 張';
      else {
        const real = [...selected].filter(c => L.rank(c) === g.rank).length;
        text = !n ? `輪到你，跟 ${say(g.rank)}，或按 Pass` : `會說「${NUM[n]}張 ${say(g.rank)}」${real === n ? '' : real ? `，其中 ${n - real} 張是假的` : '，都是假的'}`;
      }
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    $('msg').textContent = text;
    $('msg').classList.toggle('mine', mine || picking());
  }
  // 這一輪第一個出：選完牌，再選要說的點數
  function askRank() {
    const cards = [...selected], real = new Set(cards.map(L.rank));
    $('rankTitle').textContent = `這 ${cards.length} 張要說是什麼？`;
    $('rankBtns').replaceChildren(...[11, 12, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(r => {
      const b = el('button', real.has(r) ? 'real' : '', say(r));
      b.onclick = () => { $('rankDlg').close(); if (myTurn()) playCard({ rank: r }); };
      return b;
    }));
    $('rankDlg').showModal();
  }
  const bluffReact = what => { $('playBtn').disabled = $('passBtn').disabled = true; sendMsg({ t: 'react', what, turnId: S.turnId }); };

  // ===== 瘋狂八點：牌堆、桌上的牌、現在的花色 =====
  const SUIT = ['梅花', '方塊', '紅心', '黑桃'];
  function drawEights(fresh) {
    const box = $('played'), { top, suit, stock } = S.g, back = el('div', 'card back'), c = cardEl(top), now = el('div', 'suitnow' + (suit === 1 || suit === 2 ? ' red' : ''));
    box.className = 'nines eights';
    box.style.removeProperty('--s');
    back.append(el('b', '', stock));
    back.setAttribute('aria-label', `牌堆剩 ${stock} 張`);
    if (fresh && ['put', 'end'].includes(S.ev.kind)) c.classList.add('new');
    now.append(el('b', '', R.SUITS[suit] + '\uFE0E'), el('small', '', `現在是${SUIT[suit]}`));
    box.replaceChildren(back, c, now);
  }
  function askSuit() {
    const [card] = selected, best = E.bestSuit(S.hand.filter(c => c !== card));
    $('suitBtns').replaceChildren(...[3, 2, 1, 0].map(s => {
      const b = el('button', (s === 1 || s === 2 ? 'red' : '') + (s === best ? ' real' : '')), n = S.hand.filter(c => c !== card && !E.wild(c) && E.suit(c) === s).length;
      b.append(el('b', '', R.SUITS[s] + '\uFE0E'), el('small', '', `${SUIT[s]}　你有 ${n} 張`));
      b.onclick = () => { $('suitDlg').close(); if (myTurn()) playCard({ suit: s }); };
      return b;
    }));
    $('suitDlg').showModal();
  }

  // ===== 海盜合約：先選要贏幾輪，再像傷心小棧一樣一輪一輪出 =====
  let bid = null;         // 還沒送出的宣告
  function contractNote(i) {
    const g = S.g;
    if (g.passing) return g.passing.done[i] ? '宣告好了' : '想合約中';
    const n = g.bids[i] - g.won[i];
    return `贏 ${g.won[i]}／${g.bids[i]}${n === 0 ? ' ✓' : n < 0 ? ' 超過' : ''}`;
  }
  function drawContract(fresh) {
    if (!S.g.passing) { bid = null; drawHearts(fresh); return; }
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    step = null;
    const box = $('played'), now = S.g.mine !== null ? S.g.mine : bid;
    box.className = 'bidding';
    box.style.removeProperty('--s');
    box.replaceChildren(...(S.you < 0 ? [] : Array.from({ length: 14 }, (_, n) => {
      const b = el('button', '', n);
      b.setAttribute('aria-pressed', n === now);
      b.setAttribute('aria-label', `贏 ${n} 輪`);
      b.disabled = !picking();
      b.onclick = () => { bid = n; drawContract(); drawActions(); };
      return b;
    })));
  }
  function drawContractActions() {
    const g = S.g, mine = myTurn(), c = [...selected][0], can = S.phase === 'playing' && !g.passing && S.you >= 0 ? C.legal(S.hand, g.trick) : [];
    $('actions').hidden = S.you < 0;
    $('passBtn').hidden = true;
    $('hintBtn').disabled = !mine && !picking();
    $('playBtn').textContent = g.passing ? '宣告' : '出牌';
    $('playBtn').disabled = g.passing ? !picking() || bid === null : !mine || c === undefined || !can.includes(c);
    let text = '';
    if (S.phase === 'playing') {
      const sum = g.bids ? g.bids.reduce((a, b) => a + b) : 0;
      if (g.passing) text = S.you < 0 ? '大家正在宣告' : !picking() ? `你宣告 ${g.mine} 輪，等其他人` : bid === null ? '這局你要贏幾輪？' : `剛好贏 ${bid} 輪，得 ${C.score(bid, bid)} 分`;
      else {
        const lead = g.trick[0], need = S.you >= 0 ? g.bids[S.you] - g.won[S.you] : 0, left = need > 0 ? `還要贏 ${need} 輪` : need === 0 ? '贏夠了，別再贏' : `多贏 ${-need} 輪了`;
        if (mine && c !== undefined && !can.includes(c)) text = `要跟${SUIT[C.suit(lead.card)]}`;
        else if (mine) text = `${!lead ? '你先出' : can.some(x => C.suit(x) === C.suit(lead.card)) ? `輪到你，跟${SUIT[C.suit(lead.card)]}` : '沒有這個花色，可以砍或丟牌'}・${left}`;
        else text = `輪到 ${S.seats[S.turn].name}・大家共宣告 ${sum}／13 輪`;
      }
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    $('msg').textContent = step || text;
    $('msg').classList.toggle('mine', (mine || picking()) && !step);
    if (!g.passing) fitCross();
  }

  function drawHand(fresh) {
    if (kind === 'twentyone') return drawJackHand(fresh);
    if (drag && drag.on) return;   // 正在拖牌，放開後再重畫
    $('hand').classList.remove('deal');   // 發牌動畫只在剛發牌時播
    const val = kind === 'bigtwo' ? c => c : kind === 'hearts' || kind === 'contract' ? c => H.val(c) * 4 + R.suit(c) : c => P.val(c) * 4 + R.suit(c);   // 傷心小棧 A 最大，其他遊戲 A 最小
    const can = !myTurn() || kind === 'bigtwo' || kind === 'bluff' ? null : kind === 'sevens' || ['nines', 'hearts', 'eights', 'contract'].includes(kind) ? playable() : S.hand.filter(c => P.takes(c, S.g.table).length);
    const auto = S.hand.slice().sort((a, b) => (bySuit ? R.suit(a) - R.suit(b) || val(a) - val(b) : val(a) - val(b)));
    const manual = kind === 'bigtwo' && Array.isArray(order) && S.hand.every(c => order.includes(c));
    const cards = manual ? order.filter(c => S.hand.includes(c)) : auto;
    $('hand').replaceChildren(...cards.map((c, i) => {
      const slot = el('div', 'slot' + (i === cards.length - 1 ? ' end' : '')), b = cardEl(c, 'button');
      slot.style.setProperty('--i', i);
      b.dataset.c = c;
      b.setAttribute('aria-pressed', selected.has(c));
      if (can && can.length && !can.includes(c)) b.classList.add('dim');   // 不能出（撿不到）的牌變暗
      if (kind === 'nines' && N.note(c)) b.append(el('em', '', N.note(c)));
      if (kind === 'eights' && S.g.drawn === c) b.append(el('em', '', '新'));
      if (kind === 'hearts' && S.g.received && S.g.received.includes(c) && !S.g.tricks) b.append(el('em', '', '新'));
      slot.append(b);
      return slot;
    }));
    $('sortBtn').textContent = bySuit ? '按大小排' : '按花色排';
  }

  const must = () => (S.mustClub3 ? R.CLUB3 : null);
  const pick = () => (selected.size ? R.classify([...selected]) : null);

  function drawActions() {
    $('playBtn').classList.remove('grab');
    if (kind === 'twentyone') return drawJackActions();
    $('sortBtn').hidden = $('hintBtn').hidden = $('playBtn').hidden = false;
    $('bets').hidden = $('dblBtn').hidden = true;
    $('bestBtn').hidden = true;
    if (kind === 'bluff') return drawBluffActions();
    if (kind === 'contract') return drawContractActions();
    const big = kind === 'bigtwo';
    const two = kind === 'nines' && myTurn() && selected.size === 1 && N.twoWay([...selected][0]) ? (N.val([...selected][0]) === 10 ? 10 : 20) : 0;
    $('bestBtn').hidden = !big;
    $('passBtn').hidden = !big && kind !== 'sevens' && kind !== 'eights' && !two;
    $('passBtn').textContent = kind === 'eights' ? (myTurn() && S.g.drew === S.you ? 'Pass' : '抽牌') : big ? 'Pass' : two ? `減 ${two}` : '蓋牌';
    $('playBtn').textContent = two ? `加 ${two}` : picking() ? '傳牌' : '出牌';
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
      const on = S.table ? `${S.table.seat === S.you ? '你' : isMate(S.table.seat) ? '隊友' : S.seats[S.table.seat].name}的${R.TYPE_NAME[S.table.type]}` : '';
      if (mine) {
        if (selected.size && !p) text = '這不是可以出的牌型';
        else if (S.mustClub3 && !(p && selected.has(R.CLUB3))) text = '你先出，要包含梅花 3';
        else if (p && S.table && !R.beats(p, S.table)) text = `壓不過${on}`;
        else if (p) text = R.TYPE_NAME[p.type];
        else if (!S.table) text = '你先出，牌型不限';
        else text = getHints().plays.length ? `輪到你，壓${on}` : `沒有牌能壓${on}，請按 Pass`;
      } else text = on ? `${on}，輪到 ${name}` : `${name} 先出`;
      const place = (S.finished || []).indexOf(S.you) + 1;
      if (place) text = `你是第 ${place} 名。${text}`;
      if (S.you < 0) text += '（旁觀中，下一局有電腦或空位就能加入）';
    }
    msg.textContent = text;
    msg.classList.toggle('mine', mine);
  }

  // 現在能出的牌（大老二以外）
  function playable() {
    if (kind === 'sevens') return V.legal(S.g.piles, S.hand);
    if (kind === 'nines') return N.legal(S.g.total, S.hand);
    if (kind === 'hearts') return H.legal(S.hand, S.g.trick, S.g.broken, !S.g.tricks);
    if (kind === 'eights') return E.legal(S.hand, S.g.top, S.g.suit);
    if (kind === 'contract') return C.legal(S.hand, S.g.trick);
    return S.hand;
  }
  function drawPicking() {
    const p = S.g.passing, name = S.you < 0 ? '' : S.seats[(S.you + p.to) % 4].name;
    $('actions').hidden = S.you < 0;
    $('playBtn').disabled = !picking() || selected.size !== 3;
    $('hintBtn').disabled = !picking();
    $('msg').textContent = S.you < 0 ? '大家正在選牌' : picking() ? `選 3 張傳給${p.name} ${name}（${selected.size}／3）` : '已經選好，等其他人選牌';
    $('msg').classList.toggle('mine', picking());
  }
  // 大老二以外的遊戲：一次只選一張
  function drawModActions() {
    if (passing()) return drawPicking();
    const mine = myTurn(), c = [...selected][0], name = S.turn >= 0 ? S.seats[S.turn].name : '';
    const can = S.phase === 'playing' ? playable() : [];
    $('actions').hidden = S.you < 0;
    $('playBtn').disabled = !mine || c === undefined || !can.includes(c) || aiming();
    $('passBtn').disabled = !mine || c === undefined || (kind === 'sevens' && can.length > 0);
    if (kind === 'eights') $('passBtn').disabled = !mine;
    if (kind === 'nines' && mine && c !== undefined && N.twoWay(c)) $('playBtn').disabled = N.after(S.g.total, c, 1) === null;
    if (kind === 'nines') drawSeats();   // 選到 5 時，對手的框要變成可以點
    $('hintBtn').disabled = !mine;
    let text = '';
    if (S.phase === 'playing') {
      if (!mine) text = `輪到 ${name}`;
      else if (kind === 'redten') {
        const took = c === undefined ? null : P.takes(c, S.g.table);
        text = !took ? '輪到你，選一張牌出' : took.length ? `可以撿 ${took.map(cardName).join('、')}，共 ${P.sum([c, ...took])} 分` : '這張撿不到，會留在桌上';
      } else if (kind === 'nines') {
        if (c === undefined) text = '輪到你，選一張牌出';
        else if (!can.includes(c)) text = `出 ${cardName(c)} 會超過 99`;
        else if (aiming()) text = '點你要指定的人';
        else if (N.twoWay(c)) text = N.after(S.g.total, c, 1) === null ? '加上去會超過 99，只能減' : '要加還是要減？';
        else text = N.val(c) === 4 ? '迴轉，點數不變' : N.val(c) === 5 || N.val(c) === 11 ? '點數不變' : `出了變成 ${N.after(S.g.total, c)}`;
      } else if (kind === 'eights') {
        const drew = S.g.drew === S.you;
        if (c !== undefined && !can.includes(c)) text = `${cardName(c)} 不能出，要${SUIT[S.g.suit]}、${R.RANKS[E.rank(S.g.top)]} 或 8`;
        else if (c !== undefined) text = E.wild(c) ? '出 8 可以指定花色' : `出 ${cardName(c)}`;
        else if (drew) text = `抽到 ${cardName(S.g.drawn)}，可以出牌，或按 Pass`;
        else text = can.length ? `輪到你，出${SUIT[S.g.suit]}、${R.RANKS[E.rank(S.g.top)]} 或 8` : '沒有牌可以出，請抽牌';
      } else if (kind === 'hearts') {
        const lead = S.g.trick[0];
        if (c !== undefined && !can.includes(c)) text = !lead ? (S.g.tricks ? '還沒有人出過紅心，不能用紅心開頭' : '第一張要出梅花 2') : S.hand.some(x => H.suit(x) === H.suit(lead.card)) ? `要跟${['梅花', '方塊', '紅心', '黑桃'][H.suit(lead.card)]}` : '第一輪不能出紅心和黑桃 Q';
        else if (!lead) text = S.g.tricks ? '你先出' : '你先出，要出梅花 2';
        else text = can.some(x => H.suit(x) === H.suit(lead.card)) ? `輪到你，跟${['梅花', '方塊', '紅心', '黑桃'][H.suit(lead.card)]}` : '沒有這個花色，可以墊別的牌';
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
    if (kind === 'bluff') {   // 一次最多四張，還沒輪到也可以先選
      if (on) selected.delete(c); else if (selected.size < L.MAX) selected.add(c); else { toast('最多選 4 張'); return; }
    } else if (passing() && kind === 'contract') return;   // 還在宣告，不能選牌
    else if (passing()) {   // 傳牌：最多選三張
      if (!picking()) return;
      if (on) selected.delete(c); else if (selected.size < 3) selected.add(c); else { toast('最多選 3 張'); return; }
    } else {
      selected.clear();
      if (!on) selected.add(c);
    }
    $('hand').querySelectorAll('.card').forEach(b => b.setAttribute('aria-pressed', selected.has(Number(b.dataset.c))));
    if (kind === 'redten' && !step) layTable(S.g.table, S.g.stock);
    drawActions();
  }

  // ===== 選牌：點一下選一張。大老二可以按住拖動，自己排順序 =====
  function toggle(btn) {
    const c = Number(btn.dataset.c), on = !selected.has(c);
    if (on) selected.add(c); else selected.delete(c);
    btn.setAttribute('aria-pressed', on);
    drawActions();
  }
  let drag = null;   // { btn, id, x0, on, ... }
  $('hand').addEventListener('pointerdown', e => {
    const b = e.target.closest('.card');
    if (!b || drag || kind === 'twentyone') return;
    if (kind !== 'bigtwo') return choose(Number(b.dataset.c));
    drag = { btn: b, id: e.pointerId, x0: e.clientX, on: false };
  });
  // 開始拖：拖的牌如果已經選取，就把選取的牌整組一起移
  function dragStart() {
    const slots = [...$('hand').children], me = drag.btn.parentElement;
    const mine = drag.btn.getAttribute('aria-pressed') === 'true' ? slots.filter(x => x.firstChild.getAttribute('aria-pressed') === 'true') : [me];
    const left = slots[0].getBoundingClientRect().left, n = slots.length;
    Object.assign(drag, {
      on: true, slots, mine, rest: slots.filter(x => !mine.includes(x)), left, at: mine.indexOf(me),
      pitch: n > 1 ? (slots[n - 1].getBoundingClientRect().left - left) / (n - 1) : 1,
      grab: drag.x0 - me.getBoundingClientRect().left,
    });
    mine.forEach(x => x.classList.add('drag'));
  }
  function dragMove(x) {
    const { slots, mine, rest, left, pitch, at, grab } = drag;
    const to = Math.max(0, Math.min(rest.length, Math.round((x - grab - left) / pitch) - at));
    if (to !== drag.to) {
      drag.to = to;
      const was = rest.map(e => e.getBoundingClientRect().left);
      const list = [...rest.slice(0, to), ...mine, ...rest.slice(to)];
      list.forEach((e, i) => { e.style.order = i; e.classList.toggle('end', i === list.length - 1); });
      drag.list = list;
      // 讓開的牌滑過去，不要用跳的
      rest.forEach((e, i) => { const d = was[i] - e.getBoundingClientRect().left; if (Math.abs(d) > 1) e.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], 120); });
    }
    const base = left + (to + at) * pitch;
    mine.forEach(e => e.style.setProperty('--dx', `${x - grab - base}px`));
  }
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) { if (Math.abs(e.clientX - drag.x0) < 8 || $('hand').children.length < 2) return; dragStart(); }
    dragMove(e.clientX);
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) { if (t === 'pointerup' && d.btn.isConnected) toggle(d.btn); return; }
    if (t === 'pointerup' && d.list) setOrder(d.list.map(x => Number(x.firstChild.dataset.c)));
    if (S && S.phase !== 'lobby') drawHand();   // 拖的時候手牌可能有變，照最新的重畫
  });
  $('hand').addEventListener('click', e => {   // 鍵盤操作
    const b = e.target.closest('.card');
    if (b && e.detail === 0 && kind !== 'bigtwo') choose(Number(b.dataset.c));
    else if (b && e.detail === 0) toggle(b);
  });

  function getHints() {
    if (!hints) {
      hints = R.adviseSeat(S.hand, S.table, must(), S.seats.map(s => s.count), S.you, S.team);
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
  const jackDo = what => { for (const id of ['passBtn', 'playBtn', 'dblBtn']) $(id).disabled = true; sendMsg({ t: 'play', do: what, turnId: S.turnId }); };
  $('dblBtn').onclick = () => jackDo('double');
  $('hintBtn').onclick = () => {
    if (kind === 'contract') {
      if (passing()) { bid = C.adviseBid(S.hand, S.you, 120); drawContract(); drawActions(); return; }
      const m = C.think({ ...S.g, hand: S.hand, seat: S.you }, 120);
      m.step();
      selected.clear();
      choose(m.best());
      return;
    }
    if (kind === 'bluff') {   // 只提示真的牌：要不要說謊自己決定
      const r = S.g.rank, best = r === null ? L.auto({ rank: null }, [S.hand], 0, true).cards : S.hand.filter(c => L.rank(c) === r);
      selected.clear();
      for (const c of best) selected.add(c);
      if (!best.length) toast(`你沒有 ${say(r)}，可以 Pass，也可以說謊`, 2600);
      drawHand();
      drawActions();
      return;
    }
    if (kind === 'twentyone') {
      const h = S.g.hands[S.you], best = B.advise(h, S.g.dealer.cards[0], !$('dblBtn').disabled);
      toast(`建議${{ hit: '要牌', stand: '停牌', double: '加倍' }[best]}`, 2600);
      return;
    }
    if (kind !== 'bigtwo') {
      if (passing()) { selected.clear(); for (const c of H.advisePick(S.hand)) selected.add(c); drawHand(); drawActions(); return; }
      if (kind === 'eights' && !playable().length) { toast('沒有牌可以出，請抽牌'); return; }
      if (!hints) { hintAt = 0; hints = kind === 'eights' ? E.advise(S.hand, S.g.top, S.g.suit) : kind === 'nines' ? N.advise(S.hand, S.g.total, S.g.out, S.you).filter((h, i, a) => a.findIndex(x => x.card === h.card) === i) : kind === 'hearts' ? H.advise(S.hand, S.g.trick, S.g.broken, !S.g.tricks, []) : kind === 'sevens' ? V.advise(S.hand, S.g.piles) : P.advise(S.hand, S.g.table, []); }
      selected.clear();
      choose(hints[hintAt++ % hints.length].card);
      return;
    }
    const h = getHints();
    selected.clear();
    if (h.plays.length) {
      if (h.pass && hintAt === 0) toast(S.table && isMate(S.table.seat) ? '這是隊友的牌，可以 Pass 讓他' : '可以壓，但先 Pass 留牌可能比較好');
      for (const c of h.plays[hintAt++ % h.plays.length].cards) selected.add(c);
    }
    drawHand();
    drawActions();
  };
  $('bestBtn').onclick = () => {
    const groups = R.arrange(S.hand), n = {};
    if (!groups.length) return;
    setOrder(groups.flat());
    for (const x of groups) { const t = R.TYPE_NAME[R.classify(x).type]; n[t] = (n[t] || 0) + 1; }
    drawHand();
    toast(`共 ${groups.length} 手：${Object.entries(n).map(([t, k]) => (k > 1 ? `${t} ${k}` : t)).join('、')}`, 2600);
  };
  $('sortBtn').onclick = () => { bySuit = !bySuit; setOrder(null); store.set('sort', bySuit ? 'suit' : 'rank'); drawHand(); };
  function playCard(opt) {
    if (picking()) { sendMsg({ t: 'pick', cards: [...selected], turnId: S.turnId }); selected.clear(); return; }
    $('playBtn').disabled = true;
    sendMsg({ t: 'play', cards: [...selected], turnId: S.turnId, ...opt });
  }
  $('playBtn').onclick = () => {
    if (kind === 'bluff' && passing()) { bluffReact('catch'); return; }
    if (kind === 'bluff' && S.g.rank === null) { askRank(); return; }
    if (kind === 'eights' && E.wild([...selected][0])) { askSuit(); return; }
    if (kind === 'contract' && passing()) { $('playBtn').disabled = true; sendMsg({ t: 'pick', cards: bid, turnId: S.turnId }); return; }
    if (kind === 'twentyone') jackDo('hit'); else playCard();
  };
  $('passBtn').onclick = () => { if (kind === 'bluff' && passing()) { bluffReact('let'); return; } if (kind === 'twentyone') { jackDo('stand'); return; } if (kind === 'nines') { playCard({ sign: -1 }); return; } const cards = [...selected]; $('passBtn').disabled = true; selected.clear(); drawHand(); sendMsg({ t: 'pass', cards, turnId: S.turnId }); };

  // ===== 倒數 =====
  setInterval(() => {
    if (!S || S.phase !== 'playing' || S.paused) return;
    const left = Math.max(0, deadline - performance.now()), sec = Math.ceil(left / 1000);
    const clocks = document.querySelectorAll('.turn .clock');
    if (!clocks.length) return;
    clocks.forEach(e => { e.textContent = sec; });
    document.querySelectorAll('.turn .fuse').forEach(e => {
      e.style.transform = `scaleX(${left / S.turnTime})`;
      e.classList.toggle('late', sec <= 5);
    });
    if ((myTurn() || picking()) && sec <= 5 && sec > 0 && sec !== lastTick) { lastTick = sec; Sfx.tick(); }
  }, 200);

  // ===== 暫停：整桌一起停，誰都可以按繼續 =====
  function drawPause() {
    const p = S.paused, d = $('pauseDlg');
    $('pauseBtn').hidden = S.phase !== 'playing' || S.you < 0;
    if (!p) { if (d.open) d.close(); return; }
    $('pauseText').textContent = `${p.seat === S.you ? '你' : p.name}暫停了遊戲`;
    $('pauseNote').textContent = S.you < 0 ? '等他們按繼續。' : p.seat === S.you ? '可以先離開，牌會留著。回來後按「繼續遊戲」。' : `等 ${p.name} 回來，再按「繼續遊戲」。`;
    $('resumePlay').hidden = S.you < 0 && !S.isHost;
    if (d.open) return;
    for (const x of ['menuDlg', 'confirmDlg', 'rankDlg', 'suitDlg']) if ($(x).open) $(x).close();
    d.showModal();
  }
  $('pauseBtn').onclick = () => sendMsg({ t: 'pause', on: true });
  $('resumePlay').onclick = () => sendMsg({ t: 'pause', on: false });
  $('pauseDlg').addEventListener('cancel', e => e.preventDefault());
  $('pauseDlg').addEventListener('close', () => { if (S && S.paused && !$('pauseDlg').open) $('pauseDlg').showModal(); });   // 按手機的返回鍵也不會關掉

  // ===== 慶祝：每局的贏家、離開房間時的總冠軍 =====
  const PARTY = ['bigtwo'];   // 哪些遊戲有慶祝
  let partying = false;   // 正在慶祝（或等著慶祝），先不要跳出分數
  function celebrate() {
    if (!S || S.phase !== 'ended' || !partying) return;
    const r = S.result, wins = r.winners || [r.winner], mine = wins.includes(S.you), ms = wins.every(i => r.rows[i].bot) ? 2300 : 3800;
    for (const d of ['menuDlg', 'confirmDlg', 'scoreDlg']) if ($(d).open) $(d).close();
    Sfx.cheer(ms);
    Fx.party({ title: mine ? (wins.length > 1 ? '你們贏了這局！' : '你贏了這局！') : '這局的贏家', names: wins.map(i => r.rows[i].name), ms, done: () => { partying = false; if (S && S.phase === 'ended') showEnd(); } });
  }
  function finale(boards, k, note) {
    if (!boards.length) return;
    const list = boards.slice().sort((a, b) => (b.kind === k) - (a.kind === k)), rows = ranked(list[0].rows), top = rows.filter(r => r.place === 1);
    const show = () => showScores(list, '最後排名', note, '確定');
    if (!PARTY.includes(list[0].kind) || top.length === rows.length) { show(); return; }   // 沒有慶祝的遊戲，或大家同分
    Sfx.cheer(3800);
    Fx.party({ title: `${KIND[list[0].kind]}總冠軍・${top[0].score} 分`, names: top.map(r => r.name), ms: 3800, done: show });
  }

  // ===== 結算 =====
  function showEnd() {
    if (S.phase !== 'ended') return;
    const r = S.result, sign = n => (n > 0 ? '+' : '') + n;
    const wins = r.winners || [r.winner];
    const mineRow = kind === 'twentyone' && S.you >= 0 ? r.rows[S.you] : null;
    if (kind === 'twentyone') $('endTitle').textContent = !mineRow ? '這局結束' : mineRow.delta > 0 ? `你贏了 ${mineRow.delta} 分！` : mineRow.delta < 0 ? `你輸了 ${-mineRow.delta} 分` : '不輸不贏';
    else if (teamed()) $('endTitle').textContent = S.you < 0 ? `${wins.map(i => r.rows[i].name).join('、')} 贏了這局` : wins.includes(S.you) ? '你們這隊贏了！' : '對手贏了這局';
    else $('endTitle').textContent = wins.length === 1 && wins[0] === S.you ? '你贏了！' : kind === 'bigtwo' && S.you >= 0 ? `你是第 ${r.rows[S.you].pts} 名` : `${wins.map(i => (i === S.you ? '你' : r.rows[i].name)).join('、')} 贏了這局`;
    $('endRows').replaceChildren(...r.rows.slice().sort((a, b) => b.delta - a.delta).map(x => {
      const row = el('div', 'erow' + ((kind === 'twentyone' ? x.delta > 0 : wins.includes(x.seat)) ? ' win' : '')), cards = el('div', 'left-cards');
      if (kind === 'contract') cards.textContent = `宣告 ${x.note}，贏 ${x.pts}${x.note === x.pts ? '，剛好！' : ''}`;
      else if (kind === 'bluff') cards.textContent = x.pts ? `剩 ${x.pts} 張 ` : '出完了';
      else if (kind === 'eights') cards.textContent = x.hand.length ? `剩 ${x.pts} 點 ` : '出完了';
      else if (kind === 'twentyone') {
        const d = B.total(S.g.dealer.cards);
        cards.append(x.note === 'banker' ? `莊家 ${d > 21 ? '爆牌' : `${d} 點`} ` : `${{ blackjack: '黑傑克', bust: '爆牌' }[x.note] || `${x.pts} 點`}，押 ${S.g.bets[x.seat]} `);
      } else if (kind === 'redten') cards.append(el('b', '', `${x.pts} 分　`));
      else if (kind === 'nines') cards.textContent = x.pts === 1 ? '留到最後' : `第 ${x.pts} 名`;
      else if (kind === 'hearts') cards.textContent = r.moon === x.seat ? '全部吃到！' : x.hand.length ? '吃到 ' : '沒有吃到分數';
      else if (kind === 'sevens') cards.textContent = x.hand.length ? '蓋了 ' : '沒有蓋牌';
      else if (teamed()) cards.textContent = x.left ? '剩 ' : `第 ${x.pts} 名`;   // 有一隊都出完就結束，還有牌的人不分名次
      else cards.textContent = `第 ${x.pts} 名${x.left ? '，剩 ' : ''}`;
      for (const c of x.hand) cards.append(el(R.suit(c) === 1 || R.suit(c) === 2 ? 'i' : 'span', '', R.SUITS[R.suit(c)] + '\uFE0E' + R.RANKS[R.rank(c)]), ' ');
      row.append(el('b', '', x.name + (x.seat === S.you ? '（你）' : isMate(x.seat) ? '（隊友）' : '')), cards, el('div', 'delta', sign(x.delta)), el('div', 'total', `共 ${x.total}`));
      return row;
    }));
    if (kind === 'twentyone' && S.g.dealer.seat < 0) {   // 電腦莊家的牌放在第一行
      const row = el('div', 'erow'), cards = el('div', 'left-cards', `${B.total(S.g.dealer.cards) > 21 ? '爆牌' : B.natural(S.g.dealer.cards) ? '黑傑克' : `${B.total(S.g.dealer.cards)} 點`} `);
      for (const c of S.g.dealer.cards) cards.append(el(R.suit(c) === 1 || R.suit(c) === 2 ? 'i' : 'span', '', cardName(c)), ' ');
      row.append(el('b', '', '莊家'), cards);
      $('endRows').prepend(row);
    }
    $('nextBtn').hidden = $('endLobbyBtn').hidden = !S.isHost;
    $('endWait').hidden = S.isHost;
    for (const d of ['menuDlg', 'confirmDlg', 'scoreDlg']) if ($(d).open) $(d).close();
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
    if (b) b.textContent = { solo: '離開', host: '關閉房間', guest: '離開房間' }[mode];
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
  // 轉手機或視窗大小改變：桌上的牌重新算大小（正在播出牌動畫時也要）
  addEventListener('resize', () => {
    if (!S || S.phase === 'lobby') return;
    fitBoard();
    if (kind === 'redten') fitCards($('played'), $('played').children.length);
    if (kind === 'hearts' || (kind === 'contract' && !S.g.passing)) fitCross();
    if (kind === 'twentyone') fitJack();
    if (kind === 'bluff') fitBluff();
  });
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });

  const canFull = !!document.documentElement.requestFullscreen;
  const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
  async function goFull() {
    try {
      await document.documentElement.requestFullscreen();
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
  const joinMsg = () => ({ t: 'join', name: store.get('name') || '', token, v: window.BIGTWO.version });

  function enter(how, arg) {
    if (net) return;
    mode = how;
    if (how === 'lan') net = window.Net.lan(joinMsg(), callbacks);
    if (how === 'solo' || how === 'host') net = window.Net.host(joinMsg(), callbacks, { online: how === 'host', saved: arg, kind, level, team, banker });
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
    setTimeout(refresh, 1000);   // 等關閉房間的訊息送出去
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
    if (save) $('resumeBtn').textContent = save.room ? `回到房間 ${save.room}` : save.online ? '回到剛才的房間' : `接著上次的${KIND[save.game.kind || 'bigtwo'] || '牌局'}`;
    show('home');
  }
  function showJoin(byCode) {
    $('joinTitle').textContent = byCode ? '加入房間' : KIND[kind];
    $('mainBtns').hidden = byCode;
    $('guestBtns').hidden = !byCode;
    const levels = () => drawLevels('joinLevels', kind, { level, team, banker }, levels);
    $('joinLevels').hidden = byCode || !hasLevels(kind);
    levels();
    show('join');
  }

  // 結束遊戲：網頁不一定能關掉自己（iPhone、一般瀏覽器分頁會被擋），關不掉就告訴使用者怎麼關
  if (!LAN) $('quitBtn').onclick = async () => {
    if (net) backToStart();
    window.Net.dropSave();
    session.set(null);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    window.close();
    setTimeout(() => { if (!window.closed && document.visibilityState === 'visible') toast('這裡無法自動關閉，請按返回鍵或滑掉 App', 4000); }, 500);
  };

  // ===== 自動更新 =====
  // 新版裝好就換上去。牌局在這支手機裡跑的時候（房主、和電腦打）不能重新整理，等離開後再換；朋友重新整理會自動連回來
  const DRAFT = 'bigtwo.draft';
  let stale = false, told = false;
  function checkUpdate() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  }
  function refresh() {
    if (!stale) return;
    if (mode === 'host' || mode === 'solo') {
      if (!told) { told = true; toast('有新版本，離開牌局後會自動更新', 4000); }
      return;
    }
    if ($('scoreDlg').open || !$('party').hidden) return;   // 正在慶祝或看最後排名，關掉後再換
    if (!net && !$('join').hidden) {  // 正在輸入名字或房號：換完回到同一個畫面
      try { sessionStorage.setItem(DRAFT, JSON.stringify({ byCode: $('mainBtns').hidden, kind, name: $('nameInput').value, room: $('roomInput').value })); } catch {}
    }
    stale = false;
    location.reload();
  }
  $('scoreDlg').addEventListener('close', () => { if (!net) refresh(); });

  let invited = null;
  $('nameInput').value = store.get('name') || '';
  if (!LAN) $('iosHint').hidden = !/iPhone|iPad/.test(navigator.userAgent) || installed;

  if (LAN) {
    show('join');
    $('joinForm').onsubmit = e => { e.preventDefault(); if (takeName()) enter('lan'); };
    if (session.get() && store.get('name')) enter('lan');
  } else {
    const q = new URLSearchParams(location.search).get('room');
    if (window.Net.ROOM.test(q || '')) {
      invited = q;
      history.replaceState(null, '', location.pathname);
    }
    $('roomInput').value = invited || (window.Net.ROOM.test(store.get('room')) ? store.get('room') : '');
    document.querySelectorAll('.pick').forEach(b => { b.onclick = () => { kind = b.dataset.kind; showJoin(false); }; });
    $('codeBtn').onclick = () => showJoin(true);
    $('backBtn').onclick = () => { if (net) backToStart(); invited = null; showStart(); };
    $('joinForm').onsubmit = e => {
      e.preventDefault();
      if ($('guestBtns').hidden) { $('hostBtn').click(); return; }   // 在名字欄按 Enter
      const r = $('roomInput').value.trim();
      if (!window.Net.ROOM.test(r)) { toast('房號是 1 到 9 的一個數字'); $('roomInput').focus(); return; }
      if (takeName()) { invited = null; enter('guest', r); }
    };
    $('soloBtn').onclick = () => { if (takeName()) { enter('solo'); sendMsg({ t: 'start' }); } };
    $('hostBtn').onclick = () => { if (takeName()) enter('host'); };
    const resume = () => { const s = window.Net.savedGame(); if (s) enter(s.room || s.online ? 'host' : 'solo', s); };
    $('resumeBtn').onclick = () => { if (store.get('name')) resume(); };
    document.querySelectorAll('.leaveBtn').forEach(b => {
      b.onclick = () => {
        if ($('menuDlg').open) $('menuDlg').close();
        // 離開前顯示最後一次排名
        const out = () => { const last = S ? S.boards : [], k = kind; backToStart(); finale(last, k, ''); };
        if (mode === 'solo') { if (S && S.phase === 'lobby') out(); else confirmThen('離開後，這場牌局和分數都會清掉。', '離開', out); }
        else if (mode === 'host') confirmThen('房間會關閉，所有人都會離開，分數會清掉。', '關閉房間', out);
        else confirmThen('離開後由電腦代打。用同一個房號可以再回來。', '離開房間', out);
      };
    });
    showStart();
    // 同一個分頁重新整理：直接回到剛才的牌局
    const was = session.get();
    if (was && !invited && store.get('name')) { if (was.mode !== 'guest') resume(); else if (window.Net.ROOM.test(was.room)) enter('guest', was.room); }

    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT));
      sessionStorage.removeItem(DRAFT);
      if (d && !net && d.kind in KIND) { kind = d.kind; $('nameInput').value = d.name; $('roomInput').value = d.room; showJoin(d.byCode); }
    } catch {}

    // 安裝成 App
    let prompt = null;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('installBtn').hidden = false; });
    addEventListener('appinstalled', () => { $('installBtn').hidden = true; });
    $('installBtn').onclick = async () => { $('installBtn').hidden = true; if (prompt) { prompt.prompt(); prompt = null; } };
    if ('serviceWorker' in navigator) {
      let had = !!navigator.serviceWorker.controller;   // 第一次安裝不用重新整理
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { stale = true; refresh(); } had = true; });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
    }
  }
})();
