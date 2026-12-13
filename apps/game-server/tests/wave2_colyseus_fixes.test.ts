import http from 'http';
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

const {
  mockGetUser,
  mockRpc,
  mockUpsert,
  mockMatchMakerQuery,
  mockExistingAchievements,
  mockProfileData
} = vi.hoisted(() => {
  process.env.SUPABASE_URL = 'https://mock.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';

  return {
    mockGetUser: vi.fn(),
    mockRpc: vi.fn(),
    mockUpsert: vi.fn(),
    mockMatchMakerQuery: vi.fn(),
    mockExistingAchievements: { data: [] as any[] },
    mockProfileData: { data: { display_name: 'MockUser', mmr: 1200, matches_played: 4 } as any }
  };
});

vi.mock('colyseus', async (importOriginal) => {
  const actual = await importOriginal<typeof import('colyseus')>();
  return {
    ...actual,
    matchMaker: {
      ...actual.matchMaker,
      query: mockMatchMakerQuery
    }
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: mockGetUser
    },
    rpc: mockRpc,
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockProfileData.data, error: null }),
              single: async () => ({ data: mockProfileData.data, error: null })
            })
          })
        };
      }
      if (table === 'user_achievements') {
        return {
          select: () => ({
            eq: async () => ({ data: mockExistingAchievements.data, error: null })
          }),
          upsert: mockUpsert
        };
      }
      return {};
    }
  })
}));

import {
  getAllArenas,
  calculateElo as coreCalculateElo,
  PLACEMENT_MATCH_COUNT as CORE_PLACEMENT,
  DEFAULT_STARTING_MMR,
  getRankTierAndDivision
} from '@keyfury/game-core';
import { CombatRoom, CombatRoomState, PlayerState, PLACEMENT_MATCH_COUNT, calculateElo } from '../src/rooms/CombatRoom.js';
import { persistMatchResult, syncUserAchievements, fetchAuthoritativeProfile } from '../src/services/supabase.js';
import { RankedMatchmaker } from '../src/matchmaking/RankedMatchmaker.js';
import { app } from '../src/index.js';

function createMockClient(sessionId: string, auth: any = { isGuest: true }) {
  return {
    sessionId,
    auth,
    send: () => {},
    leave: () => {}
  } as any;
}

describe('Wave 2 Colyseus Server Fixes', () => {
  let httpServer: http.Server | null = null;
  let baseUrl = '';

  beforeEach(() => {
    vi.clearAllMocks();
    mockExistingAchievements.data = [];
    mockProfileData.data = { display_name: 'MockUser', mmr: 1200, matches_played: 4 };
    mockRpc.mockResolvedValue({ error: null });
    mockUpsert.mockResolvedValue({ error: null });
  });

  afterAll(async () => {
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
      httpServer = null;
    }
  });

  async function ensureHttpServer() {
    if (!httpServer) {
      httpServer = http.createServer(app);
      await new Promise<void>((resolve) => {
        httpServer!.listen(0, '127.0.0.1', () => resolve());
      });
      const addr = httpServer.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
    return baseUrl;
  }

  it('uses shared PLACEMENT_MATCH_COUNT (10), DEFAULT_STARTING_MMR (0), 0-floor calculateElo, and 200 MMR tiers from @keyfury/game-core', async () => {
    expect(PLACEMENT_MATCH_COUNT).toBe(10);
    expect(PLACEMENT_MATCH_COUNT).toBe(CORE_PLACEMENT);
    expect(DEFAULT_STARTING_MMR).toBe(0);
    expect(calculateElo).toBe(coreCalculateElo);

    // Floor at 0 MMR: losing at 0 MMR stays at 0
    const eloAtFloor = calculateElo(0, 0, 1, true);
    expect(eloAtFloor.newRatingA).toBe(10);
    expect(eloAtFloor.deltaA).toBe(10);
    expect(eloAtFloor.newRatingB).toBe(0);
    expect(eloAtFloor.deltaB).toBe(0);

    // 200 MMR tiers
    expect(getRankTierAndDivision(0)).toEqual({ tier: 'Bronze', division: 'III' });
    expect(getRankTierAndDivision(199)).toEqual({ tier: 'Bronze', division: 'I' });
    expect(getRankTierAndDivision(200)).toEqual({ tier: 'Silver', division: 'III' });
    expect(getRankTierAndDivision(400)).toEqual({ tier: 'Gold', division: 'III' });
    expect(getRankTierAndDivision(600)).toEqual({ tier: 'Platinum', division: 'III' });
    expect(getRankTierAndDivision(800)).toEqual({ tier: 'Diamond', division: 'III' });
    expect(getRankTierAndDivision(1000)).toEqual({ tier: 'Master', division: 'III' });
    expect(getRankTierAndDivision(1200)).toEqual({ tier: 'Grandmaster', division: 'I' });

    // Server fallbacks default to 0 MMR
    const defaultPlayer = new PlayerState();
    expect(defaultPlayer.mmr).toBe(0);

    const mm = new RankedMatchmaker();
    const qEntry = mm.addPlayer({
      client: createMockClient('s-default'),
      sessionId: 's-default',
      profileId: 'p-default',
      displayName: 'DefaultMmr'
    });
    expect(qEntry.mmr).toBe(0);

    const invalidProfile = await fetchAuthoritativeProfile('not-a-uuid');
    expect(invalidProfile.mmr).toBe(0);

    // CombatRoom.getDeckDifficulty() aligns with 200 MMR tiers (0-199 normal, 200-599 advanced, 600+ expert)
    const deckRoom = new CombatRoom() as any;
    deckRoom.setState(new CombatRoomState());
    deckRoom.botDifficulty = 'adaptive';
    const pDeck = new PlayerState();
    deckRoom.state.players.set('s-deck', pDeck);
    for (const [mmr, expected] of [
      [0, 'normal'],
      [199, 'normal'],
      [200, 'advanced'],
      [599, 'advanced'],
      [600, 'expert']
    ] as const) {
      pDeck.mmr = mmr;
      expect(deckRoom.getDeckDifficulty()).toBe(expected);
    }
  });

  it('extracts isGuest in CombatRoom.onAuth for anonymous vs authenticated JWTs', async () => {
    const room = new CombatRoom() as any;

    // 1. Unauthenticated
    const unauth = await room.onAuth(createMockClient('s0'), {});
    expect(unauth).toEqual({ isGuest: true });

    // 2. Anonymous Supabase JWT
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '33333333-3333-3333-3333-333333333333', is_anonymous: true } },
      error: null
    });
    const anonAuth = await room.onAuth(createMockClient('s1'), { token: 'anon-jwt' });
    expect(anonAuth.isGuest).toBe(true);
    expect(anonAuth.userId).toBe('33333333-3333-3333-3333-333333333333');

    // 3. Verified non-anonymous Supabase JWT
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '11111111-1111-1111-1111-111111111111', is_anonymous: false } },
      error: null
    });
    const verifiedAuth = await room.onAuth(createMockClient('s2'), { token: 'verified-jwt' });
    expect(verifiedAuth.isGuest).toBe(false);
    expect(verifiedAuth.userId).toBe('11111111-1111-1111-1111-111111111111');
  });

  it('excludes guest players from ranked MMR, playersPayload, and winner_profile_id', async () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: false });

    const c1 = createMockClient('s1', {
      userId: '33333333-3333-3333-3333-333333333333',
      profile: { displayName: 'AnonGuest', mmr: 0, matchesPlayed: 0 },
      isGuest: true
    });
    const c2 = createMockClient('s2', {
      userId: '11111111-1111-1111-1111-111111111111',
      profile: { displayName: 'Verified', mmr: 0, matchesPlayed: 0 },
      isGuest: false
    });

    room.onJoin(c1, {});
    room.onJoin(c2, {});

    let broadcastPayload: any = null;
    room.broadcast = (_type: string, payload: any) => {
      broadcastPayload = payload;
    };

    // Anonymous guest wins against verified player
    room.endMatch('s1', 'knockout');

    expect(broadcastPayload?.mmrDeltas?.s1?.delta).toBe(0);
    expect(broadcastPayload?.mmrDeltas?.s2?.delta).toBe(0);
    expect((room.state.players.get('s2') as PlayerState).mmr).toBe(0);

    // Wait a tick for async persistMatchResult RPC call
    await new Promise((r) => setTimeout(r, 10));
    expect(mockRpc).toHaveBeenCalledTimes(1);
    const rpcArgs = mockRpc.mock.calls[0][1];
    expect(rpcArgs.p_match.is_ranked).toBe(false);
    expect(rpcArgs.p_match.match_mode).toBe('challenge');
    expect(rpcArgs.p_match.winner_profile_id).toBeUndefined();
    expect(rpcArgs.p_players).toHaveLength(1);
    expect(rpcArgs.p_players[0].profile_id).toBe('11111111-1111-1111-1111-111111111111');
    expect(rpcArgs.p_players[0].mmr_delta).toBe(0);

    room.onDispose();
  });

  it('persists ranked PvP match with real joined_at, placement K-factor, and ranked achievements', async () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: false });

    const c1 = createMockClient('s1', {
      userId: '11111111-1111-1111-1111-111111111111',
      profile: { displayName: 'Player1', mmr: 0, matchesPlayed: 2 },
      isGuest: false
    });
    const c2 = createMockClient('s2', {
      userId: '22222222-2222-2222-2222-222222222222',
      profile: { displayName: 'Player2', mmr: 0, matchesPlayed: 15 },
      isGuest: false
    });

    room.onJoin(c1, {});
    const expectedJoinedAt1 = '2026-01-01T00:00:00.000Z';
    room.playerJoinedAt.set('s1', expectedJoinedAt1);
    room.onJoin(c2, {});

    room.endMatch('s1', 'knockout');

    // Placement K=20 because Player1 has matchesPlayed=2 < 10; loser floored at 0
    expect((room.state.players.get('s1') as PlayerState).mmr).toBe(10);
    expect((room.state.players.get('s2') as PlayerState).mmr).toBe(0);

    await new Promise((r) => setTimeout(r, 20));
    expect(mockRpc).toHaveBeenCalledWith('save_match_result', expect.objectContaining({
      p_match: expect.objectContaining({
        is_ranked: true,
        match_mode: 'ranked',
        winner_profile_id: '11111111-1111-1111-1111-111111111111'
      }),
      p_players: expect.arrayContaining([
        expect.objectContaining({
          profile_id: '11111111-1111-1111-1111-111111111111',
          joined_at: expectedJoinedAt1,
          mmr_delta: 10,
          new_mmr: 10
        }),
        expect.objectContaining({
          profile_id: '22222222-2222-2222-2222-222222222222',
          mmr_delta: 0,
          new_mmr: 0
        })
      ])
    }));

    // Verify ranked achievement veteran_warrior was awarded to winner
    const winnerUpsert = mockUpsert.mock.calls.find(
      (call) => Array.isArray(call[0]) && call[0].some((row: any) => row.profile_id === '11111111-1111-1111-1111-111111111111' && row.achievement_id === 'veteran_warrior')
    );
    expect(winnerUpsert).toBeTruthy();

    room.onDispose();
  });

  it('enforces unranked (is_ranked: false, 0 MMR delta, match_mode: challenge) for private friend/challenge rooms', async () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: true });

    const c1 = createMockClient('s1', {
      userId: '11111111-1111-1111-1111-111111111111',
      profile: { displayName: 'Friend1', mmr: 250, matchesPlayed: 5 },
      isGuest: false
    });
    const c2 = createMockClient('s2', {
      userId: '22222222-2222-2222-2222-222222222222',
      profile: { displayName: 'Friend2', mmr: 250, matchesPlayed: 5 },
      isGuest: false
    });

    room.onJoin(c1, {});
    room.onJoin(c2, {});

    let broadcastPayload: any = null;
    room.broadcast = (_type: string, payload: any) => {
      broadcastPayload = payload;
    };

    room.endMatch('s1', 'knockout');

    expect(broadcastPayload?.mmrDeltas?.s1).toEqual({ delta: 0, newMmr: 250 });
    expect(broadcastPayload?.mmrDeltas?.s2).toEqual({ delta: 0, newMmr: 250 });
    expect((room.state.players.get('s1') as PlayerState).mmr).toBe(250);
    expect((room.state.players.get('s2') as PlayerState).mmr).toBe(250);

    await new Promise((r) => setTimeout(r, 20));
    expect(mockRpc).toHaveBeenCalledWith('save_match_result', expect.objectContaining({
      p_match: expect.objectContaining({
        is_ranked: false,
        match_mode: 'challenge',
        is_bot_match: false
      }),
      p_players: expect.arrayContaining([
        expect.objectContaining({
          profile_id: '11111111-1111-1111-1111-111111111111',
          mmr_delta: 0,
          new_mmr: 250
        }),
        expect.objectContaining({
          profile_id: '22222222-2222-2222-2222-222222222222',
          mmr_delta: 0,
          new_mmr: 250
        })
      ])
    }));

    room.onDispose();
  });

  it('enforces unranked (is_ranked: false, 0 MMR delta, match_mode: bot) for bot matches', async () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: false, withBot: true });

    const c1 = createMockClient('s1', {
      userId: '11111111-1111-1111-1111-111111111111',
      profile: { displayName: 'HumanPlayer', mmr: 300, matchesPlayed: 5 },
      isGuest: false
    });

    room.onJoin(c1, {});

    let broadcastPayload: any = null;
    room.broadcast = (_type: string, payload: any) => {
      broadcastPayload = payload;
    };

    room.endMatch('s1', 'knockout');

    expect(broadcastPayload?.mmrDeltas?.s1).toEqual({ delta: 0, newMmr: 300 });
    expect((room.state.players.get('s1') as PlayerState).mmr).toBe(300);

    await new Promise((r) => setTimeout(r, 20));
    expect(mockRpc).toHaveBeenCalledWith('save_match_result', expect.objectContaining({
      p_match: expect.objectContaining({
        is_ranked: false,
        match_mode: 'bot',
        is_bot_match: true
      }),
      p_players: [
        expect.objectContaining({
          profile_id: '11111111-1111-1111-1111-111111111111',
          mmr_delta: 0,
          new_mmr: 300
        })
      ]
    }));

    room.onDispose();
  });

  it('does not progress ranked-only achievements (veteran_warrior) on non-ranked matches', async () => {
    const ok = await persistMatchResult({
      match: {
        id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        rules_version: '1.0',
        deck_seed: 'seed',
        status: 'completed',
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        winner_profile_id: '11111111-1111-1111-1111-111111111111',
        end_reason: 'knockout',
        integrity_status: 'normal',
        is_ranked: false,
        is_bot_match: false
      },
      players: [
        {
          profile_id: '11111111-1111-1111-1111-111111111111',
          side: 'left',
          joined_at: new Date().toISOString(),
          final_health: 200,
          accepted_wpm: 80,
          accuracy: 95,
          highest_combo: 10,
          words_completed: 20,
          result: 'win',
          mmr_delta: 0,
          new_mmr: 1000
        }
      ]
    });

    expect(ok).toBe(true);
    const allRows = mockUpsert.mock.calls.flatMap((c) => c[0] as any[]);
    expect(allRows.some((r) => r.achievement_id === 'veteran_warrior')).toBe(false);
  });

  it('resolves timeout using acceptedWpm tie-breaker when health is equal, and draws when both are equal', () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: true });

    const c1 = createMockClient('s1', { isGuest: true });
    const c2 = createMockClient('s2', { isGuest: true });
    room.onJoin(c1, { displayName: 'P1' });
    room.onJoin(c2, { displayName: 'P2' });

    const p1 = room.state.players.get('s1') as PlayerState;
    const p2 = room.state.players.get('s2') as PlayerState;
    p1.acceptedWpm = 85;
    p2.acceptedWpm = 60;

    room.resolveTimeUp();
    expect(room.state.winnerSessionId).toBe('s1');
    expect(room.state.endReason).toBe('time');

    room.matchEnded = false;
    room.state.winnerSessionId = '';
    p1.acceptedWpm = 70;
    p2.acceptedWpm = 70;
    room.resolveTimeUp();
    expect(room.state.winnerSessionId).toBe('');
    expect(room.state.endReason).toBe('time');

    room.onDispose();
  });

  it('increments matchesPlayed on rematch', () => {
    const room = new CombatRoom() as any;
    room.setState(new CombatRoomState());
    room.broadcast = () => {};
    room.setMetadata = () => {};
    room.onCreate({ isChallenge: true });

    const c1 = createMockClient('s1', {
      userId: '11111111-1111-1111-1111-111111111111',
      profile: { displayName: 'P1', mmr: 1000, matchesPlayed: 3 },
      isGuest: false
    });
    const c2 = createMockClient('s2', {
      userId: '22222222-2222-2222-2222-222222222222',
      profile: { displayName: 'P2', mmr: 1000, matchesPlayed: 5 },
      isGuest: false
    });

    room.onJoin(c1, {});
    room.onJoin(c2, {});
    room.endMatch('s1', 'knockout');

    room.handleRematchVote(c1, true);
    room.handleRematchVote(c2, true);

    expect(room.state.players.get('s1').matchesPlayed).toBe(4);
    expect(room.state.players.get('s2').matchesPlayed).toBe(6);

    room.onDispose();
  });

  it('tracks all 7 arenas in RankedMatchmaker.getMapCounts() and GET /api/map-stats over HTTP', async () => {
    const mm = new RankedMatchmaker();
    mm.addPlayer({
      client: createMockClient('s1'),
      sessionId: 's1',
      profileId: 'p1',
      displayName: 'P1',
      arenaId: 'quarry_3d'
    });
    const mmCounts = mm.getMapCounts();
    const expectedArenaIds = getAllArenas().map((a) => a.id);
    expect(expectedArenaIds).toHaveLength(7);
    for (const id of expectedArenaIds) {
      expect(mmCounts).toHaveProperty(id);
    }
    expect(mmCounts['quarry_3d']).toBe(1);
    expect(mmCounts['forgotten_kingdom']).toBe(0);
    expect(mmCounts['cyber_dockyard']).toBe(0);

    mockMatchMakerQuery.mockResolvedValueOnce([
      { metadata: { arenaId: 'quarry_3d' }, clients: 2 } as any,
      { metadata: { arenaId: 'forgotten_kingdom' }, clients: 1 } as any,
      { metadata: { arenaId: 'cyber_dockyard' }, clients: 2 } as any
    ]);

    const url = await ensureHttpServer();
    const res = await fetch(`${url}/api/map-stats`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { counts: Record<string, number>; totalOnline: number };
    expect(Object.keys(body.counts)).toHaveLength(7);
    expect(body.counts.quarry_3d).toBe(2);
    expect(body.counts.forgotten_kingdom).toBe(1);
    expect(body.counts.cyber_dockyard).toBe(2);
    expect(body.totalOnline).toBe(5);
  });

  it('handles POST /api/sync-achievements over HTTP (rejects missing/anonymous, upserts valid)', async () => {
    const url = await ensureHttpServer();

    // Missing token -> 400
    const missingRes = await fetch(`${url}/api/sync-achievements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ achievements: [] })
    });
    expect(missingRes.status).toBe(400);

    // Anonymous guest token -> 400
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '33333333-3333-3333-3333-333333333333', is_anonymous: true } },
      error: null
    });
    const anonRes = await fetch(`${url}/api/sync-achievements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer anon-jwt' },
      body: JSON.stringify({ achievements: [{ achievementId: 'warmup', progress: 1, unlocked: true }] })
    });
    expect(anonRes.status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();

    // Valid authenticated user -> 200 & upserts user_achievements
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '11111111-1111-1111-1111-111111111111', is_anonymous: false } },
      error: null
    });
    const okRes = await fetch(`${url}/api/sync-achievements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({
        achievements: [
          { achievementId: 'warmup', progress: 1, unlocked: true, unlockedAt: '2026-01-01T00:00:00.000Z' }
        ]
      })
    });
    expect(okRes.status).toBe(200);
    expect(mockUpsert).toHaveBeenCalledWith(
      [
        {
          profile_id: '11111111-1111-1111-1111-111111111111',
          achievement_id: 'warmup',
          progress: 1,
          unlocked: true,
          unlocked_at: '2026-01-01T00:00:00.000Z'
        }
      ],
      { onConflict: 'profile_id,achievement_id' }
    );

    // Also verify direct helper rejects empty token
    const directRes = await syncUserAchievements('', []);
    expect(directRes.ok).toBe(false);
  });
});
