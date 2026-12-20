# GitHub Copilot working rules for Saunter

Saunter 拾境 is a Traditional-Chinese 3D travel site (Vue 3, TypeScript, Vite 4.5, Three.js 0.186). Three AI agents share this **public** repository: Claude Code, Codex and GitHub Copilot. `docs/AI_COLLABORATION.md` is authoritative. `CLAUDE.md` is written for Claude Code and `AGENTS.md` for Codex: their hard rules also bind you, but their branches, ports and ownership lists do not apply to you. Report to the user in **Traditional Chinese**.

## Your job
Rebuild the points of interest assigned to **GitHub Copilot** on map tile 11 (白沙港埠). Nothing else.

## Before every task
1. `git fetch origin`, then read `origin/claude/phase04f-tile11:docs/phase-04f-3-tile11-plan.md` (the specification) and `docs/phase-04f-3-tile11-inventory.md` (who builds what), and the newest entries of `docs/HANDOFF.md` and `docs/TASK_BOARD.md`.
2. Check `git status`, `git branch --show-current` and `git worktree list`. Work only on `copilot/*` branches, based on `copilot/phase04f-tile11`.
3. Take a unit listed under GitHub Copilot whose status is 待製作 or 待確認身分. A missing photo does not block a unit; it sets the level. Never start a unit marked 已驗收 or owned by Claude Code.

## Levels
- **A/B** (a usable photo exists): write your own builder. Yours are `harbour-terminal` and `node-6824090558` (百海餐廳, photo t18), both level B.
- **C** (no usable photo, or identity still open): use the shared tools, then fill in your real model name in `agent.model` (the tool writes `set-by-copilot`).
- `bailonggong-hotel` and `su-inn`: build level C first. Raise them to B only after you can say which building in photo t19 is theirs, and explain how in HANDOFF.
- A level C model is an estimate. Never describe it as a reconstruction of the real shop.
```
node scripts/phase04f/tile11/basic-specs.mjs copilot [unit ...]
blender -b --factory-startup --python-exit-code 2 --python scripts/phase04f/tile11/basic_units.py -- <unit> [<unit> ...]
```
Check the renders of every unit yourself. Work in batches of about 10 units, one commit per batch.

## Files you may change
- `data-src/phase04f/tile11/units/<your unit>/**`
- `scripts/phase04f/tile11/units/<your unit>.py`
- `data-src/phase04f/tile11/models/p04f-t11-<your unit>*`
- `data-src/phase04f/tile11/records/<your unit>.json` (written by `make-record.mjs`)
- `artifacts/phase04f/tile11/<your unit>/**`
- regenerated outputs of `inventory.mjs`
- your own entries in `docs/HANDOFF.md` and your own rows in `docs/TASK_BOARD.md`

Do not change `src/**`, `public/**`, `server/**`, GIS or DEM data, shared kit files (`scripts/phase04f/*.py`, `scripts/phase04f/tile11/*.mjs`), `decisions.v1.json`, `photos.v1.json`, shared textures, or anything about the Vase Rock and Lingshan Temple. Ask for shared changes in HANDOFF.

## Evidence and licences
- Take real appearance only from photos listed in `photos.v1.json` with `use: "model-input"`, plus GIS. Everything else comes from the shared level C rules and is listed as estimated. Need another photo? Give its page, author and licence in HANDOFF; Claude registers it first.
- Never use Google Maps, Street View, booking sites, social media or blog photos, not even to look. Do not open Mapillary images.
- Photos stay outside the repository and never become textures.
- List everything not visible in a photo under `estimated`. Never call an estimate measured. If you cannot tell which building a photo shows, say so and build level C instead.
- Leave shop names, logos, plaques and couplets blank.

## Build and check
Blender 5.3.1, hand-painted sheets in `data-src/phase04f/textures/v2/`, parts in `scripts/phase04f/lingshan_kit.py`. Without Blender, commit only `unit.json` and the Python builder, keep status `building`, and say that no GLB was built.
```
node scripts/phase04f/tile11/make-record.mjs <unit>
node scripts/phase04f/tile11/inventory.mjs
node scripts/phase04f/tile11/check-units.mjs
node scripts/phase04/validate.mjs data-src/phase04f/tile11/records
node scripts/phase04/test-gate.mjs
```
Local dev server port 5200, Chrome CDP port 9320. Stop only processes you started.

## Hard rules
- No force push, `git reset --hard`, bare `git stash`, history rewrite, or work on `main`/`develop`. No merging; the user accepts units first. Never mark a unit accepted yourself.
- Never commit secrets, personal data, e-mail addresses, local user paths, photos, or files listed in `.gitignore` §D.
- Do not buy services or download multi-GB models.
- Report tests that failed or were not run as such.

## After every unit
Set `status: "review"`, add a HANDOFF entry (files, tests, what is estimated, open questions), commit with a Conventional Commit message such as `feat(phase04f): harbour terminal model`, and push your branch.
