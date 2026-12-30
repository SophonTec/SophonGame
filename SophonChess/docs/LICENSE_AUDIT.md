# License audit — M0

No engine binary/network distributed by this repository. This is an engineering inventory, not a legal opinion; record exact evidence and unresolved authorization rather than infer rights from “free”. No paid authorization or hosted service may be purchased.

| Component | Audited source | Status |
| --- | --- | --- |
| Stockfish 19 (`sf_19`, 2026-09-05) | https://github.com/official-stockfish/Stockfish/releases/tag/sf_19 ; tagged README/Copying.txt | GPL-3.0; official binary embeds network. Preserve license, authors and corresponding exact source/build instructions if distributing. Verify downloaded release asset SHA256 before execution; separate network provenance recorded in M1. |
| python-chess | https://github.com/niklasf/python-chess | GPL-3.0-or-later; server-only. Pin package/version and keep its license; no assumption that importing a GPL package permits proprietary binary redistribution. |
| Pikafish 2026-09-06 code | https://github.com/official-pikafish/Pikafish/tree/Pikafish-2026-09-06 | GPL-3.0 code, separate from weights. Official archive SHA256 available. |
| Pikafish NNUE weights | https://github.com/official-pikafish/Networks/blob/master/README.md | **HOLD**: explicit “No commercial use without permission.” A free-to-use public product is not automatically a noncommercial use. No Sophon authorization supplied. Ask owner; do not download/enable the restricted network for this product pending decision. |
| Fairy-Stockfish alternative | https://github.com/fairy-stockfish/Fairy-Stockfish ; official Pikafish Networks README | Code GPL-3.0; README explicitly distinguishes Fairy-Stockfish xiangqi weights under CC0. Candidate only, not silently substituted; exact network/version remains to audit. |
| Board/pieces/lessons | project-owned implementations planned | Prefer original code-native SVG/Chinese text and original validated positions; no book/puzzle scraping. Audit any third-party assets before use. |
| React, Vite, FastAPI, font | exact installed lockfiles pending | Reuse Go conventions, not unreviewed dependencies/assets. License inventory and bundled notices at later gates. |

Owner resolved the Pikafish authorization gate by selecting the independently licensed Fairy-Stockfish alternative below. Network licenses must be assessed separately from the engine's code. No paid or metered service introduced.

## Owner decision, 2026-11-21

Owner approved Fairy-Stockfish with CC0 xiangqi weights and retention of the Pikafish interface. Pikafish restricted weights will not be downloaded or enabled. Selected Fairy-Stockfish NNUE release `xiangqi-c07e94a5c7cb`, AVX2 Linux binary; exact build uses upstream source `84dd49a4bd00b9959b07e1b917d362c46e6f6d75` plus the tagged build recipe. The official network table attributes this exact 2025-10-31 network to the Pikafish developers; their pinned Networks README `a238f8da2df269c28fec0e2bd2ca0ffd241f83fe` explicitly grants CC0 for their Fairy-Stockfish xiangqi weights. Do not infer a CC0 grant for unrelated 2025 networks from the table's separate 2026 blanket license.

Sources: https://github.com/fairy-stockfish/Fairy-Stockfish-NNUE/releases/tag/xiangqi-c07e94a5c7cb ; https://github.com/fairy-stockfish/fairy-stockfish.github.io/blob/main/nnue.markdown ; https://github.com/official-pikafish/Networks/blob/a238f8da2df269c28fec0e2bd2ca0ffd241f83fe/README.md .

## M2 direct dependencies and visual assets

`docs/licenses/inventory.json` records exact installed direct runtime/build versions and license metadata, with local notices alongside it. React/react-dom 19.3.1, Vite 7.3.8, FastAPI 0.165.0 and Pydantic use MIT; Uvicorn/Starlette BSD-3-Clause; TypeScript Apache-2.0; python-chess 1.11.2 GPL-3.0-or-later; Instrument Sans 5.3.0 SIL OFL-1.1. Lockfiles pin transitive versions. Pieces are original inline SVG, boards are original HTML/CSS; no third-party artwork or puzzle collection is used. Font binaries remain bundled with the frontend and their OFL notice is preserved. All analysis runs locally, with no billable services or GitHub Actions workflow.

## M4 course material

All lesson positions, prompts and feedback in `backend/app/lessons.json` are authored for this project and marked as project-owned. Accepted moves are verified by the independent rules layer. No book, scraped puzzle database, paid API or generated content dependency was added. Prettier 3.6.2 is a pinned MIT development-only formatter.
