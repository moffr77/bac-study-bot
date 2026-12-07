#!/bin/bash
# run in the tools box. usage: pull.sh LEASE OUTFILE   (after gzprep.js ran in the page)
L=$1; OUT=$2
N=$(tools cloud_browser execute-js --lease-id=$L --tab-id=1 --script 'return Math.ceil(window.__pull.length/60000)' --json | jq -r '.structured')
rm -f /tmp/pull.b64
for i in $(seq 0 $((N-1))); do
  tools cloud_browser execute-js --lease-id=$L --tab-id=1 --script "return {s: window.__pull.slice($i*60000, ($i+1)*60000)}" --json | jq -r '.structured.s' | tr -d '\n' >> /tmp/pull.b64
done
base64 -d /tmp/pull.b64 | gunzip > $OUT; sha256sum $OUT | cut -c1-64; wc -c < $OUT
