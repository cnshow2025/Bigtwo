// 立體特效：總冠軍慶祝（會轉的獎盃、彩帶、金幣、煙火）和大牌落桌的金光。全部用 canvas 即時畫，不用下載圖片
window.Fx = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.getElementById('party'), cv = document.getElementById('fx'), c = cv.getContext('2d');
  const rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
  const COLORS = ['#f0b840', '#e2503d', '#4fb3bf', '#fbf6e9', '#7cc47f', '#e58fb0'];
  let W = 0, H = 0, bits = [], party = null, raf = 0, last = 0;

  function fit() {
    const d = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    c.setTransform(d, 0, 0, d, 0, 0);
  }

  // ===== 會飛的小東西：z 越大越近，看起來越大 =====
  const near = z => 600 / (600 - z);
  function add(kind, x, y, vx, vy, more) { bits.push({ kind, x, y, z: rnd(-250, 260), vx, vy, vz: rnd(-60, 60), a: rnd(0, TAU), va: rnd(4, 11), r: rnd(0, TAU), vr: rnd(-3, 3), size: 7, life: 9, t: 0, color: COLORS[Math.floor(rnd(0, COLORS.length))], ...more }); }
  function move(p, dt) {
    p.t += dt;
    const paper = p.kind === 'paper';
    p.vy += (paper ? 260 : p.kind === 'spark' ? 220 : 900) * dt;
    const drag = Math.exp(-(paper ? 1.5 : p.kind === 'spark' ? 2.2 : 0.25) * dt);
    p.vx *= drag; p.vy *= drag;
    p.x += (p.vx + (paper ? Math.sin(p.t * 3 + p.r) * 40 : 0)) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.a += p.va * dt; p.r += p.vr * dt;
    return p.t < p.life && p.y < H + 60;
  }
  function draw(p) {
    const k = near(Math.min(p.z, 350)), x = W / 2 + (p.x - W / 2) * k, y = H / 2 + (p.y - H / 2) * k, s = p.size * k, turn = Math.cos(p.a);
    if (p.kind === 'spark') {
      c.globalAlpha = Math.max(0, 1 - p.t / p.life);
      c.strokeStyle = p.color; c.lineWidth = s * 0.45; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - p.vx * 0.035 * k, y - p.vy * 0.035 * k); c.stroke();
      c.globalAlpha = 1;
      return;
    }
    c.save();
    c.translate(x, y); c.rotate(p.r);
    if (p.kind === 'coin') {   // 轉動的金幣：側面看得到厚度
      const w = Math.max(0.12, Math.abs(turn)), edge = s * 0.28 * Math.sin(p.a);
      c.fillStyle = '#a86a10'; c.beginPath(); c.ellipse(edge, 0, s * w, s, 0, 0, TAU); c.fill();
      c.fillStyle = turn > 0 ? '#ffd65c' : '#eab33a'; c.beginPath(); c.ellipse(0, 0, s * w, s, 0, 0, TAU); c.fill();
      c.strokeStyle = '#c98a1c'; c.lineWidth = s * 0.13; c.beginPath(); c.ellipse(0, 0, s * w * 0.68, s * 0.68, 0, 0, TAU); c.stroke();
    } else {
      c.scale(1, turn || 0.01);
      c.fillStyle = p.color; c.fillRect(-s * 0.6, -s, s * 1.2, s * 2);
      if (turn < 0) { c.fillStyle = '#0003'; c.fillRect(-s * 0.6, -s, s * 1.2, s * 2); }
    }
    c.restore();
  }
  function sparks(x, y, n, speed, color) {
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = speed * rnd(0.35, 1); add('spark', x, y, Math.cos(a) * v, Math.sin(a) * v, { z: rnd(-80, 80), size: rnd(4, 7), life: rnd(0.5, 1.1), color: color || COLORS[Math.floor(rnd(0, 6))] }); }
  }
  function cannon(side, n) {
    for (let i = 0; i < n; i++) add(i % 4 ? 'paper' : 'coin', side < 0 ? -10 : W + 10, H * rnd(0.75, 1), -side * rnd(0.25, 1.15) * W * 1.1, -rnd(0.9, 2.1) * H, { size: i % 4 ? rnd(5, 9) : rnd(9, 13) });
  }

  // ===== 獎盃：轉出來的杯身（左右對稱，畫一次重複用），把手和星星跟著角度移動 =====
  // 半徑對高度的輪廓，從底座到杯口
  const SHAPE = [[0, 46], [10, 46], [14, 38], [22, 34], [30, 15], [44, 9], [54, 9], [60, 15], [68, 12], [78, 22], [96, 40], [118, 52], [142, 58], [166, 60], [172, 63], [178, 63]];
  const TALL = 178;
  function radius(y) {
    for (let i = 1; i < SHAPE.length; i++) if (y <= SHAPE[i][0]) { const [a, ra] = SHAPE[i - 1], [b, rb] = SHAPE[i]; let f = (y - a) / (b - a); f = f * f * (3 - 2 * f); return ra + (rb - ra) * f; }
    return 63;
  }
  let cup = null;
  function body() {
    if (cup) return cup;
    const q = 3, k = cup = document.createElement('canvas'), g = k.getContext('2d');
    k.width = 140 * q; k.height = 210 * q;
    g.scale(q, q); g.translate(70, 192);
    for (let y = 0; y < TALL; y += 0.34) {
      const r = radius(y), slope = radius(y + 1) - radius(y - 1), wood = y < 22;
      const m = g.createLinearGradient(-r, 0, r, 0), lit = Math.max(-1, Math.min(1, -slope * 0.35));
      const stops = wood ? ['#1c0f08', '#5b3420', '#8a5636', '#4a2816', '#1a0d06'] : ['#6b3d06', '#d9961f', '#fff3b8', '#e8ab2c', '#7a4708'];
      stops.forEach((s, i) => m.addColorStop([0, 0.2, 0.36, 0.68, 1][i], s));
      g.fillStyle = m;
      g.beginPath(); g.ellipse(0, -y, r, r * 0.16, 0, 0, TAU); g.fill();
      if (!wood) { g.fillStyle = lit > 0 ? `rgba(255,240,190,${lit * 0.35})` : `rgba(70,32,0,${-lit * 0.38})`; g.beginPath(); g.ellipse(0, -y, r, r * 0.16, 0, 0, TAU); g.fill(); }
    }
    // 杯口裡面
    const m = g.createLinearGradient(-56, 0, 56, 0);
    m.addColorStop(0, '#f1c04a'); m.addColorStop(0.45, '#8a5208'); m.addColorStop(1, '#5a3204');
    g.fillStyle = '#ffe79a'; g.beginPath(); g.ellipse(0, -TALL, 63, 10, 0, 0, TAU); g.fill();
    g.fillStyle = m; g.beginPath(); g.ellipse(0, -TALL, 57, 8, 0, 0, TAU); g.fill();
    return cup;
  }
  function handle(side, cos, front) {
    c.beginPath();
    for (let i = 0; i <= 24; i++) {
      const f = i / 24, y = 92 + 70 * f, x = side * (radius(y) - 3 + Math.sin(f * Math.PI) * 34) * cos;
      if (i) c.lineTo(x, -y); else c.moveTo(x, -y);
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [w, s] of front ? [[13, '#7a4708'], [9.5, '#e3a428'], [3.5, '#fff1b0']] : [[13, '#5a3204'], [9, '#a86c14']]) { c.lineWidth = w; c.strokeStyle = s; c.stroke(); }
  }
  function star(a) {
    const cos = Math.cos(a);
    if (cos < 0.05) return;
    const y = 132, r = radius(y);
    c.save();
    c.translate(Math.sin(a) * r, -y + cos * r * 0.16); c.scale(cos, 1);
    c.beginPath();
    for (let i = 0; i < 10; i++) { const q = i % 2 ? 9 : 21, t = -Math.PI / 2 + i * Math.PI / 5; c[i ? 'lineTo' : 'moveTo'](Math.cos(t) * q, Math.sin(t) * q); }
    c.closePath();
    c.fillStyle = '#7a3b05'; c.translate(1.2, 1.6); c.fill(); c.translate(-1.2, -1.6);
    c.fillStyle = '#c42b1c'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#ffe9a6'; c.stroke();
    c.restore();
  }
  function trophy(t) {
    const rise = calm ? 1 : Math.min(1, t / 0.75), pop = 1 - Math.pow(1 - rise, 3) * Math.cos(rise * 7);   // 升起，過頭一點再回來
    const spin = calm ? 0.45 : 0.45 + t * 0.9 + 9 * Math.pow(1 - Math.min(1, t / 1.3), 2), cos = Math.cos(spin);
    const base = document.getElementById('partyPlate').offsetTop, s = Math.min((base - 8) / 205, W / 260, 2.1);
    c.save();
    c.translate(W / 2, base - 5 * s + (1 - pop) * (H - base + 40)); c.scale(s, s);
    for (const side of [1, -1]) if (side * Math.sin(spin) < 0) handle(side, cos, false);
    c.drawImage(body(), -70, -192, 140, 210);
    star(spin + Math.PI / 2); star(spin - Math.PI / 2);
    for (const side of [1, -1]) if (side * Math.sin(spin) >= 0) handle(side, cos, true);
    c.restore();
  }

  function loop(now) {
    raf = 0;
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016);
    last = now;
    fit();
    c.clearRect(0, 0, W, H);
    bits = bits.filter(p => move(p, dt));
    if (party) {
      const t = (now - party.at) / 1000;
      while (!calm && party.cues.length && t >= party.cues[0][0]) party.cues.shift()[1]();
      for (const p of bits) if (p.z < 0) draw(p);
      trophy(t);
      for (const p of bits) if (p.z >= 0) draw(p);
      if (t * 1000 > party.ms) return finish();
    } else bits.forEach(draw);
    if (party || bits.length) raf = requestAnimationFrame(loop); else cv.hidden = true;
  }
  function run() { cv.hidden = false; if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }

  function clear() { cancelAnimationFrame(raf); raf = 0; party = null; bits = []; box.hidden = cv.hidden = true; }
  function finish() { const p = party; clear(); if (p) p.done(); }
  box.onclick = () => { if (party && performance.now() - party.at > 500) finish(); };

  return {
    // 慶祝：title 小字、names 贏的人、ms 多久、done 結束後做什麼。點一下可以跳過
    party({ title, names, faces, ms, done }) {
      clear();
      document.getElementById('partyTitle').textContent = title;
      document.getElementById('partyNames').replaceChildren(...names.map((n, i) => { const b = document.createElement('b'); if (faces) b.append(Faces.face(faces[i])); b.append(n); return b; }));
      box.hidden = false;
      fit();
      const boom = () => { sparks(rnd(0.12, 0.88) * W, rnd(0.1, 0.4) * H, 34, 330); };
      party = { at: performance.now(), ms, done, cues: [[0.25, () => { cannon(-1, 34); cannon(1, 34); }], [0.7, boom], [1.05, boom], [1.5, boom], [1.7, () => { cannon(-1, 20); cannon(1, 20); }], [2.1, boom], [2.6, boom]] };
      run();
    },
    stop: clear,
    // 大牌落桌：從桌子中間噴出金光
    slam(el) {
      if (calm || party) return;
      const b = el.getBoundingClientRect();
      fit();
      for (let i = 0; i < 3; i++) sparks(b.left + b.width * (0.2 + 0.3 * i), b.top + b.height * 0.7, 14, 380, ['#ffd65c', '#fff3b8', '#ff9d3c'][i]);
      run();
    },
  };
})();
