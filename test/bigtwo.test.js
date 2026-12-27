// 大老二打到分出名次：直接用核心跑，指定手牌檢查「出完後由下一家先出」
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const { createGame } = require('../public/engine.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c);

function setup(hands, turn, team) {
  const token = i => 'token-000' + i, S = [], links = [];
  const game = createGame({
    config: { TURN_TIME: 60000 },
    saved: {
      people: hands.map((_, i) => ({ token: token(i), name: 'P' + i, scores: { bigtwo: i } })), host: token(0), kind: 'bigtwo', team, g: null,
      seats: hands.map((h, i) => ({ token: token(i), bot: false, hand: cs(h).sort((a, b) => a - b), passed: false, botScore: 0 })),
      phase: 'playing', round: 1, turn, turnId: 1, table: null, shown: null, mustClub3: false, finished: [], result: null, evN: 1,
    },
  });
  hands.forEach((_, i) => {
    links[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = JSON.parse(JSON.stringify(m)); }, isOpen: () => true, close() {} });
    links[i].message({ t: 'join', token: token(i), name: 'P' + i });
  });
  return { S, stop: game.stop, play: (i, s) => links[i].message({ t: 'play', cards: cs(s), turnId: S[i].turnId }), pass: i => links[i].message({ t: 'pass', turnId: S[i].turnId }), start: () => links[0].message({ t: 'start' }) };
}

test('出完牌後其他人繼續，照名次得 3、2、1、0 分', () => {
  const { S, stop, play, pass, start } = setup(['H2', 'C3 C5', 'C4 C9', 'C6 C10 CJ'], 0);
  play(0, 'H2');
  assert.deepEqual([S[1].phase, S[1].finished, S[1].turn], ['playing', [0], 1]);
  pass(1); pass(2);
  assert.equal(S[0].turn, 3);
  pass(3);   // 沒有人壓：出完的人的下一家先出，牌型不限
  assert.deepEqual([S[0].turn, S[0].table, S[0].seats.some(s => s.passed)], [1, null, false]);
  play(1, 'C3'); play(2, 'C4');
  assert.equal(S[0].turn, 3);
  play(3, 'C6');
  assert.equal(S[0].turn, 1, '跳過已經出完的人');
  pass(1); play(2, 'C9');
  assert.deepEqual(S[0].finished, [0, 2]);
  assert.equal(S[0].turn, 3);
  play(3, 'C10');   // 有人壓，照常進行；1 號已經 Pass，輪回 3 號
  assert.deepEqual([S[0].turn, S[0].table], [3, null]);
  play(3, 'CJ');
  const r = S[0].result;
  assert.equal(S[0].phase, 'ended');
  assert.deepEqual(r.rows.map(x => [x.pts, x.delta, x.total]), [[1, 3, 3], [4, 0, 1], [2, 2, 4], [3, 1, 4]]);
  start();
  assert.deepEqual([S[0].phase, S[0].finished, S[0].hand.length], ['playing', [], 13]);
  stop();
});

test('黑桃 2 沒人壓得過：不用按 Pass，直接由他重新先出', () => {
  for (const top of ['S2', 'C2 S2']) {
    const { S, stop, play } = setup([top + ' C5', 'C3 C6', 'C4 C9', 'D6 C10 CJ'], 0);
    play(0, top);
    assert.deepEqual([S[0].turn, S[0].table, S[0].seats.some(s => s.passed), S[0].ev.top], [0, null, false, true]);
    stop();
  }
});

test('黑桃 2：只問有鐵支或同花順的人，他 Pass 就回到出黑桃 2 的人', () => {
  const hands = ['S2 C5', 'C3 C6', 'C7 D7 H7 S7 C9', 'D6 C10 CJ'];
  let { S, stop, play, pass } = setup(hands, 0);
  play(0, 'S2');
  assert.deepEqual([S[0].turn, S[0].ev.top], [2, false]);
  pass(2);
  assert.deepEqual([S[0].turn, S[0].table], [0, null]);
  stop();
  ({ S, stop, play, pass } = setup(hands, 0));
  play(0, 'S2');
  play(2, 'C7 D7 H7 S7 C9');
  assert.deepEqual(S[0].finished, [2]);
  assert.equal(S[0].table.type, 'four');
  assert.equal(S[0].turn, 0, '其他人這一輪已經 Pass，只剩出黑桃 2 的人可以壓');
  stop();
});

test('出黑桃 2 剛好出完：由下一家先出；普通的 2 還是要一家一家問', () => {
  let { S, stop, play } = setup(['S2', 'C3 C5', 'C4 C9', 'C6 C10 CJ'], 0);
  play(0, 'S2');
  assert.deepEqual([S[0].finished, S[0].turn, S[0].table], [[0], 1, null]);
  stop();
  ({ S, stop, play } = setup(['H2 C5', 'C3 C6', 'C4 C9', 'D6 C10 CJ'], 0));
  play(0, 'H2');
  assert.equal(S[0].turn, 1);
  stop();
});

test('兩人一隊：隊友第 2、3、4 名各得 3、2、1 分，一隊都出完就結束', () => {
  // 第二名就是隊友：馬上結束，另一隊不用再打
  let { S, stop, play, pass } = setup(['H2', 'C3 C5', 'C4', 'C6 C10 CJ'], 0, true);
  play(0, 'H2');
  assert.equal(S[0].phase, 'playing');
  pass(1); pass(2);
  assert.deepEqual([S[0].turn, S[0].table], [3, { seat: 0, type: 'single', key: 50, cards: [50] }]);
  pass(3);
  assert.deepEqual([S[0].turn, S[0].table, S[0].ev.relay], [2, null, 2], '沒人壓：由隊友接著先出，不是下一家');
  play(2, 'C4');
  assert.equal(S[0].phase, 'ended');
  assert.deepEqual(S[0].result.winners, [0, 2]);
  assert.deepEqual(S[0].result.rows.map(x => [x.pts, x.delta]), [[1, 3], [3, 0], [2, 3], [4, 0]]);
  stop();
  // 隊友第三名
  ({ S, stop, play, pass } = setup(['C3', 'C4', 'C5', 'C6 C10'], 0, true));
  play(0, 'C3'); play(1, 'C4'); play(2, 'C5');
  assert.equal(S[0].phase, 'ended');
  assert.deepEqual(S[0].result.rows.map(x => x.delta), [2, 0, 2, 0]);
  stop();
  // 隊友第四名
  ({ S, stop, play, pass } = setup(['C3', 'C4', 'D4 C10', 'C6'], 0, true));
  play(0, 'C3'); play(1, 'C4'); pass(2); play(3, 'C6');
  assert.equal(S[0].phase, 'ended');
  assert.deepEqual(S[0].result.rows.map(x => [x.pts, x.delta]), [[1, 1], [2, 0], [4, 1], [3, 0]]);
  stop();
});

test('兩人一隊：電腦讓隊友的牌，下一家快出完時幫忙擋', () => {
  const hand = cs('C4 C8 HA S2').sort((a, b) => a - b), t = s => ({ seat: 2, ...R.classify(cs(s)) });
  assert.equal(R.adviseSeat(hand, t('CK'), null, [4, 6, 5, 6], 0, true).pass, true, '隊友出 K：讓他');
  assert.equal(R.adviseSeat(hand, t('CK'), null, [4, 6, 5, 6], 0, false).plays.length > 0, true);
  const g = R.adviseSeat(hand, t('C9'), null, [4, 1, 5, 6], 0, true);
  assert.deepEqual([g.pass, g.plays[0].cards], [false, cs('S2')], '下一家剩一張：用大牌擋');
  assert.deepEqual(R.adviseSeat(hand, null, null, [4, 6, 1, 6], 0, true).plays[0].cards, cs('C4'), '隊友剩一張：出小的送他');
});

test('兩人一隊：只有房主能在大廳切換；存檔記得；電腦打得完，每局總分是 2、4、6', async () => {
  const S = [], link = [], cfg = { TURN_TIME: 1, BOT_DELAY: 1 };
  const game = createGame({ config: cfg });
  for (const i of [0, 1]) {
    link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = m; }, isOpen: () => true, close() {} });
    link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i });
  }
  link[1].message({ t: 'team', team: true });
  assert.equal(S[0].team, false);
  link[0].message({ t: 'team', team: true });
  assert.equal(S[1].team, true);
  for (const level of ['normal', 'master']) {
    link[0].message({ t: 'level', level });
    link[0].message({ t: 'start' });
    link[0].message({ t: 'team', team: false });
    assert.equal(S[0].team, true, '打到一半不能換');
    for (let i = 0; i < 1500 && S[0].phase !== 'ended'; i++) await new Promise(r => setTimeout(r, 10));
    const d = S[0].result.rows.map(r => r.delta);
    assert(d[0] === d[2] && d[1] === d[3] && Math.min(...d) === 0 && [1, 2, 3].includes(Math.max(...d)), String(d));
    link[0].message({ t: 'lobby' });
  }
  const saved = game.save();
  game.stop();
  const again = createGame({ config: cfg, saved });
  assert.equal(again.save().team, true);
  again.stop();
});
