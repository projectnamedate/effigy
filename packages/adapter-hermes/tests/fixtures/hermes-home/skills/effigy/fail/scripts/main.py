#!/usr/bin/env python3
"""Test fixture skill that always fails."""
import sys

sys.stderr.write("fail skill invoked — this is expected in tests\n")
sys.exit(1)
