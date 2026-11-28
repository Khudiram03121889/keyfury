import { describe, it, expect } from 'vitest';
import {
  createAntiCheatSessionState,
  evaluateKeystrokeAntiCheat,
  MATCH_RULES,
  isValidArenaId
} from '../src/index.js';

describe('Anti-Cheat & Security Guardrails', () => {
  it('enforces realistic MAX_INPUTS_PER_SECOND ceiling', () => {
    expect(MATCH_RULES.MAX_INPUTS_PER_SECOND).toBeLessThanOrEqual(30);
    expect(MATCH_RULES.WORD_LOOKAHEAD_BUFFER).toBeLessThanOrEqual(15);
  });

  it('rejects prototype pollution keys in isValidArenaId', () => {
    expect(isValidArenaId('cyber_rooftop')).toBe(true);
    expect(isValidArenaId('__proto__')).toBe(false);
    expect(isValidArenaId('constructor')).toBe(false);
    expect(isValidArenaId('toString')).toBe(false);
    expect(isValidArenaId('nonexistent_arena')).toBe(false);
  });

  it('allows normal fast human typing (~150 WPM) with natural variance and single packet jitter', () => {
    const state = createAntiCheatSessionState();
    const intervals = [85, 110, 72, 95, 65, 120, 88, 10, 115, 78, 92, 130, 68, 102, 84, 96, 75, 118, 90, 82];
    let t = 1000;

    for (const dt of intervals) {
      t += dt;
      const res = evaluateKeystrokeAntiCheat(state, t);
      expect(res.allowed).toBe(true);
      expect(res.shouldForfeit).toBe(false);
    }
    expect(state.flagged).toBe(false);
  });

  it('rejects sustained <15ms macro bursts', () => {
    const state = createAntiCheatSessionState();
    let t = 1000;
    expect(evaluateKeystrokeAntiCheat(state, t).allowed).toBe(true);
    expect(evaluateKeystrokeAntiCheat(state, (t += 5)).allowed).toBe(true);
    expect(evaluateKeystrokeAntiCheat(state, (t += 5)).allowed).toBe(true);

    const third = evaluateKeystrokeAntiCheat(state, (t += 5));
    expect(third.allowed).toBe(false);
    expect(third.flagged).toBe(true);
    expect(third.reason).toBe('inhuman_interval');
  });

  it('rejects jittered 250+ WPM bot script (45ms +/- 10ms) and escalates to forfeit', () => {
    const state = createAntiCheatSessionState();
    let t = 1000;
    let rejectedCount = 0;
    let forfeited = false;

    for (let i = 0; i < 30; i++) {
      // Deterministic pseudo-jitter in [35ms, 55ms] (~266 WPM)
      const jitter = ((i * 7) % 21) - 10;
      t += 45 + jitter;
      const res = evaluateKeystrokeAntiCheat(state, t);
      if (!res.allowed) {
        rejectedCount++;
      }
      if (res.shouldForfeit) {
        forfeited = true;
        break;
      }
    }

    expect(rejectedCount).toBeGreaterThan(0);
    expect(forfeited).toBe(true);
    expect(state.flagged).toBe(true);
  });

  it('rejects fixed-timer automated scripts with near-zero variance', () => {
    const state = createAntiCheatSessionState();
    let t = 1000;
    let rejected = false;

    for (let i = 0; i < 20; i++) {
      t += 80; // 150 WPM, stdDev = 0.0ms
      const res = evaluateKeystrokeAntiCheat(state, t);
      if (!res.allowed) {
        rejected = true;
        expect(res.reason).toBe('automated_timing_variance');
        break;
      }
    }

    expect(rejected).toBe(true);
  });
});
