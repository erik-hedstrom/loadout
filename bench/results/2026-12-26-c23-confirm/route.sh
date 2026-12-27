#!/bin/bash
# C23: one sweep, with a spending stop: $0.97 in total, or CAP. Run from the repository root on Linux or WSL.
#   bash route.sh <run name> <Jev version> <requests file> <$ per million tokens> <most it may cost> [more sweep.ts options]
# pipefail: a failed sweep must stop here, or the newest folder would be an older sweep's.
set -euo pipefail
# STUDY is another study's folder; its METHOD.md states its cap.
D=${STUDY:-bench/results/2026-12-26-c23-confirm}
LOG=$D/sweeps.txt
touch "$LOG"
if [ -e "$D/$1" ]; then echo "$1 exists"; exit 1; fi
power=$(powershell.exe -NoProfile -Command 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus' | tr -d '\r')
if [ "$power" != Online ]; then echo 'not on mains power'; exit 1; fi
spent=$(awk '/^cost/ {s+=$2} END {print s+0}' "$LOG")
if awk "BEGIN { exit !($spent + $5 > ${CAP:-0.97}) }"; then echo "stopped before $1: \$$spent spent"; exit 1; fi
npx tsx bench/sweep.ts --model "$2" --requests "$D/$3" --concurrency 2 "${@:6}" 2>&1 | tail -3
dir=$(ls -trd bench/results/*-sweep | tail -1)
cp -r "$dir" "$D/$1"
echo "== $1: $2, $3, $(basename "$dir")" >> "$LOG"
# The rows hold the tokens; sweep.ts prices them at the list price.
node -e 'const r = require("fs").readFileSync(process.argv[1], "utf8").trim().split("\n").map(JSON.parse), price = process.argv[2];
  const t = r.reduce((s, x) => s + (x.raw ? x.raw.wide.inputTokens + x.raw.close.inputTokens : 0), 0);
  console.log(`cost ${(t / 1e6 * price).toFixed(4)} at $${price} per million; ${r.length} decisions, ${t} tokens, ${r.filter((x) => !x.raw).length} keyword fallbacks`)' "$D/$1/decisions.jsonl" "$4" | tee -a "$LOG"
