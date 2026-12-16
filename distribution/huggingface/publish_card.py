#!/usr/bin/env python3
"""Publish the Guard 1.5B v2 (V6) model card and licence to Hugging Face, and make access free.

  HF_TOKEN=... python distribution/huggingface/publish_card.py            # v2 card + licence, auto-approve
  HF_TOKEN=... python distribution/huggingface/publish_card.py --v3 superseded
  HF_TOKEN=... python distribution/huggingface/publish_card.py --dry-run
  HF_TOKEN=... python distribution/huggingface/publish_card.py --pr       # token without write access:
                                                                          # open an HF pull request instead

--v3 superseded   prepends a "superseded / experimental" notice to the v3 card
                  (use only when eval/guard-compare says promote_v3 = false).
Needs a write token for the Rudraneel93 account. No model files are touched.
"""
import argparse
import os
import pathlib
import sys

from huggingface_hub import HfApi, hf_hub_download

V2 = "Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened"
V3 = "Rudraneel93/mastyf-guard-1.5b-v3"
HERE = pathlib.Path(__file__).parent
V3_NOTICE = (
    "> [!WARNING]\n"
    "> **Superseded / experimental (16 December 2026).** On the same 7,995-case InjecAgent + AgentDojo v1.2 "
    f"re-evaluation as Mastyf Guard V6 ([{V2}](https://huggingface.co/{V2})), this checkpoint stopped more "
    "attacks but allowed only 50.7% of ordinary, uninjected tool calls (V6: 85.6%), and scored lower overall "
    "(macro accuracy 62.2% vs 64.8%, McNemar p = 0.012). It is not the recommended or supported release. The "
    "benchmark figures further down this card were not independently reproduced. Details: "
    "[`eval/guard-compare`](https://github.com/mastyf-ai/mastyf.ai/tree/main/eval/guard-compare).\n\n"
)


def with_notice(card: str) -> str:
    if "Superseded / experimental" in card:
        return card
    if card.startswith("---"):
        end = card.index("\n---", 3) + 4
        return card[:end] + "\n\n" + V3_NOTICE + card[end:].lstrip("\n")
    return V3_NOTICE + card


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--v3", choices=["superseded"])
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--pr", action="store_true", help="open a Hugging Face pull request instead of committing")
    a = ap.parse_args()
    token = os.environ.get("HF_TOKEN")
    if not token and not a.dry_run:
        sys.exit("set HF_TOKEN")
    api = HfApi(token=token)
    from huggingface_hub import CommitOperationAdd
    ops = [CommitOperationAdd(path_in_repo=n, path_or_fileobj=str(HERE / n)) for n in ("README.md", "LICENSE.md")]
    print(f"{'open PR' if a.pr else 'commit'}: README.md, LICENSE.md -> {V2}")
    if not a.dry_run:
        info = api.create_commit(repo_id=V2, operations=ops, create_pr=a.pr,
                                 commit_message="Free open research release: no payment or licence key",
                                 commit_description="Removes the Lemon Squeezy checkout, the Rs 2,500 Guard Pro offer and a local file:// link; adds LICENSE.md.")
        print(info.pr_url or info.commit_url)
    print(f"set {V2} gated=auto")
    if not a.dry_run:
        try:
            api.update_repo_settings(repo_id=V2, gated="auto")
        except Exception as e:  # needs a token with write access to the repo settings
            print(f"could not set gated=auto ({type(e).__name__}); set it under Settings > Access requests")
    if a.v3 == "superseded":
        if a.dry_run:
            print(f"would prepend superseded notice to {V3}/README.md")
            return
        card = pathlib.Path(hf_hub_download(V3, "README.md", token=token)).read_text()
        api.upload_file(path_or_fileobj=with_notice(card).encode(), path_in_repo="README.md", repo_id=V3,
                        commit_message="Mark superseded / experimental: did not beat V6 on the held-out comparison")
        print(f"marked {V3} superseded")


if __name__ == "__main__":
    main()
