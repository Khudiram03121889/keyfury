import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
(globalThis as any).WebSocket = WebSocket;

import http from 'http';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Client as ColyseusClient } from 'colyseus.js';
import { CombatRoom } from '../src/rooms/CombatRoom.js';
import { MATCH_RULES } from '@keyfury/game-core';

function waitForCondition(checkFn: () => boolean, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const interval = setInterval(() => {
      if (checkFn()) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() - startTime > timeoutMs) {
        clearInterval(interval);
        reject(new Error('Timeout waiting for state condition'));
      }
    }, 40);
  });
}

describe('Adversarial Security Hardening Integration Tests', () => {
  let server: http.Server;
  let gameServer: Server;
  const PORT = 2591;
  const SERVER_URL = `ws://localhost:${PORT}`;

  beforeAll(async () => {
    server = http.createServer();
    gameServer = new Server({
      transport: new WebSocketTransport({ server })
    });
    gameServer.define('duel_room', CombatRoom).filterBy(['isChallenge', 'arenaId']);

    await new Promise<void>((resolve) => {
      server.listen(PORT, () => resolve());
    });
  });

  afterAll(async () => {
    try {
      await gameServer.gracefullyShutdown();
    } catch (_) {}
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('prevents full deck leakage by syncing only the sliding lookahead word buffer', async () => {
    const col = new ColyseusClient(SERVER_URL);
    const room = await col.create('duel_room', {
      displayName: 'Window Tester',
      withBot: true
    });

    await waitForCondition(() => room.state.words.length > 0);
    expect(room.state.words.length).toBe(MATCH_RULES.WORD_LOOKAHEAD_BUFFER);
    expect(room.state.words.length).toBeLessThan(20);

    await room.leave();
  });

  it('ignores client-supplied profileId, mmr, and invalid characterId without verified JWT', async () => {
    const col = new ColyseusClient(SERVER_URL);
    const room = await col.create('duel_room', {
      profileId: '00000000-0000-0000-0000-000000000001',
      mmr: 99999,
      matchesPlayed: 0,
      characterId: '__proto__',
      isChallenge: true
    });

    await waitForCondition(() => room.state.players.size === 1);
    const player = room.state.players.get(room.sessionId);
    expect(player?.profileId.startsWith('guest-')).toBe(true);
    expect(player?.mmr).toBe(1000);
    expect(player?.characterId).toBe('ironman');

    await room.leave();
  });

  it('blocks toggle_pause in PvP matches', async () => {
    const col1 = new ColyseusClient(SERVER_URL);
    const col2 = new ColyseusClient(SERVER_URL);

    const room1 = await col1.create('duel_room', { displayName: 'P1', isChallenge: true });
    const room2 = await col2.joinById(room1.id, { displayName: 'P2' });

    await waitForCondition(() => room1.state.players.size === 2);
    room1.send('ready', {});
    room2.send('ready', {});
    await waitForCondition(() => room1.state.status === 'countdown');
    room1.send('skip_intro', {});
    room2.send('skip_intro', {});
    await waitForCondition(() => room1.state.status === 'in_progress');

    room1.send('toggle_pause', {});
    await new Promise((r) => setTimeout(r, 150));
    expect(room1.state.isPaused).toBe(false);

    await room1.leave();
    await room2.leave();
  });

  it('enforces anti-cheat by dropping bot keystrokes and forfeiting repeated violations', async () => {
    const col1 = new ColyseusClient(SERVER_URL);
    const col2 = new ColyseusClient(SERVER_URL);

    const room1 = await col1.create('duel_room', { displayName: 'Botter', isChallenge: true });
    const room2 = await col2.joinById(room1.id, { displayName: 'Victim' });

    await waitForCondition(() => room1.state.players.size === 2);
    room1.send('ready', {});
    room2.send('ready', {});
    await waitForCondition(() => room1.state.status === 'countdown');
    room1.send('skip_intro', {});
    room2.send('skip_intro', {});
    await waitForCondition(() => room1.state.status === 'in_progress');

    // Blast inhuman <15ms keystrokes simulating automated macro (no sleep -> 0-2ms server interval)
    let seq = 1;
    const words = Array.from(room1.state.words) as string[];
    const flatChars = words.join('').slice(0, 20);
    for (const ch of flatChars) {
      room1.send('key_intent', { seq: seq++, key: ch, clientTimeMs: Date.now() });
    }

    await waitForCondition(() => room1.state.status === 'forfeit', 3000);
    expect(room1.state.status).toBe('forfeit');
    expect(room1.state.winnerSessionId).toBe(room2.sessionId);

    const victim = room2.state.players.get(room2.sessionId);
    expect(victim?.health).toBe(200);

    await room1.leave();
    await room2.leave();
  });

  it('rejects duplicate profileId joining the same room (prevents self-match farming)', async () => {
    const col1 = new ColyseusClient(SERVER_URL);
    const col2 = new ColyseusClient(SERVER_URL);

    // Override onAuth in an isolated check via room.onJoin directly
    const room = new CombatRoom();
    (room as any).setMetadata = () => Promise.resolve();
    (room as any).broadcast = () => true;
    room.roomId = 'dup-test';
    room.onCreate({ isChallenge: true });

    const c1: any = { sessionId: 's1', auth: { userId: '11111111-1111-1111-1111-111111111111' } };
    const c2: any = { sessionId: 's2', auth: { userId: '11111111-1111-1111-1111-111111111111' } };

    room.onJoin(c1, { displayName: 'SameUser1' });
    expect(() => room.onJoin(c2, { displayName: 'SameUser2' })).toThrow('Duplicate profile already in room');

    // Also keep col1/col2 unused cleanup unnecessary
    expect(col1).toBeDefined();
    expect(col2).toBeDefined();
  });
});
