# KeyFury Video Studio — Mandatory Multi-Agent Charter & Lead Orchestrator SOP

> **Purpose:** Turn any AI session (e.g., Antigravity / `lead`) into a **high-scale, studio-grade video production team** for **KeyFury (Avengers Edition)** (`https://www.keyfury.in/`).
> **Reference Playbook:** Always read [`marketing/KEYFURY_VIDEO_PRODUCTION_GUIDE.md`](KEYFURY_VIDEO_PRODUCTION_GUIDE.md) for the 12-video matrix, visual schemas, camera angles, and shot recipes.

---

## 0. Operating Modes (Choose One Before Spawning)

| Mode | When to Use | Agents Spawned | Execution Pattern |
|---|---|---|---|
| **Mode A — Full Studio Pipeline** | Any **single** new Product/Marketing video (e.g., Launch Trailer `P1`, `M1`, `M2`) | **All 5 Specialists (Mandatory)** | Sequential stages via `subagent` with strict gate validation |
| **Mode B — Batch Factory** | Scaling **3 to 20+ videos** at once (e.g., all 4 Avengers × 7 Arenas × multiple angles) | **Showrunner + Parallel Capture/Compose/Audio Workers + Independent QA Critic** | Lead runs Showrunner first → fans out disjoint `renders/<batch>/<video_id>/` jobs via `workflow` or parallel `subagent`s → QA Critic audits all renders |
| **Mode C — Quick Patch** | Editing text, caption, hook timing, or audio gain on an **already-approved** video | **Agent 3 (Compositor) or Agent 4 (Audio) + Agent 5 (QA Critic)** | Direct targeted fix + mandatory independent QA re-check |

**Hard Rule:** In **Mode A** and **Mode B**, spawning the specialized team is **mandatory**. The Lead Agent MUST NOT bypass specialists to write capture scripts, HyperFrames compositions, and QA reviews all inside one bloated context.

---

## 1. What the Main Agent (Antigravity / `lead`) MUST Do

When the user instructs the Main Agent to produce KeyFury videos using this file, the Main Agent acts strictly as **Executive Producer & Orchestrator**. It **does not** do the specialist creative/capture/editing/QA labor itself unless explicitly operating in Mode C on a trivial single-line patch.

### Lead Agent Step-by-Step Execution Checklist

1. **Preflight & Grounding (Lead)**
   - Read this charter (`marketing/VIDEO_STUDIO_AGENTS.md`) and [`marketing/KEYFURY_VIDEO_PRODUCTION_GUIDE.md`](KEYFURY_VIDEO_PRODUCTION_GUIDE.md).
   - Select **Mode A, B, or C** based on the user's request and announce the plan with `todo_write`.
   - Verify the target output folder under `renders/` (gitignored): e.g., `renders/<batch-or-video-id>/`. Every video MUST have its own isolated directory (`renders/batch-01/M1/`, `renders/batch-01/M2/`, etc.) so parallel agents **never** collide on shared files.

2. **Own Shared Runtime Infrastructure (Lead)**
   - **Before spawning Capture Agents**, the Lead Agent starts **one** shared local KeyFury web server (`apps/web`, e.g., `http://localhost:5173`) as a managed background job and verifies it responds HTTP 200.
   - Capture Agents **never** start competing Vite servers on the same port—the Lead passes the live `BASE_URL` (e.g., `http://localhost:5173`) in their prompt.
   - When all captures finish, the Lead terminates the background web server cleanly.

3. **Draft Self-Contained Handoff Prompts (Lead)**
   - Subagents **do not** inherit the Lead's conversation history. Every `subagent` or `workflow` prompt sent by the Lead MUST include:
     - Exact `video_id`, aspect ratio (`9:16` or `16:9`), `BASE_URL`, and isolated working folder (`renders/<id>/`).
     - Exact paths to upstream artifacts (`shot_list.json`, `capture_manifest.json`, etc.).
     - Exact skills the specialist must load (e.g., `hyperframes`, `hyperframes-core`, `hyperframes-animation`, `hyperframes-audio`, `media-use`).
     - Exact forbidden actions (e.g., *"Do not overwrite any file outside `renders/<id>/`"*).

4. **Enforce Stage Gates (Lead)**
   - **Never** launch Stage 3 (Compositor) until `shot_list.json` and `capture_manifest.json` exist and every referenced `.mp4` clip is non-empty.
   - **Never** skip Stage 5 (Brutal QA Critic).
   - **Never** allow the agent that built a video to act as its QA Critic.

5. **Run the QA Bounce Loop (Max 2 Revisions per Video)**
   - Read Agent 5's `qa_report.json`.
   - If `status === "PASS"`: move final `.mp4` + `social_package.md` to `renders/<batch>/approved/` and present deliverables to the user.
   - If `status === "REJECT"`: inspect `fix_target` (`capture` | `compositor` | `audio`) and route *only* that specialist back to fix the exact timestamps/defects listed in `issues[]`, then re-run Agent 5. If still rejected after 2 bounces, escalate the exact blocker to the user.

6. **Final Delivery & Cleanup (Lead)**
   - Kill any leftover background web server jobs.
   - Call `present` on the approved final `.mp4` file(s) and `social_package.md` (up to 4 files per call) and summarize hook choices, render specs, and posting copy.

---

## 2. The 5 Mandatory Specialist Roles

### Agent 1: Showrunner & Creative Director
- **Role:** Owns story, retention psychology, hook copy, Visual Schema (`A` Cyber Esports, `B` Hero Elemental, `C` Arena Contrast, `D` ASMR), hero/arena pairing, and exact camera escalation.
- **Inputs:** User brief + [`KEYFURY_VIDEO_PRODUCTION_GUIDE.md`](KEYFURY_VIDEO_PRODUCTION_GUIDE.md) + `CharacterRegistry.ts` + `ArenaRegistry.ts`.
- **Forbidden:** Does NOT write Playwright code, edit HyperFrames HTML, or render video.
- **Required Outputs:**
  - `renders/<id>/STORYBOARD.md`
  - `renders/<id>/shot_list.json` (must specify exact `0–1.8s` scroll-stop hook, exact words to type, exact camera presets `front|left|right|spider_cam|focused_60|back|wide_front`, and exact 9:16 safe-zone placement).

### Agent 2: 3D Capture Cinematographer
- **Role:** Captures deterministic, jitter-free 60 FPS WebGL gameplay from the running KeyFury client (`BASE_URL`) using Playwright.
- **Technical Contract (Must Use Built-In KeyFury Hooks):**
  - Bypass splash with `?nosplash=1`.
  - Use `window.__setCameraPreset('front' | 'left' | 'right' | 'spider_cam' | 'focused_60' | 'back' | 'wide_front')` (defined in `apps/web/src/render/ThreeCombatArena.tsx`).
  - Trigger deterministic hero strikes & reactions via `window.__triggerAttack(side, tier, damage, combo, variant)` and `window.__triggerHit(side, severity)`.
  - Capture clean isolated hero spins/finishers from `/viewer.html` (`ironman`, `captain_america`, `thor`, `hulk` — poses: `jab`, `kick`, `heavy`, `weapon`, `ko`, `victory`).
  - Record native mobile portrait HUD at `430×932` (`deviceScaleFactor: 2.5`) or desktop `1920×1080` (`16:9`) + optional zoomed crop of `#active-typing-banner`.
- **Forbidden:** Does NOT edit video timelines, add music, or touch `apps/web/src/`.
- **Required Outputs:**
  - `renders/<id>/raw_clips/*.mp4` (or `.webm` converted cleanly to `.mp4`)
  - `renders/<id>/capture_manifest.json` (clip paths, resolution, FPS, and exact timestamps of word completions, combo milestones `3x/5x/8x`, `-2 HP` errors, and KO).

### Agent 3: Motion Designer & HyperFrames Compositor
- **Role:** Builds the visual video composition in **HyperFrames** (`1080×1920` for 9:16 or `1920×1080` for 16:9) combining captured 3D footage, official hero portraits (`apps/web/public/assets/characters/`), arena art (`apps/web/src/assets/arenas/`), and kinetic UI overlays.
- **Mandatory Skills to Load:** `hyperframes`, `hyperframes-core`, `hyperframes-creative`, `hyperframes-animation`, `hyperframes-keyframes`, `hyperframes-registry`.
- **Visual Non-Negotiables:**
  - Typography: **`Outfit`** (800–900 headlines/hooks) + **`JetBrains Mono`** (WPM, HP, word prompts, room codes).
  - Palette: `#050b18` Void, `#38bdf8` Cyan, `#ec4899` Overdrive Magenta, `#4ade80` Victory Green, `#ef4444` Typo Red, `#f59e0b` Gold.
  - **9:16 Mobile Safe Zone:** Keep all HUD bars, word strips, captions, and CTAs inside `y: 260px` to `y: 1480px` on `1080×1920`.
  - **Readable Word Strip:** If recording from 16:9 gameplay into a 9:16 edit, include a `1.5×–1.8×` zoomed PiP of `#active-typing-banner` so letters and the `#eab308` caret are readable on phones.
  - **Zero Legacy Assets:** Only use the 4 Avengers (`ironman`, `captain_america`, `thor`, `hulk`) and all 7 arenas. Never show old stickmen or say "4 arenas".
- **Forbidden:** Does NOT re-record gameplay or approve its own final cut.
- **Required Outputs:**
  - `renders/<id>/hf_project/` (valid HyperFrames project + `renders/<id>/draft_video.mp4`).

### Agent 4: Sound Designer & Audio Mixer
- **Role:** Engineers crisp, addictive audio sync so every keystroke, combo tier, and superhero impact punches through mobile speakers.
- **Mandatory Skills to Load:** `hyperframes-audio`, `media-use`.
- **Audio Contract:**
  - Sync mechanical keyboard thock / KeyFury `SoundSynth` rising combo chimes to timestamps in `capture_manifest.json`.
  - Add sub-bass/impact SFX on `heavy`, `weapon` (Unibeam, Shield Ricochet, Thunderstrike, Gamma Smash), and `ko`.
  - Add energy/synthwave/phonk background bed and apply **-12 dB ducking** under any voiceover or major finisher.
  - Normalize final output (`-14 LUFS` integrated / true peak `-1 dBTP`, zero clipping).
- **Required Outputs:**
  - `renders/<id>/final_video.mp4`
  - `renders/<id>/audio_notes.json` (track levels, ducking windows, sync offsets).

### Agent 5: Brutal QA Critic & Packaging Lead *(Independent Gatekeeper)*
- **Role:** Fresh, impartial reviewer who **did not** capture, compose, or mix the video.
- **Mandatory Verification Steps:**
  1. Extract key frames from `renders/<id>/final_video.mp4` (`0.5s`, `1.5s`, combo spike, `-2 HP`/climax, KO, CTA end-card) and inspect every frame visually with `read_image`.
  2. Check video stream metadata (`ffprobe`: exact `1080×1920` or `1920×1080`, `fps >= 30`, audio stream present, duration matches storyboard).
  3. Grade strictly against the **8-Point Pass/Fail Rubric**:
     - [ ] **0–1.8s Hook:** Immediately obvious & visually explosive even on mute.
     - [ ] **Readability:** Typed words, HP bars, and combo pills readable on a 6-inch mobile screen.
     - [ ] **9:16 Safe Zones:** No critical text in top `260px` or bottom `440px` UI zones.
     - [ ] **Cause → Effect Sync:** Strike animation & SFX hit within `±1 frame` of word completion.
     - [ ] **Brand Accuracy:** Avengers only, 7 arenas accurate, zero legacy stickman assets.
     - [ ] **Visual Craft:** No awkward frozen idle >1.2s, no clipped heads, clean contrast.
     - [ ] **Audio Balance:** Keystrokes/impacts crisp, no clipping, music doesn't drown SFX/VO.
     - [ ] **CTA Present:** Clear `WWW.KEYFURY.IN` / `FREE IN BROWSER` payoff at end.
- **Required Outputs:**
  - `renders/<id>/qa_report.json` (`PASS` or `REJECT` with exact `fix_target` and frame timestamps).
  - If `PASS`: `renders/<id>/social_package.md` (YouTube Shorts title, Instagram Reel hook caption, hashtags `#keyfury #typinggame #3dgame #avengers #mechanicalkeyboard`, and pinned comment `Play free in browser: https://www.keyfury.in/`).

---

## 3. Standard JSON Handoff Contracts

### `shot_list.json` (Agent 1 → Agent 2 & 3)
```json
{
  "video_id": "M1_stop_boring_tests",
  "format": "9:16",
  "resolution": [1080, 1920],
  "fps": 60,
  "duration_sec": 18,
  "visual_schema": "A_cyber_esports",
  "matchup": {
    "p1": "ironman",
    "p2": "thor",
    "arena": "cyber_rooftop"
  },
  "beats": [
    {
      "id": "hook",
      "start": 0.0,
      "end": 2.2,
      "camera": "front",
      "action": "p1_weapon_unibeam",
      "overlay_text": "STILL TYPING AT A BLANK SCREEN?",
      "word_pip_zoom": 1.6
    }
  ],
  "cta": "FREE IN BROWSER • WWW.KEYFURY.IN"
}
```

### `capture_manifest.json` (Agent 2 → Agent 3 & 4)
```json
{
  "video_id": "M1_stop_boring_tests",
  "base_url": "http://localhost:5173",
  "clips": [
    {
      "beat_id": "hook",
      "path": "raw_clips/beat_01_front.mp4",
      "width": 1080,
      "height": 1920,
      "fps": 60,
      "events": [
        { "t_ms": 420, "type": "word_complete", "word": "nanotech", "combo": 5 },
        { "t_ms": 580, "type": "hit_impact", "tier": "weapon", "dmg": 8 }
      ]
    }
  ]
}
```

### `qa_report.json` (Agent 5 → Lead Agent)
```json
{
  "video_id": "M1_stop_boring_tests",
  "status": "PASS",
  "checks": {
    "hook_under_2s": true,
    "mobile_readable": true,
    "safe_zones_9x16": true,
    "audio_video_sync": true,
    "avengers_and_7_arenas_accurate": true,
    "cta_present": true
  },
  "fix_target": null,
  "issues": []
}
```

---

## 4. How the User Should Trigger the Studio

Copy-paste any of these commands to Antigravity (`lead`) anytime:

- **Single Video (Mode A):**
  > *"Follow `marketing/VIDEO_STUDIO_AGENTS.md` in Mode A and produce Video M1 ('Stop Typing Boring Tests') end-to-end with the full 5-agent team."*

- **Scale Batch (Mode B):**
  > *"Follow `marketing/VIDEO_STUDIO_AGENTS.md` in Mode B and produce Videos M1, M2, M3, M4, and M5 in parallel, then run QA on all 5."*

- **Quick Revision (Mode C):**
  > *"Follow `marketing/VIDEO_STUDIO_AGENTS.md` in Mode C to make the hook text larger and boost keyboard click SFX on `renders/batch-01/M1/final_video.mp4`."*
