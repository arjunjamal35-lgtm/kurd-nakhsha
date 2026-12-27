#!/data/data/com.termux/files/usr/bin/bash
# kn: puts the newest Kurd-Nakhsha-vNN.zip from Downloads on GitHub. Vercel builds the site by itself from GitHub.
# v72: no Vercel token and no Vercel CLI any more: Vercel is connected to the GitHub repository and builds every push.
# kn voices (v64): puts the voice files from Downloads (limit_50.mp3, left.mp3 ...) in the app for everyone.
# kn apk (v65): waits for the newest Android build on GitHub, puts the APK on the site and in Downloads.
# When a zip changes the Android app, plain kn does the kn apk part by itself.
# Install once (Termux):
#   unzip -o -j ~/storage/downloads/Kurd-Nakhsha-v97.zip scripts/kn.sh -d $PREFIX/bin && mv -f $PREFIX/bin/kn.sh $PREFIX/bin/kn && chmod +x $PREFIX/bin/kn
# Then each time: kn          (new version)
#                 kn voices   (new voices)
set -u
REPO="$HOME/kurd-nakhsha"
DL="$HOME/storage/downloads"
SITE="https://kurdwaze-barzan.vercel.app"
# v64: our own name for the unzip folder. The old name TMP is set by many systems to the whole /tmp folder,
# and an error used to delete that whole folder.
KN_TMP=""

ok()   { printf '\033[32m✓ %s\033[0m\n' "$*"; }
bad()  { printf '\033[31m✗ %s\033[0m\n' "$*"; }
step() { printf '\n\033[36m▶ %s\033[0m\n' "$*"; }
die()  {
  printf '\n\033[31m✗ %s\033[0m\n' "$*"
  case "$KN_TMP" in */kn-unzip.*) rm -rf "$KN_TMP" ;; esac
  exit 1
}

usage() {
  printf 'kn          وەشانی نوێ لە زیپی Downloads دەنێرێت بۆ GitHub، Vercel خۆی سایتەکە دادەنێت\n'
  printf 'kn voices   فایلی دەنگەکان لە Downloads دەخاتە ناو ئەپەکە بۆ هەمووان\n'
  printf 'kn apk      چاوەڕێی دوایین APKی GitHub دەکات و دەیخاتە Downloads\n'
  exit 0
}
MODE="${1:-zip}"
case "$MODE" in
  zip) ;;
  voices|voice|dang|dengakan) MODE=voices ;;
  apk|app) MODE=apk ;;
  -h|--help|help) usage ;;
  *) die "نازانم '$MODE' چییە. تەنها ئەمانە: kn   ،   kn voices   ،   kn apk" ;;
esac

check_repo() {
  step "پشکنینی فۆڵدەری پرۆژە"
  [ -d "$REPO/.git" ] || die "$REPO نییە یان git نییە. یەک جار: git clone <ناونیشانی-repo> ~/kurd-nakhsha"
  cd "$REPO" || die "ناتوانم بچمە ناو $REPO"
  for c in git unzip; do command -v "$c" >/dev/null || die "$c دانەمەزراوە: pkg install $c"; done
}

pull_latest() {
  step "هێنانی دوایین گۆڕانکاری لە GitHub (git pull)"
  # v63: a rebase left half done by an earlier run blocks everything: undo it first
  if [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; then git rebase --abort >/dev/null 2>&1 && ok "rebaseی نیوەچڵی پێشوو هەڵوەشێنرایەوە"; fi
  # -X theirs: where GitHub and an earlier kn commit on this phone changed the same lines, the phone's wins
  git pull --rebase --autostash -X theirs || { git rebase --abort >/dev/null 2>&1; die "git pull سەرنەکەوت. ئینتەرنێت بپشکنە، پاشان دووبارە kn لێدە."; }
}

push_github() {
  # v63: GitHub may have a newer commit (e.g. the auto-fix of a zip uploaded on the website): take it in, keep this phone's files, push again
  if ! git push; then
    step "GitHub گۆڕانکاریی تازەتری هەیە، تێکەڵیان دەکەم و دووبارە دەینێرم"
    git pull --rebase --autostash -X theirs || { git rebase --abort >/dev/null 2>&1; die "نەتوانرا گۆڕانکارییەکانی GitHub تێکەڵ بکرێن. هیچ شتێک نەنێردرا و سایتەکە نەگۆڕا. وێنەی ئەم شاشەیە بنێرە."; }
    git push || die "git push سەرنەکەوت. هیچ شتێک نەنێردرا و سایتەکە نەگۆڕا. ئینتەرنێت یان چوونەژوورەوەی GitHub بپشکنە."
  fi
  ok "لەسەر GitHub (لقی $(git rev-parse --abbrev-ref HEAD 2>/dev/null))"
}

# v72: Vercel builds the site by itself after every push to GitHub (no token, no Vercel CLI on the phone).
# Here we only wait and look: does the site show the new version yet? $1 = what to wait for (a version number).
wait_site() {
  WANTV="$1"
  BR="$(git rev-parse --abbrev-ref HEAD 2>/dev/null)"
  step "Vercel خۆی سایتەکە دروست دەکات، چاوەڕێ دەکەم (نزیکەی ١ بۆ ٣ خولەک)"
  for _i in $(seq 1 24); do
    LIVE="$(curl -fsS "$SITE/version.json?t=$(date +%s)" 2>/dev/null | sed -n 's/.*"v" *: *"\([^"]*\)".*/\1/p')"
    if [ -n "$LIVE" ] && [ "$LIVE" = "$WANTV" ]; then ok "سایتەکە ئێستا وەشانی $LIVE ـە 🎉"; return 0; fi
    sleep 10
  done
  if [ -n "$LIVE" ]; then printf '\033[33m! پاش ٤ خولەک سایتەکە هێشتا %s نیشان دەدات.\033[0m\n' "$LIVE"
  else printf '\033[33m! نەمتوانی وەشانی سایتەکە بخوێنمەوە.\033[0m\n'; fi
  printf '\033[33m  لە vercel.com بڕۆ سەر پرۆژەکە ← Deployments: ئەگەر هێشتا Building ـە، تۆزێکی تر چاوەڕێ بکە. ئەگەر Error ـە، وێنەکەی بنێرە.\n  ئەگەر هیچ deploymentی نوێ نییە: Settings ← Git، دڵنیابە Production Branch هەمان لقی ئێرەیە: %s\033[0m\n' "$BR"
  return 1
}

# ---------- the Android app (v65) ----------
# The "Android APK" workflow on GitHub builds the app when android-app/, public/apk.json or its own file change,
# and puts it on a release named apk-<run number>. Here: wait for that build, fetch the APK into public/
# (the site's own copy) and into Downloads. Returns 1, with the reason in Kurdish, when anything fails.
ANDROID_PATHS='^(android-app/|public/apk\.json$|\.github/workflows/android\.yml$)'
build_apk() {
  SHA="${1:-}"
  step "چاوەڕێی دروستبوونی APKی نوێ لە GitHub (چەند خولەکێک دەخایەنێت)"
  command -v gh >/dev/null || { bad "gh دانەمەزراوە، بۆیە APKم نەهێنا. یەک جار: pkg install gh && gh auth login"; return 1; }
  gh auth status >/dev/null 2>&1 || { bad "gh چووەتە ژوورەوە نییە، بۆیە APKم نەهێنا. یەک جار: gh auth login"; return 1; }
  RID=""
  # the build needs a few seconds to show up after the push
  for _i in $(seq 1 24); do
    if [ -n "$SHA" ]; then
      RID="$(gh run list --workflow android.yml -L 10 --json databaseId,headSha -q "map(select(.headSha == \"$SHA\"))[0].databaseId // empty" 2>/dev/null)"
    else
      RID="$(gh run list --workflow android.yml -L 1 --json databaseId -q '.[0].databaseId // empty' 2>/dev/null)"
    fi
    [ -n "$RID" ] && break
    sleep 5
  done
  [ -n "$RID" ] || { bad "دروستکردنی APK لە GitHub دەستی پێنەکرد (لە بەشی Actions سەیری بکە). دواتر بنووسە: kn apk"; return 1; }
  gh run watch "$RID" --exit-status --interval 20 || { bad "دروستکردنی APK لە GitHub سەرنەکەوت. هۆکارەکە: gh run view $RID --log-failed"; return 1; }
  ok "APK لە GitHub دروست بوو"
  N="$(gh run view "$RID" --json number -q .number 2>/dev/null)"
  OUT="$REPO/public/Kurd-Nakhsha.apk"
  rm -f "$OUT.part"
  { [ -n "$N" ] && gh release download "apk-$N" --pattern Kurd-Nakhsha.apk -O "$OUT.part" --clobber; } \
    || gh release download --pattern Kurd-Nakhsha.apk -O "$OUT.part" --clobber \
    || { rm -f "$OUT.part"; bad "نەمتوانی APKەکە لە GitHub دابەزێنم. دواتر بنووسە: kn apk"; return 1; }
  SZ="$(stat -c %s "$OUT.part" 2>/dev/null || wc -c < "$OUT.part")"
  [ "${SZ:-0}" -gt 1000000 ] || { rm -f "$OUT.part"; bad "ئەو APKەی دابەزی تەواو نییە (${SZ:-0} بایت). دواتر بنووسە: kn apk"; return 1; }
  mv -f "$OUT.part" "$OUT"
  ok "APK خرایە public/Kurd-Nakhsha.apk ($((SZ / 1048576)) MB)"
  if cp -f "$OUT" "$DL/Kurd-Nakhsha-new.apk" 2>/dev/null; then ok "APKی نوێ لە Downloads: Kurd-Nakhsha-new.apk"
  else printf '\033[33m! نەمتوانی APKەکە بخەمە Downloads. لە سایتەکە دایبەزێنە.\033[0m\n'; fi
  return 0
}

if [ "$MODE" = apk ]; then
  check_repo
  # v72: the site's download button takes the APK from GitHub (the newest release), so the site itself is not touched
  if build_apk; then printf '\n✅ تەواو. APKی نوێ لە Downloads ـە (Kurd-Nakhsha-new.apk). دوگمەی دابەزاندنی سایتەکەش ئەم APKە دەدات (لە GitHubەوە).\n'; exit 0
  else printf '\n\033[31m✗ APKی نوێ نەهات.\033[0m\n'; exit 1; fi
fi

# ---------- kn voices (v64) ----------
AUDIO='mp3|m4a|aac|ogg|opus|wav|webm'
LIMITS="20 30 40 50 60 70 80 90 100 110 120"

voices_mode() {
  step "دۆزینەوەی فایلی دەنگ لە Downloads"
  [ -d "$DL" ] || die "فۆڵدەری Downloads نییە. یەک جار ئەمە لێدە: termux-setup-storage"
  VDIR="$REPO/public/voice"
  mkdir -p "$VDIR" || die "ناتوانم فۆڵدەری public/voice دروست بکەم"
  # the names the app knows: every phrase in VOICE-LIST.txt, plus the speed limits
  KEYS="$(sed -n 's/^\([a-z0-9_]\{1,\}\)\.mp3[[:space:]].*/\1/p' "$VDIR/VOICE-LIST.txt" 2>/dev/null)"
  # v82: also every phrase the app itself knows (src/voice.js), so new voices (for example the «نابینا» mode's) are taken
  # even when the phone still has an older VOICE-LIST.txt
  KEYS="$KEYS
$(grep -oE "\['[a-z0-9_]+', '" "$REPO/src/voice.js" 2>/dev/null | sed -E "s/^\['([a-z0-9_]+)'.*/\1/")"
  for n in $LIMITS; do KEYS="$KEYS
limit_$n"; done
  declare -A PICK=()
  ORDER=""
  # newest first, so when the same voice is there twice ("limit_50 (1).mp3") the newest wins
  while IFS=$'\t' read -r _t f; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    low="$(printf '%s' "$base" | tr 'A-Z' 'a-z')"
    ext="${low##*.}"
    printf '%s' "$ext" | grep -qxE "$AUDIO" || continue
    stem="$(printf '%s' "${low%.*}" | sed -E "s/ *\([0-9]+\)$//; s/\.($AUDIO)$//; s/[ -]+/_/g; s/^_+//; s/_+$//; s/^limit_?([0-9]+)(_?km)?$/limit_\1/")"
    printf '%s\n' "$KEYS" | grep -qx "$stem" || continue
    [ -n "${PICK[$stem]:-}" ] && continue
    PICK[$stem]="$f"; ORDER="$ORDER $stem"
  done < <(find -L "$DL/" -maxdepth 1 -type f -printf '%T@\t%p\n' 2>/dev/null | sort -rn)
  [ -n "$ORDER" ] || die "لە Downloads هیچ فایلێکی دەنگ بە ناوی دروست نییە. ناوەکان دەبێت وەک ئەمانە بن: limit_50.mp3 ، limit_120.mp3"

  NEWL=""; CHANGED=""; SAME=0
  for k in $ORDER; do
    f="${PICK[$k]}"; ext="$(printf '%s' "${f##*.}" | tr 'A-Z' 'a-z')"
    size="$(stat -c %s "$f" 2>/dev/null || wc -c < "$f")"
    if [ "${size:-0}" -lt 1000 ]; then printf '\033[33m! %s زۆر بچووکە (%s بایت)، دانانرێت\033[0m\n' "$(basename "$f")" "$size"; continue; fi
    if [ -f "$VDIR/$k.$ext" ] && cmp -s "$f" "$VDIR/$k.$ext"; then SAME=$((SAME+1)); continue; fi
    if ls "$VDIR/$k".* >/dev/null 2>&1; then CHANGED="$CHANGED $k"; printf '  گۆڕین:  %s.%s   ←  %s\n' "$k" "$ext" "$(basename "$f")"
    else NEWL="$NEWL $k"; printf '  نوێ:    %s.%s   ←  %s\n' "$k" "$ext" "$(basename "$f")"; fi
  done
  [ "$SAME" -gt 0 ] && ok "$SAME دەنگ پێشتر هەمان شت بوون، دەستیان لێنادرێت"
  # a voice the app already has is only replaced on a clear yes (Downloads may still hold an older copy)
  if [ -n "$CHANGED" ]; then
    printf '\nئەو دەنگانەی "گۆڕین"یان لەتەنیشتە ئێستا لە ئەپەکەدا هەن. بە ئەمانەی Downloads بگۆڕدرێن؟  y = بەڵێ ،  Enter = نەخێر: '
    read -r ans || ans=""
    case "$ans" in y|Y|yes|Yes|بەڵێ|ب) ;; *) CHANGED=""; ok "دەنگە کۆنەکان وەک خۆیان دەمێننەوە" ;; esac
  fi
  TODO="$NEWL$CHANGED"
  if [ -z "$TODO" ]; then
    ok "هیچ دەنگێکی نوێ نییە بۆ دانان"
  elif [ -n "$NEWL" ]; then
    printf '\nدەنگە نوێیەکان بخرێنە ناو ئەپەکە بۆ هەمووان؟  Enter = بەڵێ ،  n = نەخێر: '
    read -r ans || ans=""
    case "$ans" in n|N|no|No|نەخێر|نا|ن) printf 'هیچ شتێک نەگۆڕا.\n'; exit 0 ;; esac
  fi

  pull_latest
  for k in $TODO; do
    f="${PICK[$k]}"; ext="$(printf '%s' "${f##*.}" | tr 'A-Z' 'a-z')"
    # one file per voice: an older one with another ending (left.webm next to left.mp3) is taken out
    for old in "$VDIR/$k".*; do [ -e "$old" ] && [ "$old" != "$VDIR/$k.$ext" ] && rm -f "$old"; done
    cp -f "$f" "$VDIR/$k.$ext" || die "کۆپیکردنی $(basename "$f") سەرنەکەوت"
  done
  [ -n "$TODO" ] && ok "$(echo $TODO | wc -w) دەنگ دانران"
  # the app reads this list (the website build writes it again too)
  ( cd "$VDIR" && ls -1 | grep -iE "\.($AUDIO)$" | LC_ALL=C sort | awk 'BEGIN{printf "["} {gsub(/\\/,"\\\\"); gsub(/"/,"\\\""); printf "%s\"%s\"", (NR>1?",":""), $0} END{printf "]"}' ) > "$VDIR/list.json"

  MISS=""
  for n in $LIMITS; do ls "$VDIR/limit_$n".* >/dev/null 2>&1 || MISS="$MISS limit_$n"; done
  if [ -n "$MISS" ]; then printf '\033[33m! ئەم دەنگانەی سنووری خێرایی هێشتا نین (ئەپەکە بە دەنگی مۆبایل دەیانخوێنێتەوە):%s\033[0m\n' "$MISS"
  else ok "هەموو ١١ دەنگی سنووری خێرایی هەن"; fi

  step "ناردن بۆ GitHub"
  git add -A public/voice || die "git add سەرنەکەوت."
  if git diff --cached --quiet; then
    ok "هیچ گۆڕانکارییەک نییە بۆ commit"
  else
    MSG="voices:$(echo $TODO | tr ' ' '\n' | head -n 8 | tr '\n' ' ' | sed 's/^/ /; s/ $//')"
    [ "$(echo $TODO | wc -w)" -gt 8 ] && MSG="$MSG ..."
    git commit -q -m "$MSG" || die "git commit سەرنەکەوت. ئەگەر ناوت پرسی: git config --global user.name \"Jamal\" و git config --global user.email ..."
    ok "commit: $MSG"
  fi
  AHEAD="$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 1)"
  if [ "${AHEAD:-0}" = "0" ]; then printf '\n✅ هیچ شتێکی نوێ نییە بۆ ناردن. دەنگەکان پێشتر لەسەر ئەپەکەن.\n'; exit 0; fi
  push_github

  # v72: Vercel builds the site by itself after the push: wait until the new voices are on it (up to 4 minutes)
  step "Vercel خۆی سایتەکە دروست دەکات، چاوەڕێی دەنگەکان دەکەم (نزیکەی ١ بۆ ٣ خولەک)"
  LOST="$TODO"; LIST=""
  for _i in $(seq 1 24); do
    LIST="$(curl -fsS "$SITE/voice/list.json?t=$(date +%s)" 2>/dev/null)"
    if [ -n "$LIST" ]; then
      LOST=""
      for k in $TODO; do f="${PICK[$k]}"; ext="$(printf '%s' "${f##*.}" | tr 'A-Z' 'a-z')"; printf '%s' "$LIST" | grep -q "\"$k\.$ext\"" || LOST="$LOST $k.$ext"; done
      [ -z "$LOST" ] && break
    fi
    sleep 10
  done
  if [ -z "$LIST" ]; then printf '\033[33m! نەمتوانی لیستی دەنگەکانی سایتەکە بخوێنمەوە، خۆت سەیری بکە.\033[0m\n'
  elif [ -n "$LOST" ]; then printf '\033[33m! پاش ٤ خولەک ئەمانە هێشتا لەسەر سایتەکە نین:%s. لە vercel.com ← Deployments سەیری بکە.\033[0m\n' "$LOST"
  else ok "هەموو دەنگە نوێیەکان لەسەر سایتەکەن 🎉"; fi
  printf '\n✅ تەواو. ئەپەکە دابخە و بیکەرەوە. لە ☰ > دەنگی ڕێنمایی بە سۆرانی، ئەم دەنگانە نیشانەی فایلیان لەتەنیشتە و بۆ هەمووان کار دەکەن.\n'
  exit 0
}

if [ "$MODE" = voices ]; then
  check_repo
  voices_mode
fi

# ---------- kn (new version from the zip) ----------
step "دۆزینەوەی نوێترین زیپ لە Downloads"
[ -d "$DL" ] || die "فۆڵدەری Downloads نییە. یەک جار ئەمە لێدە: termux-setup-storage"
ZIP="$(ls -t "$DL"/Kurd-Nakhsha-v*.zip 2>/dev/null | head -n 1)"
[ -n "$ZIP" ] || die "هیچ فایلێکی Kurd-Nakhsha-vNN.zip لە Downloads نییە."
VER="$(basename "$ZIP" .zip | sed 's/^Kurd-Nakhsha-//; s/ .*//; s/(.*//')"
ok "$(basename "$ZIP")  →  $VER"

check_repo
pull_latest

step "کردنەوەی زیپەکە"
KN_TMP="$(mktemp -d "${TMPDIR:-/tmp}/kn-unzip.XXXXXX")" || die "ناتوانم فۆڵدەری کاتی دروست بکەم"
unzip -q -o "$ZIP" -d "$KN_TMP" || die "زیپەکە ناکرێتەوە. لەوانەیە بە تەواوی دانەبەزیبێت."
SRC="$KN_TMP/kurd-nakhsha"
[ -f "$SRC/package.json" ] || SRC="$KN_TMP"
[ -f "$SRC/package.json" ] || die "ناو زیپەکە package.json نییە، ئەمە زیپی دروست نییە."
ok "ئامادەیە"

step "کۆپیکردن بۆ $REPO"
# .git, .env* and node_modules on the phone stay as they are; nothing on the phone is deleted (public/voice keeps your voices)
( cd "$SRC" && tar --exclude=.git --exclude='.env' --exclude='.env.*' --exclude=node_modules --exclude=./public/voice -cf - . ) | tar -xf - -C "$REPO" || die "کۆپیکردن سەرنەکەوت."
# v79: voices from the zip are only added when the phone does not have them yet (a voice put in with «kn voices» stays)
if [ -d "$SRC/public/voice" ]; then
  ( cd "$SRC" && tar -cf - public/voice ) | tar -xf - -C "$REPO" --skip-old-files || die "کۆپیکردن سەرنەکەوت."
fi
rm -rf "$KN_TMP"; KN_TMP=""
ok "کۆپی کرا"

# v62: an earlier upload put the new version inside a kurd-nakhsha/ folder, so the site kept the old one
if [ -f "$REPO/kurd-nakhsha/package.json" ] && [ -f "$REPO/package.json" ]; then
  git rm -r -q --cached kurd-nakhsha >/dev/null 2>&1 || true
  rm -rf "$REPO/kurd-nakhsha"
  ok "فۆڵدەری زیادەی kurd-nakhsha/ لابرا"
fi

# keep kn itself up to date
if [ -f "$REPO/scripts/kn.sh" ] && [ -n "${PREFIX:-}" ] && [ -d "$PREFIX/bin" ]; then
  # v77: a new file moved into place, not written over the running one (bash keeps reading the old file)
  cp -f "$REPO/scripts/kn.sh" "$PREFIX/bin/kn.new" && chmod +x "$PREFIX/bin/kn.new" && mv -f "$PREFIX/bin/kn.new" "$PREFIX/bin/kn"
fi

step "پاراستنی نهێنییەکان (.env)"
for f in $(git ls-files | grep -E '(^|/)\.env($|\.)' || true); do
  git rm -q --cached "$f" && ok "$f لە git لابرا (لە مۆبایلەکەت دەمێنێت)"
done

step "ناردن بۆ GitHub"
git add -A || die "git add سەرنەکەوت."
# v65: does this zip change the Android app? Then GitHub builds a new APK after the push.
if git diff --cached --quiet; then
  ok "هیچ گۆڕانکارییەک نییە بۆ commit"
else
  git commit -q -m "$VER" || die "git commit سەرنەکەوت. ئەگەر ناوت پرسی: git config --global user.name \"Jamal\" و git config --global user.email ..."
  ok "commit: $VER"
fi
# v79: everything not yet on GitHub counts (also a commit whose push failed last time), so the APK is not skipped
APPCH="$( { git log --name-only --format= '@{u}..HEAD' 2>/dev/null || git diff --name-only HEAD~1 HEAD 2>/dev/null; } | grep -E "$ANDROID_PATHS" || true)"
push_github
APK_FAIL=0
if [ -n "$APPCH" ]; then
  ok "ئەپی ئەندرۆید گۆڕاوە، APKی نوێ پێویستە"
  build_apk "$(git rev-parse HEAD)" || APK_FAIL=1
fi

# v72: no "vercel --prod" any more: Vercel saw the push and builds the site by itself
WANT="$(echo "$VER" | tr -dc 0-9)"
SITE_OK=1
wait_site "$WANT" || SITE_OK=0
if [ "$APK_FAIL" = 1 ]; then
  printf '\n\033[31m✗ وێبەکە (web %s) نێردرا بۆ GitHub، بەڵام APKی نوێ نەهات. هۆکارەکە لە سەرەوەیە. کە چاک بوو بنووسە: kn apk\033[0m\n' "$WANT"
  exit 1
fi
if [ "$SITE_OK" = 0 ]; then
  printf '\n\033[33m! وێبەکە (web %s) لەسەر GitHub ـە، بەڵام سایتەکە هێشتا نوێ نەبووەتەوە. سەرەوە بخوێنەوە.\033[0m\n' "$WANT"
  exit 1
fi
[ -n "$APPCH" ] && printf '\n📱 APKی نوێ لە Downloads ـە: Kurd-Nakhsha-new.apk ، بیکەرەوە و دایبمەزرێنە.\n'
printf '\n✅ تەواو. لە ئەپەکەدا مێنیو ☰ بکەرەوە و پەنجە لە v.0.1 بدە، دەبێت بنووسرێت: web %s\n' "$WANT"
