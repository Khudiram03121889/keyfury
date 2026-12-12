import { DurableObject } from 'cloudflare:workers';
import { getAllArenas, isValidArenaId } from '@keyfury/game-core';
import type { Env } from './supabase.js';

export interface RoomMeta {
  roomId: string;
  arenaId: string;
  clients: number;
  maxClients: number;
  isChallenge: boolean;
  withBot: boolean;
  status: string;
  updatedAt: number;
}

const ALL_ARENAS = getAllArenas().map((a) => a.id);

function randomRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

export class MatchmakerDO extends DurableObject<Env> {
  private rooms = new Map<string, RoomMeta>();

  private pruneStaleRooms(): void {
    const now = Date.now();
    for (const [roomId, meta] of this.rooms.entries()) {
      // Drop rooms that haven't reported in 5 minutes or are empty
      if (meta.clients <= 0 || now - meta.updatedAt > 5 * 60 * 1000) {
        this.rooms.delete(roomId);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    this.pruneStaleRooms();

    if (request.method === 'POST' && url.pathname === '/quick-join') {
      const body = (await request.json().catch(() => ({}))) as { arenaId?: string };

      for (const meta of this.rooms.values()) {
        if (
          !meta.isChallenge &&
          !meta.withBot &&
          meta.status === 'waiting' &&
          meta.clients < meta.maxClients
        ) {
          return Response.json({ roomId: meta.roomId, created: false });
        }
      }

      const roomId = randomRoomId();
      this.rooms.set(roomId, {
        roomId,
        arenaId: isValidArenaId(body.arenaId) ? body.arenaId : 'highland_sanctuary',
        clients: 0,
        maxClients: 2,
        isChallenge: false,
        withBot: false,
        status: 'waiting',
        updatedAt: Date.now()
      });

      return Response.json({ roomId, created: true });
    }

    if (request.method === 'POST' && url.pathname === '/room-update') {
      const meta = (await request.json()) as RoomMeta;
      if (!meta?.roomId) {
        return Response.json({ error: 'Missing roomId' }, { status: 400 });
      }
      if (meta.clients <= 0 || meta.status === 'disposed') {
        this.rooms.delete(meta.roomId);
      } else {
        this.rooms.set(meta.roomId, { ...meta, updatedAt: Date.now() });
      }
      return Response.json({ ok: true });
    }

    if (request.method === 'GET' && url.pathname === '/stats') {
      const counts: Record<string, number> = {};
      for (const arena of ALL_ARENAS) counts[arena] = 0;

      let totalOnline = 0;
      let activeDuels = 0;

      for (const meta of this.rooms.values()) {
        totalOnline += meta.clients;
        if (counts[meta.arenaId] !== undefined) {
          counts[meta.arenaId] += meta.clients;
        }
        if (!meta.isChallenge && !meta.withBot && meta.clients > 0) {
          activeDuels += 1;
        }
      }

      return Response.json({
        counts,
        totalOnline: Math.max(1, totalOnline),
        onlineWarriors: Math.max(1, totalOnline),
        activeDuels,
        updatedAt: Date.now()
      });
    }

    return new Response('Not found', { status: 404 });
  }
}
