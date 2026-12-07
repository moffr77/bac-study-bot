#!/bin/bash
# Build the real bundle from the merge list and run every suite.
# usage: ./test-all.sh [dump.jsonl]   (default: the synthetic 4,849-question dump)
set -e
cd /downloads/recover
DUMP=${1:-/tmp/t1-dump.jsonl}
node build.mjs --dump "$DUMP" --chunks none --exclude-book none --part 1 \
  --merge "$(paste -sd, merge.txt)" --subject-map submap.json --out /tmp/w9.js > /tmp/bl9.txt 2>&1
grep -E "bundle grounding|part filter: chunks|wrote" /tmp/bl9.txt
echo "--- unit + provider suites ---"
node test.mjs | tail -2
node test-ai.mjs | tail -2
echo "--- bundle-grounded retrieval (D1 throwing) ---"
node test-retrieval.mjs | tail -7
