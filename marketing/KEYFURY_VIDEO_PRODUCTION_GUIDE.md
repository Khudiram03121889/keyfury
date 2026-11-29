# KeyFury (Avengers Edition) — Complete Video Production & Marketing Guide

> **Live Launch Target:** `https://keyfury.in/` | YouTube: `@keyfurytype` | Instagram: `@keyfury.in`
> **Minimum Launch Batch:** **12 Core Videos** (**4 Product Videos** + **8 Marketing Videos**), designed to multiply cleanly into **30+ Shorts/Reels** using KeyFury's 7 built-in camera angles and 7 arenas.

---

## 1. How Many Videos & Why (The 12-Video Minimum Matrix)

Launching with only 1–2 videos fails because algorithms test different audience pockets (speed typers, Marvel/Avengers fans, mobile gamers, mechanical keyboard ASMR, web devs). You need a **minimum of 12 distinct videos**:

### A. Product Videos — **4 Videos** (Explain, Convert, Retain)
*Purpose: Anyone clicking your bio/website/Product Hunt/Discord immediately understands what KeyFury is, how combat works, and why it's deeper than a typing test.*

| # | Video Name | Format & Ratio | Length | Primary Placement |
|---|---|---|---|---|
| **P1** | **Official Avengers Launch Trailer** | 16:9 (`1920×1080`) + 9:16 cutdown | 45s | YouTube Main, Landing/Pin, Product Hunt, IG Pin |
| **P2** | **How 1v1 Typing Combat Works (Mechanics Deep-Dive)** | 16:9 (`1920×1080`) + 9:16 cutdown | 60s | YouTube, Discord `#how-to-play`, Reddit |
| **P3** | **Cross-Play Showcase: Desktop Keyboard + Mobile Touch + APK** | 9:16 (`1080×1920`) | 30s | IG Reels, YouTube Shorts, Android APK push |
| **P4** | **Ranked Ladder, AI Bots, Friends & Match Card Tour** | 16:9 (`1920×1080`) | 45s | YouTube, Community Onboarding |

### B. Marketing & Viral Growth Videos — **8 Videos** (Hook, Reach, Share)
*Purpose: Stop the scroll in `< 1.5s`, spark arguments/challenges in comments, and drive free traffic to `keyfury.in`.*

| # | Video Name | Format & Ratio | Length | Target Audience |
|---|---|---|---|---|
| **M1** | **"Stop Typing Boring Tests" (Monkeytype vs KeyFury)** | 9:16 (`1080×1920`) | 18s | Typers, Students, Devs |
| **M2** | **Iron Man vs Captain America — Civil War in 3D** | 9:16 (`1080×1920`) | 22s | Superhero / Action Gamers |
| **M3** | **Thor vs Hulk — Ragnarok on Volcanic Caldera** | 9:16 (`1080×1920`) | 22s | Superhero / Action Gamers |
| **M4** | **1 Finisher Across All 7 Arenas (Beat-Sync Showcase)** | 9:16 (`1080×1920`) | 20s | Broad Visual Eye-Candy |
| **M5** | **Same Combo From All 7 Camera Angles (`F/L/R/S/T/B/W`)** | 9:16 (`1080×1920`) | 18s | Gamers, Creators, WebGL Fans |
| **M6** | **Can You Beat the 90 WPM Pro Bot? (Adaptive Boss)** | 9:16 (`1080×1920`) | 24s | Competitive Challenge Bait |
| **M7** | **120 WPM Overdrive ASMR (No Talking, Pure Keystrokes + Synth)** | 9:16 (`1080×1920`) | 20s | Mechanical Keyboard / ASMR |
| **M8** | **"-2 HP Typo Choke" — The 12 HP Clutch Comeback** | 9:16 (`1080×1920`) | 22s | Storytelling / Tension Retention |

*(Bonus Series Once Live: Individual 15s hero breakdowns in `viewer.html` for all 4 heroes = +4 videos; Theme/Devlog Three.js breakdown = +2 videos → 18 total).*

---

## 2. Universal Visual & Screen Display Rules (Must Follow On EVERY Video)

Mobile viewers scroll on 6-inch screens. If the typing strip is tiny or the camera never moves, they swipe away. Follow these **7 Non-Negotiable Display Rules**:

1. **The "Readable Word Strip" Rule (9:16 Vertical Framing):**
   - On a 9:16 vertical video (`1080×1920`), a full `1920×1080` capture shrinks the 2-line typing strip (`#active-typing-banner`) until letters are unreadable.
   - **How to show it:** Either capture natively in Portrait layout (`430×932` / `1080×1920` viewport, where `MatchPage.tsx` automatically docks the word strip cleanly at the bottom!) **OR** crop/composite a **1.5×–1.8× zoomed HUD callout** of the word strip in the lower-middle safe zone so every green typed letter and yellow caret (`#eab308`) is crystal clear.
2. **The 9:16 Safe Zone:**
   - Keep **all** text, HP bars, combo pills, and word strips inside the middle vertical band (`y: 260px` to `y: 1480px` on a `1080×1920` canvas). Top `260px` and bottom `440px` are covered by Shorts/Reels icons and captions!
3. **Never Show Idle Frames Longer Than 1.2 Seconds:**
   - Always start on movement: thunder flash, character entrance landing, or a `weapon` strike landing.
4. **Cause-and-Effect Visual Sync:**
   - Every time you show the word strip completing a long word (`11+` chars) or hitting `3x` / `5x` / `8x` combo, put a **visual pop** on screen:
     - `3x` → Gold badge `💥 POWER STRIKE (+1)`
     - `5x` → Crimson badge `🗡️ WEAPON FINISHER (+2)`
     - `8x+` → Magenta/Violet glow `⚡ OVERDRIVE (+3)`
     - Typo → Red border shake + floating `-2 HP` callout
5. **Typography & Brand Schema:**
   - **Headlines / Hooks / KO Stamps:** `Outfit` 800–900 uppercase, tight tracking (`-0.5px`), subtle dark drop-shadow.
   - **WPM / HP / Words / Room Codes:** `JetBrains Mono` 700–800 tabular numbers.
   - **Core Colors:** Void `#050b18`, Cyan `#38bdf8`, Overdrive Magenta `#ec4899`, Victory Green `#4ade80`, Typo Red `#ef4444`, Gold `#f59e0b`.
6. **Camera Escalation Rule:**
   - Do not record an entire fight from one static angle. Match camera angles to combat intensity:
     - Opening / Intro → `wide_front` (`W`) or `spider_cam` (`S`)
     - Fast Jabs / Kicks → `front` (`F`) or `left` (`L`) / `right` (`R`) 45° flank
     - Heavy / Weapon Finishers & KO → `front` (`F`) tight zoom or `back` (`B`) reverse impact + subtle screen shake.
7. **Audio Rule:**
   - Layer **3 audio tracks**: (1) KeyFury's procedural Web Audio synth (`SoundSynth`: combo-pitched key clicks, Vibranium clang, thunderstrike), (2) punchy bass impact on Heavy/Weapon/KO hits, (3) energetic synthwave/phonk bed ducked `-12 dB` under any voiceover.

---

## 3. Detailed Shot-by-Shot Guide — Product Videos (P1–P4)

### Video P1: Official Avengers Launch Trailer (45s | 16:9 Master + 9:16 Cut)
**Goal:** Maximum cinematic hype + instant clarity on what KeyFury is.

- **0:00 – 0:04 | Cold Open (Thunder Splash + Hook):**
  - **Screen:** `KeyFury3DThunderScene` fractal lightning strike -> `KEYFURY` emblem flash.
  - **Overlay Text (center):** `YOUR KEYBOARD IS YOUR WEAPON.`
  - **Audio:** Sub-bass thunder crack + fast riser.
- **0:04 – 0:10 | The Premise (Action Proof):**
  - **Screen:** `Cyber Rooftop` (`W` wide_front → cut to `F` front). Iron Man vs Captain America. Zoomed typing strip shows `nanotech` completing → Iron Man immediately fires chest Unibeam.
  - **Overlay Text:** `TYPE WORDS. STRIKE HITS. KO RIVALS.`
- **0:10 – 0:22 | The 4 Avengers Finisher Montage (3s per hero):**
  - **0:10–0:13 (Iron Man):** `viewer.html` slow orbit → match cut into `Cyber Dockyard 42` (`L` 45° angle) firing shoulder micro-missiles + Unibeam. Label: `IRON MAN • MARK 85`.
  - **0:13–0:16 (Captain America):** `Highland Sanctuary` (`R` 45° angle) Vibranium Shield Ricochet + blue shockwave ring. Label: `CAPTAIN AMERICA • VIBRANIUM SHIELD`.
  - **0:16–0:19 (Thor):** `The Forgotten Kingdom` (`S` Spider Cam) Mjolnir Vortex Spin + Skyward Thunderstrike bolt. Label: `THOR • GOD OF THUNDER`.
  - **0:19–0:22 (Hulk):** `KGF Industrial Quarry` (`F` low front) 2.45m Gamma Worldbreaker Smash + Thunderclap. Label: `HULK • GAMMA GOLIATH`.
- **0:22 – 0:30 | 7 Arenas Rapid Tour:**
  - **Screen:** 1.0s per arena on the beat (`Highland Sanctuary` → `Cyber Rooftop` → `Volcanic Caldera` → `Celestial Void` → `KGF Quarry` → `Forgotten Kingdom` → `Cyber Dockyard 42`).
  - **Overlay Text:** `7 DYNAMIC 3D ARENAS • 7 CAMERA ANGLES`.
- **0:30 – 0:38 | Cross-Play + Ranked Proof:**
  - **Screen:** Split visual: Desktop keyboard duel on left + Mobile Portrait touch duel (`MobileGameDashboard` / portrait `MatchPage`) on right, plus `RankBadge` tiers flashing `Bronze → Grandmaster`.
  - **Overlay Text:** `DESKTOP • MOBILE TOUCH • ANDROID APK`.
- **0:38 – 0:45 | KO + End Card CTA:**
  - **Screen:** Slow-mo KO in `Celestial Void` → `VICTORY BY KNOCKOUT` → `1080×1080 Match Card` slides in beside `KEYFURY.IN`.
  - **Overlay Text:** `PLAY FREE IN BROWSER • NO DOWNLOAD • KEYFURY.IN`.

---

### Video P2: How 1v1 Typing Combat Works (60s | 16:9 YouTube / Onboarding)
**Goal:** Teach every core mechanic visually in 60 seconds so new players immediately play smarter and get hooked.

- **0:00 – 0:06 | Hook:**
  - **Screen:** Two fighters at `200 / 200 HP` with `60s` clock ticking.
  - **Voiceover / Text:** *"In KeyFury, WPM alone won't save you. Here's how 1v1 typing combat actually works."*
- **0:06 – 0:20 | Word Tiers = Attack Tiers (Side-by-Side Callout):**
  - **Screen:** Highlight `#active-typing-banner` with animated arrows to the 3D character:
    - Type 3-letter word (`hit` / `run`) → **Jab (`2 DMG`)**
    - Type 6-letter word (`strike`) → **Kick (`3 DMG`)**
    - Type 9-letter word (`lightning`) → **Heavy Slam (`4 DMG`)**
    - Type 11+ letter word (`thunderbolt`) → **Weapon Finisher (`6 DMG`)**
- **0:20 – 0:34 | Combo Overdrive Escalation:**
  - **Screen:** Keep camera on `front` (`F`), speed up typing streak:
    - Combo `3x` → Show orange pill `💥 POWER STRIKE (+1 DMG)`
    - Combo `5x` → Show red pill `🗡️ WEAPON FINISHER (+2 DMG)`
    - Combo `8x` → Show glowing magenta pill `⚡ OVERDRIVE (+3 DMG)` while enemy HP drops rapidly.
- **0:34 – 0:46 | The `-2 HP` Typo Penalty & `0ms` Recovery:**
  - **Screen:** Intentional typo! Word box flashes crimson (`#ef4444`), player's own HP bar ticks `-2 HP`, instant backspace fixes it with zero freeze (`0ms` lockout).
  - **Text:** `NO MASHING: EVERY TYPO = -2 HP`.
- **0:46 – 0:55 | Win Conditions:**
  - **Screen:** Show two fast endings side-by-side: (A) `0 HP` Knockout before `60s` ends, (B) Higher HP decision when clock hits `0s`.
- **0:55 – 0:60 | CTA:**
  - **Screen:** `Try your first match in 5 seconds at KEYFURY.IN`.

---

### Video P3: Cross-Play Showcase — PC + Mobile Touch + Android APK (30s | 9:16 Vertical)
**Goal:** Crush the #1 misconception ("Is this desktop-only?") and capture mobile gamers.

- **0:00 – 0:03 | Hook:**
  - **Screen:** Person holding a smartphone in portrait mode typing with thumbs while Iron Man blasts Hulk on screen.
  - **Text:** `NO PC? NO PROBLEM. 3D TYPING FIGHTS ON YOUR PHONE.`
- **0:03 – 0:12 | Portrait HUD Anatomy:**
  - **Screen:** Screen-record actual mobile portrait `MatchPage.tsx`. Point animated callout lines to:
    1. Compact top HP bar (`200 HP` + `60s` clock)
    2. Center 3D WebGL arena (completely unobstructed!)
    3. Bottom-docked 2-line typing strip (`wordsPerLine = 2`) sitting cleanly right above the virtual touch keyboard.
- **0:12 – 0:22 | Live Cross-Play Flex:**
  - **Screen:** Split screen top/bottom: Top half = Mobile touch user landing a `5x` Captain America Shield Throw; Bottom half = Desktop mechanical keyboard player taking the hit.
  - **Text:** `REAL-TIME CROSS-PLAY: TOUCH VS MECHANICAL KEYBOARD`.
- **0:22 – 0:30 | Zero Download + APK CTA:**
  - **Screen:** Mobile browser URL bar `keyfury.in` → instant guest match launch + Android APK badge.
  - **Text:** `PLAY IN MOBILE BROWSER OR ANDROID APK • KEYFURY.IN`.

---

### Video P4: Ranked Ladder, Bots, Friends & Match Card Tour (45s | 16:9)
**Goal:** Show depth beyond a single match (progression, social rivalry, zero wait).

- **0:00 – 0:08 | Hook & Lobby Overview:** Show `LobbyPage.tsx` with live online warriors count, 4 character portraits, and 7 arena cards.
- **0:08 – 0:18 | 5-Second Bot Fallback & 4 AI Tiers:** Show Queue Timer hitting 5s / Bot selector (`Novice 35 WPM`, `Fighter 60 WPM`, `Pro 90 WPM`, `Adaptive 25–130 WPM`). Text: `ZERO DEAD QUEUES — INSTANT FIGHTS 24/7`.
- **0:18 – 0:30 | 7 Rank Tiers & 28 Achievements:** Show `RankTiersModal` (`Bronze` → `Grandmaster 3200+`) and `ProfileModal` Achievements tab unlocking `Century Club (100 WPM)` & `Perfectionist (100% Acc)`.
- **0:30 – 0:38 | Friends & Warrior ID Challenges:** Show copying 10-char `Warrior ID` and sending an `IncomingChallengeModal` invite.
- **0:38 – 0:45 | 1080×1080 Shareable Match Card:** Click Download Match Card on `PostMatchScreen` → card pops full-screen with WPM, Combo, MMR delta (`+24`). CTA: `CLIMB THE LADDER AT KEYFURY.IN`.

---

## 4. Detailed Shot-by-Shot Guide — Marketing Videos (M1–M8)

### Video M1: "Stop Typing Boring Tests" — Monkeytype vs KeyFury (18s | 9:16)
- **0:00 – 0:02 (Hook):** Top half: plain gray minimalist typing screen. Bottom half: Thor summoning skyward lightning onto Iron Man in `Cyber Rooftop`. Text: `STILL TYPING AT A BLANK SCREEN?`
- **0:02 – 0:07 (Contrast):** Zoom into boring cursor vs KeyFury's `8x OVERDRIVE` pill + sparks + `200 HP` bar melting.
- **0:07 – 0:14 (Action Proof):** Cut `F` → `L` → `S` camera angles as 4 rapid words trigger Jab → Kick → Heavy → Unibeam KO.
- **0:14 – 0:18 (CTA):** Match Card stamp + `FREE IN BROWSER • KEYFURY.IN`.

### Video M2: Iron Man vs Captain America — Civil War in 3D (22s | 9:16)
- **Visual Schema:** Schema B (Crimson/Gold `#ef4444`/`#f59e0b` vs Cobalt `#3b82f6`).
- **Arena:** `Cyber Dockyard 42` (`cyber_dockyard`).
- **0:00 – 0:03:** 5-act spotlight banner: `IRON MAN (MARK 85)` vs `CAPTAIN AMERICA (FIRST AVENGER)` + `3-2-1 FIGHT!`.
- **0:03 – 0:10:** Cap lands Shield Rim Jab + Spartan Front Kick (`L` 45° angle). Iron Man drops to `148 HP`.
- **0:10 – 0:17:** Iron Man hits `5x` streak (`S` Spider Cam → `F` Front Zoom): micro-missiles + continuous Unibeam chest laser.
- **0:17 – 0:22:** Slow-mo KO + `VICTORY` + Poll caption: `WHO WINS YOUR MAIN? COMMENT IRON MAN OR CAP`.

### Video M3: Thor vs Hulk — Ragnarok on Volcanic Caldera (22s | 9:16)
- **Visual Schema:** Schema B (Storm Cyan `#38bdf8` vs Gamma Green `#22c55e`) + Schema C (Infernal Magma `#f97316`).
- **Arena:** `Volcanic Caldera` (`volcanic_caldera`).
- **0:00 – 0:04:** Wide shot (`W`) showing lava pit + Hulk's towering `2.45m` scale vs Thor's glowing Mjolnir runes.
- **0:04 – 0:11:** Hulk lands Earthquake Stomp + Double-Fist Ground Slam (`F` angle, heavy screen shake!).
- **0:11 – 0:18:** Thor recovers with Mjolnir Vortex Spin → Skyward Thunderstrike (`T` Top 60° → `F` zoom).
- **0:18 – 0:22:** KO explosion + `PICK YOUR HERO AT KEYFURY.IN`.

### Video M4: 1 Finisher Across All 7 Arenas (20s | 9:16)
- **Audio:** Hard 130 BPM beat drop at `0:02.5`.
- **0:00 – 0:02.5 (Wind-Up):** `viewer.html` or `front` angle: Thor winds up Mjolnir (`Highland Sanctuary`). Text: `WATCH MJOLNIR ACROSS ALL 7 ARENAS`.
- **0:02.5 – 0:16.5 (7 Match Cuts, ~2.0s each on beat):** Exact same heavy/weapon impact frame synced across:
  1. `Highland Sanctuary` (Daylight Green)
  2. `Cyber Rooftop` (Neon Cyan/Pink)
  3. `Volcanic Caldera` (Infernal Lava)
  4. `Celestial Void` (Cosmic Purple)
  5. `KGF Industrial Quarry` (Dust Amber)
  6. `The Forgotten Kingdom` (Ancient Emerald/Gold)
  7. `Cyber Dockyard 42` (Electric Harbor Blue)
- **0:16.5 – 0:20:** `WHICH ARENA IS #1? COMMENT 1–7 • KEYFURY.IN`.

### Video M5: Same Fight From All 7 Camera Angles (18s | 9:16)
- **Goal:** Flex the Three.js 3D engine (proves it's real 3D, not fake 2D sprites).
- **0:00 – 0:02:** Hook text: `THIS BROWSER TYPING GAME HAS 7 LIVE 3D CAMERAS`.
- **0:02 – 0:15:** Continuous combo loop cutting every 1.8s with corner hotkey badge (`[F]`, `[L]`, `[R]`, `[S]`, `[T]`, `[B]`, `[W]`):
  - `[F] Front 25°` → `[L] Left 45°` → `[R] Right 45°` → `[S] Spider Cam 50°` → `[T] Top 60°` → `[B] Back 40°` → `[W] Wide Overview`.
- **0:15 – 0:18:** `PRESS C IN-GAME TO CYCLE ANGLES • KEYFURY.IN`.

### Video M6: Can You Beat the 90 WPM Pro Bot? (24s | 9:16)
- **Goal:** Challenge ego bait (high comment + click-through rate).
- **0:00 – 0:03:** Hook: `ONLY 95+ WPM TYPERS SURVIVE THIS AI BOT` (Show `Bot Difficulty: Pro (90 WPM)` dropdown).
- **0:03 – 0:12:** Player falls behind (`Player 88 HP` vs `Pro Bot 140 HP`). Live WPM badge ticking `82 WPM`.
- **0:12 – 0:19:** Player locks in: `98 WPM` → `8x OVERDRIVE` triggered → Unibeam shreds Bot down to `14 HP`.
- **0:19 – 0:24:** Clock hits `02s` → KO! Text: `DROP YOUR WPM IN COMMENTS — CAN YOU BEAT PRO BOT? KEYFURY.IN`.

### Video M7: 120 WPM Overdrive ASMR (20s | 9:16)
- **Goal:** Pure sensory satisfaction for keyboard enthusiasts (zero voiceover).
- **Screen:** Top 40% = overhead/angled shot of mechanical keyboard typing (or clean keyboard overlay); Middle 35% = `front` (`F`) 3D fight on `Celestial Void`; Bottom 25% = 1.6× zoomed word strip with glowing cyan/green letters.
- **Audio:** Crisp thocky mechanical switches + KeyFury `SoundSynth` rising combo pitch chimes (every word raises pitch slightly until Overdrive chime!).
- **Text (minimal):** `120 WPM • 100% ACCURACY • OVERDRIVE ASMR` → `KEYFURY.IN`.

### Video M8: "-2 HP Typo Choke" — The 12 HP Clutch Comeback (22s | 9:16)
- **Goal:** High retention storytelling arc.
- **0:00 – 0:03:** Start at climax! `YOU: 12 HP | HULK: 96 HP | 14 SECONDS LEFT`. Text: `ONE TYPO AND I DIE.`
- **0:03 – 0:08:** Player accidentally hits wrong key → screen flashes red `-2 HP` → drops to `10 HP`! Heartbeat SFX.
- **0:08 – 0:17:** Instant `0ms` recovery → 9 error-free words in a row → `POWER STRIKE` → `WEAPON FINISHER` → `OVERDRIVE (+3)`!
- **0:17 – 0:22:** Timer `01s` → `VICTORY` + `Comeback Kid` achievement popup (`finalHealth <= 50`). CTA: `TRY TO CLUTCH AT KEYFURY.IN`.

---

## 5. How Agents Should Produce These Videos (Exact Technical Playbook)

Give your coding/video agents this exact workflow—zero manual screen-recording headaches:

### Step 1 — Deterministic 3D Footage Capture (Playwright + KeyFury Hooks)
KeyFury exposes global runtime hooks in `apps/web/src/render/ThreeCombatArena.tsx` and `apps/web/src/viewer.ts`:
- Bypass intro splash via `?nosplash=1`
- Switch camera angles cleanly: `window.__setCameraPreset('front' | 'left' | 'right' | 'spider_cam' | 'focused_60' | 'back' | 'wide_front')`
- Trigger exact moves on cue: `window.__triggerAttack(side, tier, damage, combo, variant)` and `window.__triggerHit(side, severity)`
- Isolate clean hero animations against dark studio background: open `viewer.html` (`window.camera`, `window.controls`, `pose-jab`, `pose-kick`, `pose-heavy`, `pose-weapon`, `pose-ko`, `pose-victory`).
- **Capture Resolution Rules:**
  - Record 16:9 masters at `1920×1080` (`deviceScaleFactor: 1` or `2`).
  - Record native portrait mobile gameplay at `430×932` (`deviceScaleFactor: 2.5` → crisp `1075×2330` or scaled cleanly to `1080×1920`) so `MatchPage.tsx` automatically renders the portrait HUD!

### Step 2 — Compositing & Motion Graphics (HyperFrames)
Build **3 reusable HyperFrames templates** (`hyperframes` + `media-use` skills):
1. `kf-trailer-16x9` (for P1, P2, P4)
2. `kf-vertical-duel-9x16` (for M1–M8, P3 — enforces safe zones, `Outfit`/`JetBrains Mono` typography, animated combo callouts, and 1.5× word-strip PiP)
3. `kf-hero-card-cut` (uses `apps/web/public/assets/characters/*` + `apps/web/src/assets/arenas/*` + `viewer.html` clips)

### Step 3 — $0 Free Scheduling & Distribution Workflow
1. Render batch into `marketing/renders/week-XX/` with matching `caption.txt` (hook title, 3–5 relevant tags like `#keyfury #typinggame #3dgame #mechanicalkeyboard #avengers`, pinned comment with `https://keyfury.in/`).
2. **YouTube (`@keyfurytype`):** Upload via YouTube Studio → set **Schedule** (free native queue, 1 Short every 1–2 days + 1 horizontal video/week).
3. **Instagram (`@keyfury.in`):** Upload via Meta Business Suite → **Schedule Reels & Stories** for free across the month.
4. **Community Loops (Manual 10 min/day, $0):**
   - Post Challenge Room URL (`keyfury.in/?room=...`) or Match Card (`1080×1080`) on Discord / Reddit (`r/MechanicalKeyboards`, `r/typing`, `r/threejs`, `r/webgames`, `r/IndieGaming`) paired with a direct skill challenge, never raw spam.

---

## 6. Weekly Posting Rhythm (First 30 Days)

| Day | YouTube (`@keyfurytype`) | Instagram (`@keyfury.in`) | Community / Web |
|---|---|---|---|
| **Mon** | Short: M1 (Monkeytype vs KeyFury) | Reel: M1 | r/typing or r/webgames challenge |
| **Tue** | Short: M2 (Iron Man vs Cap) | Reel: M2 + Story poll | Discord Match Card share |
| **Wed** | Long 16:9: P1 Launch Trailer | Reel: M4 (7 Arenas Beat-Sync) | Product Hunt / itch.io launch |
| **Thu** | Short: M6 (Pro 90 WPM Bot) | Reel: M6 | Challenge link drop |
| **Fri** | Short: M7 (120 WPM ASMR) | Reel: M7 | r/MechanicalKeyboards post |
| **Sat** | Short: M3 (Thor vs Hulk) | Reel: M3 + P3 Mobile Portrait | Story: Weekly Leaderboard |
| **Sun** | Long 16:9: P2 How Combat Works | Reel: M8 (-2 HP Choke Clutch) | Prep next week's batch |
