export interface AntiCheatSessionState {
  lastKeyTimeMs: number;
  timestamps: number[];
  rapidIntervalStreak: number;
  violations: number;
  flagged: boolean;
}

export interface AntiCheatCheckResult {
  allowed: boolean;
  flagged: boolean;
  shouldForfeit: boolean;
  reason?: 'inhuman_interval' | 'burst_wpm_exceeded' | 'automated_timing_variance';
}

export const ANTI_CHEAT_CONFIG = {
  MIN_KEY_INTERVAL_MS: 15,
  RAPID_STREAK_LIMIT: 3,
  ROLLING_WINDOW_MS: 3000,
  MIN_KEYS_FOR_WPM_CHECK: 12,
  MIN_DURATION_FOR_WPM_SEC: 0.8,
  MAX_SUSTAINED_BURST_WPM: 240,
  MIN_KEYS_FOR_VARIANCE_CHECK: 15,
  STRICT_VARIANCE_STDDEV_MS: 2.0,
  HIGH_SPEED_MEAN_THRESHOLD_MS: 75,
  HIGH_SPEED_VARIANCE_STDDEV_MS: 7.0,
  FORFEIT_VIOLATION_THRESHOLD: 3
} as const;

export function createAntiCheatSessionState(): AntiCheatSessionState {
  return {
    lastKeyTimeMs: 0,
    timestamps: [],
    rapidIntervalStreak: 0,
    violations: 0,
    flagged: false
  };
}

/**
 * Evaluates a key_intent arrival against inhuman speed, burst WPM, and robotic variance heuristics.
 * Enforces hard rejection (allowed: false) and match forfeit upon repeated violations.
 */
export function evaluateKeystrokeAntiCheat(
  state: AntiCheatSessionState,
  nowMs: number
): AntiCheatCheckResult {
  let violationReason: AntiCheatCheckResult['reason'] | undefined;

  // 1. Consecutive inhuman interval check (< 15ms across >= 3 consecutive intervals to tolerate single-packet jitter)
  if (state.lastKeyTimeMs > 0) {
    const interval = nowMs - state.lastKeyTimeMs;
    if (interval < ANTI_CHEAT_CONFIG.MIN_KEY_INTERVAL_MS) {
      state.rapidIntervalStreak++;
      if (state.rapidIntervalStreak >= ANTI_CHEAT_CONFIG.RAPID_STREAK_LIMIT) {
        violationReason = 'inhuman_interval';
      }
    } else if (interval >= 20) {
      state.rapidIntervalStreak = Math.max(0, state.rapidIntervalStreak - 1);
    }
  }
  state.lastKeyTimeMs = nowMs;

  // 2. Rolling 3-second burst WPM check (> 240 WPM)
  state.timestamps.push(nowMs);
  const cutoff = nowMs - ANTI_CHEAT_CONFIG.ROLLING_WINDOW_MS;
  state.timestamps = state.timestamps.filter((t) => t >= cutoff);

  if (!violationReason && state.timestamps.length >= ANTI_CHEAT_CONFIG.MIN_KEYS_FOR_WPM_CHECK) {
    const durationSec = (nowMs - state.timestamps[0]) / 1000;
    if (durationSec >= ANTI_CHEAT_CONFIG.MIN_DURATION_FOR_WPM_SEC) {
      const burstWpm = (state.timestamps.length / 5) / (durationSec / 60);
      if (burstWpm > ANTI_CHEAT_CONFIG.MAX_SUSTAINED_BURST_WPM) {
        violationReason = 'burst_wpm_exceeded';
      }
    }
  }

  // 3. Keystroke timing variance check (catches fixed timers & tight uniform-jitter bots)
  if (!violationReason && state.timestamps.length >= ANTI_CHEAT_CONFIG.MIN_KEYS_FOR_VARIANCE_CHECK) {
    const intervals: number[] = [];
    for (let i = 1; i < state.timestamps.length; i++) {
      intervals.push(state.timestamps[i] - state.timestamps[i - 1]);
    }
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const variance = intervals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / intervals.length;
    const stdDev = Math.sqrt(variance);

    const isFixedScript = stdDev < ANTI_CHEAT_CONFIG.STRICT_VARIANCE_STDDEV_MS && mean < 200;
    const isHighSpeedUniformScript =
      state.timestamps.length >= 20 &&
      mean < ANTI_CHEAT_CONFIG.HIGH_SPEED_MEAN_THRESHOLD_MS &&
      stdDev < ANTI_CHEAT_CONFIG.HIGH_SPEED_VARIANCE_STDDEV_MS;

    if (isFixedScript || isHighSpeedUniformScript) {
      violationReason = 'automated_timing_variance';
    }
  }

  if (violationReason) {
    state.violations++;
    state.flagged = true;
    return {
      allowed: false,
      flagged: true,
      shouldForfeit: state.violations >= ANTI_CHEAT_CONFIG.FORFEIT_VIOLATION_THRESHOLD,
      reason: violationReason
    };
  }

  return {
    allowed: true,
    flagged: state.flagged,
    shouldForfeit: false
  };
}
