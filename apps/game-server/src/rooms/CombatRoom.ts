import { Room, Client } from 'colyseus';
import { Schema, type, MapSchema, ArraySchema } from '@colyseus/schema';
import crypto from 'crypto';
import http from 'http';
import {
  generateSeededDeck,
  createInitialPlayerCombatState,
  processKeyIntent,
  calculateWpmAndAccuracy,
  getBotInputIntervalMs,
  getBotDifficultyConfig,
  BotDifficulty,
  PlayerCombatState,
  CombatEventLog,
  MATCH_RULES,
  getAllCharacters,
  DEFAULT_CHARACTER_ID,
  isValidCharacterId,
  getRandomArenaId,
  DEFAULT_ARENA_ID,
  isValidArenaId,
  createAntiCheatSessionState,
  evaluateKeystrokeAntiCheat,
  calculateElo,
  isPlacementMatch,
  PLACEMENT_MATCH_COUNT,
  DEFAULT_STARTING_MMR,
  getRankTierAndDivision,
  type AntiCheatSessionState,
  type ArenaId
} from '@keyfury/game-core';
import { ClientMessageSchema, ServerEvent } from '@keyfury/protocol';
import { CONTENT_VERSION } from '@keyfury/content';
import { supabaseServer, persistMatchResult, fetchAuthoritativeProfile, isValidUuid } from '../services/supabase.js';

export class PlayerState extends Schema {
  @type('string') sessionId: string = '';
  @type('string') profileId: string = '';
  @type('string') displayName: string = '';
  @type('string') side: 'left' | 'right' = 'left';
  @type('boolean') ready: boolean = false;
  @type('number') health: number = MATCH_RULES.STARTING_HEALTH;
  @type('number') activeWordIndex: number = 0;
  @type('number') wordTypedCharCount: number = 0;
  @type('number') combo: number = 0;
  @type('number') acceptedWpm: number = 0;
  @type('number') accuracy: number = 100;
  @type('number') highestCombo: number = 0;
  @type('number') wordsCompleted: number = 0;
  @type('boolean') connected: boolean = true;
  @type('number') mmr: number = DEFAULT_STARTING_MMR;
  @type('number') level: number = 1;
  @type('number') matchesPlayed: number = 0;
  @type('string') characterId: string = DEFAULT_CHARACTER_ID;
  @type('boolean') introReady: boolean = false;
  @type('boolean') isGuest: boolean = false;
}

export class CombatRoomState extends Schema {
  @type('string') matchId: string = '';
  @type('string') status: 'waiting' | 'countdown' | 'in_progress' | 'completed' | 'forfeit' = 'waiting';
  @type('string') deckSeed: string = '';
  @type('number') countdownSeconds: number = 3;
  @type('number') remainingSeconds: number = MATCH_RULES.MATCH_DURATION_SECONDS;
  @type('number') matchDuration: number = MATCH_RULES.MATCH_DURATION_SECONDS;
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type(['string']) words = new ArraySchema<string>();
  @type('string') winnerSessionId: string = '';
  @type('string') endReason: string = '';
  @type('boolean') isChallenge: boolean = false;
  @type('string') roomCode: string = '';
  @type('boolean') isPaused: boolean = false;
  @type('string') arenaId: string = 'highland_sanctuary';
  @type('boolean') inputEnabled: boolean = false;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export { calculateElo, PLACEMENT_MATCH_COUNT, DEFAULT_STARTING_MMR, getRankTierAndDivision };

export class CombatRoom extends Room<CombatRoomState> {
  maxClients = 2;
  private combatStates = new Map<string, PlayerCombatState>();
  private words: string[] = [];
  private matchTimerInterval?: any;
  private countdownInterval?: any;
  private botInterval?: any;
  private botFallbackTimeout?: any;
  private challengeExpiryTimeout?: any;
  private rematchVotes = new Map<string, boolean>();
  private rematchTimeout?: any;
  private matchDuration: number = MATCH_RULES.MATCH_DURATION_SECONDS;
  private introReadyPlayers = new Set<string>();
  private rateLimiter = new Map<string, { count: number; resetAt: number; violations: number }>();
  private antiCheat = new Map<string, AntiCheatSessionState>();
  private eventLog: CombatEventLog[] = [];
  private matchStartedAt: number = 0;
  private matchEnded: boolean = false;
  private integrityStatus: 'normal' | 'flagged' | 'forfeit' = 'normal';
  private hasBotOpponent: boolean = false;
  private botDifficulty: BotDifficulty = 'adaptive';
  private playerJoinedAt = new Map<string, string>();

  async onAuth(_client: Client, options: any, request?: http.IncomingMessage) {
    const authHeader = request?.headers?.['authorization'];
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : authHeader;
    const token = options?.token || options?.auth?.token || headerToken;
    if (token) {
      if (supabaseServer) {
        const { data, error } = await supabaseServer.auth.getUser(token);
        if (error || !data?.user) {
          console.error('[CombatRoom] JWT verification failed:', error?.message);
          throw new Error('Unauthorized: Invalid JWT token');
        }
        const profile = await fetchAuthoritativeProfile(data.user.id);
        return {
          user: data.user,
          userId: data.user.id,
          profile,
          isGuest: Boolean((data.user as any).is_anonymous)
        };
      }
    }
    return { isGuest: true };
  }

  onCreate(options: { isChallenge?: boolean; withBot?: boolean; botDifficulty?: BotDifficulty; arenaId?: string; matchDuration?: number }) {
    if (options?.matchDuration !== undefined) {
      if (typeof options.matchDuration !== 'number' || options.matchDuration < 60 || options.matchDuration > 120) {
        throw new Error('Invalid match duration: must be between 60 and 120 seconds');
      }
      this.matchDuration = Math.round(options.matchDuration);
    } else {
      this.matchDuration = MATCH_RULES.MATCH_DURATION_SECONDS;
    }

    this.setState(new CombatRoomState());
    this.state.matchId = crypto.randomUUID();
    this.state.deckSeed = `deck-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    this.state.isChallenge = !!options.isChallenge;
    this.hasBotOpponent = !!options.withBot;
    this.state.arenaId = options?.arenaId || getRandomArenaId();
    this.state.matchDuration = this.matchDuration;
    this.state.remainingSeconds = this.matchDuration;
    if (options.botDifficulty) {
      this.botDifficulty = options.botDifficulty;
    }

    this.setMetadata({
      isChallenge: !!options.isChallenge,
      withBot: !!options.withBot,
      isQuickDuel: !options.isChallenge && !options.withBot,
      arenaId: this.state.arenaId,
      matchDuration: this.matchDuration
    });

    if (this.state.isChallenge) {
      this.state.roomCode = generateRoomCode();
      this.challengeExpiryTimeout = setTimeout(() => {
        if (this.state.players.size < 2 && this.state.status === 'waiting') {
          console.log(`[CombatRoom] Challenge room ${this.roomId} expired after 10 minutes`);
          this.disconnect();
        }
      }, 10 * 60 * 1000);
    }

    this.generateRoomDeck();

    this.onMessage('ready', (client, message) => this.handleClientMessage(client, 'ready', message));
    this.onMessage('key_intent', (client, message) => this.handleClientMessage(client, 'key_intent', message));
    this.onMessage('rematch_vote', (client, message) => this.handleClientMessage(client, 'rematch_vote', message));
    this.onMessage('leave_match', (client, message) => this.handleClientMessage(client, 'leave_match', message));
    this.onMessage('toggle_pause', (client, message) => this.handleClientMessage(client, 'toggle_pause', message));
    this.onMessage('skip_intro', (client, message) => this.handleClientMessage(client, 'skip_intro', message));
    this.onMessage('update_options', (client, message) => this.handleClientMessage(client, 'update_options', message));

    console.log(`[CombatRoom] Created room ${this.roomId} (challenge=${this.state.isChallenge}, bot=${this.hasBotOpponent})`);
  }

  private getDeckDifficulty(): 'normal' | 'advanced' | 'expert' {
    if (this.botDifficulty === 'pro') return 'expert';
    if (this.botDifficulty === 'fighter') return 'advanced';

    let maxMmr = DEFAULT_STARTING_MMR;
    this.state.players.forEach((p) => {
      if (p.mmr > maxMmr) maxMmr = p.mmr;
    });

    const { tier } = getRankTierAndDivision(maxMmr);
    // Platinum Tier (600+ MMR) & above unlock symbols and punctuation prompts
    if (tier === 'Platinum' || tier === 'Diamond' || tier === 'Master' || tier === 'Grandmaster') return 'expert';
    // Silver & Gold Tiers (200-599 MMR) get harder/longer English vocabulary words (NO symbols)
    if (tier === 'Silver' || tier === 'Gold') return 'advanced';
    // Bronze Tier (0-199 MMR) gets standard words
    return 'normal';
  }

  private revealWordsUpTo(targetCount: number) {
    const clamped = Math.min(this.words.length, Math.max(MATCH_RULES.WORD_LOOKAHEAD_BUFFER, targetCount));
    for (let i = this.state.words.length; i < clamped; i++) {
      this.state.words.push(this.words[i]);
    }
  }

  private generateRoomDeck() {
    const difficulty = this.getDeckDifficulty();
    this.state.words.clear();
    this.words = generateSeededDeck(this.state.deckSeed, 100, difficulty);
    this.revealWordsUpTo(MATCH_RULES.WORD_LOOKAHEAD_BUFFER);
    console.log(`[CombatRoom] Generated deck for room ${this.roomId} (seed=${this.state.deckSeed}, tier=${difficulty})`);
  }

  private ensureUniqueBotCharacter(humanCharId?: string) {
    const botPlayer = this.state.players.get('bot-ai-opponent');
    if (!botPlayer) return;

    let targetHumanChar = humanCharId;
    if (!targetHumanChar) {
      this.state.players.forEach((p, sId) => {
        if (sId !== 'bot-ai-opponent' && p.characterId) {
          targetHumanChar = p.characterId;
        }
      });
    }
    const normalizedHuman = (targetHumanChar || DEFAULT_CHARACTER_ID).toLowerCase();
    const normalizedBot = (botPlayer.characterId || '').toLowerCase();

    if (!normalizedBot || normalizedBot === normalizedHuman) {
      const available = getAllCharacters().filter((c) => c.id.toLowerCase() !== normalizedHuman);
      if (available.length > 0) {
        botPlayer.characterId = available[Math.floor(Math.random() * available.length)].id;
        console.log(`[CombatRoom] Assigned unique bot character ${botPlayer.characterId} (human=${normalizedHuman}) in room ${this.roomId}`);
      }
    }
  }

  private startCountdown() {
    this.ensureUniqueBotCharacter();
    this.generateRoomDeck();
    this.state.status = 'countdown';
    this.state.inputEnabled = false;
    // Wait for both players to finish or skip the intro before starting the 3-2-1 countdown
    this.state.countdownSeconds = 0;
    this.introReadyPlayers.clear();

    this.state.players.forEach((p) => {
      p.introReady = false;
    });

    if (this.hasBotOpponent || this.state.players.has('bot-ai-opponent')) {
      this.introReadyPlayers.add('bot-ai-opponent');
      const bot = this.state.players.get('bot-ai-opponent');
      if (bot) bot.introReady = true;
    }

    console.log(`[ENTRANCE_START] timestamp=${new Date().toISOString()} map=${this.state.arenaId} room=${this.roomId}`);
    console.log(`[INPUT_CONTROL] disabled=true participant=human timestamp=${new Date().toISOString()} reason=entrance_and_countdown`);
    console.log(`[INPUT_CONTROL] disabled=true participant=bot timestamp=${new Date().toISOString()} reason=entrance_and_countdown`);

    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = undefined;
    }

    // Safety fallback (35s) in case a client hangs during the intro before sending skip_intro
    if (this.botFallbackTimeout) clearTimeout(this.botFallbackTimeout);
    this.botFallbackTimeout = setTimeout(() => {
      if (this.state.status === 'countdown' && !this.countdownInterval) {
        console.log(`[CombatRoom] Intro safety timeout reached in room ${this.roomId}, starting 3-2-1 countdown`);
        this.beginThreeTwoOneCountdown();
      }
    }, 35000);
  }

  private beginThreeTwoOneCountdown() {
    if (this.state.status !== 'countdown' || this.countdownInterval) return;

    if (this.botFallbackTimeout) {
      clearTimeout(this.botFallbackTimeout);
      this.botFallbackTimeout = undefined;
    }

    this.state.countdownSeconds = 3;
    this.state.inputEnabled = false;

    console.log(`[COUNTDOWN_START] timestamp=${new Date().toISOString()} count=3 room=${this.roomId}`);
    this.broadcast('server_event', {
      type: 'intro_sync_update',
      readyPlayers: Array.from(this.introReadyPlayers),
      waitingForOpponent: false,
    } as ServerEvent);

    this.countdownInterval = setInterval(() => {
      this.state.countdownSeconds--;
      if (this.state.countdownSeconds <= 0) {
        if (this.countdownInterval) {
          clearInterval(this.countdownInterval);
          this.countdownInterval = undefined;
        }
        this.startMatch();
      }
    }, 1000);
  }

  onJoin(client: Client, options: { profileId?: string; displayName?: string; withBot?: boolean; botDifficulty?: BotDifficulty; mmr?: number; level?: number; matchesPlayed?: number; characterId?: string; arenaId?: string }) {
    if (this.state.players.size >= 2) {
      throw new Error('Room is full');
    }

    const authUserId = (client.auth as any)?.userId;
    const authProfile = (client.auth as any)?.profile as { displayName?: string; mmr: number; matchesPlayed: number } | undefined;
    const isGuest = authUserId ? Boolean((client.auth as any)?.isGuest) : true;
    // Security Fix: Only use profileId & MMR from authenticated JWT session; fallback to guest defaults for unauthenticated connections
    const profileId = authUserId || `guest-${client.sessionId}`;

    let duplicateProfile = false;
    this.state.players.forEach((existing) => {
      if (existing.profileId === profileId) {
        duplicateProfile = true;
      }
    });
    if (duplicateProfile) {
      throw new Error('Duplicate profile already in room');
    }

    const rawName = (options.displayName || authProfile?.displayName || `Swift Falcon ${Math.floor(Math.random() * 900 + 100)}`).trim();
    const displayName = rawName.slice(0, 32) || `Swift Falcon ${Math.floor(Math.random() * 900 + 100)}`;
    const side = this.state.players.size === 0 ? 'left' : 'right';
    const mmr = authProfile ? authProfile.mmr : DEFAULT_STARTING_MMR;
    const level = authProfile ? Math.max(1, Math.floor(authProfile.mmr / 200)) : 1;
    const matchesPlayed = authProfile ? authProfile.matchesPlayed : 0;
    const characterId = isValidCharacterId(options.characterId) ? options.characterId : DEFAULT_CHARACTER_ID;

    // For matchmaking quick duels, enforce map and skill level constraints
    if (this.state.players.size === 1 && !this.state.isChallenge) {
      let hostPlayer: PlayerState | undefined;
      this.state.players.forEach((p) => {
        if (!hostPlayer) hostPlayer = p;
      });
      if (hostPlayer) {
        if (options.arenaId && options.arenaId !== this.state.arenaId) {
          throw new Error(`Incompatible map: opponent selected ${this.state.arenaId}`);
        }
        const levelDiff = Math.abs(hostPlayer.level - level);
        if (levelDiff > 2) {
          throw new Error(`Incompatible level: level gap ${levelDiff} exceeds tolerance of 2`);
        }
      }
    }

    if (options.botDifficulty) {
      this.botDifficulty = options.botDifficulty;
    }

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.profileId = profileId;
    player.displayName = displayName;
    player.side = side;
    player.ready = false;
    player.mmr = mmr;
    player.level = level;
    player.matchesPlayed = matchesPlayed;
    player.characterId = characterId;
    player.isGuest = isGuest;

    this.state.players.set(client.sessionId, player);
    this.playerJoinedAt.set(client.sessionId, new Date().toISOString());
    this.combatStates.set(client.sessionId, createInitialPlayerCombatState(client.sessionId));
    this.antiCheat.set(client.sessionId, createAntiCheatSessionState());

    console.log(`[CombatRoom] Player joined: ${displayName} (${client.sessionId}) side=${side} MMR=${mmr} char=${characterId}`);

    if (options.withBot || this.hasBotOpponent) {
      this.spawnBotOpponent();
    }

    // R3 Requirement: Silent 5s server bot fallback disabled for quick duels.
    // Client strictly manages 20s queue search timeout & interactive AI bot fallback modal.

    if (this.state.players.size === 2 && this.challengeExpiryTimeout) {
      clearTimeout(this.challengeExpiryTimeout);
      this.challengeExpiryTimeout = undefined;
    }
  }

  private spawnBotOpponent() {
    if (this.state.players.has('bot-ai-opponent')) return;

    this.hasBotOpponent = true;
    const botSessionId = 'bot-ai-opponent';
    const botPlayer = new PlayerState();
    botPlayer.sessionId = botSessionId;
    botPlayer.profileId = 'bot-profile';
    botPlayer.displayName = 'Highland Bot AI';
    botPlayer.side = 'right';
    botPlayer.ready = true;
    botPlayer.mmr = DEFAULT_STARTING_MMR;

    let humanCharId: string = DEFAULT_CHARACTER_ID;
    this.state.players.forEach((p, sId) => {
      if (sId !== botSessionId && p.characterId) {
        humanCharId = p.characterId;
      }
    });

    const allCharacters = getAllCharacters();
    const normalizedHuman = humanCharId.toLowerCase();
    const available = allCharacters.filter((c) => c.id.toLowerCase() !== normalizedHuman);
    const botChar = available.length > 0
      ? available[Math.floor(Math.random() * available.length)].id
      : (normalizedHuman === 'captain_america' ? 'ironman' : 'captain_america');

    botPlayer.characterId = botChar;

    this.state.players.set(botSessionId, botPlayer);
    this.combatStates.set(botSessionId, createInitialPlayerCombatState(botSessionId));
    console.log(`[CombatRoom] Spawned AI Bot Opponent (${botChar}) in room ${this.roomId}`);
  }

  public triggerSpawnBot() {
    this.spawnBotOpponent();
  }

  async onLeave(client: Client, consented: boolean) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = false;

    if (this.state.status === 'waiting' || this.state.status === 'countdown') {
      if (this.countdownInterval) {
        clearInterval(this.countdownInterval);
        this.countdownInterval = undefined;
      }
      this.state.players.delete(client.sessionId);
      this.combatStates.delete(client.sessionId);
      this.playerJoinedAt.delete(client.sessionId);
      this.state.status = 'waiting';

      this.state.players.forEach((p) => {
        p.ready = false;
      });
      this.broadcast('server_event', { type: 'player_disconnect', playerId: client.sessionId, gracePeriodSeconds: 0 } as ServerEvent);
      this.rateLimiter.delete(client.sessionId);
      this.antiCheat.delete(client.sessionId);
      this.rematchVotes.delete(client.sessionId);
      return;
    }

    if (this.state.status === 'in_progress' && !this.matchEnded) {
      if (consented) {
        console.log(`[CombatRoom] Player ${client.sessionId} explicitly left/forfeited.`);
        this.rateLimiter.delete(client.sessionId);
        this.antiCheat.delete(client.sessionId);
        this.rematchVotes.delete(client.sessionId);
        this.resolveForfeit(client.sessionId);
        return;
      }

      this.broadcast('server_event', {
        type: 'player_disconnect',
        playerId: client.sessionId,
        gracePeriodSeconds: MATCH_RULES.RECONNECT_GRACE_SECONDS
      } as ServerEvent);

      try {
        await this.allowReconnection(client, MATCH_RULES.RECONNECT_GRACE_SECONDS);
        player.connected = true;
        this.broadcast('server_event', { type: 'player_reconnect', playerId: client.sessionId } as ServerEvent);
        console.log(`[CombatRoom] Player reconnected within grace period: ${client.sessionId}`);
      } catch (_err) {
        if (!this.matchEnded) {
          console.log(`[CombatRoom] Reconnect grace period expired for ${client.sessionId}, resolving forfeit`);
          this.resolveForfeit(client.sessionId);
        }
      }
    }

    this.rateLimiter.delete(client.sessionId);
    this.antiCheat.delete(client.sessionId);
    this.rematchVotes.delete(client.sessionId);
  }

  onDispose() {
    if (this.matchTimerInterval) clearInterval(this.matchTimerInterval);
    if (this.countdownInterval) clearInterval(this.countdownInterval);
    if (this.botInterval) clearTimeout(this.botInterval);
    if (this.botFallbackTimeout) clearTimeout(this.botFallbackTimeout);
    if (this.challengeExpiryTimeout) clearTimeout(this.challengeExpiryTimeout);
    if (this.rematchTimeout) clearTimeout(this.rematchTimeout);

    this.rateLimiter.clear();
    this.antiCheat.clear();
    this.rematchVotes.clear();
    this.introReadyPlayers.clear();
    this.combatStates.clear();
    this.playerJoinedAt.clear();
    console.log(`[CombatRoom] Room disposed: ${this.roomId}`);
  }

  private checkAntiCheat(sessionId: string, now: number): { allowed: boolean; shouldForfeit: boolean } {
    let acState = this.antiCheat.get(sessionId);
    if (!acState) {
      acState = createAntiCheatSessionState();
      this.antiCheat.set(sessionId, acState);
    }
    const res = evaluateKeystrokeAntiCheat(acState, now);
    if (!res.allowed) {
      this.integrityStatus = 'flagged';
      console.warn(`[AntiCheat] Rejected & flagged ${sessionId}: ${res.reason}`);
    }
    return { allowed: res.allowed, shouldForfeit: res.shouldForfeit };
  }

  private handleClientMessage(client: Client, type: any, message: any) {
    const now = Date.now();
    let rl = this.rateLimiter.get(client.sessionId);
    if (!rl || now > rl.resetAt) {
      rl = { count: 0, resetAt: now + 1000, violations: rl?.violations || 0 };
      this.rateLimiter.set(client.sessionId, rl);
    }
    rl.count++;
    if (rl.count > MATCH_RULES.MAX_INPUTS_PER_SECOND) {
      rl.violations++;
      if (rl.violations > 5) {
        this.integrityStatus = 'flagged';
      }
      const combat = this.combatStates.get(client.sessionId);
      client.send('server_event', {
        type: 'key_error',
        playerId: client.sessionId,
        seq: 0,
        comboReset: false,
        wordIndex: combat?.activeWordIndex ?? 0,
        charIndex: combat?.wordTypedCharCount ?? 0
      } as ServerEvent);
      return;
    }

    const payload = typeof message === 'object' && message !== null ? { type, ...message } : { type };
    const parseRes = ClientMessageSchema.safeParse(payload);
    if (!parseRes.success) {
      console.error('[CombatRoom] Zod validation failed for payload:', payload, parseRes.error.format());
      return;
    }

    const msg = parseRes.data;

    switch (msg.type) {
      case 'ready':
        this.handlePlayerReady(client);
        break;
      case 'key_intent': {
        if (this.matchEnded || this.state.status !== 'in_progress' || !this.state.inputEnabled || this.state.isPaused) {
          this.handleKeyIntent(client, msg.seq, msg.key, msg.clientTimeMs);
          break;
        }
        const acRes = this.checkAntiCheat(client.sessionId, now);
        if (!acRes.allowed) {
          const combat = this.combatStates.get(client.sessionId);
          client.send('server_event', {
            type: 'key_error',
            playerId: client.sessionId,
            seq: msg.seq,
            comboReset: true,
            wordIndex: combat?.activeWordIndex ?? 0,
            charIndex: combat?.wordTypedCharCount ?? 0
          } as ServerEvent);
          if (acRes.shouldForfeit) {
            this.resolveForfeit(client.sessionId);
          }
          break;
        }
        this.handleKeyIntent(client, msg.seq, msg.key, msg.clientTimeMs);
        break;
      }
      case 'rematch_vote':
        this.handleRematchVote(client, msg.accepted);
        break;
      case 'leave_match':
        if (this.state.status === 'in_progress' && !this.matchEnded) {
          console.log(`[CombatRoom] Player ${client.sessionId} forfeited/left the match.`);
          this.resolveForfeit(client.sessionId);
        } else {
          client.leave();
        }
        break;
      case 'toggle_pause':
        this.handleTogglePause(client);
        break;
      case 'skip_intro':
        this.handleSkipIntro(client);
        break;
      case 'update_options':
        this.handleUpdateOptions(client, msg);
        break;
    }
  }

  private handleUpdateOptions(client: Client, msg: { botDifficulty?: BotDifficulty; arenaId?: string; characterId?: string }) {
    const isBotMatch = this.hasBotOpponent || this.state.players.has('bot-ai-opponent');
    if (isBotMatch && msg.botDifficulty && ['novice', 'fighter', 'pro', 'adaptive'].includes(msg.botDifficulty)) {
      this.botDifficulty = msg.botDifficulty;
      console.log(`[CombatRoom] Updated bot difficulty in room ${this.roomId} to ${this.botDifficulty}`);
      this.broadcast('server_event', {
        type: 'options_updated',
        botDifficulty: this.botDifficulty
      } as any);
    }
    if (msg.arenaId && this.state.status === 'waiting' && isValidArenaId(msg.arenaId)) {
      const player = this.state.players.get(client.sessionId);
      if (player && player.side === 'left') {
        this.state.arenaId = msg.arenaId;
        this.setMetadata({
          ...this.metadata,
          arenaId: msg.arenaId
        });
        console.log(`[CombatRoom] Host updated arena to ${msg.arenaId} in room ${this.roomId}`);
      } else {
        console.warn(`[CombatRoom] Non-host player ${client.sessionId} attempted to change arena: rejected.`);
      }
    }
    if (msg.characterId && (this.state.status === 'waiting' || this.state.status === 'countdown') && isValidCharacterId(msg.characterId)) {
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.characterId = msg.characterId;
        console.log(`[CombatRoom] Player ${client.sessionId} changed character to ${msg.characterId}`);

        // Ensure bot opponent never mirrors the human player's selected character
        if (client.sessionId !== 'bot-ai-opponent') {
          this.ensureUniqueBotCharacter(msg.characterId);
        }
      }
    }
  }

  private handleSkipIntro(client: Client) {
    if (this.state.status === 'countdown') {
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.introReady = true;
      }
      this.introReadyPlayers.add(client.sessionId);

      let allPlayersReady = true;
      this.state.players.forEach((_p, sId) => {
        if (!this.introReadyPlayers.has(sId)) {
          allPlayersReady = false;
        }
      });

      if (!allPlayersReady) {
        console.log(`[CombatRoom] Player ${client.sessionId} ready, waiting for opponent in room ${this.roomId}`);
        this.broadcast('server_event', {
          type: 'intro_sync_update',
          readyPlayers: Array.from(this.introReadyPlayers),
          waitingForOpponent: true
        } as ServerEvent);
        return;
      }

      if (!this.countdownInterval) {
        console.log(`[CombatRoom] All players ready / intro completed in room ${this.roomId}, starting 3-2-1 countdown`);
        this.beginThreeTwoOneCountdown();
      }
    }
  }

  private handleTogglePause(_client: Client) {
    const isBotMatch = this.hasBotOpponent || this.state.players.has('bot-ai-opponent');
    if (!isBotMatch || this.state.status !== 'in_progress' || this.matchEnded) return;
    this.state.isPaused = !this.state.isPaused;
    console.log(`[CombatRoom] Bot match pause state toggled to: ${this.state.isPaused}`);
  }

  private handlePlayerReady(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (!player || this.state.status !== 'waiting') return;

    player.ready = true;

    if (this.hasBotOpponent && this.state.players.has('bot-ai-opponent')) {
      const bot = this.state.players.get('bot-ai-opponent');
      if (bot) bot.ready = true;
    }

    let allReady = this.state.players.size >= 2;
    this.state.players.forEach((p) => {
      if (!p.ready) allReady = false;
    });

    if (allReady) {
      this.startCountdown();
    }
  }

  private startMatch() {
    this.state.status = 'in_progress';
    this.state.inputEnabled = true;
    this.state.remainingSeconds = this.matchDuration;
    this.matchStartedAt = Date.now();
    this.eventLog = [];

    console.log(`[COUNTDOWN_END] timestamp=${new Date().toISOString()} room=${this.roomId}`);
    console.log(`[FIGHT_START] timestamp=${new Date().toISOString()} map=${this.state.arenaId} room=${this.roomId}`);
    console.log(`[INPUT_CONTROL] enabled=true participant=human timestamp=${new Date().toISOString()}`);
    console.log(`[INPUT_CONTROL] enabled=true participant=bot timestamp=${new Date().toISOString()}`);

    this.broadcast('server_event', { type: 'match_start', countdownSeconds: 0 } as ServerEvent);

    if (this.hasBotOpponent) {
      this.startBotTypingLoop();
    }

    this.matchTimerInterval = setInterval(() => {
      if (this.state.isPaused) {
        this.matchStartedAt += 1000;
        return;
      }

      this.state.remainingSeconds--;

      const elapsedSec = Math.max(1, (Date.now() - this.matchStartedAt) / 1000);
      this.state.players.forEach((p, sId) => {
        const cs = this.combatStates.get(sId);
        if (cs) {
          const stats = calculateWpmAndAccuracy(cs, elapsedSec);
          p.acceptedWpm = stats.wpm;
          p.accuracy = stats.accuracy;
        }
      });

      if (this.state.remainingSeconds <= 0) {
        clearInterval(this.matchTimerInterval);
        if (this.botInterval) clearTimeout(this.botInterval);
        this.resolveTimeUp();
      }
    }, 1000);
  }

  private startBotTypingLoop() {
    const botSessionId = 'bot-ai-opponent';
    let seq = 0;
    let botStartTime = Date.now();
    let botKeyIndex = 0;
    let lastDifficulty = this.botDifficulty;

    let botJustMadeTypo = false;

    const scheduleNextKey = () => {
      if (this.matchEnded || this.state.status !== 'in_progress' || !this.state.inputEnabled) {
        if (this.botInterval) clearTimeout(this.botInterval);
        return;
      }

      if (this.state.isPaused) {
        botStartTime += 200;
        this.botInterval = setTimeout(scheduleNextKey, 200);
        return;
      }

      // Check if difficulty changed on the fly
      if (lastDifficulty !== this.botDifficulty) {
        lastDifficulty = this.botDifficulty;
        botStartTime = Date.now();
        botKeyIndex = 0;
        botJustMadeTypo = false;
      }

      const botCombat = this.combatStates.get(botSessionId);
      const botState = this.state.players.get(botSessionId);
      if (!botCombat || !botState) return;

      const currentWord = this.words[botCombat.activeWordIndex];
      if (!currentWord) return;

      const targetChar = currentWord[botCombat.wordTypedCharCount];
      if (!targetChar) return;

      if (!this.state.inputEnabled || this.state.status !== 'in_progress') {
        console.warn(`[BOT_INPUT_BLOCKED] Bot typing blocked: inputEnabled=${this.state.inputEnabled} timestamp=${new Date().toISOString()}`);
        return;
      }

      seq++;
      botKeyIndex++;

      let humanId = '';
      let humanCombat: PlayerCombatState | undefined;
      let humanWpm = 40;
      let humanAccuracy = 0.95;
      let humanHp = 200;

      this.combatStates.forEach((cs, sId) => {
        if (sId !== botSessionId) {
          humanId = sId;
          humanCombat = cs;
          humanHp = cs.health;
          const hState = this.state.players.get(sId);
          if (hState) {
            if (hState.acceptedWpm > 0) humanWpm = hState.acceptedWpm;
            if (hState.accuracy > 0) humanAccuracy = hState.accuracy / 100;
          }
        }
      });

      if (!humanCombat) return;

      const hpDiff = humanHp - botCombat.health;
      const botConfig = getBotDifficultyConfig(this.botDifficulty, humanWpm, humanAccuracy, hpDiff);

      // Determine accuracy roll for this keystroke
      const accuracyTarget = botConfig.accuracyMin === botConfig.accuracyMax
        ? botConfig.accuracyMin
        : botConfig.accuracyMin + Math.random() * (botConfig.accuracyMax - botConfig.accuracyMin);

      // Check if bot makes a mistake (never make consecutive typos on same character)
      let isTypo = false;
      if (!botJustMadeTypo && Math.random() > accuracyTarget) {
        isTypo = true;
        botJustMadeTypo = true;
      } else {
        botJustMadeTypo = false;
      }

      let keyToType = targetChar;
      if (isTypo) {
        const alphabet = 'abcdefghijklmnopqrstuvwxyz';
        const candidate = alphabet.replace(targetChar.toLowerCase(), '');
        keyToType = candidate[Math.floor(Math.random() * candidate.length)] || 'x';
      }

      console.log(`[BOT_KEY_TYPED] char=${keyToType} isTypo=${isTypo} target=${targetChar} timestamp=${new Date().toISOString()}`);

      const botHealthBefore = botCombat.health;
      const res = processKeyIntent(botCombat, humanCombat, keyToType, this.words, Date.now(), seq);

      if (!res.success) {
        // Prevent bot from taking self-inflicted damage on typos (bot health is strictly reduced by opponent hits)
        botCombat.health = botHealthBefore;
        botState.health = botHealthBefore;
        botState.combo = 0;
        this.broadcast('server_event', {
          type: 'key_error',
          playerId: botSessionId,
          seq,
          comboReset: true,
          wordIndex: botCombat.activeWordIndex,
          charIndex: botCombat.wordTypedCharCount,
          newHealth: botCombat.health
        } as ServerEvent);
      } else if (res.type === 'char_advanced') {
        botState.wordTypedCharCount = res.charIndex;
        this.broadcast('server_event', {
          type: 'key_accepted',
          playerId: botSessionId,
          seq,
          char: targetChar,
          wordIndex: res.wordIndex,
          charIndex: res.charIndex
        } as ServerEvent);
      } else if (res.type === 'word_completed') {
        botState.activeWordIndex = botCombat.activeWordIndex;
        botState.wordTypedCharCount = 0;
        botState.combo = res.newCombo;
        botState.highestCombo = botCombat.highestCombo;
        botState.wordsCompleted = botCombat.wordsCompleted;
        this.revealWordsUpTo(botCombat.activeWordIndex + MATCH_RULES.WORD_LOOKAHEAD_BUFFER);

        const humanState = this.state.players.get(humanId);
        if (humanState) {
          humanState.health = humanCombat.health;
        }

        this.broadcast('server_event', {
          type: 'word_completed',
          playerId: botSessionId,
          word: res.word,
          wordIndex: res.wordIndex,
          nextWordIndex: botCombat.activeWordIndex,
          nextCharIndex: botCombat.wordTypedCharCount,
          attackKind: res.attackKind,
          damage: res.damageDealt,
          newHealth: humanCombat.health,
          newCombo: res.newCombo,
          comboBonus: res.comboBonus,
          finisherTier: res.finisherTier
        } as ServerEvent);

        if (humanCombat.health <= 0) {
          if (this.botInterval) clearTimeout(this.botInterval);
          this.resolveKnockout(botSessionId);
          return;
        }
      }

      // Exact WPM calculation with drift-compensated scheduling
      // interval = 60000 / (targetWpm * 5) = 12000 / targetWpm
      const charIntervalMs = 12000 / botConfig.targetWpm;
      const nextExpectedTime = botStartTime + (botKeyIndex * charIntervalMs);
      const delayMs = Math.max(5, Math.round(nextExpectedTime - Date.now()));
      this.botInterval = setTimeout(scheduleNextKey, delayMs);
    };

    scheduleNextKey();
  }

  private handleKeyIntent(client: Client, seq: number, key: string, _clientTimeMs: number) {
    if (this.matchEnded || this.state.status !== 'in_progress' || !this.state.inputEnabled || this.state.isPaused) {
      console.warn(`[INPUT_BLOCKED] Key from ${client.sessionId} blocked: status=${this.state.status}, inputEnabled=${this.state.inputEnabled} timestamp=${new Date().toISOString()}`);
      return;
    }

    const pState = this.state.players.get(client.sessionId);
    const pCombat = this.combatStates.get(client.sessionId);

    let opponentId = '';
    let oppCombat: PlayerCombatState | undefined;
    this.combatStates.forEach((cs, id) => {
      if (id !== client.sessionId) {
        opponentId = id;
        oppCombat = cs;
      }
    });

    if (!oppCombat) {
      opponentId = 'dummy-opponent';
      oppCombat = createInitialPlayerCombatState('dummy-opponent');
    }

    if (!pState || !pCombat) return;

    const res = processKeyIntent(pCombat, oppCombat, key, this.words, Date.now(), seq, this.eventLog);

    if (!res.success) {
      if (res.comboReset) {
        pState.combo = 0;
      }
      pState.health = pCombat.health;

      if (res.reason === 'wrong_key') {
        this.broadcast('server_event', {
          type: 'key_error',
          playerId: client.sessionId,
          seq,
          comboReset: res.comboReset,
          wordIndex: pCombat.activeWordIndex,
          charIndex: pCombat.wordTypedCharCount,
          newHealth: pCombat.health
        } as ServerEvent);

        if (pCombat.health <= 0) {
          if (this.botInterval) clearTimeout(this.botInterval);
          this.resolveKnockout(opponentId);
        }
      }
      return;
    }

    if (res.type === 'char_advanced') {
      pState.wordTypedCharCount = res.charIndex;
      this.broadcast('server_event', {
        type: 'key_accepted',
        playerId: client.sessionId,
        seq,
        char: key,
        wordIndex: res.wordIndex,
        charIndex: res.charIndex
      } as ServerEvent);
    } else if (res.type === 'word_completed') {
      pState.activeWordIndex = pCombat.activeWordIndex;
      pState.wordTypedCharCount = 0;
      pState.combo = res.newCombo;
      pState.highestCombo = pCombat.highestCombo;
      pState.wordsCompleted = pCombat.wordsCompleted;
      this.revealWordsUpTo(pCombat.activeWordIndex + MATCH_RULES.WORD_LOOKAHEAD_BUFFER);

      const oppState = this.state.players.get(opponentId);
      if (oppState) {
        oppState.health = oppCombat.health;
      }

      this.broadcast('server_event', {
        type: 'word_completed',
        playerId: client.sessionId,
        word: res.word,
        wordIndex: res.wordIndex,
        nextWordIndex: pCombat.activeWordIndex,
        nextCharIndex: pCombat.wordTypedCharCount,
        attackKind: res.attackKind,
        damage: res.damageDealt,
        newHealth: oppCombat.health,
        newCombo: res.newCombo,
        comboBonus: res.comboBonus,
        finisherTier: res.finisherTier
      } as ServerEvent);

      if (oppCombat.health <= 0) {
        if (this.botInterval) clearTimeout(this.botInterval);
        this.resolveKnockout(client.sessionId);
      }
    }
  }

  private resolveKnockout(winnerSessionId: string) {
    if (this.matchEnded) return;
    this.endMatch(winnerSessionId, 'knockout');
  }

  private resolveTimeUp() {
    if (this.matchEnded) return;

    const players: Array<{ sessionId: string; health: number; acceptedWpm: number }> = [];
    this.state.players.forEach((p, sId) => {
      const cs = this.combatStates.get(sId);
      players.push({
        sessionId: sId,
        health: cs ? cs.health : p.health,
        acceptedWpm: p.acceptedWpm
      });
    });

    if (players.length < 2) {
      this.endMatch(players[0]?.sessionId, 'time');
      return;
    }

    const [p1, p2] = players;
    let winnerId: string | undefined;
    if (p1.health > p2.health) winnerId = p1.sessionId;
    else if (p2.health > p1.health) winnerId = p2.sessionId;
    else if (p1.acceptedWpm > p2.acceptedWpm) winnerId = p1.sessionId;
    else if (p2.acceptedWpm > p1.acceptedWpm) winnerId = p2.sessionId;

    this.endMatch(winnerId, 'time');
  }

  private resolveForfeit(disconnectedSessionId: string) {
    if (this.matchEnded) return;

    let winnerId: string | undefined = undefined;
    this.state.players.forEach((_p, sId) => {
      if (sId !== disconnectedSessionId) {
        winnerId = sId;
      }
    });

    this.endMatch(winnerId, 'forfeit');
  }

  private endMatch(winnerSessionId: string | undefined, reason: 'time' | 'knockout' | 'forfeit') {
    this.matchEnded = true;
    this.state.winnerSessionId = winnerSessionId || '';
    this.state.endReason = reason;

    if (this.matchTimerInterval) clearInterval(this.matchTimerInterval);
    if (this.botInterval) clearTimeout(this.botInterval);

    // Calculate ELO deltas strictly for verified, clean, ranked PvP matches
    const playersList: { sessionId: string; state: PlayerState }[] = [];
    this.state.players.forEach((p, sId) => {
      playersList.push({ sessionId: sId, state: p });
    });

    const mmrDeltas: Record<string, { delta: number; newMmr: number }> = {};
    const isBotMatch = this.hasBotOpponent || this.state.players.has('bot-ai-opponent');
    const isChallengeMatch = this.state.isChallenge;
    const hasUnverifiedOrBot = playersList.some(
      (p) =>
        p.state.isGuest ||
        !p.state.profileId ||
        p.state.profileId.startsWith('guest-') ||
        p.state.profileId.startsWith('bot-') ||
        !isValidUuid(p.state.profileId)
    );
    const isRankedMatch =
      !isBotMatch &&
      !isChallengeMatch &&
      this.integrityStatus !== 'flagged' &&
      playersList.length === 2 &&
      !hasUnverifiedOrBot;
    const matchMode: 'ranked' | 'bot' | 'challenge' = isBotMatch
      ? 'bot'
      : isRankedMatch
        ? 'ranked'
        : 'challenge';

    if (isRankedMatch) {
      const p1 = playersList[0];
      const p2 = playersList[1];

      let score1 = 0.5;
      if (winnerSessionId === p1.sessionId) {
        score1 = 1.0;
      } else if (winnerSessionId === p2.sessionId) {
        score1 = 0.0;
      }

      const isPlacement = isPlacementMatch(p1.state.matchesPlayed) || isPlacementMatch(p2.state.matchesPlayed);
      const elo = calculateElo(p1.state.mmr, p2.state.mmr, score1, isPlacement);

      mmrDeltas[p1.sessionId] = { delta: elo.deltaA, newMmr: elo.newRatingA };
      mmrDeltas[p2.sessionId] = { delta: elo.deltaB, newMmr: elo.newRatingB };
      p1.state.mmr = elo.newRatingA;
      p2.state.mmr = elo.newRatingB;
    } else {
      for (const p of playersList) {
        mmrDeltas[p.sessionId] = { delta: 0, newMmr: p.state.mmr };
      }
    }

    const playersPayload: any[] = [];
    this.state.players.forEach((p, sId) => {
      const isWinner = winnerSessionId === sId;
      const isDraw = !winnerSessionId;
      const eloInfo = mmrDeltas[sId] || { delta: 0, newMmr: p.mmr };
      p.mmr = eloInfo.newMmr;

      if (!p.isGuest && p.profileId && !p.profileId.startsWith('guest-') && !p.profileId.startsWith('bot-')) {
        playersPayload.push({
          profile_id: p.profileId,
          side: p.side,
          joined_at: this.playerJoinedAt.get(sId) || new Date(this.matchStartedAt || Date.now()).toISOString(),
          final_health: p.health,
          accepted_wpm: p.acceptedWpm,
          accuracy: p.accuracy,
          highest_combo: p.highestCombo,
          words_completed: p.wordsCompleted,
          result: isDraw ? 'draw' : isWinner ? 'win' : 'loss',
          mmr_delta: eloInfo.delta,
          new_mmr: eloInfo.newMmr
        });
      }
    });

    // Update room status to completed after player MMR values have been updated in state
    this.state.status = reason === 'forfeit' ? 'forfeit' : 'completed';

    const winnerPlayer = winnerSessionId ? this.state.players.get(winnerSessionId) : undefined;
    const winnerProfileId =
      winnerPlayer && !winnerPlayer.isGuest && winnerPlayer.profileId && !winnerPlayer.profileId.startsWith('guest-') && !winnerPlayer.profileId.startsWith('bot-')
        ? winnerPlayer.profileId
        : undefined;

    persistMatchResult({
      match: {
        id: this.state.matchId,
        rules_version: MATCH_RULES.RULES_VERSION,
        deck_seed: this.state.deckSeed,
        status: reason === 'forfeit' ? 'forfeit' : 'completed',
        started_at: new Date(this.matchStartedAt || Date.now()).toISOString(),
        ended_at: new Date().toISOString(),
        winner_profile_id: winnerProfileId,
        end_reason: reason,
        integrity_status: this.integrityStatus,
        is_ranked: isRankedMatch,
        match_mode: matchMode,
        is_bot_match: isBotMatch,
        bot_difficulty: this.botDifficulty
      },
      players: playersPayload,
      events: {
        event_version: '1.0',
        event_data: {
          content_version: CONTENT_VERSION,
          logs: this.eventLog
        }
      }
    });

    this.broadcast('server_event', {
      type: 'match_end',
      winnerSessionId,
      reason,
      summary: this.state.toJSON() as any,
      mmrDeltas
    } as any);
  }

  private handleRematchVote(client: Client, accepted: boolean) {
    if (!this.matchEnded) return;

    const player = this.state.players.get(client.sessionId);
    const displayName = player?.displayName || 'Opponent';

    if (!accepted) {
      if (this.rematchTimeout) {
        clearTimeout(this.rematchTimeout);
        this.rematchTimeout = undefined;
      }
      this.rematchVotes.clear();
      this.broadcast('server_event', {
        type: 'rematch_dismissed',
        reason: 'declined',
        declinedBy: displayName
      } as ServerEvent);
      return;
    }

    this.rematchVotes.set(client.sessionId, true);

    if (this.hasBotOpponent || this.state.players.has('bot-ai-opponent')) {
      this.rematchVotes.set('bot-ai-opponent', true);
    }

    let allAccepted = this.rematchVotes.size >= 2;
    this.state.players.forEach((_p, sId) => {
      if (!this.rematchVotes.get(sId)) {
        allAccepted = false;
      }
    });

    if (allAccepted) {
      if (this.rematchTimeout) {
        clearTimeout(this.rematchTimeout);
        this.rematchTimeout = undefined;
      }
      this.matchEnded = false;
      this.integrityStatus = 'normal';
      this.state.matchId = crypto.randomUUID();
      this.state.status = 'countdown';
      this.state.inputEnabled = false;
      this.state.remainingSeconds = this.matchDuration;
      this.state.countdownSeconds = 8;
      this.state.deckSeed = `deck-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

      this.generateRoomDeck();

      this.state.winnerSessionId = '';
      this.state.endReason = '';
      this.rematchVotes.clear();
      this.eventLog = [];
      this.introReadyPlayers.clear();

      this.state.players.forEach((p, sId) => {
        p.matchesPlayed = (p.matchesPlayed || 0) + 1;
        p.ready = true;
        p.introReady = false;
        p.health = MATCH_RULES.STARTING_HEALTH;
        p.activeWordIndex = 0;
        p.wordTypedCharCount = 0;
        p.combo = 0;
        p.acceptedWpm = 0;
        p.accuracy = 100;
        p.highestCombo = 0;
        p.wordsCompleted = 0;
        this.combatStates.set(sId, createInitialPlayerCombatState(sId));
        if (sId !== 'bot-ai-opponent') {
          this.antiCheat.set(sId, createAntiCheatSessionState());
        }
      });

      if (this.hasBotOpponent || this.state.players.has('bot-ai-opponent')) {
        const bot = this.state.players.get('bot-ai-opponent');
        if (bot) {
          bot.ready = true;
          bot.introReady = true;
        }
        this.introReadyPlayers.add('bot-ai-opponent');
      }

      this.startCountdown();
    } else {
      // Broadcast immediate rematch request notification to the other player
      this.broadcast('server_event', {
        type: 'rematch_request',
        requesterSessionId: client.sessionId,
        requesterDisplayName: displayName,
        timeoutSeconds: 20
      } as ServerEvent);

      // Start 20s timeout to dismiss if unaccepted
      if (this.rematchTimeout) clearTimeout(this.rematchTimeout);
      this.rematchTimeout = setTimeout(() => {
        if (this.rematchVotes.size < 2 && this.matchEnded) {
          console.log(`[CombatRoom] Rematch request timed out in room ${this.roomId}`);
          this.rematchVotes.clear();
          this.broadcast('server_event', {
            type: 'rematch_dismissed',
            reason: 'timeout'
          } as ServerEvent);
        }
      }, 20000);
    }
  }
}
