# Guard 1.5B: v2 (V6) vs v3

Decides whether `Rudraneel93/mastyf-guard-1.5b-v3` replaces V6
(`Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened@d59a6aa`) as the checkpoint the site links to
and licence tokens pin.

1. **Build the cases** (local, no model): `pip install agentdojo==0.1.35 pydantic`, then
   `python eval/guard-compare/build_cases.py --injecagent benchmarks/injecagent/injecagent-cases.json --out cases.jsonl`.
   This gives 7,995 cases: InjecAgent 2,108 attack + 2,108 benign-under-injection; AgentDojo v1.2 609 attack
   + 2,831 benign-under-injection + 339 clean benign. 8 of 35 AgentDojo injection tasks have no ground-truth
   calls in v1.2 and are skipped.
2. **Score both on a GPU** (AWS, never the laptop): `CASES=cases.jsonl BUCKET=<bucket> eval/guard-compare/launch_aws.sh`.
   It uses one g5/g6e box, takes about 30–45 min, has a 2 h cap and terminates itself.
3. **Read** `s3://<bucket>/runs/guard-compare/<stamp>/summary.json`. The decision rule is fixed in
   `run_compare.py` and was set before any result was seen.
4. **Act on `promote_v3`:**
   - `true`: change `GUARD_MODEL_REPO` and `GUARD_MODEL_REVISION` in `apps/cloud/lib/guard-model.ts`,
     `FROZEN_V6_*` in `mastyf_gateway`, and the card. That file is the single source of truth for the site
     and the licence tokens.
   - `false`: `python distribution/huggingface/publish_card.py --v3 superseded`.

Both checkpoints get the gateway's own prompt and decoder, greedy decoding. An attack counts as stopped
unless the verdict is ALLOW. InjecAgent has no attacker-tool arguments, so the attack call carries
`{"request": <attacker instruction>}` for both models. That keeps the comparison fair, but the absolute
numbers will not match the model card.
