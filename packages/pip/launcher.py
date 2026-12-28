"""Runs the same program as the npm package, with the Node.js that pip installed next to it."""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from pathlib import Path

import nodejs_wheel


def main() -> None:
    here = Path(__file__).parent
    node = Path(nodejs_wheel.__file__).parent / ("node.exe" if os.name == "nt" else "bin/node")
    command = [str(node), str(next(here.glob("program.*js"))), *sys.argv[1:]]
    if os.name != "nt":
        os.execv(command[0], command)  # becomes the program, so signals and pipes reach it directly
    child = subprocess.Popen(command)
    signal.signal(signal.SIGINT, signal.SIG_IGN)  # Ctrl+C reaches the program too, which decides what to do
    sys.exit(child.wait())
