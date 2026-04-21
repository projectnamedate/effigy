#!/usr/bin/env python3
"""Mock Hermes cli.py used by @effigy/adapter-hermes tests.

Behavior:
  -q "<prompt>"        → print "hello from hermes: <prompt>" and exit 0
  --stream -q "<p>"    → print each word on its own line and exit 0
  --fail               → exit 2 with "boom" on stderr
  --slow               → sleep 60s (used to test timeouts)
"""
import sys
import time


def main() -> int:
    args = sys.argv[1:]
    if "--fail" in args:
        sys.stderr.write("boom\n")
        return 2
    if "--slow" in args:
        time.sleep(60)
        return 0

    stream = "--stream" in args
    prompt = ""
    if "-q" in args:
        idx = args.index("-q")
        if idx + 1 < len(args):
            prompt = args[idx + 1]

    message = f"hello from hermes: {prompt}"
    if stream:
        for word in message.split():
            sys.stdout.write(word + "\n")
            sys.stdout.flush()
    else:
        sys.stdout.write(message + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
