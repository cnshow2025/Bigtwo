// 卡通人頭：四個電腦角色，加上十個給玩家選的。全部是去背的向量圖，不用下載圖片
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
  const draw = ({ skin = '#ffd9b3', shirt, collar = '', back = '', front = '', ry = 28 }) =>
    `<svg viewBox="3 4 94 93" aria-hidden="true">${back}<path d="M16 104q2-23 34-23t34 23z" fill="${shirt}"/>${collar}<path d="M42 74h16v9q-8 8-16 0z" fill="${skin}"/><path d="M42 79q8 6 16 0v3q-8 7-16 0z" fill="#0002"/><circle cx="23.500" cy="56" r="6" fill="${skin}"/><circle cx="76.500" cy="56" r="6" fill="${skin}"/><ellipse cx="50" cy="53" rx="27" ry="${ry}" fill="${skin}"/>${front}</svg>`;

  const tie = '<path d="M38 82l12 9 12-9 4 5-13 13h-6L34 87z" fill="#fff"/><path d="M47 90h6l3 14H44z" fill="#c43a2c"/>';
  const bots = [
    // 阿福：胖胖的大叔，小鬍子
    draw({ skin: '#f6c597', shirt: '#2f6b3c', ry: 29,
      front: `<path d="M23 50q-4-29 27-30 31 1 27 30-3-13-10-17-17 5-34 0-7 4-10 17z" fill="#2b2320"/>${brows('#2b2320', 3.6)}${eyes()}${blush()}<path d="M37 65q7-6 13-1 6-5 13 1-6 5-13 2-7 3-13-2z" fill="#2b2320"/><path d="M44 71q6 4 12 0" fill="none" stroke="${INK}" stroke-width="2.600" stroke-linecap="round"/>` }),
    // 小梅：綁兩條小辮子的小女生
    draw({ shirt: '#e2503d',
      back: '<ellipse cx="14" cy="55" rx="10" ry="17" fill="#4a2a1a" transform="rotate(14 14 55)"/><ellipse cx="86" cy="55" rx="10" ry="17" fill="#4a2a1a" transform="rotate(-14 86 55)"/>',
      front: `<path d="M22 52q-3-32 28-33 31 1 28 33-3-9-7-13-3 3-8 3l-3-5-5 6H45l-5-6-3 5q-5 0-8-3-4 4-7 13z" fill="#5c3520"/>${eyes({ r: 4.6 })}${blush('#ff7a8a')}${smile()}<g fill="#e2503d"><path d="M20 40l-11-6v12zM20 40l9-7v13z"/><circle cx="20" cy="40" r="3.500" fill="#ffd65c"/><path d="M80 40l11-6v12zM80 40l-9-7v13z"/><circle cx="80" cy="40" r="3.500" fill="#ffd65c"/></g>` }),
    // 老陳：白鬍子老先生，頭頂沒頭髮
    draw({ skin: '#f3c9a2', shirt: '#7a5a3c',
      back: '<ellipse cx="24" cy="50" rx="9" ry="14" fill="#f4f4f0"/><ellipse cx="76" cy="50" rx="9" ry="14" fill="#f4f4f0"/>',
      front: `<path d="M38 31q12-4 24 0M41 36q9-3 18 0" fill="none" stroke="#d9a67c" stroke-width="1.800" stroke-linecap="round"/><path d="M27 62q3 27 23 28 20-1 23-28-6 6-12 2-11-5-22 0-6 4-12-2z" fill="#f7f7f3"/><path d="M37 66q7-6 13-1 6-5 13 1-7 4-13 1-6 3-13-1z" fill="#dcdcd6"/><path d="M45 72q5 3 10 0" fill="none" stroke="${INK}" stroke-width="2.400" stroke-linecap="round"/>${eyes({ r: 3 })}${brows('#f7f7f3', 4.6, 3)}${glasses('#5a4634')}` }),
    // 阿珠：燙捲髮的阿姨，紅唇和耳環
    draw({ shirt: '#b0367a',
      back: '<g fill="#6a2f3c"><circle cx="22" cy="40" r="14"/><circle cx="78" cy="40" r="14"/><circle cx="17" cy="57" r="12"/><circle cx="83" cy="57" r="12"/><circle cx="35" cy="24" r="15"/><circle cx="65" cy="24" r="15"/><circle cx="50" cy="19" r="14"/></g>',
      front: `<g fill="#7d3a49"><circle cx="31" cy="34" r="9"/><circle cx="44" cy="30" r="9"/><circle cx="57" cy="30" r="9"/><circle cx="69" cy="34" r="9"/></g>${brows('#5a2630', 2.6)}${eyes()}<path d="M34 47l-3-3M66 47l3-3" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${blush('#ff6f8a')}<path d="M42 66q4-4 8-1 4-3 8 1-3 7-8 7t-8-7z" fill="#d1283f"/><circle cx="22" cy="66" r="3.800" fill="#ffd65c"/><circle cx="78" cy="66" r="3.800" fill="#ffd65c"/>` }),
  ];
  const mine = [
    ['短髮男生', draw({ shirt: '#2f6fb0',
      front: `<path d="M22 50q-5-20 8-26l-2-7 11 3 6-8 7 7 9-5 1 8 10-1-3 8q12 8 9 21-4-8-9-11-10 2-20-3-9 5-19 3-5 3-8 11z" fill="#2e211b"/>${brows('#2e211b')}${eyes()}${grin}` })],
    ['長髮女生', draw({ shirt: '#3f9c8f',
      back: '<path d="M18 54q-3-38 32-39 35 1 32 39l3 34q-17 6-35 6t-35-6z" fill="#7a4524"/>',
      front: `<path d="M22 54q-2-34 28-35 30 1 28 35-4-14-14-21-6 9-24 11-13 1-18 10z" fill="#8f5530"/>${brows('#6b3b1e', 2.4)}${eyes({ r: 4.200 })}${blush('#ff7f8c')}${smile('#c4384a')}` })],
    ['眼鏡先生', draw({ shirt: '#2c3a55', collar: tie,
      front: `<path d="M22 50q-3-30 25-31 33-1 31 31-3-8-6-13-16 2-31-6-4 9-13 9-4 3-6 10z" fill="#3b2c22"/>${brows('#3b2c22')}${eyes({ r: 3.400 })}${glasses('#22222a')}${smile()}` })],
    ['短髮女士', draw({ shirt: '#6a4a9c',
      back: '<path d="M17 60q-4-43 33-44 37 1 33 44 0 10-7 14H24q-7-4-7-14z" fill="#241c22"/>',
      front: `<path d="M22 56q-2-35 28-36 30 1 28 36-2-11-5-17H27q-3 6-5 17z" fill="#33272f"/>${eyes({ shut: true })}${blush('#ff7a80')}${smile('#b8324a')}<circle cx="23" cy="67" r="3.200" fill="#fff"/><circle cx="77" cy="67" r="3.200" fill="#fff"/>` })],
    ['鴨舌帽', draw({ skin: '#f2c08e', shirt: '#f0b840',
      back: '<path d="M22 40h56v18H22z" fill="#5a3a22"/>',
      front: `<path d="M23 42q0-28 27-28t27 28z" fill="#e2602e"/><path d="M42 15q8-4 16 0l4 27H38z" fill="#f4854f"/><path d="M16 43q34-10 68 0 3 6-3 6-31-7-62 0-6 0-3-6z" fill="#b8441a"/>${eyes()}<path d="M44 66q8 6 15-2" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>${blush()}` })],
    ['韓風女生', draw({ skin: '#ffe4d2', shirt: '#b9a5ec', collar: '<path d="M35 81q15 15 30 0l4 5q-19 19-38 0z" fill="#d9ccfa"/>',
      back: '<path d="M20 44q-4-26 30-27 34 1 30 27 0 9 5 16 4 7-1 13 5 7 0 14-7 9-19 6H35q-12 3-19-6-5-7 0-14-5-6-1-13 5-7 5-16z" fill="#6b4038"/>',
      front: `<path d="M22 58q-5-30 6-34h44q11 4 6 34-1-10-6-18H28q-5 8-6 18z" fill="#83534a"/><path d="M29 36h42q0 6 1 10-4-1-6-5 0 5 1 7-5-2-7-7-1 5 0 8-5-3-6-8-2 5-4 8-2-3-3-8-3 5-7 8 1-4 0-8-3 5-7 7 1-3 1-7-3 4-6 5 1-4 1-10z" fill="#83534a"/><path d="M20 33q-5-19 20-23 27-4 38 9 8 10-1 15-27-7-57-1z" fill="#f4a3bb"/><path d="M27 25q5-9 17-10" fill="none" stroke="#fbc9d7" stroke-width="3.400" stroke-linecap="round"/><path d="M52 10q0-5 4-6" fill="none" stroke="#f4a3bb" stroke-width="3.600" stroke-linecap="round"/><path d="M21 33.500q29-7 56 1" fill="none" stroke="#dc7f9c" stroke-width="3.600" stroke-linecap="round"/><g transform="translate(0 4)">${eyes({ r: 4.600 })}<path d="M33 50q2-5 7-5M67 50q-2-5-7-5" fill="none" stroke="${INK}" stroke-width="2.400" stroke-linecap="round"/></g>${blush('#ff7f9c')}<path d="M42.500 67.500h15q-1.500 8.500-7.500 8.500t-7.500-8.500z" fill="#c23a58"/><path d="M44 67.500h12v2.600H44z" fill="#fff"/><path d="M41.500 67q8.500 1.600 17 0" fill="none" stroke="#e4607a" stroke-width="2" stroke-linecap="round"/><path d="M72 61l1.300 2.700 2.900.4-2.100 2 .5 2.900-2.600-1.400-2.600 1.400.5-2.900-2.100-2 2.900-.4z" fill="#ffd257"/>` })],
    ['韓風少年', draw({ skin: '#ffe0c8', shirt: '#f4f1ea', collar: '<path d="M16 104q2-20 22-23l-3 23zM84 104q-2-20-22-23l3 23z" fill="#3f7fd6"/><path d="M36 80q14 15 28 0l4 5q-18 19-36 0z" fill="#dcd7cb"/><path d="M45 90l-1 9M55 90l1 9" stroke="#b9b2a2" stroke-width="2" stroke-linecap="round"/>',
      back: '<path d="M20 58q-7-41 30-43 37 2 30 43-3 4-7 4H27q-4 0-7-4z" fill="#a8754c"/>',
      front: `<path d="M46 25q-2 15-13 20-7 3-10 13-6-10-3-23 5-20 27-22 28-2 33 21 3 13-3 24-2-9-8-12-15-5-23-21z" fill="#c8935f"/><path d="M46 25q2-6 9-8M46 25q-4-5-10-5" fill="none" stroke="#a8754c" stroke-width="2" stroke-linecap="round"/><path d="M27 33q3-8 10-10M60 21q10 3 13 12" fill="none" stroke="#e6ba88" stroke-width="3" stroke-linecap="round"/><path d="M34 45q5-2.500 10-1M56 44q5-1.500 10 1" fill="none" stroke="#7a5233" stroke-width="2.800" stroke-linecap="round"/><g transform="translate(0 3)">${eyes({ r: 4.200 })}</g>${blush('#ff8f8f')}<path d="M42 67q7 6.500 16-1" fill="none" stroke="#c4485a" stroke-width="3" stroke-linecap="round"/><path d="M23 62v7M20.500 66h5" stroke="#dfe6ee" stroke-width="2.200" stroke-linecap="round"/><circle cx="77.500" cy="63" r="2.300" fill="#dfe6ee"/>` })],
    ['新潮男生', draw({ skin: '#f7cba0', shirt: '#22222c', collar: '<path d="M37 84q13 14 26 0" fill="none" stroke="#ffd65c" stroke-width="3.400" stroke-dasharray="4 1.600"/>',
      front: `<path d="M23 50q-3-17 5-22l-7-6 12-2 0-10 11 6 8-11 7 10 11-5-1 11 11 1-5 9q5 7 2 19-3-9-7-14-6 3-12 0-4 5-11 1-6 4-14 1-6 4-10 12z" fill="#29c3c9"/><path d="M33 20l0-10 11 6 8-11 7 10-3 13q-8-6-23-8z" fill="#7ef0e4"/><path d="M27 46h20.500q1 13-10 13-10 0-10.500-13zM52.500 46H73q-.5 13-10.500 13-11 0-10-13z" fill="#17171d"/><path d="M46 47.500h8M27 47.500l-4-1M73 47.500l4-1" stroke="#17171d" stroke-width="3"/><path d="M31 49l5 7M57 49l5 7" stroke="#8b7bff" stroke-width="3" stroke-linecap="round"/><path d="M43 68q8 5 15-3" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="22.500" cy="64" r="2.800" fill="#ffd65c"/>` })],
    ['古典美人', draw({ skin: '#ffe3cb', shirt: '#d8425a', collar: '<path d="M36 80l14 18 14-18 6 3-15 21H45L30 83z" fill="#fff3e0"/><path d="M36 80l17 22-5 2-18-21z" fill="#f0b840"/>',
      back: '<g fill="#1f1a22"><ellipse cx="50" cy="16" rx="13" ry="11"/><ellipse cx="29" cy="21" rx="11" ry="10" transform="rotate(-25 29 21)"/><ellipse cx="71" cy="21" rx="11" ry="10" transform="rotate(25 71 21)"/><path d="M20 50q-3-32 30-32 33 0 30 32l3 32q-6 4-11 0V56H28v26q-5 4-11 0z"/></g>',
      front: `<path d="M22 53q-1-31 28-31 29 0 28 31-5-17-28-25-23 8-28 25z" fill="#2c2530"/><g fill="#ffd257"><circle cx="50" cy="20" r="3.400"/><path d="M76 24l12-7 2 3-12 7z"/><circle cx="87" cy="25" r="1.700"/><circle cx="87" cy="30" r="1.700"/></g><circle cx="87" cy="35" r="2.600" fill="#e2503d"/><g fill="#ff8fa6"><circle cx="24" cy="27" r="4"/><circle cx="31" cy="25" r="4"/><circle cx="25" cy="34" r="4"/><circle cx="33" cy="32" r="4"/></g><circle cx="28.500" cy="29.500" r="3" fill="#ffe27a"/><path d="M50 36q3 4 0 8-3-4 0-8z" fill="#d6243c"/>${brows('#2c2530', 2)}${eyes({ r: 3.600 })}<path d="M35 48l-4-3M65 48l4-3" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/>${blush('#ff7a8a')}<path d="M44 67q3-3 6-1 3-2 6 1-2 6-6 6t-6-6z" fill="#d1283f"/>` })],
    ['古代俠客', draw({ skin: '#f3c598', shirt: '#28507a', collar: '<path d="M35 80l15 19 15-19 6 4-15 20H44L29 84z" fill="#eef2f6"/><path d="M35 80l19 24h-8L29 84z" fill="#16304c"/>',
      back: '<path d="M22 44q-9 24-4 42 9-2 11-12V44zM78 44q9 24 4 42-9-2-11-12V44z" fill="#1c1a1e"/><path d="M76 42l19 8-6 3 5 8-19-11z" fill="#c43a2c"/><ellipse cx="50" cy="14" rx="9.500" ry="9" fill="#1c1a1e"/>',
      front: `<path d="M22 46q0-26 28-26t28 26q-7-8-28-8t-28 8z" fill="#2a262c"/><path d="M41 19h18l-2 6H43z" fill="#ffd257"/><path d="M34 16h32" stroke="#ffd257" stroke-width="2.800" stroke-linecap="round"/><path d="M22.500 40q27-9 55 0v6q-28-9-55 0z" fill="#d8432f"/><circle cx="50" cy="36.500" r="3.600" fill="#8fe3c4" stroke="#ffd257" stroke-width="1.600"/><path d="M31 48l13 1M69 48l-13 1" stroke="#1c1a1e" stroke-width="3.800" stroke-linecap="round"/><g transform="translate(0 4)">${eyes({ r: 3.200 })}</g><path d="M28 40q-3 14 0 25M72 40q3 14 0 25" fill="none" stroke="#2a262c" stroke-width="4" stroke-linecap="round"/><path d="M43 69q8 4 14-1" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` })],
  ];
  // id：'b0' 到 'b3' 是電腦，0 到 9 是玩家選的
  function face(id, cls = '') {
    const e = document.createElement('span');
    e.className = 'face' + (cls ? ' ' + cls : '');
    e.innerHTML = typeof id === 'string' && /^b[0-3]$/.test(id) ? bots[id[1]] : (mine[id] || mine[0])[1];
    return e;
  }
  return { face, names: mine.map(m => m[0]) };
})();
