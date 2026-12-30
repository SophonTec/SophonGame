# Engine provenance

Install the pinned asset using `python3 scripts/install_engine.py`. No engine download is selected from a moving latest URL. `manifest.json` contains official asset SHA256, exact source commit, build recipe, network identity and licensing evidence. Installer refuses mismatched content before executable permissions/execution.

The runtime lives under `~/.local/share/sophon-xiangqi` and must never be shared with Go. Keep `licenses/GPL-3.0.txt`, authors/corresponding source information, the tagged build recipe and `licenses/NNUE-CC0.txt` with any future redistributed engine bundle. Current browser delivery contains no engine or weights. New application source is not automatically relicensed by these notices; review combined distribution obligations before distributing a backend executable.

Fairy UCI uses ranks 1..10 while product records and the reserved Pikafish adapter use 0..9. See `backend/app/protocol.py`. Pikafish requires its own verified binary and explicit network authorization; merely choosing an engine family must not bypass the license gate.
