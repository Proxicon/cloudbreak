#!/bin/sh
set -eu
pnpm run build
pnpm test
node tests/flow.mjs
node tests/field.mjs
node --test tests/prospect.mjs tests/industry.mjs
node tests/home-shelter.mjs --solo
node tests/home-shelter.mjs --family
node tests/watery-breach.mjs
node tests/transfer74.mjs
node --test tests/planet-effects.test.mjs tests/orbit-approach.test.mjs
node --test tests/fire-reference.test.mjs tests/fire-impacts.test.mjs tests/fire-volume.test.mjs tests/road-lights.test.mjs tests/floodlight.test.mjs tests/wing-sparks.test.mjs
pnpm run test:family
# The Woodpecker container owns the loopback namespace and its child processes.
node runtime/server.mjs &
host=$!
trap 'kill "$host" 2>/dev/null || true' EXIT
node -e 'const wait = require("node:timers/promises").setTimeout
;(async()=>{ for(let i=0;i<60;i++){
  if(await fetch("http://127.0.0.1:4173/__cloudbreak/health").then(r=>r.ok).catch(()=>false))return
  await wait(200)
} throw Error("Local server failed to start") })()'
pnpm run test:smoke
node tests/family-browser.mjs
