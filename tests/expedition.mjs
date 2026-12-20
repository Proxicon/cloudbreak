// Reuse the project's deterministic harness. Exercise transitions without substituting a second game model.
import './replay.mjs';
import assert from 'node:assert/strict';
const { valid } = await import('./qa-saves.mjs');
const q = globalThis.cloudbreakQA;
q.reset(2841);
const t = q.trip;
const tap = (code) => t.key(code);
const advance = (frames, ...codes) => {
  const keys = new Set(codes);
  while (frames--) t.step(0.045, keys);
};
const jump = (x, z) => q.jumpTo(x, q.sample(x, z), z);
const fly = (dest) => {
  if (!t.state.ride) tap('KeyY');
  advance(165, 'Space', 'ShiftLeft');
  assert(t.ship.y>=1500);assert.equal(t.menu,'');tap('KeyT');
  assert.equal(t.menu, 'space');
  tap('Digit' + (dest + 1));
  assert.equal(t.menu, '');
  assert.equal(t.away, !!dest);
  assert(valid(q.snapshot()));
};
const pad = (x, z) => {
  jump(x, z);
  tap('Digit2');
};
pad(60, 94);
pad(48, 94);
tap('KeyE');
assert.equal(q.state().at[0], 60);
q.damage(48, 94, 12, 4);
tap('KeyE');
assert.equal(q.state().at[0], 60);
tap('KeyX');
assert.equal(t.state.pads.length, 1);
for (const x of [-9160, 9160])
  for (const z of [-8390, 8390]) {
    jump(x, z);
    q.damage(x, z, 30, 10);
    const checkpoint = structuredClone(q.snapshot()),
      y = q.sample(x, z);
    assert(valid(checkpoint));
    q.restore(checkpoint);
    assert.equal(q.sample(x, z), y);
  }
const savedHome = q.sample(-9160, 8390);
for (const [x, z] of [
  [-160, 2400],
  [-160, -623],
  [660, 148],
  [9000, 8100],
]) {
  jump(x, z);
  tap('KeyC');
  tap('KeyC');
  advance(400);
  if (t.state.flight === 'park') assert(Math.hypot(t.ship.x - x, t.ship.z - z) < 250);
  tap('KeyY');
  assert.equal(t.state.ride, 'ship');
  tap('KeyE');
}
console.log('Blocked warp, home edge edits, recall and rescue passed');
let prior = new Set();
for (let visit = 0; visit < 3; visit++)
  for (let i = 1; i <= 5; i++) {
    fly(i);
    advance(2);
    const e = t.state,
      seed = e.visit.seed;
    assert(!prior.has(seed));
    prior.add(seed);
    assert.equal(e.pads.length, 0);
    assert.equal(e.visited.length, 1);
    for (const pos of e.sites) assert.equal(q.sample(pos[0], pos[2]), pos[1]);
    if (!visit) {
      for (const [k, pos] of e.sites.entries()) {
        t.ship.set(pos[0], 230, pos[2]);
        tap('KeyL');
        advance(140);
        assert.equal(t.state.flight, 'park');
        tap('KeyE');
        assert(!t.state.ride);
        assert(Math.hypot(t.ship.x - pos[0], t.ship.z - pos[2]) < 240);
        q.jumpTo(...pos);
        tap('KeyE');
        assert.equal(t.state.cargo.length, k + 1);
        if (k === 0) {
          tap('Digit2');
          assert.equal(t.state.pads.length, 1);
        }
        const checkpoint = structuredClone(q.snapshot());
        assert(valid(checkpoint));
        q.restore(checkpoint);
        assert.deepEqual(t.state.sites, e.sites);
        assert.equal(t.state.visit.seed, seed);
        tap('KeyY');
      }
      fly(0);
      tap('KeyL');
      for(let n=0;n<340&&t.state.flight!=='park';n++)advance(1)
      assert.equal(t.state.flight,'park')
      assert.equal(t.state.gallery.length, 3 * i);
      assert.equal(t.state.cargo.length, 0);
      assert.equal(t.state.pads.length, 1);
      assert.equal(q.sample(-9160, 8390), savedHome);
    } else assert(!t.finds.some((o) => o.visible));
  }
fly(0);
const bad = structuredClone(q.snapshot());
bad.expedition.cargo.push(0);
assert(!valid(bad));
console.log(
  '15 seeds, 15 landings and pickups, same-site restore, gallery, duplicate guard and repeat visits passed',
);

// Fail once while preparing the next destination and verify rollback.
advance(165, 'Space', 'ShiftLeft');
assert.equal(t.menu,'');tap('KeyT');assert.equal(t.menu,'space');
const prepare = q.valley.prepare,
  report = console.error;
let rejected = false;
try {
  q.valley.prepare = () => {
    throw Error('injected destination failure');
  };
  console.error = (error) => {
    rejected = error.message === 'injected destination failure';
  };
  tap('Digit3');
} finally {
  q.valley.prepare = prepare;
  console.error = report;
}
assert(rejected && !t.away);
assert.equal(t.state.gallery.length, 15);
assert.equal(q.sample(-9160, 8390), savedHome);
console.log('Failed destination rollback passed');
