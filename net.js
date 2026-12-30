// 連線層：畫面（game.js）只管送出和收到訊息，不用知道資料怎麼傳
//   lan   Termux 區域網路版，用 WebSocket 連伺服器
//   host  房主：牌局核心就在這支手機裡跑；有房號時，朋友用 WebRTC（PeerJS）連進來
//   guest 朋友：用房號連到房主的手機
// cb：{ message(訊息), status(文字 或 null), room(房號或 null, 是否連上配對服務, 是否 1~9 都有人用), version(版本不同的朋友名字，自己是朋友時是 null, 對方是不是沒有版本號的舊版), end(原因, 房間是不是結束了) }
window.Net = (() => {
  const PREFIX = 'cnshow-bigtwo-';
  const BEAT = 4000, LOST = 13000;   // 每 4 秒互相報到，13 秒沒消息就當作斷線
  const SAVE_KEY = 'bigtwo.save', SAVE_TTL = 6 * 3600e3;
  const peerOptions = () => ({ debug: 0, ...(window.BIGTWO.peer || {}) });
  // 房號只有一位數，好記好講：從 1 開始找，有人在用就換下一個，到 9 再繞回 1
  const ROOM = /^[1-9]$/;
  const nextRoom = r => String((Number(r) % 9) + 1);
  const GHOST = 75000;   // App 被關掉後，配對服務最久要一分鐘左右才會放開舊的房號

  function lan(joinMsg, cb) {
    let ws, closed = false;
    (function open() {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
      ws.onopen = () => { cb.status(null); ws.send(JSON.stringify(joinMsg)); };
      ws.onmessage = e => cb.message(JSON.parse(e.data));
      ws.onclose = e => {
        if (closed) return;
        if (e.code === 4001) { cb.status('已在另一個分頁開啟，這一頁停用。重新整理可以拿回來。'); return; }
        cb.status('連線中斷，正在重新連線…');
        setTimeout(open, 1200);
      };
    })();
    return { send: m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, leave() { closed = true; ws.close(); } };
  }

  // ===== 存檔（只有房主和單人模式需要，因為牌局在這支手機裡） =====
  function savedGame() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY));
      return d && Date.now() - d.at < SAVE_TTL ? d : null;
    } catch { return null; }
  }
  function dropSave() { try { localStorage.removeItem(SAVE_KEY); } catch {} }

  // online：要不要讓朋友連進來；saved：接著上次的牌局打
  function host(joinMsg, cb, { online, saved, kind, level, team, banker }) {
    const back = online && saved && ROOM.test(saved.room) ? saved.room : null;   // 回到上次的房間
    let room = online ? back || '1' : null;
    let stopped = false, peer = null, everOpen = false, taken = 0;
    const began = Date.now();
    // 還沒拿到之前房號可能會換，先不要給別人看
    const known = () => (everOpen || back ? room : null);
    const guests = new Set();
    function store() {
      if (stopped) return;
      try { localStorage.setItem(SAVE_KEY, JSON.stringify({ at: Date.now(), room: known(), online, game: game.save() })); } catch {}
    }
    const game = window.Engine.createGame({
      config: window.BIGTWO.config,
      saved: saved && saved.game,
      kind,
      level,
      team,
      banker,
      onChange: store,
    });

    // 房主自己：不經過網路，但一樣只拿到自己的那份資料
    const me = game.attach({
      send: m => { const copy = JSON.stringify(m); queueMicrotask(() => { if (!stopped) cb.message(JSON.parse(copy)); }); },
      isOpen: () => !stopped,
      close() {},
    });

    function accept(c) {
      const g = { c, last: Date.now(), dead: false };
      const send = m => { try { c.send(m); } catch { drop(g); } };
      const link = game.attach({
        send, isOpen: () => !g.dead && c.open,
        close: why => { send({ t: why }); g.dead = true; guests.delete(g); setTimeout(() => c.close(), 300); },
      });
      g.gone = () => link.closed();
      c.on('open', () => guests.add(g));
      c.on('data', m => {
        g.last = Date.now();
        if (m && m.t === 'ping') return send({ t: 'pong' });
        // 房主點到自己發的邀請連結：擋下來，不然會搶走自己的座位
        if (m && m.t === 'join' && m.token === joinMsg.token) return send({ t: 'self' });
        if (m && m.t === 'join' && m.v !== joinMsg.v && !g.differs) {
          g.differs = true;
          g.old = !m.v;   // 很舊的版本不會自動更新，要請他自己重開
          cb.version(String(m.name || '朋友').slice(0, 8), g.old);
        }
        if (m && m.t === 'join' && m.v) send({ t: 'v', v: joinMsg.v });
        if (!stopped) link.message(m);
      });
      c.on('close', () => drop(g));
      c.on('error', () => drop(g));
    }
    function drop(g) {
      if (g.dead) return;
      g.dead = true;
      guests.delete(g);
      try { g.c.close(); } catch {}
      if (!stopped) g.gone();
    }

    function openPeer() {
      if (stopped) return;
      const p = peer = new window.Peer(PREFIX + room, peerOptions());
      p.on('open', () => { everOpen = true; taken = 0; store(); cb.room(room, true); });
      p.on('connection', accept);
      p.on('error', e => {
        // 房號有人用：換下一個。接著上次打的話先等舊的連線被清掉，朋友才能用原房號回來
        if (e.type !== 'unavailable-id' || everOpen || (back && Date.now() - began < GHOST)) return;
        room = nextRoom(room);
        taken++;
      });
      // 和配對服務斷線不影響已經連上的朋友，只是新的人暫時進不來
      p.on('disconnected', () => {
        cb.room(known(), false);
        setTimeout(() => { if (!stopped && !p.destroyed && p.disconnected) p.reconnect(); }, 3000);
      });
      p.on('close', () => { if (p === peer) { cb.room(known(), false, taken >= 9); setTimeout(openPeer, taken % 9 ? 150 : 3000); } });
    }

    let lastBeat = Date.now();
    const beat = setInterval(() => {
      const now = Date.now(), slept = now - lastBeat > BEAT * 2;   // 剛從背景回來：先給大家時間報到
      lastBeat = now;
      for (const g of [...guests]) { if (slept) g.last = now; else if (now - g.last > LOST) drop(g); else if (g.old) { try { g.c.send({ t: 'error', msg: '你的 App 是舊版。請完全關掉，再打開一次' }); } catch {} } }
    }, BEAT);

    cb.room(known(), false);
    me.message(joinMsg);
    if (online) openPeer();
    return {
      send: m => me.message(m),
      leave() {
        for (const g of guests) { try { g.c.send({ t: 'bye' }); } catch {} }
        stopped = true;
        game.stop();
        clearInterval(beat);
        dropSave();   // 自己按離開就清掉；App 被關掉或斷線不會走到這裡，存檔還在
        const p = peer;
        peer = null;
        if (p) setTimeout(() => p.destroy(), 400);
      },
    };
  }

  function guest(joinMsg, cb, room) {
    let peer = null, conn = null, last = 0, ever = false, stopped = false, started = 0, retry = null;
    function end(why, over) { if (!stopped) { leave(); cb.end(why, over); } }
    function again() {
      if (stopped || retry) return;
      conn = null;
      if (ever) cb.status('連線中斷，正在重新連線…');
      retry = setTimeout(open, ever ? 1500 : 800);
    }
    function open() {
      retry = null;
      if (peer) peer.destroy();
      started = Date.now();
      const p = peer = new window.Peer(peerOptions());
      p.on('open', () => {
        const c = conn = p.connect(PREFIX + room, { reliable: true, serialization: 'json' });
        c.on('open', () => { if (c === conn) { last = Date.now(); c.send(joinMsg); } });
        c.on('data', m => {
          if (c !== conn) return;
          last = Date.now();
          if (m.t === 'pong') return;
          if (m.t === 'bye') return end('房主關閉了房間', true);
          if (m.t === 'self') return end('這支手機就是房主，請回到原本的畫面');
          if (m.t === 'replaced') return end('已在另一個分頁開啟');
          if (m.t === 'v') { if (m.v !== joinMsg.v) cb.version(null, false); return; }
          ever = true;
          cb.status(null);
          cb.message(m);
        });
        c.on('close', () => { if (c === conn) again(); });
      });
      p.on('error', e => {
        if (p !== peer || last && Date.now() - last < BEAT) return;
        if (e.type === 'peer-unavailable' && !ever) return end(`找不到房間 ${room}，請確認房號，並請房主開著 App`);
        if (!ever && e.type === 'network') return end('連不上配對服務，請確認手機可以上網');
        again();
      });
    }
    const beat = setInterval(() => {
      const now = Date.now();
      if (conn && conn.open && last) {
        if (now - last > LOST) again();
        else conn.send({ t: 'ping' });
      } else if (!retry && now - started > 20000) {
        if (ever) again();
        else end('連不上房主的手機。請大家改連同一個 Wi-Fi 或熱點再試一次');
      }
    }, BEAT);
    function leave() {
      stopped = true;
      clearInterval(beat);
      clearTimeout(retry);
      if (peer) peer.destroy();
    }
    open();
    return { send: m => { if (conn && conn.open) conn.send(m); }, leave };
  }

  return { lan, host, guest, savedGame, dropSave, ROOM };
})();
