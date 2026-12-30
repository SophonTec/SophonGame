"""Home's account deletion callback: bounded stdin, no identity in logs."""

import sys

from maintenance import main

if __name__ == "__main__":
    sys.argv = [sys.argv[0], "erase"]
    main()
