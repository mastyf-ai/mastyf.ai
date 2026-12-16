#!/usr/bin/env python3
"""Publish the Guard 1.5B v2 (V6) model card and licence to Hugging Face, and make access free.

  HF_TOKEN=... python distribution/huggingface/publish_card.py            # v2 card + licence, auto-approve
  HF_TOKEN=... python distribution/huggingface/publish_card.py --v3 superseded
  HF_TOKEN=... python distribution/huggingface/publish_card.py --dry-run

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
    "> **Superseded / experimental.** This checkpoint did not beat Mastyf Guard V6 "
    f"([{V2}](https://huggingface.co/{V2})) on the same held-out InjecAgent and AgentDojo evaluation, "
    "so it is not the recommended or supported release. Use V6.\n\n"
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
    a = ap.parse_args()
    token = os.environ.get("HF_TOKEN")
    if not token and not a.dry_run:
        sys.exit("set HF_TOKEN")
    api = HfApi(token=token)
    for name in ("README.md", "LICENSE.md"):
        src = HERE / name
        print(f"upload {src} -> {V2}/{name}")
        if not a.dry_run:
            api.upload_file(path_or_fileobj=str(src), path_in_repo=name, repo_id=V2,
                            commit_message=f"{name}: free open research release, no payment or licence key")
    print(f"set {V2} gated=auto")
    if not a.dry_run:
        api.update_repo_settings(repo_id=V2, gated="auto")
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
