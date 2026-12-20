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
      if (m.type() === 'error') {
        console.log(m.text().slice(0, 200));
        errors.push(m.text());
      }
    });
    if (process.env.BLOCK) await p.route('**/flow-worker-*.js', (r) => r.abort());
    await p.goto((process.env.GAME||'http://127.0.0.1:4173/index.html')+'?qa&renderer=' + mode);
    await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 60000 });
    await p.click('#play');
    await wait(800);
    await qa(() => {
      let q = cloudbreakQA,
        t = q.trip;
      q.setTime(8.033);
      let e = document.querySelector('#fog');
      e.value = 0;
      e.dispatchEvent(new Event('input'));
      t.key('KeyY');
      Object.assign(t.state, { flight: 'hover', pitch: -0.32, view: -0.54 });
      t.ship.set(50, 138, 0);
    });
    await wait(3100);
    const normals = () =>
      qa(() => {
        const mesh = cloudbreakQA.scene.children.find(
          (o) => o.geometry?.attributes?.position?.count === 145 * 133,
        );
        const g = mesh.geometry,
          n = g.attributes.normal,
          idx = g.index.array;
        let zeros = 0;
        for (let i = 0; i < g.drawRange.count; i++) if (!n.getY(idx[i])) zeros++;
        return [zeros, g.drawRange.count];
      });
    console.log('start', await normals());
    await qa(() => cloudbreakQA.trip.ship.set(630, 138, -540));
    await shot('line');
    assert.equal((await normals())[0], 0);
    await wait(3000);
    await shot('steady');
    console.log('flight', await normals());
    await qa(() => {
      const q = cloudbreakQA;
      q.damage(479, -540, 145, 80);
      q.trip.ship.set(654, 74, -490);
      q.trip.state.pitch = -0.7;
      q.trip.state.view = 0.7;
    });
    await wait(1900);
    await shot('one');
    console.log('edit', await normals());
    const report = () =>
      qa(() => {
        let f = cloudbreakQA.snapshot().world.flood,
          n = 0,
          vol = 0;
        for (let i = 0; i < f.cells.length; i += 2) {
          let x = ((f.cells[i] % 8192) - 4096) * 4,
            z = ((f.cells[i] >> 13) - 4096) * 4;
          if (x > 610 && z < -370 && z > -640) {
            n++;
            vol += f.cells[i + 1];
          }
        }
        return [f.ticks, f.sources.length, n, vol];
      });
    console.log('initial', await report());
    assert.equal((await normals())[0], 0);
    await qa(async () => {
      const q = cloudbreakQA,
        s = structuredClone(q.snapshot());
      s.world.flood = { version: 1, sources: [], cells: [], ticks: 0 };
      q.restore(s);
      await q.save();
    });
    await p.reload();
    await p.waitForFunction(() => window.cloudbreakQA);
    await p.click('#play');
    await wait(1300);
    const restored = await report();
    console.log('repaired', restored);
    assert(restored[0] > 0 && restored[1] > 0);
    assert.equal(await qa(() => cloudbreakQA.snapshot().world.count), 1);
    await qa(() => {
      let q = cloudbreakQA;
      q.damage(653, -505, 145, 80);
      q.trip.ship.set(707, 110, -406);
      q.trip.state.pitch = -0.75;
      q.trip.state.view = 0.7;
    });
    await shot('second');
    const a = await report();
    console.log('second', a);
    await wait(4100);
    await shot('fill');
    const b = await report();
    console.log('later', b);
    assert(b[0] > a[0] && b[3] > a[3] + 1);
    assert.equal((await normals())[0], 0);
    console.log('PASS');
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})();
