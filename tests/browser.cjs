/* Run against a built Vite preview on localhost:4891 with Playwright available.
   Usage: node tests/browser.cjs verify|stress|roundtrip|originals|manual4|hunt4|normal4|bay4|fog4 <evidence folder>
   Roundtrip uses the generated Phase 2 fixture in that folder. */
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const folder = path.resolve(process.argv[3] || 'planning/phase-4/rerun');
fs.mkdirSync(folder, { recursive: true });
const test = process.argv[2];
(async () => {
  const b = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ viewport: { width: 960, height: 600 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e));
    const shot = (name) => p.screenshot({ path: path.join(folder, name + '.jpg') }),
      qa = (f) => p.evaluate(f),
      key = async (k) => {
        await p.keyboard.press(k)
        if (/^[1-6]$/.test(k)) await p.waitForFunction(()=>!cloudbreakQA.trip.warping)
      },
      wait = (t) => p.waitForTimeout(t);
    await p.goto(
      (process.env.GAME||'http://localhost:4891/')+'?qa' +
        (process.env.WEBGL || ['originals', 'roundtrip'].includes(test) ? '&renderer=webgl' : ''),
    );
    await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 90000 });
    await p.click('#play');
    await wait(900);
    const cases = {
      manual4: async () => {
        const assert = require('node:assert/strict');
        for (let i = 0; i < 3; i++) {
          await p.evaluate((i) => {
            const q = cloudbreakQA,
              s = q.snapshot();
            s.vehicles[i] = { position: [42, 0.07, 80], attached: false, yaw: Math.PI };
            q.restore(s);
            q.mount(i);
          }, i);
          await p.keyboard.down('w');
          await p.waitForFunction(() => cloudbreakQA.trip.state.carrier.stowed, null, { timeout: 7000 });
          await p.keyboard.up('w');
          assert.equal(await qa(() => cloudbreakQA.trip.state.carrier.slot), i);
          console.log('loaded', i);
          await key('v');
          await p.keyboard.down('w');
          await wait(1500);
          await p.keyboard.up('w');
          assert(await qa(() => cloudbreakQA.snapshot().player[2] > 73));
          await key('e');
          await qa(() => cloudbreakQA.reset(2841));
        }
        await qa(() => cloudbreakQA.jumpTo(42, 0, 71));
        await key('e');
        await qa(() => cloudbreakQA.jumpTo(42, 0, 91));
        await wait(600);
        await shot('dome4');
        await key('y');
        await p.keyboard.down('Space');
        await wait(1300);
        await p.keyboard.up('Space');
        await qa(() => {
          const q = cloudbreakQA,
            t = q.trip;
          t.ship.y = 680;
          t.key('KeyM');
          t.key('Digit4');
          t.ship.fromArray(t.state.sites[0]);
          t.ship.y = 300;
        });
        await key('l');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park');
        await key('e');
        await key('v');
        assert.equal(await qa(() => cloudbreakQA.state().mode), 'atv');
        await qa(() => {
          const q = cloudbreakQA,
            s = q.snapshot(),
            i = s.expedition.carrier.slot;
          s.player = s.expedition.sites[0];
          s.vehicles[i].position = s.player;
          q.restore(s);
          q.trip.wild.reset();
        });
        await p.waitForFunction(() => cloudbreakQA.trip.wild.held);
        await shot('caught4');
        await key('c');
        await wait(300);
        assert(await qa(() => !!cloudbreakQA.trip.pickup));
        await p.waitForFunction(() => cloudbreakQA.trip.wild.grace > 2);
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park');
        await shot('extract4');
        console.log('PASS');
      },
      laser4: async () => {
        const assert = require('node:assert/strict');
        await qa(()=>{
          const q=cloudbreakQA,t=q.trip;
          t.key('KeyY');
          t.ship.y=680;t.state.flight='hover';
          t.key('KeyM');t.key('Digit2');
          t.state.flight='park';t.key('KeyE');
          const [x,y,z]=t.state.sites[0];
          q.jumpTo(x,q.sample(x,z+32),z+32);
        });
        await p.waitForFunction(()=>cloudbreakQA.trip.wild.held,null,{timeout:16000});
        await shot('orange');
        await qa(()=>cloudbreakQA.restore(structuredClone(cloudbreakQA.snapshot())));
        await wait(4200);
        await key('1');
        const aim=()=>qa(()=>{
          const q=cloudbreakQA,b=q.scene.getObjectByName('Sand crawler 0');
          const {x,y,z}=b.position;
          const py=q.sample(x,z+10);
          q.jumpTo(x,py,z+10,0,Math.atan2(y+1.7-py-1.72,10));
          return [b.visible,q.trip.state.laser,q.trip.wild.zone];
        });
        await p.mouse.move(480,300);await wait(100);console.log(await aim());
        await wait(250);
        await shot('full');
        for(let n=1;n<=2;n++){
          await p.mouse.down();await p.mouse.up();
          await wait(330);
          await shot(n===1?'half':'gone');
          const result=await qa(()=>[cloudbreakQA.trip.state.damage,cloudbreakQA.scene.getObjectByName('Sand crawler 0').visible]);
          console.log(result);
          assert.equal(result[0]['guard0:0'],n);
          assert.equal(result[1],n===1);
        }
        await qa(()=>cloudbreakQA.save());
        await p.reload();
        await p.waitForFunction(()=>window.cloudbreakQA,null,{timeout:90000});
        await p.click('#play');await wait(600);
        assert(await qa(()=>cloudbreakQA.trip.state.damage['guard0:0']===2&&!cloudbreakQA.scene.getObjectByName('Sand crawler 0').visible));
        console.log('PASS');
      },
      hunt4: async () => {
        const assert = require('node:assert/strict');
        for (let i = 1; i <= 5; i++) {
          const result = await p.evaluate((i) => {
            const q = cloudbreakQA,
              t = q.trip;
            if (!t.state.ride) t.key('KeyY');
            t.ship.y = 680;
            t.state.flight = 'hover';
            t.key('KeyM');
            t.key('Digit' + (i + 1));
            const distances = [];
            for (let site of t.state.sites) {
              t.ship.fromArray(site);
              t.ship.y = 260;
              t.key('KeyL');
              for (let j = 0; j < 115; j++) t.step(0.045, new Set());
              distances.push([
                Math.round(Math.hypot(t.ship.x - site[0], t.ship.z - site[2])),
                t.state.flight,
              ]);
              t.state.flight = 'hover';
            }
            t.state.flight = 'park';
            t.key('KeyE');
            const [x, y, z] = t.state.sites[2];
            q.jumpTo(x, q.sample(x, z + 26), z + 26, 0, -0.06);
            return distances;
          }, i);
          console.log(i, result);
          await wait(850);
          await shot('guardian' + i);
          await p.waitForFunction(() => cloudbreakQA.trip.wild.held, null, { timeout: 12000 });
          await shot('bubble' + i);
          if (i === 1) {
            await qa(() => cloudbreakQA.save());
            await p.reload();
            await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 90000 });
            await p.click('#play');
            await wait(500);
            assert(await qa(() => cloudbreakQA.trip.wild.grace > 10 && !cloudbreakQA.trip.wild.held));
            await shot('protected4');
          } else await p.waitForFunction(() => cloudbreakQA.trip.wild.grace > 3);
        }
        console.log('PASS');
      },
      normal4: async () => {
        const assert = require('node:assert/strict');
        const hold = async (k, t) => {
          await p.keyboard.down(k);
          await wait(t);
          await p.keyboard.up(k);
        };
        const until = (fn) => p.waitForFunction(fn, null, { timeout: 35000 });
        const id = await qa(() => cloudbreakQA.state().backend);
        await shot('start' + id);
        await key('c');
        await until(() => cloudbreakQA.trip.state.flight === 'park');
        await key('y');
        await p.keyboard.down('Space');
        await p.keyboard.down('Shift');
        await until(() => cloudbreakQA.trip.ship.y>650 && !cloudbreakQA.trip.menu);
        await key('m');
        await until(() => cloudbreakQA.trip.menu==='space');
        await p.keyboard.up('Space');
        await p.keyboard.up('Shift');
        await key('3');
        await wait(1000);
        await shot('flight' + id);
        await key('l');
        await until(() => cloudbreakQA.trip.state.flight === 'park');
        await key('e');
        await wait(600);
        await shot('land' + id);
        await key('y');
        await p.keyboard.down('Space');
        await p.keyboard.down('Shift');
        await until(() => cloudbreakQA.trip.ship.y>650 && !cloudbreakQA.trip.menu);
        await key('m');
        await until(() => cloudbreakQA.trip.menu==='space');
        await p.keyboard.up('Space');
        await p.keyboard.up('Shift');
        await key('1');
        await key('l');
        await until(() => cloudbreakQA.trip.state.flight === 'park');
        assert(!(await qa(() => cloudbreakQA.trip.away)));
        console.log('PASS', id, await qa(() => cloudbreakQA.frames().slice(-5)));
      },
      bay4: async () => {
        const assert = require('node:assert/strict'),
          s = () => qa(() => cloudbreakQA.snapshot().expedition),
          mode = () => qa(() => cloudbreakQA.state().mode);
        await qa(() => cloudbreakQA.jumpTo(42, 0, 81));
        await wait(400);
        await shot('rear');
        await qa(() => cloudbreakQA.jumpTo(42, 0, 71));
        await key('e');
        console.log('load', (await s()).carrier);
        assert((await s()).carrier.stowed);
        await key('y');
        await p.keyboard.down('Space');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'hover');
        await wait(500);
        await p.keyboard.up('Space');
        await shot('bird4');
        await qa(() => {
          let t = cloudbreakQA.trip;
          t.ship.y = 660;
          t.key('KeyM');
          t.key('Digit3');
        });
        await key('l');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park', {}, { timeout: 14000 });
        await key('e');
        await wait(600);
        await qa(() => {
          let q = cloudbreakQA,
            v = q.trip.port(0, 9);
          q.jumpTo(v.x, q.sample(v.x, v.z), v.z);
        });
        await key('e');
        console.log('drive', await mode());
        assert.equal(await mode(), 'atv');
        await p.keyboard.down('w');
        await wait(1900);
        await p.keyboard.up('w');
        await shot('driving4');
        await key('c');
        await wait(400);
        console.log('pickup', (await s()).summon);
        assert(await qa(() => cloudbreakQA.save()));
        await p.reload();
        await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 80000 });
        await p.click('#play');
        await wait(500);
        console.log('reload', await mode());
        assert.equal(await mode(), 'atv');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park', null, { timeout: 15000 });
        await key('y');
        await p.keyboard.down('Space');
        await wait(1200);
        await p.keyboard.up('Space');
        console.log('recover', (await s()).carrier);
        assert((await s()).carrier.stowed);
        console.log('PASS');
      },
      fog4: async () => {
        const assert = require('node:assert/strict');
        const id = await qa(() => cloudbreakQA.state().backend);
        for (const quality of ['low', 'balanced', 'high']) {
          for (const n of [0, 65, 100]) {
            await p.evaluate(
              ([q, n]) => {
                document.querySelector('#quality').value = q;
                const f = document.querySelector('#fog');
                f.value = n;
                f.dispatchEvent(new Event('input'));
              },
              [quality, n],
            );
            await wait(380);
            await shot(id + quality + n);
          }
        }
        await key('Escape');
        await wait(400);
        await shot('settings4');
        await p.reload();
        await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 90000 });
        assert.equal(await p.inputValue('#fog'), '100');
        for (const f of ['home', 'ice']) {
          const valid = await p.evaluate(
            async (txt) => {
              const q = cloudbreakQA;
              let v = await q.saves.import(new File([txt], 'old.json'));
              q.restore(v);
              return [v.version, q.snapshot().version, q.trip.state.carrier.slot, await q.save()];
            },
            fs.readFileSync(path.join(__dirname, 'phase3-' + f + '.json'), 'utf8'),
          );
          console.log(id, f, valid);
          assert.deepEqual(valid, [3, 4, -1, true]);
        }
        console.log('PASS');
      },

      verify: async () => {
        const assert = require('node:assert/strict');
        const state = () => qa(() => cloudbreakQA.snapshot().expedition);
        const jump = (x, z, yaw = 0, pitch = 0) =>
          p.evaluate(
            ([x, z, yaw, pitch]) => cloudbreakQA.jumpTo(x, cloudbreakQA.sample(x, z), z, yaw, pitch),
            [x, z, yaw, pitch],
          );
        console.log('renderer', await qa(() => cloudbreakQA.state().backend));
        await jump(54, 88);
        await key('2');
        await jump(31, 87);
        await key('2');
        await key('e');
        assert.equal(await qa(() => cloudbreakQA.snapshot().player[0]), 54);
        await key('e');
        await key('x');
        await jump(45, 111);
        await key('2');
        await jump(45, 119);
        await wait(400);
        await shot('gate');
        assert.equal((await state()).pads.length, 2);
        await jump(320, 88, 0, -0.4);
        await key('1');
        await wait(300);
        await p.mouse.click(480, 300);
        await shot('tool');
        await key('1');
        console.log('edits', await qa(() => cloudbreakQA.snapshot().world.count));
        await jump(-100, 136, Math.PI);
        await key('e');
        assert.equal((await state()).ride, 'train');
        await p.keyboard.down('w');
        await wait(1050);
        await p.keyboard.up('w');
        await key('Space');
        assert.equal((await state()).rail.speed, 0);
        await key('m');
        await key('5');
        await p.waitForFunction(() => !cloudbreakQA.trip.state.rail.goal);
        assert.equal((await state()).rail.x, -160);
        await key('e');
        console.log('train drive and auto');
        await jump(-160, -650);
        await key('e');
        await p.waitForFunction(() => !cloudbreakQA.trip.state.rail.goal);
        await key('e');
        await wait(300);
        await shot('inside');
        assert.equal((await state()).ride, 'train');
        await key('e');
        await key('c');
        await key('c');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park');
        assert(Math.abs((await state()).ship[0] + 160) > 62);
        console.log('recall', (await state()).ship);
        await key('y');
        await p.keyboard.down('Space');
        await p.keyboard.down('Shift');
        await p.waitForFunction(() => cloudbreakQA.trip.ship.y>650 && !cloudbreakQA.trip.menu);
        await key('m');
        await p.waitForFunction(() => cloudbreakQA.trip.menu==='space');
        await p.keyboard.up('Space');
        await p.keyboard.up('Shift');
        await key('m');
        assert.equal((await state()).visit, null);
        await key('m');
        await key('3');
        await wait(650);
        await key('f');
        await wait(500);
        await key('f');
        const e = await state();
        assert.equal(e.flight, 'hover');
        assert(e.visit);
        const download = p.waitForEvent('download');
        await qa(() => cloudbreakQA.saves.export(cloudbreakQA.snapshot()));
        const file = await (await download).path();
        const raw = fs.readFileSync(file, 'utf8');
        assert(
          await p.evaluate(async (text) => {
            const q = cloudbreakQA;
            const save = await q.saves.import(new File([text], 'save.json'));
            q.restore(save);
            return await q.save();
          }, raw),
        );
        assert.equal((await state()).visit.seed, e.visit.seed);
        assert(
          await qa(async () => {
            try {
              await cloudbreakQA.saves.import(new File(['{}'], 'bad'));
              return false;
            } catch {
              return true;
            }
          }),
        );
        console.log('hover, cruise, transfer, export and import pass');
        await key('l');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park');
        await key('e');
        await wait(400);
        await shot('onice');
        console.log('PASS');
      },
      stress: async () => {
        const assert = require('node:assert/strict');
        const report = await qa(async () => {
          const q = cloudbreakQA,
            t = q.trip,
            tick = (n, ...codes) => {
              let keys = new Set(codes);
              for (let i = 0; i < n; i++) t.step(0.045, keys);
            };
          const check = (v, s) => {
            if (!v) throw Error(s);
          };
          q.jumpTo(-108, 3, 148);
          t.key('KeyE');
          const r = t.state.rail;
          check(t.state.ride === 'train', 'board');
          for (let n of [1, 2, 3, 6, 9, 8, 7, 4, 1, 4, 7, 8, 9, 6, 3, 2, 1, 2, 8, 4, 6, 5]) {
            t.key('KeyM');
            t.key('Digit' + n);
            tick(2200);
            check(!r.goal && !r.speed, 'route ' + n);
          }
          t.key('KeyM');
          t.key('Digit9');
          tick(12);
          t.key('Space');
          let x = r.x,
            z = r.z;
          tick(30);
          check(!r.goal && x === r.x && z === r.z, 'takeover');
          tick(10, 'KeyS');
          check(r.speed < 0, 'reverse');
          t.key('Space');
          t.key('KeyR');
          t.key('KeyR');
          check(t.state.weapon === 2, 'tools');
          t.key('KeyE');
          t.key('KeyY');
          tick(25, 'Space');
          t.key('KeyF');
          for (let k = 0; k < 4; k++) {
            t.state.view = (-Math.PI / 2) * k - Math.PI / 4;
            tick(1800, 'KeyW', 'ShiftLeft');
            check(Math.abs(t.ship.x) > 9050 && Math.abs(t.ship.z) > 8300, 'bounds');
          }
          t.key('KeyF');
          tick(55, 'Space', 'ShiftLeft');
          check(!t.menu && t.ship.y>=650,'continuous flight'); t.key('KeyM');
          check(t.menu === 'space', 'space');
          check(await q.save(), 'orbit save');
          return [q.state().backend, t.ship.toArray(), q.state().terrain];
        });
        console.log(report);
        await wait(600);
        await shot('orbit');
        await p.reload();
        await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 80000 });
        await p.click('#play');
        await wait(300);
        assert(await qa(() => cloudbreakQA.trip.ship.y >= 650));
        assert.equal(await qa(() => cloudbreakQA.trip.menu), 'space');
        await key('4');
        await wait(800);
        const seed = await qa(() => cloudbreakQA.trip.state.visit.seed);
        assert(seed < 0);
        assert(await qa(() => cloudbreakQA.save()));
        await p.reload();
        await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 80000 });
        await p.click('#play');
        await wait(450);
        assert.equal(await qa(() => cloudbreakQA.trip.state.visit.seed), seed);
        await shot('resumed');
        console.log('Loop, express, reverse, override, 4 corners, orbit and flight reload passed');
      },
      roundtrip: async () => {
        const assert = require('assert/strict');
        const get = () => qa(() => cloudbreakQA.snapshot().expedition);
        const enter = async (i) => {
          await qa(() => {
            const t = cloudbreakQA.trip;
            t.key('KeyY');
            t.ship.y = 660;
            t.state.flight = 'hover';
            t.key('KeyM');
          });
          await key(String(i + 1));
          await wait(450);
        };
        await p.evaluate(
          (old) => cloudbreakQA.restore(old),
          JSON.parse(fs.readFileSync(path.join(__dirname, 'phase2-save.json'))),
        );
        assert(await qa(() => cloudbreakQA.save()));
        await qa(() => {
          for (const x of [-9100, 9100]) for (const z of [-8300, 8300]) cloudbreakQA.damage(x, z);
        });
        assert(await qa(() => cloudbreakQA.save()));
        console.log('migrated corners');
        for (let i = 1; i <= 5; i++) {
          await enter(i);
          const first = await get();
          assert.equal(-first.visit.seed % 10, i);
          await shot('world' + i);
          const pick = async (k) => {
            await p.evaluate((k) => {
              const q = cloudbreakQA,
                t = q.trip;
              t.state.ride = '';
              q.jumpTo(...t.state.sites[k]);
            }, k);
            await key('e');
          };
          for (let k = 0; k < 3; k++) await pick(k);
          assert.equal((await get()).cargo.length, 3);
          assert(await qa(() => cloudbreakQA.save()));
          if (i === 1) {
            await p.reload();
            await p.waitForFunction(() => window.cloudbreakQA, null, { timeout: 80000 });
            await p.click('#play');
            await wait(400);
            const restored = await get();
            assert.equal(restored.visit.seed, first.visit.seed);
            assert.deepEqual(restored.cargo, [0, 1, 2]);
            console.log('reload passed');
            await enter(2);
            await pick(0);
            assert.equal((await get()).cargo.length, 3);
          }
          await enter(0);
          await key('l');
          await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park', null, { timeout: 15000 });
          assert.equal((await get()).gallery.length, i * 3);
          console.log('gallery', i * 3);
          await enter(i);
          assert.notEqual((await get()).visit.seed, first.visit.seed);
          assert.equal(await qa(() => cloudbreakQA.trip.finds.some((o) => o.visible)), false);
          await enter(0);
        }
        await qa(() => {
          const t = cloudbreakQA.trip;
          t.state.flight = 'park';
          t.ship.set(42, 0, 62);
          t.key('KeyE');
          cloudbreakQA.jumpTo(12, 0, 43);
        });
        await key('e');
        await wait(500);
        await shot('gallery');
        await key('e');
        for (let i = 1; i <= 5; i++) {
          await enter(i);
          await wait(400);
          await shot('return' + i);
        }
        console.log('PASS');
      },
      originals: async () => {
        const assert = require('assert/strict');
        await qa(() => {
          cloudbreakQA.jumpTo(26.4, 10, -6.15);
        });
        await key('e');
        await wait(300);
        assert.equal(await qa(() => cloudbreakQA.state().mode), 'cannon');
        await shot('console');
        await key('e');
        await qa(() => cloudbreakQA.mount(0));
        await p.keyboard.down('w');
        await wait(550);
        await p.keyboard.up('w');
        await shot('atv');
        await qa(() => cloudbreakQA.fortress());
        await p.keyboard.down('w');
        await wait(800);
        await p.keyboard.up('w');
        await shot('fort');
        await qa(() => {
          cloudbreakQA.park();
          cloudbreakQA.jumpTo(-108, 3, 140);
          window.tones = [];
          const old = OscillatorNode.prototype.start;
          OscillatorNode.prototype.start = function (...args) {
            window.tones.push(this.frequency.value);
            return old.apply(this, args);
          };
        });
        await key('e');
        await key('h');
        await wait(450);
        console.log('horn', await qa(() => window.tones));
        await key('r');
        await key('r');
        await key('ArrowDown');
        await p.mouse.click(480, 300);
        await key('e');
        await key('y');
        await p.keyboard.down('Space');
        await wait(1100);
        await p.keyboard.up('Space');
        await p.mouse.click(480, 300);
        await wait(400);
        console.log('home edits', await qa(() => cloudbreakQA.snapshot().world.count));
        await qa(() => {
          const t = cloudbreakQA.trip;
          t.ship.y = 670;
          t.key('KeyM');
          t.key('Digit2');
        });
        await qa(() => {
          const t = cloudbreakQA.trip;
          t.ship.fromArray(t.state.sites[0]);
          t.ship.y += 12;
        });
        await wait(1000);
        console.log('scanner', await qa(() => window.tones.slice(-6)));
        await key('l');
        await p.waitForFunction(() => cloudbreakQA.trip.state.flight === 'park');
        await key('e');
        await wait(400);
        await shot('hunt');
        console.log('PASS');
      },
    };
    await cases[test]();
    if (errors.length) throw errors[0];
  } finally {
    await b.close();
  }
})();
