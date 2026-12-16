# AGENTS.md — Codex working rules for Saunter

Saunter 拾境 is a Traditional-Chinese 3D travel exploration site built with Vue 3, TypeScript, Vite 4.5, Three.js 0.186, MapLibre and Pinia. Xiaoliuqiu is the first destination.
Codex and Claude Code develop it together. **`docs/AI_COLLABORATION.md` is authoritative** for ownership, branches, worktrees and conflicts. Write user-facing text and reports to the user in **Traditional Chinese**.

## Before every task
1. Read `docs/TASK_BOARD.md`, the latest entries in `docs/HANDOFF.md`, and the phase documents that relate to the task (`docs/phase-*.md`).
2. Check where you are and what is uncommitted: `git status`, `git branch --show-current`, `git worktree list`.
   - Never develop on `main`.
   - Branch from `develop` as `codex/<topic>`, preferably in a worktree outside OneDrive (`C:\dev\saunter-worktrees\codex-<topic>`, set up with `scripts/dev/setup-worktree.ps1`).
3. Touch only modules Codex owns (AI_COLLABORATION §2).
   - Shared files need a lock entry in TASK_BOARD first: `src/components/SceneCanvas.vue` and `src/scene/islandScene.ts`.
   - Coordinate with Claude before changing the public interface of `src/scene/phase04b/{kit,building,temple}.ts`, or the override/phase04b hook in `architecture.ts`.

## Codex owns
- Three.js geometry generation, shaders, materials, UV, lighting and rendering.
- Blender procedural modelling (`scripts/build-*-props.py`, `pack-scene-asset.mjs`).
- Building geometry and scene visual detail, including the Phase 04B geometry layer from 04C onward.
- Coast, ocean, port and natural terrain.
- Character control, collision and physics.
- LOD, GPU and memory performance.
- Technical validation and automated tests.

## Commands
```
npm ci
npx vite --host 127.0.0.1 --port 5183 --strictPort     # Codex dev server (Claude uses 5190)
npm run scene:check && npm run build
node scripts/check-phase03e4c.mjs 9253                  # existing Codex regression (Chrome CDP 9253)
node scripts/phase04/test-gate.mjs                      # Asset Gate (36 cases) — run when adding any asset
node scripts/phase04/validate.mjs                       # data-src/phase04
```
- Performance target: Radeon 880M with ANGLE D3D11, 1440×900, Balanced profile, ≥ 60 FPS in third person.
  - Record FPS, 1% low, avg/P95/P99 frame time, draw calls, triangles, textures, geometries, load time.
  - Record failures honestly.
- Start your own headless Chrome with a separate profile: `--remote-debugging-port=9253 --user-data-dir=%TEMP%\saunter-codex-chrome`.
  - Stop only processes you started.

## Hard rules
- No force push, no `git reset --hard`, no history rewrite of pushed branches, no direct work on `main`.
- Do not change GIS, DEM, road or building source data, road IDs, building IDs, or the EPSG:3826 tile frame without an approved task.
- Character collision uses the GIS footprint polygons plus terrain (BVH). Any change needs before/after collision probes with 0 unexplained mismatches.
- Assets: no Google Maps / Street View imagery, no screenshots used to get around licences, no unlicensed or privacy-unchecked photos turned into GLB or textures.
  - New GLBs must be metres, +Y up, −Z forward, bottom-centre pivot and self-contained.
  - They must stay within the landmark budget (LOD0 ≤ 60k, LOD1 ≤ 10k triangles, ≤ 8 MB) and pass `validate.mjs` with an AssetProvenance record.
- The repository is **public**: never commit files listed in `.gitignore` §D (for example `traveler.vrm`, whose licence forbids redistribution), secrets, `.env*`, model weights or virtual environments.
- AI-estimated values must stay labelled `ai-estimated`.
- Do not download multi-GB models, change GPU drivers, buy services, or terminate processes you did not start.

## After every task
1. Run the relevant tests from `docs/ACCEPTANCE_CRITERIA.md`.
2. Add an entry to `docs/HANDOFF.md`: changed files, test results, open items, next step.
3. Update `docs/TASK_BOARD.md`.
4. Make focused Conventional Commits and push your `codex/*` branch.
5. Merge into `develop` only after the checks pass; `main` is updated only with the user's approval.
