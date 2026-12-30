# Stockfish runtime

Install the pinned, SHA256-verified official archive using `python3 scripts/install_engine.py`. No system package or Go service is modified. All runtime files live under `~/.local/share/sophon-chess` (0700), outside Git. The release archive contains the exact corresponding source, Authors, Copying.txt and build recipe; preserve them and the NNUE CC0 text for any binary redistribution. See manifest.json and docs/LICENSE_AUDIT.md.

Production uses one persistent UCI worker, Threads=1, Hash=64 MiB, bounded queue, cancellation and restart. CPU quota and memory caps belong to the project's service cgroup. Only options reported by the pinned engine are used. There is no GPU or hosted model dependency.
