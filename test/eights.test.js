// 瘋狂八點：能出的牌、抽牌、指定花色、計分、整局跑得完
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/rules.js');
const E = require('../public/eights.js');
const { createGame } = require('../public/engine.js');
const c = s => R.RANKS.indexOf(s.slice(1)) * 4 + 'CDHS'.indexOf(s[0]);
const cs = s => s.split(' ').map(c);
const mix = d => { d = d.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; };
const deck = () => mix(Array.from({ length: 52 }, (_, i) => i));

test('能出的牌、指定花色、抽牌、點數', () => {
  assert.deepEqual(E.legal(cs('C3 H5 S9 D8'), c('H9'), 2), cs('H5 S9 D8'));
  assert.deepEqual(E.legal(cs('C3 H5 S9'), c('H8'), 0), cs('C3'), '出 8 之後看指定的花色');
  assert.equal(E.sum(cs('C8 DA HK S9 D2')), 50 + 1 + 10 + 9 + 2);
  const g = { stock: cs('S4 C5'), pile: [c('H9')], suit: 2, drew: -1, drawn: null, idle: 0, last: null }, hands = [cs('C3 D8'), cs('C6'), cs('C7'), cs('D7')];
  assert(E.move(g, hands, 0, 'play', c('C3')).err);
  assert(E.move(g, hands, 0, 'play', c('H9')).err, '不是自己的牌');
  for (const suit of [undefined, 4, '1']) assert(E.move(g, hands, 0, 'play', c('D8'), { suit }).err);
  let m = E.move(g, hands, 0, 'pass', -1);
  assert.deepEqual([m.ev.can, m.next, g.drawn], [true, 0, c('C5')], '有 8 可以出，所以還是自己');
  assert.equal(E.view(g, 1).drawn, null); assert.equal(E.view(g, 0).drawn, c('C5'));
  m = E.move(g, hands, 0, 'play', c('D8'), { suit: 0 });
  assert.deepEqual([m.next, g.suit], [1, 0]);
  m = E.move(g, hands, 1, 'play', c('C6'));
  assert(m.over);
  assert.deepEqual(E.finish(g, hands).pts, [8, 0, 7, 7]);
  assert.deepEqual(E.finish(g, hands).delta, [0, 3, 2, 2]);
});

test('抽到不能出就換下一家；牌堆用完重洗；都不能動就結束', () => {
  const g = { stock: [c('S4')], pile: cs('D3 H9'), suit: 2, drew: -1, drawn: null, idle: 0, last: null }, hands = [cs('C3'), cs('C6'), cs('C7'), cs('S7')];
  assert.deepEqual([E.move(g, hands, 0, 'pass', -1).next, hands[0].length], [1, 2]);
  assert.equal(E.move(g, hands, 1, 'pass', -1).next, 2);
  assert(hands[1].includes(c('D3'))); assert.equal(g.pile.length, 1);
  assert(!E.move(g, hands, 2, 'pass', -1).over); E.move(g, hands, 3, 'pass', -1); E.move(g, hands, 0, 'pass', -1);
  assert(E.move(g, hands, 1, 'pass', -1).over);
});

test('電腦對打都打得完，牌不會多也不會少', () => {
  const len = [];
  for (let k = 0; k < 3000; k++) {
    const { g, hands } = E.start(deck()); let t = k % 4, n = 0, over = false;
    assert(!E.wild(g.pile[0]));
    while (!over) {
      const a = E.auto(g, hands, t), m = E.move(g, hands, t, a.act, a.card, a, mix);
      assert(!m.err, m.err); over = m.over; t = m.next; assert(++n < 2000);
      assert.equal(new Set([...hands.flat(), ...g.stock, ...g.pile]).size, 52);
    }
    len.push(n);
  }
  len.sort((a, b) => a - b); console.log(`瘋狂八點：一局中位數 ${len[1500]} 手，最長 ${len[2999]}`);
});

test('在牌局核心裡打完一局', async () => {
  let s;
  const game = createGame({ kind: 'eights', config: { TURN_TIME: 5, BOT_DELAY: 1 } });
  const link = game.attach({ send: m => { if (m.t === 'state') s = m; }, isOpen: () => true, close() {} });
  link.message({ t: 'join', token: 'token-0001', name: 'A' });
  link.message({ t: 'start' });
  assert.equal(s.hand.length, 7); assert(!('pile' in s.g)); assert.equal(typeof s.g.stock, 'number');
  for (let i = 0; i < 3000 && s.phase !== 'ended'; i++) await new Promise(r => setTimeout(r, 4));
  assert.equal(s.phase, 'ended'); assert.equal(Math.max(...s.result.rows.map(r => r.delta)), 3);
  game.stop();
});
