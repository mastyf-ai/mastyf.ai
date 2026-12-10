"""The check program this package runs, and the SHA-256 of each platform's build.

From the `check-v<CHECK_VERSION>` GitHub release (its `.sha256` files). A downloaded program is run
only when its SHA-256 matches the one here.
"""

CHECK_VERSION = "0.1.1"

SHA256: dict[str, str] = {
    "mastyf-check-win-x64.exe": "92e8ed9e0fab42fb051f20c1077aee3f8776494d5b61728f514215bb546c7fac",
    "mastyf-check-linux-x64": "502ff448ac77a6ea8994886fcd70f513bfc21282dd95b31adad360adf58e779d",
    "mastyf-check-linux-arm64": "60457ceff4cd185847cc8561f86a38a3d53c9241375a9fbb0ce751a68eab7cc5",
    "mastyf-check-darwin-x64": "83658811b4704d99bb493a336c41997ced34df04fc5e22d7b70c11572410fb59",
    "mastyf-check-darwin-arm64": "bad9bdbe12cdeff44989d04220a15cae830cc620a54a7eaa3b4fb59c84d7261b",
}
