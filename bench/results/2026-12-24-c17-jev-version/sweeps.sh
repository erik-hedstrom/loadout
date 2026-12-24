#!/bin/bash
# C17's four sweeps, in the preregistered order (bench/RESULTS.md, "C17 method"). Run from the repository root.
# Stops before any sweep that could pass the $1 cap, counting what each finished sweep cost.
set -u
R=bench/results
spent=0
splits=$(mktemp --suffix .mts)
cat > "$splits" <<TS
import { readFileSync } from 'node:fs';
import { splitOf } from '$PWD/bench/lib.ts';
for (const line of readFileSync('bench/data/requests-c1.jsonl', 'utf8').split('\n')) if (line && splitOf(JSON.parse(line).id) === 'dev') console.log(line);
TS
npx tsx "$splits" > /tmp/c1-dev.jsonl
sweep() { # version, requests, price per million input tokens, most it is expected to cost
  if awk "BEGIN { exit !($spent + $4 > 1) }"; then echo "stopped before $1: \$$spent spent"; exit 1; fi
  echo "== $1 $(date -u +%FT%TZ), $(wc -l < "$2") requests"
  npx tsx bench/sweep.ts --model "$1" --requests "$2" --concurrency 2 2>&1 | tail -2
  dir=$(ls -td $R/*-sweep | head -1)
  # The rows hold the tokens; sweep.ts prices them at the list price.
  cost=$(node -e 'const rows = require("fs").readFileSync(process.argv[1], "utf8").trim().split("\n").map(JSON.parse);
    console.log((rows.reduce((t, r) => t + (r.raw ? r.raw.wide.inputTokens + r.raw.close.inputTokens : 0), 0) / 1e6 * process.argv[2]).toFixed(4))' "$dir/decisions.jsonl" "$3")
  spent=$(awk "BEGIN { print $spent + $cost }")
  echo "dir $dir, fallbacks $(grep -c 'used keyword ranking' "$dir/decisions.jsonl"), cost \$$cost at $3 per million, total \$$spent"
}
sweep jev-1.16.0 bench/data/requests-c1.jsonl 0.021 0.20
sweep jev-1.13.0 bench/data/requests-c1.jsonl 0.042 0.38
sweep jev-1.14.0 /tmp/c1-dev.jsonl 0.042 0.13
sweep jev-1.16.0 bench/data/requests-c1.jsonl 0.021 0.20
