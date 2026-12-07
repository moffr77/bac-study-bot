#!/bin/bash
# Pre-upload gate. usage: gate.sh <build-log> <worker.js> [--part]
LOG=$1; OUT=$2; MODE=$3
fail=0
get() { grep -o "$1[^0-9]*[0-9]\+" "$LOG" | grep -o '[0-9]\+$' | head -1; }
BADKEY=$(get 'GATE bad/missing key -> excluded: ')
NOTSERV=$(get 'kept out of INDEX): ')
MISSING=$(get 'allowlisted numbers missing from dump or failing the key gate: ')
BYTES=$(stat -c %s "$OUT" 2>/dev/null || echo 0)
echo "bad-key excluded: ${BADKEY:-?}   (HARD STOP if not 0)"
echo "rows in dump not servable in old INDEX: ${NOTSERV:-?}   (informational: they stay in BANK, never in INDEX, so no student can reach them. Main 4:51 PM: report the count and ids, do not stop)"
if [ "$MODE" = "--part" ]; then
  echo "part mode: missing-from-dump check replaced by the part-filter lines"
  grep -q 'part filter: questions kept' "$LOG" || { echo "STOP: no question part-filter line in the build log"; fail=1; }
  grep -q 'part filter: chunks kept' "$LOG" || { echo "STOP: no chunk part-filter line in the build log"; fail=1; }
else
  echo "allowlisted numbers missing from dump: ${MISSING:-?}   (must be <= 73)"
  [ -n "$MISSING" ] && [ "$MISSING" -le 73 ] || { echo "STOP: missing-from-dump count not within 73"; fail=1; }
fi
echo "bundle bytes: $BYTES   (HARD STOP if 0 or >= 67108864)"
[ "${BADKEY:-x}" = "0" ] || { echo "STOP: bad-key exclusions"; fail=1; }
[ "$BYTES" -gt 0 ] && [ "$BYTES" -lt 67108864 ] || { echo "STOP: bundle size"; fail=1; }
# hard stops only: bad-key, size (Main 4:51 PM). allowlist-excluded rows are reported, never fatal.
[ $fail -eq 0 ] && echo "GATE PASS"
exit $fail
