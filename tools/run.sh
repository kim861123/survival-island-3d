#!/bin/sh
export PATH="/workspace/.node/node-v22.14.0-linux-x64/bin:$PATH"
export LD_LIBRARY_PATH="/workspace/work/playwright-libs"
cd /workspace/work/survival_island_3d || exit 1
python3 -m http.server 8770 --bind 127.0.0.1 --directory /workspace/work/survival_island_3d >/tmp/survival_srv.log 2>&1 &
SRV=$!
sleep 1
node "$@"
CODE=$?
kill $SRV 2>/dev/null
exit $CODE
