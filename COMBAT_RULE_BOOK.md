# KeyFury Combat Rule Book v1.6.0

## Equal-fight rules

Every fighter starts with **200 HP** (`STARTING_HEALTH: 200`) and receives the same seeded word deck. Completing the same word at the same combo level always produces the same server-calculated result (`RULES_VERSION: '1.6.0'`), regardless of whether the fighter is human or an AI bot.

Standard matches run for **60 seconds** (`MATCH_DURATION_SECONDS: 60`), while private challenge rooms may configure a locked duration between 60 and 120 seconds.

### Attack Tiers (`getAttackKind(word, combo)`)

| Condition | Attack Kind | Base Damage | 3D / 2D Animation |
| --- | --- | ---: | --- |
| 1–4 characters (combo < 3) | `jab` | 2 HP | Jab |
| 5–7 characters (combo < 5) OR 1–4 characters (combo 3–4) | `kick` | 3 HP | Kick |
| 8–10 characters (combo < 3) | `heavy` | 4 HP | Heavy |
| 11+ characters OR combo >= 5 OR (combo >= 3 AND 8+ characters) | `weapon` | 6 HP | Weapon |

Punctuation and spaces count as characters because they must be typed. Word decks continuously intermix short, medium, and long prompts to deliver balanced, competitive 60-second duels. The server owns the word, expected character, combo, health, damage, winner, and timer; the browser only submits one character at a time.

## Combo Milestones & Mistakes

Consecutive error-free completed words build a combo streak that grants tiered milestone bonuses on top of base attack damage:

| Combo Streak | Finisher Tier | Combo Bonus |
| --- | --- | ---: |
| 1x – 2x | `none` | +0 HP |
| 3x – 4x | `power_strike` | +1 HP |
| 5x – 7x | `weapon_finisher` | +2 HP |
| 8x+ | `overdrive` | +3 HP |

- **Typing Error Penalty (`ERROR_HEALTH_PENALTY: 2`)**: An incorrect key immediately resets that fighter's combo to zero and deducts **2 HP** from the errant fighter's health.
- **Zero Input Lockout (`TYPO_STUN_DURATION_MS: 0`)**: There is 0 ms input stun on typos, allowing instantaneous re-typing and fluid rhythm.
- **Strict 1:1 Hit-to-Animation Alignment**: The client triggers the exact 3D/2D strike animation matching the server's `attackKind` (`jab`, `kick`, `heavy`, or `weapon`), while `finisherTier` scales audio layering and camera shake.
- **Match Resolution**: A knockout (0 HP) stops further input and ends the match immediately. When the timer expires, the fighter with more health wins; equal health is a draw.

## Practice Bot Difficulty Configs

The AI bot executes the exact same `processKeyIntent` combat rules as a human player (with self-inflicted typo HP penalty suppressed so bot HP is strictly reduced by player hits) and scales across four difficulty tiers:

| Difficulty | Target WPM | Base Key Interval | Accuracy Range |
| --- | --- | --- | --- |
| `novice` | 35 WPM | ~343 ms | 95.0% – 96.0% |
| `fighter` | 60 WPM | 200 ms | 97.0% – 98.5% |
| `pro` | 90 WPM | ~133 ms | 99.0% – 100.0% |
| `adaptive` | 25 – 130 WPM (matches player WPM, default 40) | 90 – 500 ms | 95.0% – 99.5% |
