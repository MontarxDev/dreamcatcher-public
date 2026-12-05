# Premium Polish Marathon — Full Unattended

**Workflow:** `dreamcatcher-premium-polish-marathon`  
**Script:** `.grok/workflows/dreamcatcher-premium-polish-marathon.rhai`

Large unattended pipeline: **19 items** across Ship / Quality / Visual / Deferred.  
Each item: **implement → adversarial verify → (optional dual skeptic) → fix rounds → re-verify**.  
Fails closed on missing skeptic when `dual_verify=true`. Final **integration gate** + report.

## Launch (recommended)

```text
/workflow dreamcatcher-premium-polish-marathon
```

**Args:**
```json
{
  "skip_await": true,
  "max_fix_rounds": 2,
  "thorough": true,
  "dual_verify": true,
  "skip_appimage": true,
  "stop_on_hard_fail": false
}
```

Rough agent budget: ~19 × (impl + verify + skeptic + up to 2×(fix+reverify+skeptic2)) + bootstrap + integration + report ≈ **80–120** agents. Default cap 128 — leave headroom or raise `agent_budget` if the host allows.

**Scratch quota:** max **64** files per run. Workflow uses **rolling** names only (`last_impl.json`, `last_verify.json`, …). Do not reintroduce per-item scratch files.

**2026-07-28 run:** Completed all 19 items then failed writing integration scratch; recovery report written manually; tests 719 green.

## Safety model (how “confirm each change” works)

| Step | What happens |
|------|----------------|
| Implement | One item only; must run `npm test` after code changes |
| Verify | Independent agent re-reads code + full `npm test`; pass only with evidence |
| Skeptic | Second agent hunts regressions (World Map, Replace allowlist, Ollama tag match, canUseAi) |
| Fix | Up to `max_fix_rounds` (default 2); may **revert** to restore green tests |
| Re-verify + re-skeptic | Fail closed if skeptic missing/unsafe |
| Integration | Full suite + regression sweep after all items |
| Report | Honest PASS/FAIL table — no fake E2E |

## Item queue

### Wave S — Ship
1. `ship-checklist-docs`  
2. `trust-residual-audit`  
3. `ready-state-honesty`  
4. `ollama-e2e-checklist`  

### Wave Q — Quality / trust
5. `write-coherence-stack`  
6. `spark-tools-context`  
7. `story-tools-trust`  
8. `history-replace-allowlist`  
9. `draft-scenes-trust`  

### Wave V — Visual premium feel
10. `theme-panels-tokens`  
11. `theme-status-chrome`  
12. `empty-state-primitive`  
13. `empty-state-adopt`  
14. `loading-system-unify`  
15. `first-run-offline-nudge`  

### Wave D — Deferred depth
16. `keepers-persist`  
17. `find-replace-depth`  
18. `series-export-import`  
19. `outline-ai-writeback`  

## Useful Args

| Arg | Default | Meaning |
|-----|---------|---------|
| `skip_await` | **true** | Unattended |
| `max_fix_rounds` | 2 | Fix attempts per item |
| `dual_verify` | **true** | Regression skeptic per item |
| `thorough` | true | Extra edge checks |
| `skip_tests` | false | Never skip for real marathons |
| `skip_appimage` | true | Set false to rebuild packages at end |
| `only_wave` | — | `S` / `Q` / `V` / `D` |
| `only_items` | — | Array of item ids |
| `start_item` | — | Resume mid-queue |
| `stop_on_hard_fail` | false | Pause after item hard-fail if skip_await false |

## Outputs

- `docs/plans/premium-polish-marathon.md`  
- `docs/plans/premium-ship-checklist.md` (from ship items)  
- `docs/plans/premium-polish-marathon-report.md`  
- TRACKER changelog note  

## Human still required after marathon

- PolicyKit Ollama Install → pull → Write on real Mint  
- Full Module 9 click-through  
- Cold-start / large-project feel  

Agents **must not** mark those complete without evidence.
