process.env.WWQA ||= 'planning/phase-6/local-checks';require('node:fs').mkdirSync(process.env.WWQA,{recursive:true})
const { chromium } = require('playwright'),
  fs = require('fs'),
  assert = require('assert/strict'),
  folder = process.env.WWQA+'/',
  id = process.argv[2] || 'new',
  mode = process.argv[3] || '';
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await browser.newPage({
        viewport: { width: +process.env.WIDTH || 960, height: +process.env.HEIGHT || 600 },
      }),
      wait = (t) => p.waitForTimeout(t),
      qa = (f, a) => p.evaluate(f, a),
      shot = async (n) => {
        await wait(650);
        await p.screenshot({ path: folder + id + n + '.jpg' });
      },
      key = (k) => p.keyboard.press(k),
      errors = [];
    p.on('pageerror', (e) => {
      console.error(e);
      errors.push(e);
    });
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 200));
    });
    await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=' + mode);
    await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 60000 });
    await p.click('#play');
    await wait(800);
    const until = (f) => p.waitForFunction(f, null, { timeout: 18000 });
    const info = () =>
      qa(() => {
        let q = cloudbreakQA,
          t = q.trip;
        return [
          q.state().mode,
          t.state.ride,
          t.state.flight,
          t.state.dock,
          t.ship.toArray(),
          q.state().at,
          q.state().fortress.ramp,
        ];
      });
    await qa(() => {
      const q = cloudbreakQA;
      q.setTime(10);
      q.relocateFortress(165, 10, 0.15);
    });
    await key('c');
    await until(() => cloudbreakQA.trip.state.flight === 'park' && cloudbreakQA.trip.state.dock >= 0);
    console.log('called', await info());
    await qa(() => {
      const q = cloudbreakQA;
      q.jumpTo(...q.deckPoint(10, 16, 48).toArray(), -0.64, -0.21);
    });
    await shot('deck');
    await qa(() => {
      const q = cloudbreakQA;
      q.jumpTo(...q.deckPoint(26.4, 26, -6).toArray(), Math.PI + 0.15, -0.23);
    });
    await shot('overview');
    const approach = () =>
      qa(() => {
        const q = cloudbreakQA;
        q.jumpTo(...q.trip.port(5, 8).toArray(), q.trip.state.yaw, -0.1);
      });
    await approach();
    await wait(300);
    await key('e');
    await wait(400);
    console.log('boarded', await info());
    assert.equal((await info())[1], 'ship');
    await p.keyboard.down('Space');
    await wait(950);
    await p.keyboard.up('Space');
    await until(() => cloudbreakQA.trip.state.flight === 'hover');
    await shot('rise');
    await key('l');
    await until(() => cloudbreakQA.trip.state.flight === 'park');
    assert((await info())[3] >= 0);
    await key('e');
    await wait(500);
    console.log('outside', await info());
    await shot('exit');
    assert(Math.abs((await info())[5][1] - (await info())[4][1]) < 0.5);
    await qa(() => cloudbreakQA.save());
    await p.reload();
    await until(() => window.cloudbreakQA);
    await p.click('#play');
    await wait(500);
    console.log('reloaded', await info());
    assert((await info())[3] >= 0);
    await qa(() => cloudbreakQA.relocateFortress(165, 10, 0));
    await p.keyboard.down('w');
    await wait(1300);
    await p.keyboard.up('w');
    await key('e');
    await wait(250);
    assert(
      await qa(() => {
        let q = cloudbreakQA;
        return q.trip.ship.distanceTo(q.deckPoint(27, 16, 34)) < 0.1;
      }),
    );
    await qa(() => {
      let q = cloudbreakQA;
      q.jumpTo(...q.deckPoint(-25, 3, 50).toArray(), Math.PI, -0.32);
    });
    await key('g');
    await wait(1200);
    await shot('ramp');
    await p.keyboard.down('w');
    await p.keyboard.down('Shift');
    await wait(3150);
    await p.keyboard.up('Shift');
    await p.keyboard.up('w');
    console.log('walked', await info());
    assert(
      await qa(() => {
        let q = cloudbreakQA;
        return q.state().at[2] > q.rampTip().z + 1;
      }),
    );
    await key('g');
    await wait(350);
    assert(!(await info())[6]);
    await qa(() => {
      const q = cloudbreakQA;
      let s = structuredClone(q.snapshot());
      delete s.expedition.dock;
      s.expedition.ship = q.deckPoint(27, 0, 34).toArray();
      s.player = q.deckPoint(27, 16, 34).toArray();
      q.restore(s);
    });
    await wait(500);
    assert.equal((await info())[3], 1);
    assert(
      await qa(() => {
        let q = cloudbreakQA;
        return q.trip.ship.distanceTo(q.deckPoint(3, 16, 38)) < 0.1;
      }),
    );
    await qa(() => {
      let q = cloudbreakQA;
      q.jumpTo(...q.deckPoint(48, 16, 35).toArray(), 0, 0);
    });
    await p.keyboard.down('d');
    await wait(700);
    await key('Space');
    await wait(2450);
    await p.keyboard.up('d');
    assert(
      await qa(() => {
        const q = cloudbreakQA;
        return q.state().at[0] > q.deckPoint(52, 16, 35).x && q.state().at[1] < q.deckPoint(52, 16, 35).y - 5;
      }),
    );
    console.log('Recovery, alternate pad and side jump PASS');
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})();
