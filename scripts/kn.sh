#!/data/data/com.termux/files/usr/bin/bash
# kn: puts the newest Kurd-Nakhsha-vNN.zip from Downloads on GitHub and on Vercel.
# Install once (Termux):
#   unzip -o -j ~/storage/downloads/Kurd-Nakhsha-v62.zip scripts/kn.sh -d $PREFIX/bin && mv -f $PREFIX/bin/kn.sh $PREFIX/bin/kn && chmod +x $PREFIX/bin/kn
# Then each time: kn
set -u
REPO="$HOME/kurd-nakhsha"
DL="$HOME/storage/downloads"
SITE="https://kurdwaze-barzan.vercel.app"

ok()   { printf '\033[32m✓ %s\033[0m\n' "$*"; }
step() { printf '\n\033[36m▶ %s\033[0m\n' "$*"; }
die()  { printf '\n\033[31m✗ %s\033[0m\n' "$*"; [ -n "${TMP:-}" ] && rm -rf "$TMP"; exit 1; }

step "دۆزینەوەی نوێترین زیپ لە Downloads"
[ -d "$DL" ] || die "فۆڵدەری Downloads نییە. یەک جار ئەمە لێدە: termux-setup-storage"
ZIP="$(ls -t "$DL"/Kurd-Nakhsha-v*.zip 2>/dev/null | head -n 1)"
[ -n "$ZIP" ] || die "هیچ فایلێکی Kurd-Nakhsha-vNN.zip لە Downloads نییە."
VER="$(basename "$ZIP" .zip | sed 's/^Kurd-Nakhsha-//; s/ .*//; s/(.*//')"
ok "$(basename "$ZIP")  →  $VER"

step "پشکنینی فۆڵدەری پرۆژە"
[ -d "$REPO/.git" ] || die "$REPO نییە یان git نییە. یەک جار: git clone <ناونیشانی-repo> ~/kurd-nakhsha"
cd "$REPO" || die "ناتوانم بچمە ناو $REPO"
for c in git unzip; do command -v "$c" >/dev/null || die "$c دانەمەزراوە: pkg install $c"; done

step "هێنانی دوایین گۆڕانکاری لە GitHub (git pull)"
git pull --rebase --autostash || die "git pull سەرنەکەوت. ئینتەرنێت یان conflict بپشکنە، پاشان دووبارە kn لێدە."

step "کردنەوەی زیپەکە"
TMP="$(mktemp -d)" || die "ناتوانم فۆڵدەری کاتی دروست بکەم"
unzip -q -o "$ZIP" -d "$TMP" || die "زیپەکە ناکرێتەوە. لەوانەیە بە تەواوی دانەبەزیبێت."
SRC="$TMP/kurd-nakhsha"
[ -f "$SRC/package.json" ] || SRC="$TMP"
[ -f "$SRC/package.json" ] || die "ناو زیپەکە package.json نییە، ئەمە زیپی دروست نییە."
ok "ئامادەیە"

step "کۆپیکردن بۆ $REPO"
# .git, .env* and node_modules on the phone stay as they are
( cd "$SRC" && tar --exclude=.git --exclude='.env' --exclude='.env.*' --exclude=node_modules -cf - . ) | tar -xf - -C "$REPO" || die "کۆپیکردن سەرنەکەوت."
rm -rf "$TMP"; TMP=""
ok "کۆپی کرا"

# v62: an earlier upload put the new version inside a kurd-nakhsha/ folder, so the site kept the old one
if [ -f "$REPO/kurd-nakhsha/package.json" ] && [ -f "$REPO/package.json" ]; then
  git rm -r -q --cached kurd-nakhsha >/dev/null 2>&1 || true
  rm -rf "$REPO/kurd-nakhsha"
  ok "فۆڵدەری زیادەی kurd-nakhsha/ لابرا"
fi

# keep kn itself up to date
if [ -f "$REPO/scripts/kn.sh" ] && [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
  cp -f "$REPO/scripts/kn.sh" "$PREFIX/bin/kn" && chmod +x "$PREFIX/bin/kn"
fi

step "پاراستنی نهێنییەکان (.env)"
for f in $(git ls-files | grep -E '(^|/)\.env($|\.)' || true); do
  git rm -q --cached "$f" && ok "$f لە git لابرا (لە مۆبایلەکەت دەمێنێت)"
done

step "ناردن بۆ GitHub"
git add -A || die "git add سەرنەکەوت."
if git diff --cached --quiet; then
  ok "هیچ گۆڕانکارییەک نییە بۆ commit"
else
  git commit -q -m "$VER" || die "git commit سەرنەکەوت. ئەگەر ناوت پرسی: git config --global user.name \"Jamal\" و git config --global user.email ..."
  ok "commit: $VER"
fi
git push || die "git push سەرنەکەوت. ئینتەرنێت یان چوونەژوورەوەی GitHub بپشکنە."
ok "لەسەر GitHub"

step "بڵاوکردنەوە لە Vercel (vercel --prod)"
if command -v vercel >/dev/null; then vercel --prod --yes || die "vercel --prod سەرنەکەوت. دەقی هەڵەکەی سەرەوە بخوێنەوە."
elif command -v npx >/dev/null; then npx --yes vercel --prod --yes || die "vercel --prod سەرنەکەوت. دەقی هەڵەکەی سەرەوە بخوێنەوە."
else die "vercel نییە: npm i -g vercel"; fi

step "پشکنینی وەشانی سەر سایتەکە"
LIVE="$(curl -fsS "$SITE/version.json?t=$(date +%s)" 2>/dev/null | sed -n 's/.*"v" *: *"\([^"]*\)".*/\1/p')"
WANT="$(echo "$VER" | tr -dc 0-9)"
if [ -n "$LIVE" ] && [ "$LIVE" = "$WANT" ]; then ok "سایتەکە ئێستا وەشانی $LIVE ـە 🎉"
elif [ -n "$LIVE" ]; then printf '\033[33m! سایتەکە هێشتا %s نیشان دەدات. چەند چرکەیەکی تر جارێکی تر سەیری بکە.\033[0m\n' "$LIVE"
else printf '\033[33m! نەمتوانی وەشانی سایتەکە بخوێنمەوە، خۆت سەیری بکە: %s\033[0m\n' "$SITE"; fi
printf '\nتەواو. لە ئەپەکەدا مێنیو ☰ بکەرەوە، دەبێت بنووسرێت: web %s\n' "$WANT"
