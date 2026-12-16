#!/bin/bash
# Compare Guard 1.5B v2 (V6) and v3 on one GPU box in us-east-1. Never runs a model locally.
#   CASES=path/to/cases.jsonl BUCKET=<s3 bucket> eval/guard-compare/launch_aws.sh
# Cost: one g5.xlarge / g6e.xlarge, about 30-45 min (~US$1), hard cap 2 h, then the box terminates itself.
# The box reads the Hugging Face token from SSM ($HF_TOKEN_PARAM) with its instance role (mastyf-trainer-ec2,
# which must be allowed ssm:GetParameter on that name; it stops at once if not). The token
# never passes through this machine. Results: s3://$BUCKET/runs/guard-compare/<stamp>/summary.json
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${CASES:?set CASES to the cases.jsonl from build_cases.py}" "${BUCKET:?set BUCKET}"
HF_TOKEN_PARAM=${HF_TOKEN_PARAM:-/mastyf/hf_token}
V2=${V2:-Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened@d59a6aa01f9139dff106146addb04109afa69c03}
V3=${V3:-Rudraneel93/mastyf-guard-1.5b-v3}
STAMP=$(date -u +%Y%m%dT%H%M%SZ); P=s3://$BUCKET/runs/guard-compare/$STAMP
T=$(mktemp -d); trap 'rm -rf $T' EXIT
tar czf $T/bundle.tgz --exclude='__pycache__' mastyf_gateway/mastyf_gateway eval/guard-compare/run_compare.py
aws s3 cp --only-show-errors $T/bundle.tgz $P/bundle.tgz
aws s3 cp --only-show-errors "$CASES" $P/cases.jsonl
shasum -a 256 "$CASES" | tee $T/cases.sha256

cat > $T/userdata.sh <<EOF
#!/bin/bash
export AWS_DEFAULT_REGION=us-east-1 HOME=/root
P=$P; LOG=/var/log/guard-compare.log
exec > \$LOG 2>&1; set -x
(sleep 7200; aws s3 cp \$LOG \$P/run.log; shutdown -h now) &
(while true; do sleep 120; aws s3 cp --only-show-errors \$LOG \$P/run.log; aws s3 sync --only-show-errors /data/out \$P/out/; done) &
die() { echo "\$1" | aws s3 cp - \$P/\$1; aws s3 cp --only-show-errors \$LOG \$P/run.log; shutdown -h now; exit 1; }
mkdir -p /opt/gw /data/out && cd /opt/gw
aws s3 cp --only-show-errors \$P/bundle.tgz /tmp/b.tgz && tar xzf /tmp/b.tgz -C /tmp && cp -r /tmp/mastyf_gateway/mastyf_gateway /opt/gw/ || die FAILED_BUNDLE
aws s3 cp --only-show-errors \$P/cases.jsonl /data/cases.jsonl || die FAILED_CASES
TOK=\$(aws ssm get-parameter --name $HF_TOKEN_PARAM --with-decryption --query Parameter.Value --output text) && [ -n "\$TOK" ] || die FAILED_TOKEN
set +x; export HF_TOKEN=\$TOK; set -x
for R in ${V2%@*} ${V3%@*}; do curl -sf -o /dev/null -H "Authorization: Bearer \$HF_TOKEN" https://huggingface.co/\$R/resolve/main/README.md || die FAILED_HF_ACCESS; done
curl -LsSf https://astral.sh/uv/install.sh | sh && export PATH=/root/.local/bin:\$PATH
uv venv --python 3.11 /opt/venv && . /opt/venv/bin/activate && uv pip install torch "transformers>=4.45,<5" "peft>=0.13" accelerate huggingface_hub pydantic || die FAILED_INSTALL
export HF_HOME=/data/hf
CASES=/data/cases.jsonl OUT=/data/out GATEWAY_PATH=/opt/gw MODELS="v2=$V2,v3=$V3" python /tmp/eval/guard-compare/run_compare.py || die FAILED_RUN
aws s3 sync --only-show-errors /data/out \$P/out/; aws s3 cp /data/out/summary.json \$P/summary.json
echo ok | aws s3 cp - \$P/DONE; aws s3 cp --only-show-errors \$LOG \$P/run.log; shutdown -h now
EOF

AMI=$(aws ssm get-parameter --region us-east-1 --name /aws/service/deeplearning/ami/x86_64/oss-nvidia-driver-gpu-pytorch-2.7-ubuntu-22.04/latest/ami-id --query Parameter.Value --output text)
for TM in g5.xlarge:spot g6e.xlarge:spot g5.xlarge:od g6e.xlarge:od; do
  TYPE=${TM%%:*}; MK=""; [ "${TM##*:}" = spot ] && MK="--instance-market-options MarketType=spot"
  for SUB in subnet-0091424500b04b02c subnet-06a025818d1e21074 subnet-07287f2af95cd9aad subnet-0c301e15e8704a0e1; do
    id=$(aws ec2 run-instances --region us-east-1 --image-id $AMI --instance-type $TYPE $MK --subnet-id $SUB \
      --iam-instance-profile Name=mastyf-trainer-ec2 --metadata-options HttpTokens=required \
      --user-data file://$T/userdata.sh --instance-initiated-shutdown-behavior terminate \
      --block-device-mappings "DeviceName=/dev/sda1,Ebs={VolumeSize=100,VolumeType=gp3,DeleteOnTermination=true}" \
      --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=guard-compare-$STAMP},{Key=project,Value=guard-1.5b}]" \
      --query "Instances[0].InstanceId" --output text 2>>$T/err.log | grep '^i-') && {
        echo "launched $id ($TYPE, $SUB). Results: $P/summary.json"; exit 0; }
  done
done
cat $T/err.log; echo "no GPU capacity"; exit 1
