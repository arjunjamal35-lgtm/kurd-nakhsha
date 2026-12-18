#!/usr/bin/env bash
# v62: when a Kurd-Nakhsha zip is uploaded to GitHub with its kurd-nakhsha/ folder kept, the new files land in
# kurd-nakhsha/ and Vercel keeps building the old files at the top. This moves them to the top and removes the folder.
# Used by .github/workflows/fix-nested.yml (and can be run by hand in the repo folder).
set -euo pipefail
N=kurd-nakhsha
if [ ! -f "$N/package.json" ]; then echo "nothing to move"; exit 0; fi
rm -rf "$N"/.git "$N"/node_modules "$N"/dist
find "$N" -type f \( -name '.env' -o -name '.env.*' \) -delete   # secrets never go in the repo
ver() { sed -n 's/.*"version": *"\([0-9]*\).*/\1/p' "$1" 2>/dev/null | head -n 1; }
IN=$(ver "$N/package.json"); TOP=$(ver package.json)
if [ -z "$TOP" ] || [ "${IN:-0}" -ge "$TOP" ]; then
  cp -a "$N"/. .
  echo "v$IN from $N/ is now at the top (was v${TOP:-?})"
else
  echo "$N/ holds v$IN, older than v$TOP at the top: only removing it"
fi
git rm -r -q --cached "$N" >/dev/null 2>&1 || true
rm -rf "$N"
echo "removed $N/"
