#!/bin/bash
# usage: gate.sh <worktree> <port> <tag> [skip-heavy]
WT=$1; PORT=$2; TAG=$3
L=/workspace/d10-logs/$TAG; mkdir -p $L
export NODE_PATH=/usr/local/lib/node_modules
QA=/workspace/DreamCatcher-QA
B=http://127.0.0.1:$PORT
export DC_BASE=$B
cd $WT
if ! curl -sf $B/ >/dev/null; then echo "vite not running on $PORT"; exit 2; fi
if [ -z "$PART2" ]; then
echo "== vitest" ; npx vitest run > $L/vitest.log 2>&1; tail -6 $L/vitest.log | grep -E "Test Files|Tests"
echo "== tsc"; npx tsc --noEmit > $L/tsc.log 2>&1; echo "tsc exit $?"
echo "== build"; npm run build > $L/build.log 2>&1; echo "build exit $?"
cd $QA
(DC_BASE=$B DC_TAG=$TAG DC_VPS=1024x640,1280x800,1920x1080 node dialog-clip-audit.mjs > $L/clip.log 2>&1; echo "clip: $(tail -1 $L/clip.log)") &
(DC_BASE=$B PHASE=$TAG DC_REPO=$WT node theme-audit-app-wide.mjs > $L/theme.log 2>&1; echo "theme: pageErrors line: $(grep pageErrors $L/theme.log | tail -1)") &
wait
fi
cd $QA
(bash ctxmenu/run-all.sh $B $TAG > $L/ctxmenu.log 2>&1; echo "ctxmenu: $(tail -1 $L/ctxmenu.log)") &
(DC_JSON=$L/ib.json DC_OUT=/workspace/screenshots/d10/$TAG/ib node insert-before-smoke.mjs > $L/ib.log 2>&1; echo "insert-before: $(tail -1 $L/ib.log|cut -c1-100)"
 DC_JSON=$L/f1.json DC_OUT=/workspace/screenshots/d10/$TAG/f1 node factions-smoke.mjs > $L/f1.log 2>&1; echo "factions: $(grep -c ' PASS' $L/f1.log) pass $(grep -c ' FAIL' $L/f1.log) fail"
 DC_JSON=$L/f2.json DC_OUT=/workspace/screenshots/d10/$TAG/f2 node factions-everywhere-smoke.mjs > $L/f2.log 2>&1; echo "factions-everywhere: $(grep -c ' PASS' $L/f2.log) pass $(grep -c ' FAIL' $L/f2.log) fail") &
(DC_JSON=$L/bg.json DC_OUT=/workspace/screenshots/d10/$TAG/bg node bg-sync-smoke.mjs > $L/bg.log 2>&1; echo "bg-sync: $(grep -c ' PASS' $L/bg.log) pass $(grep -c ' FAIL' $L/bg.log) fail"
 DC_JSON=$L/qp.json DC_OUT=/workspace/screenshots/d10/$TAG/qp node quiet-persist-smoke.mjs > $L/qp.log 2>&1; echo "quiet-persist: $(grep -c ' PASS' $L/qp.log) pass $(grep -c ' FAIL' $L/qp.log) fail") &
wait
echo "== motion"
if ! DC_BASE=$B node "$WT/tests/e2e/motion.spec.mjs" > $L/motion.log 2>&1; then
  echo "motion FAIL"; tail -30 $L/motion.log; exit 1
fi
echo "motion: $(tail -3 $L/motion.log)"
echo "GATE DONE $TAG"
