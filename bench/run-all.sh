#!/usr/bin/env bash
cd ~/ruse/bench
for s in "$@"; do
  echo "== $s"
  timeout 2400 ../node_modules/.bin/tsx run.mts live "$s" 2>&1 | grep -v EPIPE | head -9
done
