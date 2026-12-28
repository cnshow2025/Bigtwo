// 吹牛：規則、計分、保密、整局跑得完
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const L = require('../public/bluff.js');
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
test('吹牛在牌局核心裡都打得完，也不洩漏別人的牌', async () => {
  for (const kind of ['bluff']) {
    const { S, link, game, until } = room(kind);
    link[0].message({ t: 'start' });
    await until(() => S[0].turn === 0 || S[0].phase === 'ended');
    if (S[0].phase === 'playing' && S[0].g.rank === null) {
      link[0].message({ t: 'play', cards: [S[0].hand[0]], rank: 5, turnId: S[0].turnId });
      assert.deepEqual([S[1].g.hold.seat, S[1].g.claim.n, S[1].turn, S[1].turnTime], [0, 1, -1, 12]);
      link[0].message({ t: 'react', what: 'catch', turnId: S[0].turnId });
      link[1].message({ t: 'react', what: 'catch', turnId: S[1].turnId });
      assert(S[0].g.reveal && S[0].g.reveal.catcher === 1);
    }
    await until(() => S[0].phase === 'ended');
    assert.equal(S[0].result.rows.length, 4);
    const again = createGame({ saved: JSON.parse(JSON.stringify(game.save())) }); again.stop();
    game.stop();
  }
});

for (const old of ['thirteen', 'pirate', 'contract', 'eights']) test(`已經拿掉的遊戲（${old}）的存檔：回到大廳，不會出錯`, () => {
  const people = [{ token: 'token-0000', name: 'P0', scores: { [old]: 5, bigtwo: 3 } }];
  const saved = { people, played: { [old]: 2, bigtwo: 1 }, botScores: [{}, {}, {}, {}], seats: [0, 1, 2, 3].map(i => ({ token: i ? null : 'token-0000', bot: i > 0, hand: [1, 2, 3], passed: false })), kind: old, g: { passing: { picks: [null, [], [], []] }, sets: null }, host: 'token-0000', phase: 'playing', round: 3, turn: -1, turnId: 9, table: null, shown: null, mustClub3: false, finished: [], result: null, evN: 5 };
  let s;
  const game = createGame({ saved }), link = game.attach({ send: m => { s = m; }, isOpen: () => true, close() {} });
  link.message({ t: 'join', token: 'token-0000', name: 'P0' });
  assert.deepEqual([s.kind, s.phase, s.boards.map(b => b.kind), s.seats[0].score], ['bigtwo', 'lobby', ['bigtwo'], 3]);
  link.message({ t: 'start' }); assert.equal(s.hand.length, 13);
  game.stop();
});
