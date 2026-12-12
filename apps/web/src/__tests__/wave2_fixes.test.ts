import { describe, it, expect, beforeEach } from 'vitest';
import { getAllArenas, DEFAULT_ARENA_ID } from '@keyfury/game-core';

// Polyfill localStorage & window for node vitest runner
const mockStore = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => {
    mockStore.set(key, String(value));
  },
  removeItem: (key: string) => {
    mockStore.delete(key);
  },
  clear: () => {
    mockStore.clear();
  }
};

if (typeof global.localStorage === 'undefined') {
  (global as any).localStorage = localStorageMock;
}

if (typeof global.window === 'undefined') {
  (global as any).window = {
    location: { hostname: 'localhost', origin: 'http://localhost:5173' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true
  };
  (global as any).CustomEvent = class CustomEvent {
    type: string;
    detail: any;
    constructor(type: string, options?: any) {
      this.type = type;
      this.detail = options?.detail;
    }
  };
}

import { CfRoomAdapter } from '../lib/cfClient';
import {
  SELECTED_ARENA_KEY,
  getSavedSelectedArena,
  saveSelectedArena,
  saveMatchStats,
  getUserProfile,
  updateUserProfile,
  ensureGuestSession,
  sanitizeDisplayName,
  getUserAchievements,
  getMatchHistory
} from '../lib/supabase';
import { fetchLiveMapStats } from '../lib/colyseus';

describe('Wave 2 Frontend Fixes Verification', () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  it('CfRoomAdapter exposes rm.id getter returning roomId', () => {
    // Mock global WebSocket for constructor
    const origWs = (globalThis as any).WebSocket;
    (globalThis as any).WebSocket = class MockWebSocket {
      readyState = 1;
      addEventListener() {}
      send() {}
      close() {}
    };

    try {
      const adapter = new CfRoomAdapter('wss://example.com/ws/ABC123', {
        profileId: 'p1',
        displayName: 'Test'
      });
      adapter.roomId = 'ABC123';
      expect(adapter.id).toBe('ABC123');
    } finally {
      (globalThis as any).WebSocket = origWs;
    }
  });

  it('getSavedSelectedArena persists all 7 arenas including quarry_3d, forgotten_kingdom, cyber_dockyard', () => {
    for (const arena of ['quarry_3d', 'forgotten_kingdom', 'cyber_dockyard'] as const) {
      saveSelectedArena(arena);
      expect(getSavedSelectedArena()).toBe(arena);
    }

    localStorage.setItem(SELECTED_ARENA_KEY, 'nonexistent_arena');
    expect(getSavedSelectedArena()).toBe(DEFAULT_ARENA_ID);
  });

  it('saveMatchStats preserves 0 MMR delta, handles DRAWs, and deduplicates by matchId', async () => {
    const userId = 'wave2_test_user';
    localStorage.setItem('keyfury_guest_id', userId);
    localStorage.setItem('keyfury_guest_name', 'Wave2Tester');

    // 1. Explicit 0 MMR delta on a DRAW should stay 0 (not +24 or -16)
    await saveMatchStats(userId, {
      matchId: 'match-draw-1',
      result: 'DRAW',
      wpm: 70,
      accuracy: 95,
      maxCombo: 10,
      finalHealth: 100,
      wordsCompleted: 30,
      opponentName: 'Rival',
      mode: 'Ranked 1v1',
      mmrDelta: 0
    });

    let profile = await getUserProfile(userId);
    expect(profile?.mmr).toBe(1000);
    expect(profile?.matchesPlayed).toBe(1);
    expect(profile?.wins).toBe(0);
    expect(profile?.losses).toBe(0);

    // 2. Duplicate call with same matchId should be ignored (no double count)
    await saveMatchStats(userId, {
      matchId: 'match-draw-1',
      result: 'DRAW',
      wpm: 70,
      accuracy: 95,
      maxCombo: 10,
      finalHealth: 100,
      wordsCompleted: 30,
      opponentName: 'Rival',
      mode: 'Ranked 1v1',
      mmrDelta: 0
    });

    profile = await getUserProfile(userId);
    expect(profile?.matchesPlayed).toBe(1);

    const history = await getMatchHistory(userId);
    expect(history).toHaveLength(1);
    expect(history[0].mmr_delta).toBe(0);
    expect(history[0].result).toBe('DRAW');
  });

  it('saveMatchStats uses 200-HP thresholds and does not increment ranked-only wins on bot matches', async () => {
    const userId = 'wave2_ach_user';
    localStorage.setItem('keyfury_guest_id', userId);
    localStorage.setItem('keyfury_guest_name', 'AchTester');

    // Bot match win with 120 HP (below 180 HP threshold) should NOT unlock clean_fight or increment veteran_warrior
    await saveMatchStats(userId, {
      matchId: 'bot-match-1',
      result: 'WIN',
      wpm: 80,
      accuracy: 95,
      maxCombo: 10,
      finalHealth: 120,
      wordsCompleted: 30,
      opponentName: 'AI Bot',
      mode: 'Practice vs AI',
      isBotMatch: true,
      isRanked: false,
      mmrDelta: 0
    });

    let achs = await getUserAchievements(userId);
    expect(achs.find((a) => a.achievementId === 'clean_fight')?.unlocked).toBe(false);
    expect(achs.find((a) => a.achievementId === 'veteran_warrior')?.progress).toBe(0);
    expect(achs.find((a) => a.achievementId === 'bot_slayer')?.unlocked).toBe(true);

    // Ranked match win with 185 HP should unlock clean_fight and increment veteran_warrior
    await saveMatchStats(userId, {
      matchId: 'ranked-match-1',
      result: 'WIN',
      wpm: 85,
      accuracy: 96,
      maxCombo: 12,
      finalHealth: 185,
      wordsCompleted: 35,
      opponentName: 'HumanRival',
      mode: 'Ranked 1v1',
      isBotMatch: false,
      isRanked: true,
      mmrDelta: 24
    });

    achs = await getUserAchievements(userId);
    expect(achs.find((a) => a.achievementId === 'clean_fight')?.unlocked).toBe(true);
    expect(achs.find((a) => a.achievementId === 'veteran_warrior')?.progress).toBe(1);
  });

  it('fetchLiveMapStats includes all 7 arenas in fallback counts', async () => {
    const stats = await fetchLiveMapStats();
    const allIds = getAllArenas().map((a) => a.id);
    for (const id of allIds) {
      expect(stats.counts).toHaveProperty(id);
    }
  });

  it('guest fallback preserves displayName and stats on reload even after partial updateUserProfile', async () => {
    const guest = await ensureGuestSession();
    expect(guest.id).toBeTruthy();
    expect(guest.displayName).toBeTruthy();
    expect(guest.displayName).not.toBe('undefined');

    // Selecting a character calls updateUserProfile with partial fields before any match
    await updateUserProfile({
      id: guest.id,
      selectedCharacter: 'thor',
      characterId: 'thor'
    });

    const reloaded = await getUserProfile(guest.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.displayName).toBe(guest.displayName);
    expect(reloaded?.mmr).toBe(1000);
    expect(reloaded?.matchesPlayed).toBe(0);
    expect(reloaded?.isGuest).toBe(true);

    expect(sanitizeDisplayName('undefined', 'Warrior')).toBe('Warrior');
    expect(sanitizeDisplayName('   ', 'Warrior')).toBe('Warrior');
    expect(sanitizeDisplayName(undefined, 'Warrior')).toBe('Warrior');
  });

  it('saveMatchStats does not unlock steady_fingers or sharpshooter at 0 WPM / 0 wordsCompleted', async () => {
    const userId = 'zero_wpm_guest';
    localStorage.setItem('keyfury_guest_id', userId);
    localStorage.setItem('keyfury_guest_name', 'ZeroTester');

    await saveMatchStats(userId, {
      matchId: 'zero-wpm-match',
      result: 'LOSS',
      wpm: 0,
      accuracy: 100,
      maxCombo: 0,
      finalHealth: 0,
      wordsCompleted: 0,
      opponentName: 'AI Bot',
      mode: 'Practice vs AI',
      isBotMatch: true,
      isRanked: false,
      mmrDelta: 0
    });

    const achs = await getUserAchievements(userId);
    expect(achs.find((a) => a.achievementId === 'steady_fingers')?.unlocked).toBe(false);
    expect(achs.find((a) => a.achievementId === 'sharpshooter')?.unlocked).toBe(false);
  });
});
