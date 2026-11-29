import { syncGuestHistoryToUser, syncUserAchievements, type Env } from './supabase.js';

export { DuelRoomDO } from './DuelRoomDO.js';
export { MatchmakerDO } from './MatchmakerDO.js';

function corsHeaders(origin: string | null, allowedOrigin?: string): HeadersInit {
  if (!allowedOrigin || allowedOrigin === '*') {
    return {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };
  }
  const allow = origin === allowedOrigin ? origin : allowedOrigin;
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true'
  };
}

function randomRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return id;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const headers = corsHeaders(origin, env.CLIENT_ORIGIN);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health') {
      return Response.json(
        {
          status: 'ok',
          server: 'KeyFury Cloudflare Durable Objects',
          time: new Date().toISOString(),
          envConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)
        },
        { headers }
      );
    }

    if (url.pathname === '/api/map-stats' || url.pathname === '/api/server-stats') {
      const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      const res = await mm.fetch('https://matchmaker/stats');
      const data = await res.json();
      return Response.json(data, { headers });
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms/quick-join') {
      const body = await request.text();
      const mm = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      const res = await mm.fetch('https://matchmaker/quick-join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body || '{}'
      });
      const data = await res.json();
      return Response.json(data, { headers });
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms/create') {
      const roomId = randomRoomId();
      return Response.json({ roomId }, { headers });
    }

    if (request.method === 'POST' && url.pathname === '/api/sync-guest-history') {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const body = (await request.json().catch(() => ({}))) as { matches?: unknown[]; achievements?: unknown[] };
      const result = await syncGuestHistoryToUser(
        env,
        token,
        (body.matches as any[]) || [],
        (body.achievements as any[]) || []
      );
      return Response.json(result, { status: result.ok ? 200 : 400, headers });
    }

    if (request.method === 'POST' && url.pathname === '/api/sync-achievements') {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const body = (await request.json().catch(() => ({}))) as { achievements?: unknown[] };
      const result = await syncUserAchievements(env, token, (body.achievements as any[]) || []);
      return Response.json(result, { status: result.ok ? 200 : 400, headers });
    }

    if (url.pathname.startsWith('/ws/')) {
      const roomId = url.pathname.slice(4).split('/')[0];
      if (!roomId || !/^[A-Za-z0-9_-]{4,64}$/.test(roomId)) {
        return new Response('Invalid or missing roomId', { status: 400, headers });
      }
      const doUrl = new URL(request.url);
      doUrl.searchParams.set('roomId', roomId);

      const stub = env.DUEL_ROOM.get(env.DUEL_ROOM.idFromName(roomId));
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    return new Response('Not found', { status: 404, headers });
  }
};
