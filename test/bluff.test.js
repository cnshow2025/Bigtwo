// 吹牛和海盜搶寶：規則、計分、保密、整局跑得完
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const L = require('../public/bluff.js');
const T = require('../public/pirate.js');
const { createGame } = require('../public/engine.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c);
const shuffle = () => { const d = Array.from({ length: 52 }, (_, i) => i); for (let i = 51; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };
const r8 = R.RANKS.indexOf('8');

test('吹牛：抓到說謊、抓錯人、放過、大家都 Pass', () => {
  const deal = () => { const { g } = L.start(shuffle()); return { g, hands: [cs('C8 D8 C3'), cs('H8 C4'), cs('S9 C5'), cs('C6 D6 H6')] }; };
  let { g, hands } = deal();
  assert(L.move(g, hands, 0, 'pass', -1).err);
  assert(L.move(g, hands, 0, 'play', -1, { cards: cs('C8 D8') }).err, '第一個人要說點數');
  assert(L.move(g, hands, 0, 'play', -1, { cards: cs('S8'), rank: r8 }).err, '不是自己的牌');
  let m = L.move(g, hands, 0, 'play', -1, { cards: cs('C8 C3'), rank: r8 });
  assert(m.hold);
  const v = JSON.stringify(L.view(g));
  assert(!v.includes('cards'), '蓋著的牌不外傳'); assert(L.view(g).claim.n === 2);
  assert(L.react(g, hands, 0, 'catch').err, '不能抓自己');
  m = L.react(g, hands, 2, 'catch');
  assert.deepEqual([m.ev.lied, m.ev.loser, m.next, m.over, hands[0].length], [true, 0, 2, false, 3]);
  ({ g, hands } = deal());
  L.move(g, hands, 0, 'play', -1, { cards: cs('C8 D8'), rank: r8 });
  m = L.react(g, hands, 1, 'catch');
  assert.deepEqual([m.ev.lied, m.ev.loser, m.next, hands[1].length], [false, 1, 0, 4]);
  ({ g, hands } = deal());
  L.move(g, hands, 0, 'play', -1, { cards: cs('C8 D8'), rank: r8 });
  assert.equal(L.react(g, hands, 1, 'let'), null); assert(L.react(g, hands, 1, 'catch').err, '放過就不能反悔'); L.react(g, hands, 2, 'let');
  assert.equal(L.react(g, hands, 3, 'let').next, 1);
  L.move(g, hands, 1, 'pass', -1); L.move(g, hands, 2, 'pass', -1);
  m = L.move(g, hands, 3, 'pass', -1);
  assert.deepEqual([m.ev.clear, m.next, g.rank, g.gone], [2, 0, null, 2]);
  // 出完最後一手：放過就贏；說實話被抓也贏；說謊被抓就要收回來
  for (const [cards, what, over] of [['C3', 'let', true], ['C3', 'catch', false]]) {
    ({ g, hands } = deal()); hands[0] = cs(cards);
    L.move(g, hands, 0, 'play', -1, { cards: cs(cards), rank: r8 });
    m = what === 'let' ? [1, 2, 3].map(i => L.react(g, hands, i, 'let'))[2] : L.react(g, hands, 1, 'catch');
    assert.equal(m.over, over);
  }
  ({ g, hands } = deal()); hands[0] = cs('C8');
  L.move(g, hands, 0, 'play', -1, { cards: cs('C8'), rank: r8 });
  assert(L.react(g, hands, 1, 'catch').over);
  assert.deepEqual(L.finish(g, [[], [1], [1], [1, 2]]).delta, [3, 2, 2, 0]);
});

test('吹牛：電腦對打都打得完，牌不會多也不會少', () => {
  let most = 0, sum = 0, caught = 0, lies = 0, claims = 0; const N = 1500, len = [];
  for (let k = 0; k < N; k++) {
    const d = L.start(shuffle()), g = d.g, hands = d.hands; let t = k % 4, n = 0, over = false;
    while (!over) {
      assert(++n < 3000, '打不完');
      const a = L.auto(g, hands, t), m = L.move(g, hands, t, a.act, -1, a);
      assert(!m.err, m.err); over = m.over; t = m.next;
      if (m.hold) {
        claims++; if (g.pile.at(-1).cards.some(x => L.rank(x) !== g.rank)) lies++;
        let r = null;
        for (const i of [0, 1, 2, 3].filter(i => i !== g.hold.seat).sort(() => Math.random() - 0.5)) { r = L.react(g, hands, i, L.doubt(g, hands, i) ? 'catch' : 'let'); if (r) break; }
        if (r.ev.kind === 'caught') caught++;
        over = r.over; t = r.next;
      }
      assert.equal(hands.flat().length + g.pile.flatMap(p => p.cards).length + g.gone, 52);
    }
    len.push(n); sum += n; most = Math.max(most, n);
  }
  len.sort((a, b) => a - b);
  console.log(`吹牛：一局中位數 ${len[N / 2]} 手，最長 ${most}；說謊 ${(100 * lies / claims).toFixed(0)}%，被抓 ${(100 * caught / claims).toFixed(0)}%`);
});

test('海盜搶寶：誰拿走、撞牌、海盜旗、全部撞牌留到下一輪', () => {
  assert.equal(T.taker([13, 13, 7, 3], 9), 2);
  assert.equal(T.taker([13, 2, 2, 5], -9), 3);
  assert.equal(T.taker([5, 5, 9, 9], 9), -1);
  assert.equal(T.taker([5, 5, 5, 1], 9), 3);
  assert.deepEqual(cs('H9 DK CA SQ').map(T.worth), [9, 10, -1, -10]);
  const g = { prize: cs('H9 S5 D3'), at: 0, pot: cs('H9'), flags: [true, true, true, true], score: [0, 0, 0, 0], seen: [], last: null, passing: { picks: [null, null, null, null] } };
  const hands = [cs('CK C4 C2'), cs('DK D4 D2'), cs('C7 H4 H6'), cs('D7 S4 S3')];
  const go = xs => xs.map(([s, f], i) => T.pick(g, hands, i, [c(s), f])).at(-1);
  assert(T.pick(g, hands, 0, [c('DK'), false]).err); assert(T.pick(g, hands, 0, 5).err); assert(T.pick(g, hands, 0, [null]).err);
  T.pick(g, hands, 0, [c('CK'), true]); assert(T.pick(g, hands, 0, [c('C4'), false]).err);
  assert(!JSON.stringify(T.view(g, 1)).includes(`[${c('CK')},true]`), '別人看不到我出什麼'); assert.deepEqual(T.view(g, 0).mine, [c('CK'), true]);
  T.pick(g, hands, 1, [c('DK'), false]); T.pick(g, hands, 2, [c('C7'), false]);
  let r = T.pick(g, hands, 3, [c('D7'), false]);
  assert.deepEqual([r.over, g.last.who, g.pot, g.flags[0]], [false, -1, cs('H9 S5'), false], '全撞，留到下一輪');
  assert(T.pick(g, hands, 0, [c('C4'), true]).err, '旗子只能用一次');
  r = go([['C4', false], ['D4', false], ['H6', true], ['S3', false]]);
  assert.deepEqual([g.last.total, g.last.who, g.score], [4, 2, [0, 0, 8, 0]], '9 - 5 合計是正的，最大的拿，海盜旗兩倍');
  r = go([['C2', false], ['D2', false], ['H4', false], ['S4', false]]);
  assert(r.over); assert.deepEqual(T.finish(g).delta, [2, 2, 3, 2]);
});

test('海盜搶寶：電腦打法合規則，明顯比亂出強，但運氣也占一半左右', () => {
  let sum = 0; const N = 400;
  for (let k = 0; k < N; k++) {
    const { g, hands } = T.start(shuffle(), shuffle), me = k % 4; let r;
    assert.equal(new Set([...hands.flat(), ...g.prize]).size, 50); assert.equal(g.prize.filter(T.red).length, 6);
    do for (let i = 0; i < 4; i++) { r = T.pick(g, hands, i, i === me ? T.advisePick(hands[i], g, i) : [hands[i][Math.floor(Math.random() * hands[i].length)], g.flags[i] && Math.random() < 0.1]); assert(!r.err, r.err); } while (!r.over);
    assert.equal(hands.flat().length, 0);
    sum += T.finish(g).delta[me];
  }
  console.log(`海盜搶寶：會想的電腦平均 ${(sum / N).toFixed(2)} 分（亂出是 1.5）`);
  assert(sum / N > 2 && sum / N < 2.6);
});

function room(kind) {
  const S = [], link = [];
  const game = createGame({ kind, config: { TURN_TIME: 25, BOT_DELAY: 2, HOLD: 12, AWAY_DELAY: 5 } });
  for (const i of [0, 1]) {
    link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = m; }, isOpen: () => true, close() {} });
    link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i });
  }
  const until = async f => { for (let i = 0; i < 4000 && !f(); i++) await new Promise(r => setTimeout(r, 5)); assert(f()); };
  return { S, link, game, until };
}
test('兩個遊戲在牌局核心裡都打得完，也不洩漏別人的牌', async () => {
  for (const kind of ['bluff', 'pirate']) {
    const { S, link, game, until } = room(kind);
    link[0].message({ t: 'start' });
    if (kind === 'pirate') {
      assert.deepEqual(S[0].g.passing.done, [false, false, true, true]);
      link[0].message({ t: 'pick', cards: [S[0].hand[0], true], turnId: S[0].turnId });
      assert(S[0].g.mine); assert.equal(S[1].g.mine, null); assert(!('prize' in S[1].g), '後面的寶物不外傳'); assert.equal(S[1].g.flags[0], true, '別人還不知道我插旗');
      link[1].message({ t: 'pick', cards: [S[1].hand[0], false], turnId: S[1].turnId });
      assert.equal(S[0].g.at, 1); assert.equal(S[0].hand.length, 9); assert.equal(S[0].g.last.flags[0], true);
    } else {
      await until(() => S[0].turn === 0 || S[0].phase === 'ended');
      if (S[0].phase === 'playing' && S[0].g.rank === null) {
        link[0].message({ t: 'play', cards: [S[0].hand[0]], rank: 5, turnId: S[0].turnId });
        assert.deepEqual([S[1].g.hold.seat, S[1].g.claim.n, S[1].turn, S[1].turnTime], [0, 1, -1, 12]);
        link[0].message({ t: 'react', what: 'catch', turnId: S[0].turnId });
        link[1].message({ t: 'react', what: 'catch', turnId: S[1].turnId });
        assert(S[0].g.reveal && S[0].g.reveal.catcher === 1);
      }
    }
    await until(() => S[0].phase === 'ended');
    assert.equal(S[0].result.rows.length, 4);
    const again = createGame({ saved: JSON.parse(JSON.stringify(game.save())) }); again.stop();
    game.stop();
  }
});

test('已經拿掉的遊戲（十三張）的存檔：回到大廳，不會出錯', () => {
  const people = [{ token: 'token-0000', name: 'P0', scores: { thirteen: 5, bigtwo: 3 } }];
  const saved = { people, played: { thirteen: 2, bigtwo: 1 }, botScores: [{}, {}, {}, {}], seats: [0, 1, 2, 3].map(i => ({ token: i ? null : 'token-0000', bot: i > 0, hand: [1, 2, 3], passed: false })), kind: 'thirteen', g: { passing: { picks: [null, [], [], []] }, sets: null }, host: 'token-0000', phase: 'playing', round: 3, turn: -1, turnId: 9, table: null, shown: null, mustClub3: false, finished: [], result: null, evN: 5 };
  let s;
  const game = createGame({ saved }), link = game.attach({ send: m => { s = m; }, isOpen: () => true, close() {} });
  link.message({ t: 'join', token: 'token-0000', name: 'P0' });
  assert.deepEqual([s.kind, s.phase, s.boards.map(b => b.kind), s.seats[0].score], ['bigtwo', 'lobby', ['bigtwo'], 3]);
  link.message({ t: 'start' }); assert.equal(s.hand.length, 13);
  game.stop();
});
