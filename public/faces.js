// 卡通人頭：四個電腦角色，加上五個給玩家選的。全部是向量圖，不用下載圖片
window.Faces = (() => {
  const INK = '#3a2418';
  const eyes = (o = {}) => (o.shut
    ? `<path d="M34 53q5-6 10 0M56 53q5-6 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
    : `<ellipse cx="39.500" cy="52" rx="${o.r || 3.8}" ry="${(o.r || 3.8) * 1.25}" fill="${INK}"/><ellipse cx="60.500" cy="52" rx="${o.r || 3.8}" ry="${(o.r || 3.8) * 1.25}" fill="${INK}"/><circle cx="41" cy="50" r="1.400" fill="#fff"/><circle cx="62" cy="50" r="1.400" fill="#fff"/>`);
  const brows = (c, w = 3, up = 0) => `<path d="M33 ${43 - up}q6-4 12-1M55 ${42 - up}q6-3 12 1" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const smile = (c = INK) => `<path d="M42 66q8 8 16 0" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  const grin = `<path d="M40 64h20q-2 11-10 11t-10-11z" fill="#8e2a22"/><path d="M42 64h16v3.500H42z" fill="#fff"/>`;
  const blush = (c = '#ff8f7a') => `<circle cx="31" cy="62" r="5" fill="${c}" opacity=".45"/><circle cx="69" cy="62" r="5" fill="${c}" opacity=".45"/>`;
  const glasses = c => `<g fill="#fff" fill-opacity=".35" stroke="${c}" stroke-width="2.800"><circle cx="39" cy="52" r="9.500"/><circle cx="61" cy="52" r="9.500"/><path d="M48.500 51q1.500-2 3 0M29.500 50l-6-2M70.500 50l6-2" fill="none"/></g>`;
  // back：頭後面的頭髮；front：頭上面的頭髮、帽子、眼鏡
  const draw = ({ bg, skin = '#ffd9b3', shirt, collar = '', back = '', front = '', ry = 28 }) =>
    `<svg viewBox="7 8 86 86" aria-hidden="true"><rect width="100" height="100" fill="${bg}"/>${back}<path d="M16 104q2-23 34-23t34 23z" fill="${shirt}"/>${collar}<path d="M42 74h16v9q-8 8-16 0z" fill="${skin}"/><path d="M42 79q8 6 16 0v3q-8 7-16 0z" fill="#0002"/><circle cx="23.500" cy="56" r="6" fill="${skin}"/><circle cx="76.500" cy="56" r="6" fill="${skin}"/><ellipse cx="50" cy="53" rx="27" ry="${ry}" fill="${skin}"/>${front}</svg>`;

  const tie = '<path d="M38 82l12 9 12-9 4 5-13 13h-6L34 87z" fill="#fff"/><path d="M47 90h6l3 14H44z" fill="#c43a2c"/>';
  const bots = [
    // 阿福：胖胖的大叔，小鬍子
    draw({ bg: '#9ccb7a', skin: '#f6c597', shirt: '#2f6b3c', ry: 29,
      front: `<path d="M23 50q-4-29 27-30 31 1 27 30-3-13-10-17-17 5-34 0-7 4-10 17z" fill="#2b2320"/>${brows('#2b2320', 3.6)}${eyes()}${blush()}<path d="M37 65q7-6 13-1 6-5 13 1-6 5-13 2-7 3-13-2z" fill="#2b2320"/><path d="M44 71q6 4 12 0" fill="none" stroke="${INK}" stroke-width="2.600" stroke-linecap="round"/>` }),
    // 小梅：綁兩條小辮子的小女生
    draw({ bg: '#ffb3c4', shirt: '#e2503d',
      back: '<ellipse cx="14" cy="55" rx="10" ry="17" fill="#4a2a1a" transform="rotate(14 14 55)"/><ellipse cx="86" cy="55" rx="10" ry="17" fill="#4a2a1a" transform="rotate(-14 86 55)"/>',
      front: `<path d="M22 52q-3-32 28-33 31 1 28 33-3-9-7-13-3 3-8 3l-3-5-5 6H45l-5-6-3 5q-5 0-8-3-4 4-7 13z" fill="#5c3520"/>${eyes({ r: 4.6 })}${blush('#ff7a8a')}${smile()}<g fill="#e2503d"><path d="M20 40l-11-6v12zM20 40l9-7v13z"/><circle cx="20" cy="40" r="3.500" fill="#ffd65c"/><path d="M80 40l11-6v12zM80 40l-9-7v13z"/><circle cx="80" cy="40" r="3.500" fill="#ffd65c"/></g>` }),
    // 老陳：白鬍子老先生，頭頂沒頭髮
    draw({ bg: '#a9c3dd', skin: '#f3c9a2', shirt: '#7a5a3c',
      back: '<ellipse cx="24" cy="50" rx="9" ry="14" fill="#f4f4f0"/><ellipse cx="76" cy="50" rx="9" ry="14" fill="#f4f4f0"/>',
      front: `<path d="M38 31q12-4 24 0M41 36q9-3 18 0" fill="none" stroke="#d9a67c" stroke-width="1.800" stroke-linecap="round"/><path d="M27 62q3 27 23 28 20-1 23-28-6 6-12 2-11-5-22 0-6 4-12-2z" fill="#f7f7f3"/><path d="M37 66q7-6 13-1 6-5 13 1-7 4-13 1-6 3-13-1z" fill="#dcdcd6"/><path d="M45 72q5 3 10 0" fill="none" stroke="${INK}" stroke-width="2.400" stroke-linecap="round"/>${eyes({ r: 3 })}${brows('#f7f7f3', 4.6, 3)}${glasses('#5a4634')}` }),
    // 阿珠：燙捲髮的阿姨，紅唇和耳環
    draw({ bg: '#c9a6e0', shirt: '#b0367a',
      back: '<g fill="#6a2f3c"><circle cx="22" cy="40" r="14"/><circle cx="78" cy="40" r="14"/><circle cx="17" cy="57" r="12"/><circle cx="83" cy="57" r="12"/><circle cx="35" cy="24" r="15"/><circle cx="65" cy="24" r="15"/><circle cx="50" cy="19" r="14"/></g>',
      front: `<g fill="#7d3a49"><circle cx="31" cy="34" r="9"/><circle cx="44" cy="30" r="9"/><circle cx="57" cy="30" r="9"/><circle cx="69" cy="34" r="9"/></g>${brows('#5a2630', 2.6)}${eyes()}<path d="M34 47l-3-3M66 47l3-3" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${blush('#ff6f8a')}<path d="M42 66q4-4 8-1 4-3 8 1-3 7-8 7t-8-7z" fill="#d1283f"/><circle cx="22" cy="66" r="3.800" fill="#ffd65c"/><circle cx="78" cy="66" r="3.800" fill="#ffd65c"/>` }),
  ];
  const mine = [
    ['短髮男生', draw({ bg: '#7fc1ea', shirt: '#2f6fb0',
      front: `<path d="M22 50q-5-20 8-26l-2-7 11 3 6-8 7 7 9-5 1 8 10-1-3 8q12 8 9 21-4-8-9-11-10 2-20-3-9 5-19 3-5 3-8 11z" fill="#2e211b"/>${brows('#2e211b')}${eyes()}${grin}` })],
    ['長髮女生', draw({ bg: '#ffd27a', shirt: '#3f9c8f',
      back: '<path d="M18 54q-3-38 32-39 35 1 32 39l3 34q-17 6-35 6t-35-6z" fill="#7a4524"/>',
      front: `<path d="M22 54q-2-34 28-35 30 1 28 35-4-14-14-21-6 9-24 11-13 1-18 10z" fill="#8f5530"/>${brows('#6b3b1e', 2.4)}${eyes({ r: 4.200 })}${blush('#ff7f8c')}${smile('#c4384a')}` })],
    ['眼鏡先生', draw({ bg: '#b9c0cc', shirt: '#2c3a55', collar: tie,
      front: `<path d="M22 50q-3-30 25-31 33-1 31 31-3-8-6-13-16 2-31-6-4 9-13 9-4 3-6 10z" fill="#3b2c22"/>${brows('#3b2c22')}${eyes({ r: 3.400 })}${glasses('#22222a')}${smile()}` })],
    ['短髮女士', draw({ bg: '#f2a07b', shirt: '#6a4a9c',
      back: '<path d="M17 60q-4-43 33-44 37 1 33 44 0 10-7 14H24q-7-4-7-14z" fill="#241c22"/>',
      front: `<path d="M22 56q-2-35 28-36 30 1 28 36-2-11-5-17H27q-3 6-5 17z" fill="#33272f"/>${eyes({ shut: true })}${blush('#ff7a80')}${smile('#b8324a')}<circle cx="23" cy="67" r="3.200" fill="#fff"/><circle cx="77" cy="67" r="3.200" fill="#fff"/>` })],
    ['鴨舌帽', draw({ bg: '#8fd0a8', skin: '#f2c08e', shirt: '#f0b840',
      back: '<path d="M22 40h56v18H22z" fill="#5a3a22"/>',
      front: `<path d="M23 42q0-28 27-28t27 28z" fill="#e2602e"/><path d="M42 15q8-4 16 0l4 27H38z" fill="#f4854f"/><path d="M16 43q34-10 68 0 3 6-3 6-31-7-62 0-6 0-3-6z" fill="#b8441a"/>${eyes()}<path d="M44 66q8 6 15-2" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>${blush()}` })],
  ];
  // id：'b0' 到 'b3' 是電腦，0 到 4 是玩家選的
  function face(id, cls = '') {
    const e = document.createElement('span');
    e.className = 'face' + (cls ? ' ' + cls : '');
    e.innerHTML = typeof id === 'string' && /^b[0-3]$/.test(id) ? bots[id[1]] : (mine[id] || mine[0])[1];
    return e;
  }
  return { face, names: mine.map(m => m[0]) };
})();
