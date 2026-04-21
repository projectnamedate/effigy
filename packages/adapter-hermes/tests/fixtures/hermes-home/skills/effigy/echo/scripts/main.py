#!/usr/bin/env python3
"""Test fixture skill. Collects --key value args into JSON and prints to stdout."""
import json
import sys


def main() -> int:
    args: dict[str, object] = {}
    i = 1
    while i < len(sys.argv):
        a = sys.argv[i]
        if a.startswith("--"):
            key = a[2:]
            if i + 1 < len(sys.argv) and not sys.argv[i + 1].startswith("--"):
                args[key] = sys.argv[i + 1]
                i += 2
            else:
                args[key] = True
                i += 1
        else:
            i += 1
    print(json.dumps({"ok": True, "args": args}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
