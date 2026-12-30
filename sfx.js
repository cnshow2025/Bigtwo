// 音效：用 Web Audio 在手機上即時合成，不用下載音檔，離線也能用
window.Sfx = (() => {
  let ctx = null, muted = false;
  try { muted = localStorage.getItem('bigtwo.muted') === '1'; } catch {}
  // 手機瀏覽器要等使用者點一下畫面才允許出聲
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AC) ctx = new AC();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }
  for (const e of ['pointerup', 'click', 'keydown']) addEventListener(e, unlock, { passive: true });

  const ready = () => ctx && !muted && ctx.state === 'running';
  function env(vol, t, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(ctx.destination);
    return g;
  }
  function tone(freq, dur, when = 0, vol = 0.18, type = 'triangle') {
    if (!ready()) return;
    const t = ctx.currentTime + when, o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(env(vol, t, dur));
    o.start(t); o.stop(t + dur);
  }
  // 紙牌拍在桌上的聲音：一小段濾過的雜音
  function snap(when = 0, vol = 0.5, freq = 1800) {
    if (!ready()) return;
    const t = ctx.currentTime + when, len = Math.floor(ctx.sampleRate * 0.07);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
    s.connect(f).connect(env(vol, t, 0.08));
    s.start(t);
  }
  return {
    play: n => { for (let i = 0; i < n; i++) snap(i * 0.035); },
    bomb: () => { snap(0, 1, 500); [196, 262, 392, 523].forEach((f, i) => tone(f, 0.3, i * 0.06, 0.2, 'sawtooth')); },
    take: good => { snap(0, 0.4); if (good) { tone(784, 0.12, 0.05, 0.14); tone(1175, 0.2, 0.13, 0.14); } },
    pass: () => tone(220, 0.12, 0, 0.12),
    turn: () => { tone(660, 0.14); tone(880, 0.22, 0.11); },
    deal: () => { for (let i = 0; i < 13; i++) snap(i * 0.035, 0.25, 2600); },
    last: () => [988, 988].forEach((f, i) => tone(f, 0.12, i * 0.16, 0.16, 'square')),
    tick: () => tone(1200, 0.05, 0, 0.12, 'square'),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, i * 0.12)),
    lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.35, i * 0.16)),
    // 慶祝：號角加一陣掌聲
    cheer: ms => {
      [[523, 0], [523, 0.14], [523, 0.28], [698, 0.42], [659, 0.7], [698, 0.84], [880, 0.98]].forEach(([f, t]) => { tone(f, 0.42, t, 0.11, 'sawtooth'); tone(f / 2, 0.42, t, 0.09); });
      [698, 880, 1047, 1397].forEach(f => tone(f, 1.1, 1.26, 0.08));
      const end = ms / 1000 - 0.3;
      for (let t = 0.5; t < end; t += 0.02 + Math.random() * 0.035) snap(t, 0.16 * Math.min(1, (end - t) * 1.5), 1100 + Math.random() * 1300);
    },
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem('bigtwo.muted', muted ? '1' : '0'); } catch {} },
  };
})();
