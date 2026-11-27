import { Client as ColyseusClient, Room } from 'colyseus.js';
import { DEFAULT_CHARACTER_ID } from '@keyfury/game-core';
import { isNativeApp } from './isNativeApp';

const LIVE_RENDER_URL = 'wss://keyfury-lfqq.onrender.com';
const envUrl = import.meta.env.VITE_GAME_SERVER_URL;

// On native APK (or deployed non-localhost builds), connect to the live Render game server.
// On local dev (localhost / 127.0.0.1), connect to the local game server (VITE_GAME_SERVER_URL or ws://localhost:2567).
const isNative = typeof window !== 'undefined' ? isNativeApp() : false;
const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const resolvedServerUrl = isNative
  ? LIVE_RENDER_URL
  : isLocalHost
  ? (envUrl || 'ws://localhost:2567')
  : (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1') ? envUrl : LIVE_RENDER_URL);

export const colyseusClient = new ColyseusClient(resolvedServerUrl);

export async function joinQuickQueue(profileId: string, displayName: string, mmr?: number, characterId?: string, arenaId?: string): Promise<Room> {
  const activeChar = characterId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_character') : null) || DEFAULT_CHARACTER_ID;
  const activeArena = arenaId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_arena') : null) || undefined;
  return await colyseusClient.joinOrCreate('duel_room', {
    profileId,
    displayName,
    mmr,
    characterId: activeChar,
    arenaId: activeArena,
    isChallenge: false
  });
}

export async function createChallengeRoom(
  profileId: string,
  displayName: string,
  mmr?: number,
  characterId?: string,
  arenaId?: string,
  matchDuration: number = 60
): Promise<Room> {
  const activeChar = characterId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_character') : null) || DEFAULT_CHARACTER_ID;
  const activeArena = arenaId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_arena') : null) || undefined;
  const clampedDuration = Math.min(120, Math.max(60, matchDuration));
  return await colyseusClient.create('duel_room', {
    profileId,
    displayName,
    mmr,
    characterId: activeChar,
    arenaId: activeArena,
    matchDuration: clampedDuration,
    isChallenge: true
  });
}

export async function fetchLiveMapStats(): Promise<{ counts: Record<string, number>; totalOnline: number }> {
  try {
    const httpBase = resolvedServerUrl.replace(/^ws(s)?:/, 'http$1:');
    const res = await fetch(`${httpBase}/api/map-stats`);
    if (res.ok) {
      const data = await res.json();
      return {
        counts: data.counts || {},
        totalOnline: data.totalOnline || 0
      };
    }
  } catch (_err) {
    // Fallback if HTTP endpoint is unreachable
  }

  try {
    const rooms = await colyseusClient.getAvailableRooms('duel_room');
    const counts: Record<string, number> = {
      highland_sanctuary: 0,
      cyber_rooftop: 0,
      volcanic_caldera: 0,
      celestial_void: 0
    };
    let totalOnline = 0;
    rooms.forEach((r) => {
      const arena = r.metadata?.arenaId;
      const count = r.clients || 0;
      totalOnline += count;
      if (arena && counts[arena] !== undefined) {
        counts[arena] += count;
      }
    });
    return { counts, totalOnline: Math.max(1, totalOnline) };
  } catch (_e) {
    return {
      counts: { highland_sanctuary: 0, cyber_rooftop: 0, volcanic_caldera: 0, celestial_void: 0 },
      totalOnline: 1
    };
  }
}

export async function joinChallengeRoom(roomId: string, profileId: string, displayName: string, mmr?: number, characterId?: string): Promise<Room> {
  const activeChar = characterId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_character') : null) || DEFAULT_CHARACTER_ID;
  return await colyseusClient.joinById(roomId, {
    profileId,
    displayName,
    mmr,
    characterId: activeChar
  });
}

export async function startBotDuel(
  profileId: string,
  displayName: string,
  botDifficulty: 'novice' | 'fighter' | 'pro' | 'adaptive' = 'adaptive',
  mmr?: number,
  characterId?: string,
  arenaId?: string
): Promise<Room> {
  const activeChar = characterId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_character') : null) || DEFAULT_CHARACTER_ID;
  const activeArena = arenaId || (typeof localStorage !== 'undefined' ? localStorage.getItem('keyfury_selected_arena') : null) || undefined;
  return await colyseusClient.create('duel_room', {
    profileId,
    displayName,
    mmr,
    characterId: activeChar,
    arenaId: activeArena,
    isChallenge: false,
    withBot: true,
    botDifficulty
  });
}

export async function fetchLiveServerStats(): Promise<{ onlineWarriors: number; activeDuels: number }> {
  try {
    const rooms = await colyseusClient.getAvailableRooms('duel_room');

    // Strictly count active Quick Duel rooms (excluding AI Bot matches & private challenge lobbies)
    const quickDuelRooms = rooms.filter((r) => {
      const meta = r.metadata || {};
      const isQuick = meta.isQuickDuel !== undefined ? meta.isQuickDuel : (!meta.isChallenge && !meta.withBot);
      return isQuick && (r.clients || 0) > 0;
    });

    const activeDuels = quickDuelRooms.length;
    const roomPlayers = rooms.reduce((acc, r) => acc + (r.clients || 0), 0);
    const onlineWarriors = Math.max(1, roomPlayers + (activeDuels === 0 ? 1 : 0));

    return { onlineWarriors, activeDuels };
  } catch (_err) {
    return { onlineWarriors: 1, activeDuels: 0 };
  }
}
