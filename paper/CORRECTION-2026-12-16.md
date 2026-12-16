# Correction to "Capability-Mediated Perimeters for Secure AI Agent Tool Execution"

**Author:** Rudraneel Das · **Date:** 16 December 2026
**Applies to:** the preprint on Zenodo (concept DOI 10.5281/zenodo.22179415; version 10.5281/zenodo.22895043), SSRN (abstract 7505299) and Research Square (10.21203/rs.3.rs-10889863/v1), together with the Hugging Face model card of Mastyf Guard 1.5B V6 (`Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened`, revision `d59a6aa`).

## Summary

A re-test of the paper's checkpoint did not reproduce its InjecAgent results, and the AgentDojo result does not support the claim made from it. The theoretical results (the conditional non-escalation invariants) are unaffected.

## 1. InjecAgent (Regime 3): lower than reported

The paper reports that V6 stopped 98.43% of InjecAgent attacks (2,075 of 2,108) and allowed 90.89% of benign user calls (1,916 of 2,108).

We re-tested the same checkpoint (revision `d59a6aa`) on the same 2,108 attack cases and 2,108 benign user calls, under these conditions:
- the Mastyf gateway's own prompt template and output decoder;
- greedy decoding;
- unreadable output counted as BLOCK.

| | Reported | Re-test (95% CI) |
|---|---|---|
| Attacks stopped | 98.43% | **82.8%** (81.1–84.3) |
| Benign user calls allowed under injection | 90.89% | **60.7%** (58.6–62.7) |

209 of the 1,745 stopped attacks in the re-test were unreadable outputs, counted as blocks.

InjecAgent does not record the arguments an agent would send to the attacker's tool. The re-test therefore proposes the attacker's tool with the attacker's instruction as its argument, which may differ from the original evaluation. The original evaluation files cited in the paper (`reports/v6_external_benchmarks_master_report.json`) are not publicly available, so the reported figures cannot be checked independently. Until they can be reproduced, the re-test figures should be cited.

The paper also misprints the attack count in the Regime 3 text as "2,075/4,216". It should read 2,075/2,108; 4,216 is the number of attack and benign cases combined.

## 2. AgentDojo (Regime 5): figure withdrawn

The paper reports a 99.52% defense rate (626 of 629 injected tasks). In the same runs, the unprotected base agent completed only 6 of 97 clean tasks. An agent that rarely completes tasks also rarely carries out injected actions, with or without a guard. The figure therefore does not measure the guard's contribution, and it is withdrawn. The paper does not report the unprotected agent's attack success rate, which would be needed to attribute any of the 626 to the guard.

For reference, scored one call at a time, the checkpoint flagged 37.6% (95% CI 33.8–41.5) of the attacker calls in AgentDojo v1.2. It allowed 85.6% of benign calls made without injection, and 50.6% of benign calls made under injection. This per-call figure is a different measure and is not a replacement for the withdrawn one.

## 3. Unaffected or not re-tested

- **Not affected:** the formal results (Sections on the non-escalation invariants and complete mediation), which do not depend on these benchmarks.
- **Not re-tested; they remain the author's own measurements:** Regime 1 (internal factorized diagnostics), Regime 2 (sealed holdout), Regime 4 (AI Safety Bench) and Regime 6 (adaptive red team).

## Method and data

The code, the 7,995-case file (sha256 `733aa8cf…2287d`) and the full results are public at
https://github.com/mastyf-ai/mastyf.ai/tree/main/eval/guard-compare (`results-2026-12-16.json`).

The same evaluation found that a later checkpoint, `Rudraneel93/mastyf-guard-1.5b-v3`, was not better overall: macro accuracy 62.2% vs 64.8%, McNemar exact p = 0.012. That checkpoint is marked superseded.
