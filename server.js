// 四人大老二 —— 區域網路伺服器
// 執行：node server.js   然後其他手機用瀏覽器開 http://<本機IP>:3000

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { createGame } = require('./public/engine.js');

const PORT = Number(process.env.PORT) || 3000;

// ===== 靜態檔案 =====
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.json': 'application/manifest+json; charset=utf-8',
};

function localIPs() {
  const ips = [];
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.push(a.address);
    }
  } catch { /* Termux 在新版安卓可能無權讀取網卡資訊 */ }
  return ips;
}

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (p === '/api/ip') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ips: localIPs(), port: PORT }));
  }
  if (p === '/config.js') {   // 告訴網頁：這是區域網路版，連回這台伺服器
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache' });
    return res.end('window.BIGTWO = { lan: true };');
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR + path.sep) || file.includes('\0')) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ===== 牌局 =====
const config = {};
for (const k of ['TURN_TIME', 'BOT_DELAY', 'AWAY_DELAY', 'SEAT_HOLD']) if (Number(process.env[k])) config[k] = Number(process.env[k]);
const game = createGame({ config });

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', ws => {
  const link = game.attach({
    send: m => ws.send(JSON.stringify(m)),
    isOpen: () => ws.readyState === 1,
    close: why => ws.close(4001, why),
  });
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    link.message(m);
  });
  ws.on('close', link.closed);
});

// 手機鎖螢幕或走遠時不一定會通知斷線，所以定期確認
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 6000);

server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `連接埠 ${PORT} 已被使用，可能遊戲已經在執行。也可以改用：PORT=3001 npm start` : e.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`大老二伺服器已啟動，連接埠 ${PORT}`);
  const ips = localIPs();
  for (const ip of ips) console.log(`  其他手機用瀏覽器開： http://${ip}:${PORT}`);
  if (!ips.length) {
    console.log(`  讀不到 IP。安卓熱點通常是 http://192.168.43.1:${PORT}`);
    console.log('  （或在 設定 > 熱點 裡查看本機 IP）');
  }
  console.log(`  這支手機自己玩：開 http://localhost:${PORT}`);
});
