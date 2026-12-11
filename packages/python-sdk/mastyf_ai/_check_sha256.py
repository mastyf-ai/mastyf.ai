"""The check program this package runs, and the SHA-256 of each platform's build.

From the `check-v<CHECK_VERSION>` GitHub release (its `.sha256` files). A downloaded program is run
only when its SHA-256 matches the one here.
"""

CHECK_VERSION = "0.1.2"

SHA256: dict[str, str] = {
    "mastyf-check-win-x64.exe": "6e72c13f90d2af7ddf40d955ba69a285e19f14d3d2679a8bfacd6e7be67b2438",
    "mastyf-check-linux-x64": "33232c04ac48285420d7ac50f2acef407d5e6532ac907eb8984836ed07ffdd79",
    "mastyf-check-linux-arm64": "7c8977647a3daa3c8ce1b4991400046b7fe66b7ee6343b54cd33ba9b8b8e8fed",
    "mastyf-check-darwin-x64": "43a2acae94a4e1d78644f36770060a20da57eb46e2593c58088aa84605648338",
    "mastyf-check-darwin-arm64": "4922e8546ecaccc972fb698b6974c89c0a86135ab9939a51022620cf594345c6",
}
