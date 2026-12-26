#!/bin/zsh
# Six races in a row on every map at phone speed: does the picture pause, and does memory stop growing? About twelve minutes.
# From the root of the repository, after npm run build:  zsh game/zest/design/tools/phone-rounds.sh
mkdir -p _site-tests/phone
six() { n=$1; shift; echo "== $n"; node game/zest/tests/phone.mjs --alone --rounds 6 --each 20 --seconds 20 --laps 3 --slow 6 --quality low --out _site-tests/phone/$n.json "$@" | tail -25; }
for course in game/zest/courses/*.json; do six ${course:t:r} --course ${course:t:r}; done
six sunny-side-up-dark --course sunny-side-up --dark
