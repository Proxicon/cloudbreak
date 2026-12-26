#!/bin/sh
set -eu
# Run in an isolated Linux network namespace. Never shape the host loopback.
case "${1:-}" in clean|loss|jitter) ;; *) echo 'Choose clean, loss or jitter' >&2; exit 2 ;; esac
: "${WWQA:?Set WWQA to an absolute path for disposable reports}"
mkdir -p "$WWQA"
exec unshare -Urn sh -eu -s -- "$1" "${2:-65}" <<'PRIVATE'
export LOAD_BROWSERS=0 LOAD_COUNT=16 LOAD_RTT=0 LOAD_CLIENT_PORT=51000 LOAD_WARM=5
export LOAD_LABEL="wan-$1" LOAD_WORLD=mixed LOAD_SIZE=22 LOAD_SECONDS=${2:-65}
ip link set lo up
ip link set lo mtu 1500
tc qdisc add dev lo root handle 1: htb default 50
tc class add dev lo parent 1: classid 1:50 htb rate 1000mbit quantum 15140
for i in $(seq 0 15);do
 port=$((LOAD_CLIENT_PORT+2*i))
 delay=$((25*(i%3+1)))
 for direction in 0 1;do
  id=$((i*2+direction+1))
  rate=10mbit
  key=dport
  if [ "$direction" = 1 ];then rate=2mbit;key=sport;fi
  tc class add dev lo parent 1: classid "1:$id" htb rate "$rate" quantum 1514
  if [ "$1" = loss ]; then
   tc qdisc add dev lo parent "1:$id" netem delay "${delay}ms" loss 1% seed "$((6312+id))"
  elif [ "$1" = jitter ];then
   tc qdisc add dev lo parent "1:$id" netem delay "${delay}ms" 20ms seed "$((6312+id))"
  else
   tc qdisc add dev lo parent "1:$id" netem delay "${delay}ms"
  fi
  tc filter add dev lo parent 1: protocol ip prio 1 u32 match ip protocol 6 0xff match ip "$key" "$port" 0xfffe flowid "1:$id"
 done
done
trap 'tc -s qdisc show dev lo > "$WWQA/$LOAD_LABEL-tc.log"' EXIT
node tests/family-load.mjs
PRIVATE
