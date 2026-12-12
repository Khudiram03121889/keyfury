import type { Room } from 'colyseus.js';

export interface CfJoinOptions {
  profileId: string;
  displayName: string;
  token?: string;
  mmr?: number;
  characterId?: string;
  arenaId?: string;
  isChallenge?: boolean;
  withBot?: boolean;
  botDifficulty?: string;
  matchDuration?: number;
}

function hydrateState(raw: any): any {
  if (!raw) return raw;
  const playersMap = new Map<string, any>();
  if (raw.players && typeof raw.players === 'object') {
    for (const [k, v] of Object.entries(raw.players)) {
      playersMap.set(k, v);
    }
  }
  return {
    ...raw,
    players: playersMap,
    toJSON: () => raw
  };
}

export class CfRoomAdapter {
  public sessionId = '';
  public roomId = '';
  public get id(): string {
    return this.roomId;
  }
  public state: any = hydrateState({});
  public options: CfJoinOptions;
  public metadata: Record<string, any>;

  private ws: WebSocket;
  private stateListeners: Array<(state: any) => void> = [];
  private messageListeners = new Map<string, Array<(payload: any) => void>>();
  private leaveListeners: Array<(code: number) => void> = [];
  private errorListeners: Array<(code: number, message?: string) => void> = [];

  constructor(wsUrl: string, options: CfJoinOptions) {
    this.options = options;
    this.metadata = {
      withBot: Boolean(options.withBot),
      isChallenge: Boolean(options.isChallenge),
      arenaId: options.arenaId,
      botDifficulty: options.botDifficulty
    };
    this.ws = new WebSocket(wsUrl);
  }

  public connect(): Promise<Room> {
    return new Promise((resolve, reject) => {
      let settled = false;

      this.ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.kind === 'welcome') {
            this.sessionId = msg.sessionId;
            this.roomId = msg.roomId;
            this.state = hydrateState(msg.state);
            if (!settled) {
              settled = true;
              resolve(this as unknown as Room);
            }
            this.stateListeners.forEach((cb) => cb(this.state));
          } else if (msg.kind === 'state') {
            this.state = hydrateState(msg.state);
            this.stateListeners.forEach((cb) => cb(this.state));
          } else if (msg.kind === 'server_event') {
            const eventPayload =
              msg.event?.summary
                ? { ...msg.event, summary: hydrateState(msg.event.summary) }
                : msg.event;
            const cbs = this.messageListeners.get('server_event') || [];
            cbs.forEach((cb) => cb(eventPayload));
          }
        } catch {
          // Ignore malformed frame
        }
      });

      this.ws.addEventListener('error', () => {
        this.errorListeners.forEach((cb) => cb(1006, 'WebSocket connection error'));
        if (!settled) {
          settled = true;
          reject(new Error('Failed to connect to Cloudflare game server'));
        }
      });

      this.ws.addEventListener('close', (ev) => {
        this.leaveListeners.forEach((cb) => cb(ev.code));
        if (!settled) {
          settled = true;
          reject(new Error(`Connection closed (${ev.code})`));
        }
      });
    });
  }

  public onStateChange(cb: (state: any) => void): { remove: () => void } {
    this.stateListeners.push(cb);
    return {
      remove: () => {
        this.stateListeners = this.stateListeners.filter((fn) => fn !== cb);
      }
    };
  }

  public onMessage(type: string, cb: (payload: any) => void): { remove: () => void } {
    const list = this.messageListeners.get(type) || [];
    list.push(cb);
    this.messageListeners.set(type, list);
    return {
      remove: () => {
        const cur = this.messageListeners.get(type) || [];
        this.messageListeners.set(
          type,
          cur.filter((fn) => fn !== cb)
        );
      }
    };
  }

  public onLeave(cb: (code: number) => void): void {
    this.leaveListeners.push(cb);
  }

  public onError(cb: (code: number, message?: string) => void): void {
    this.errorListeners.push(cb);
  }

  public send(type: string, payload: unknown = {}): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  public leave(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close(1000, 'client_leave');
    }
    return Promise.resolve();
  }
}

export async function connectCfRoom(
  baseWsUrl: string,
  roomId: string,
  options: CfJoinOptions
): Promise<Room> {
  const cleanBase = baseWsUrl.replace(/\/+$/, '');
  const url = new URL(`${cleanBase}/ws/${encodeURIComponent(roomId)}`);
  url.searchParams.set('displayName', options.displayName);
  if (options.token) url.searchParams.set('token', options.token);
  else url.searchParams.set('profileId', options.profileId);
  if (options.characterId) url.searchParams.set('characterId', options.characterId);
  if (options.arenaId) url.searchParams.set('arenaId', options.arenaId);
  if (options.isChallenge !== undefined) url.searchParams.set('isChallenge', String(options.isChallenge));
  if (options.withBot !== undefined) url.searchParams.set('withBot', String(options.withBot));
  if (options.botDifficulty) url.searchParams.set('botDifficulty', options.botDifficulty);
  if (options.matchDuration !== undefined) url.searchParams.set('matchDuration', String(options.matchDuration));

  const adapter = new CfRoomAdapter(url.toString(), options);
  return adapter.connect();
}

export async function cfQuickJoin(baseWsUrl: string, options: CfJoinOptions): Promise<Room> {
  const httpBase = baseWsUrl.replace(/^ws(s)?:/, 'http$1:').replace(/\/+$/, '');
  const res = await fetch(`${httpBase}/api/rooms/quick-join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arenaId: options.arenaId })
  });
  if (!res.ok) throw new Error('Failed to find or create quick duel room');
  const { roomId } = (await res.json()) as { roomId: string };
  return connectCfRoom(baseWsUrl, roomId, options);
}

export async function cfCreateRoom(baseWsUrl: string, options: CfJoinOptions): Promise<Room> {
  const httpBase = baseWsUrl.replace(/^ws(s)?:/, 'http$1:').replace(/\/+$/, '');
  const res = await fetch(`${httpBase}/api/rooms/create`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to create room');
  const { roomId } = (await res.json()) as { roomId: string };
  return connectCfRoom(baseWsUrl, roomId, options);
}
