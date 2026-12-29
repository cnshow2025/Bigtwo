// 累積分數和暫停：每個遊戲分開、回大廳不歸零、電腦也算、存檔還在、歸零只清現在的遊戲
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

test('暫停：計時和電腦都停住、不能出牌、離線重連還在、別人也能按繼續', async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const kind of ['bigtwo', 'hearts', 'twentyone', 'bluff', 'nines', 'bingo']) {
    const cfg = { TURN_TIME: 20, BOT_DELAY: 5, HOLD: 20, AWAY_DELAY: 5 }, S = [], link = [], on = [true, true, true];
    const game = createGame({ kind, config: cfg });
    const join = i => { link[i] = game.attach({ send: m => { if (m.t === 'state') S[i] = JSON.parse(JSON.stringify(m)); }, isOpen: () => on[i], close() {} }); link[i].message({ t: 'join', token: 'token-000' + i, name: 'P' + i }); };
    join(0); join(1);
    link[1].message({ t: 'pause', on: true });
    assert.equal(S[0].paused, null, '大廳不能暫停');
    link[0].message({ t: 'start' });
    await wait(40);
    link[1].message({ t: 'pause', on: true });
    assert.deepEqual([S[0].paused, S[0].ev.kind], [{ seat: 1, name: 'P1' }, 'pause'], kind);
    const look = () => JSON.stringify([S[0].turnId, S[0].seats.map(s => s.count), S[0].table, S[0].g]);
    const was = look();
    for (const i of [0, 1]) for (const t of ['play', 'pass', 'react', 'pick']) link[i].message({ t, what: 'let', do: 'stand', cards: S[i].hand.slice(0, 1), turnId: S[i].turnId });
    on[1] = false; link[1].closed();   // 按暫停的人離開
    await wait(1200);                  // 超過每秒檢查一次的代選
    assert.equal(look(), was, kind + ' 暫停時牌局不動');
    on[1] = true; join(1);
    assert.equal(S[1].paused.seat, 1);
    const saved = JSON.parse(JSON.stringify(game.save()));
    link[0].message({ t: 'pause', on: false });
    assert.equal(S[1].paused, null);
    for (let n = 0; n < 200 && look() === was; n++) await wait(10);
    assert.notEqual(look(), was, kind + ' 繼續後照常進行');
    game.stop();
    const again = createGame({ config: cfg, saved });
    assert.equal(again.save().paused.name, 'P1', '房主重開 App 還是暫停');
    again.stop();
  }
});

test('人頭：玩家選的大家都看得到、亂傳的不算、存檔記得；空位是電腦角色', () => {
  const S = [], game = createGame({ config: { TURN_TIME: 100, BOT_DELAY: 1000 } });
  const join = (i, face) => { const l = game.attach({ send: m => { if (m.t === 'state') S[i] = m; }, isOpen: () => true, close() {} }); l.message({ t: 'join', token: 'token-000' + i, name: 'P' + i, face }); return l; };
  join(0, 3); join(1, 99); join(2, '<svg>');
  assert.deepEqual(S[1].seats.map(s => s.face), [3, 0, 0, 'b3']);
  join(1, 4);
  assert.equal(S[0].seats[1].face, 4, '重新進來可以換');
  const saved = JSON.parse(JSON.stringify(game.save())); game.stop();
  const again = createGame({ saved }); assert.deepEqual(again.save().people.map(p => p.face), [3, 4, 0]); again.stop();
});
