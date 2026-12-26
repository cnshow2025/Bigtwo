// 累積分數：每個遊戲分開、回大廳不歸零、電腦也算、存檔還在、歸零只清現在的遊戲
const test = require('node:test');
const assert = require('node:assert');
const { createGame } = require('../public/engine.js');

function room(saved) {
  let s;
  const game = createGame({ saved, config: { TURN_TIME: 1, BOT_DELAY: 1 } });
  const link = game.attach({ send: m => { if (m.t === 'state') s = m; }, isOpen: () => true, close() {} });
  link.message({ t: 'join', token: 'token-0001', name: '阿明' });
  const finish = async () => { for (let i = 0; i < 2000 && s.phase !== 'ended'; i++) await new Promise(r => setTimeout(r, 5)); assert.equal(s.phase, 'ended'); };
  return { game, send: m => link.message(m), get s() { return s; }, finish };
}

test('累積分數跨局、跨大廳、跨遊戲', async () => {
  const r = room();
  assert.deepEqual([r.s.played, r.s.boards], [0, []]);
  r.send({ t: 'start' }); await r.finish();
  r.send({ t: 'start' }); await r.finish();
  const before = r.s.seats.map(s => s.score);
  assert.equal(r.s.played, 2);
  assert.equal(before.reduce((a, b) => a + b), 12);
  r.send({ t: 'lobby' });
  assert.deepEqual(r.s.boards[0].rows.map(x => x.score).sort(), before.slice().sort(), '回大廳後四個人都還在');
  r.send({ t: 'start' });
  assert.deepEqual(r.s.seats.map(s => s.score), before, '再開始接著累積');
  r.send({ t: 'lobby' });
  assert.equal(r.s.boards[0].played, 2, '中止的局不算');
  r.send({ t: 'game', kind: 'nines' });
  assert.equal(r.s.played, 0);
  r.send({ t: 'start' }); await r.finish();
  assert.deepEqual(r.s.boards.map(b => [b.kind, b.played]), [['bigtwo', 2], ['nines', 1]]);
  const back = room(JSON.parse(JSON.stringify(r.game.save())));
  assert.deepEqual(back.s.boards, r.s.boards, '存檔接著打，分數還在');
  back.game.stop();
  r.send({ t: 'lobby' });
  r.send({ t: 'resetScore' });
  assert.deepEqual(r.s.boards.map(b => b.kind), ['bigtwo']);
  r.game.stop();
});
