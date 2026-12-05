#!/bin/bash
# usage: run-all.sh <BASE> <TAG>  — one process per viewport, in parallel; merged summary
BASE=$1; TAG=$2; cd /workspace/DreamCatcher-QA/ctxmenu
pids=()
for vp in 1280x800 1024x640 800x600 1280x500; do
  DC_BASE=$BASE DC_TAG=$TAG/$vp DC_VPS=$vp timeout 2400 node edge-menus-smoke.mjs > /tmp/ctx-$(echo $TAG | tr / _)-$vp.log 2>&1 & pids+=($!)
done
for p in "${pids[@]}"; do wait $p; done
node -e '
const fs=require("fs");const tag=process.argv[1];let tot=0,bad=0,errs=0;const kinds={};
for(const vp of ["1280x800","1024x640","800x600","1280x500"]){const f=`/workspace/screenshots/ctxmenu-edge/${tag}/${vp}/results.json`;if(!fs.existsSync(f)){console.log("MISSING",f);bad++;continue;}const d=JSON.parse(fs.readFileSync(f));tot+=d.total;bad+=d.failing;errs+=d.pageErrors.length;for(const r of d.results){const k=r.id.split("/").slice(-1)[0].replace(/:.*/,"");kinds[k]=kinds[k]||{ok:0,bad:0};r.ok?kinds[k].ok++:kinds[k].bad++;}}
for(const [k,v] of Object.entries(kinds))console.log(`${v.bad?"FAIL":"ok  "} ${k.padEnd(18)} ok=${v.ok} bad=${v.bad}`);
console.log(`ALL ${tot} checks, ${bad} failing, pageErrors=${errs}`);' $TAG
