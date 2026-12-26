#!/bin/bash
# C23: route.sh with F7's options, then retry, merge, ratings list and score, against a stand-in Jev on this machine. $0: the
# key is a dummy and the address is 127.0.0.1. Run it in a throwaway checkout that has F7's sweep.ts and a copy of this folder.
set -euo pipefail
D=bench/results/2026-12-26-c23-confirm
export TYPESAFE_API_KEY=dummy-not-a-key TYPESAFE_BASE_URL=http://127.0.0.1:8923
npx tsx $D/stand-in.ts > stand-in.log 2>&1 &
stub=$!
trap 'kill $stub 2>/dev/null || true' EXIT
for _ in $(seq 40); do grep -q ready stand-in.log && break; sleep 0.5; done
check() { if [ "$2" = "$3" ]; then echo "ok   $1: $2"; else echo "FAIL $1: $2, expected $3"; exit 1; fi; }
fallbacks() { node -e 'console.log(require("fs").readFileSync(process.argv[1], "utf8").trim().split("\n").filter((l) => !JSON.parse(l).raw).length)' "$1"; }

if CAP=1.00 bash $D/route.sh short-f7 jev-1.13.0 short.jsonl 0.042 0.21 --max-candidates 80 --shortlist 4; then exit 1; fi
check 'the spending stop refuses and leaves no run' "$([ -e $D/short-f7 ] && echo run || echo none)" none
if CAP=1.30 bash $D/route.sh broken jev-1.13.0 no-such-file.jsonl 0.042 0.01 > /dev/null 2>&1; then exit 1; fi
check 'a failed sweep leaves no run' "$([ -e $D/broken ] && echo run || echo none)" none

touch fail-some
CAP=1.30 bash $D/route.sh short-f7 jev-1.13.0 short.jsonl 0.042 0.21 --max-candidates 80 --shortlist 4
first=$(fallbacks $D/short-f7/decisions.jsonl)
[ "$first" -gt 1 ] || { echo 'FAIL no fallbacks to test with'; exit 1; }
check 'most candidates and reread skills per request' "$(node -e 'const r = require("fs").readFileSync("stand-in.jsonl", "utf8").trim().split("\n").map(JSON.parse); console.log(Math.max(...r.map((x) => x.candidates ?? 0)), Math.max(...r.map((x) => x.reread ?? 0)), [...new Set(r.map((x) => x.model))].join())')" '80 4 jev-1.13.0'

npx tsx $D/study.ts retry short-f7 | tail -1
check 'requests to retry' "$(wc -l < $D/retry.jsonl)" "$first"
rm fail-some; touch fail-one
CAP=1.30 bash $D/route.sh short-f7-retry jev-1.13.0 retry.jsonl 0.042 0.03 --max-candidates 80 --shortlist 4
npx tsx $D/study.ts merge short-f7 $D/short-f7-retry | tail -1
check 'fallbacks after the merge' "$(fallbacks $D/short-f7/decisions.jsonl)" "$(fallbacks $D/short-f7-retry/decisions.jsonl)"
check 'rows after the merge' "$(wc -l < $D/short-f7/decisions.jsonl)" 360
check 'the first answers are kept' "$(fallbacks $D/short-f7/decisions-first.jsonl)" "$first"
if npx tsx $D/study.ts merge short-f7 $D/short-f7-retry > /dev/null 2>&1; then exit 1; fi
echo 'ok   a second merge is refused'
npx tsx $D/study.ts f7 short | tail -1
npx tsx $D/score-f7.ts | tail -13
