#!/bin/sh
set -eu
# Package the already tested outputs only. No working copy, classic game or saves.
test -f dist/crew.html
test -f dist-server/index.mjs
test ! -e dist/classic
mkdir -p release/dist release/node_modules
cp -R dist/assets dist/audio dist/*.txt dist/crew.html release/dist/
cp -R dist-server LICENSE THIRD-PARTY-NOTICES.txt release/
cp -RL node_modules/ws release/node_modules/
tar -czf cloudbreak.tar.gz -C release .
sha256sum cloudbreak.tar.gz
