import { DurableObject } from 'cloudflare:workers';
import {
  generateSeededDeck,
  createInitialPlayerCombatState,
  processKeyIntent,
  calculateWpmAndAccuracy,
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
  DEFAULT_STARTING_MMR,
  getRankTierAndDivision,
  isPlacementMatch,
  type AntiCheatSessionState,
  type DeckDifficulty
} from '@keyfury/game-core';
import { ClientMessageSchema, ServerEvent } from '@keyfury/protocol';
import { CONTENT_VERSION } from '@keyfury/content';
import { Env, isValidUuid, persistMatchResult, verifyUserTokenAndFetchProfile } from './supabase.js';

export interface PlayerStateSnapshot {
  sessionId: string;
  profileId: string;
  displayName: string;
  side: 'left' | 'right';
  ready: boolean;
  health: number;
  activeWordIndex: number;
  wordTypedCharCount: number;
  combo: number;
  acceptedWpm: number;
  accuracy: number;
  highestCombo: number;
  wordsCompleted: number;
  connected: boolean;
  mmr: number;
  level: number;
  matchesPlayed: number;
  characterId: string;
  introReady: boolean;
  isGuest?: boolean;
}

export interface RoomStateSnapshot {
  matchId: string;
  status: 'waiting' | 'countdown' | 'in_progress' | 'completed' | 'forfeit';
  deckSeed: string;
  rulesVersion: string;
  countdownSeconds: number;
  remainingSeconds: number;
  matchDuration: number;
  players: Record<string, PlayerStateSnapshot>;
  words: string[];
  winnerSessionId: string;
  endReason?: 'time' | 'knockout' | 'forfeit' | 'disconnect' | 'draw';
  isChallenge: boolean;
  roomCode: string;
  isPaused: boolean;
  arenaId: string;
  inputEnabled: boolean;
  botDifficulty: BotDifficulty;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export class DuelRoomDO extends DurableObject<Env> {
  private sockets = new Map<string, WebSocket>();
  private combatStates = new Map<string, PlayerCombatState>();
  private fullDeck: string[] = [];
  private rateLimiter = new Map<string, { count: number; resetAt: number; violations: number }>();
  private pauseCooldown = new Map<string, number>();
  private antiCheat = new Map<string, AntiCheatSessionState>();
  private eventLog: CombatEventLog[] = [];
  private rematchVotes = new Map<string, boolean>();
  private introReadyPlayers = new Set<string>();
  private joinedAtBySession = new Map<string, string>();

  private roomId = '';
  private initialized = false;
  private hasBotOpponent = false;
  private botDifficulty: BotDifficulty = 'adaptive';
  private matchEnded = false;
  private matchStartedAt = 0;
  private integrityStatus: 'normal' | 'flagged' | 'forfeit' = 'normal';

  private countdownTimer?: ReturnType<typeof setInterval>;
  private matchTimer?: ReturnType<typeof setInterval>;
  private botTimer?: ReturnType<typeof setTimeout>;
  private rematchTimer?: ReturnType<typeof setTimeout>;
  private introFallbackTimer?: ReturnType<typeof setTimeout>;

  private state: RoomStateSnapshot = {
    matchId: crypto.randomUUID(),
    status: 'waiting',
    deckSeed: '',
    rulesVersion: MATCH_RULES.RULES_VERSION,
    countdownSeconds: 3,
    remainingSeconds: MATCH_RULES.MATCH_DURATION_SECONDS,
    matchDuration: MATCH_RULES.MATCH_DURATION_SECONDS,
    players: {},
    words: [],
    winnerSessionId: '',
    endReason: undefined,
    isChallenge: false,
    roomCode: '',
    isPaused: false,
    arenaId: DEFAULT_ARENA_ID,
    inputEnabled: false,
    botDifficulty: 'adaptive'
  };

  private getDeckDifficulty(): DeckDifficulty {
    if (this.hasBotOpponent) {
      if (this.botDifficulty === 'pro') return 'expert';
      if (this.botDifficulty === 'fighter') return 'advanced';
    }

    let maxMmr = DEFAULT_STARTING_MMR;
    for (const p of Object.values(this.state.players)) {
      if (p.mmr > maxMmr) maxMmr = p.mmr;
    }

    const { tier } = getRankTierAndDivision(maxMmr);
    // Platinum Tier (600+ MMR) & above unlock symbols and punctuation prompts
    if (tier === 'Platinum' || tier === 'Diamond' || tier === 'Master' || tier === 'Grandmaster') return 'expert';
    // Silver & Gold Tiers (200-599 MMR) get harder/longer English vocabulary words (NO symbols)
    if (tier === 'Silver' || tier === 'Gold') return 'advanced';
    // Bronze Tier (0-199 MMR) gets standard words
    return 'normal';
  }

  private generateRoomDeck(): void {
    this.fullDeck = generateSeededDeck(this.state.deckSeed, 150, this.getDeckDifficulty());
    this.state.words = this.fullDeck.slice(0, MATCH_RULES.WORD_LOOKAHEAD_BUFFER);
  }

  private revealWordsUpTo(targetCount: number): boolean {
    const clamped = Math.min(this.fullDeck.length, Math.max(MATCH_RULES.WORD_LOOKAHEAD_BUFFER, targetCount));
    if (clamped <= this.state.words.length) return false;
    this.state.words = this.fullDeck.slice(0, clamped);
    return true;
  }

  private initRoom(params: URLSearchParams): void {
    if (this.initialized) return;
    this.initialized = true;

    this.roomId = params.get('roomId') || this.ctx.id.toString().slice(0, 8);
    const isChallenge = params.get('isChallenge') === 'true';
    const withBot = params.get('withBot') === 'true';
    const botDiff = params.get('botDifficulty') as BotDifficulty | null;
    const arenaIdParam = params.get('arenaId');
    const durationParam = Number(params.get('matchDuration') || MATCH_RULES.MATCH_DURATION_SECONDS);

    if (botDiff && ['novice', 'fighter', 'pro', 'adaptive'].includes(botDiff)) {
      this.botDifficulty = botDiff;
    }
    this.state.botDifficulty = this.botDifficulty;

    this.hasBotOpponent = withBot;
    const duration = Math.min(120, Math.max(60, Number.isFinite(durationParam) ? durationParam : 60));

    this.state.isChallenge = isChallenge;
    this.state.matchDuration = duration;
    this.state.remainingSeconds = duration;
    this.state.roomCode = isChallenge ? generateRoomCode() : '';
    this.state.arenaId = (arenaIdParam && isValidArenaId(arenaIdParam))
      ? arenaIdParam
      : (isChallenge || withBot ? DEFAULT_ARENA_ID : getRandomArenaId());
    this.state.deckSeed = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    this.generateRoomDeck();
  }

  private broadcastState(): void {
    const payload = JSON.stringify({ kind: 'state', state: this.state });
    for (const ws of this.sockets.values()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private broadcastEvent(event: ServerEvent | Record<string, unknown>): void {
    const payload = JSON.stringify({ kind: 'server_event', event });
    for (const ws of this.sockets.values()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private sendTo(sessionId: string, data: unknown): void {
    const ws = this.sockets.get(sessionId);
    if (!ws) return;
    try {
      ws.send(JSON.stringify(data));
    } catch {
      // Ignore closed socket
    }
  }

  private async notifyMatchmaker(): Promise<void> {
    try {
      const mmId = this.env.MATCHMAKER.idFromName('global');
      const mm = this.env.MATCHMAKER.get(mmId);
      await mm.fetch('https://matchmaker/room-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: this.roomId,
          arenaId: this.state.arenaId,
          clients: this.sockets.size,
          maxClients: 2,
          isChallenge: this.state.isChallenge,
          withBot: this.hasBotOpponent,
          status: this.sockets.size === 0 ? 'disposed' : this.state.status
        })
      });
    } catch {
      // Non-fatal stats update
    }
  }

  private spawnBotOpponent(): void {
    const botSessionId = 'bot-ai-opponent';
    if (this.state.players[botSessionId]) return;

    const allChars = getAllCharacters();
    const humanChars = Object.values(this.state.players).map((p) => p.characterId.toLowerCase());
    const available = allChars.filter((c) => !humanChars.includes(c.id.toLowerCase()));
    const botChar = available.length > 0
      ? available[Math.floor(Math.random() * available.length)].id
      : DEFAULT_CHARACTER_ID;

    this.state.players[botSessionId] = {
      sessionId: botSessionId,
      profileId: 'bot-profile',
      displayName: 'Highland Bot AI',
      side: 'right',
      ready: true,
      health: MATCH_RULES.STARTING_HEALTH,
      activeWordIndex: 0,
      wordTypedCharCount: 0,
      combo: 0,
      acceptedWpm: 0,
      accuracy: 100,
      highestCombo: 0,
      wordsCompleted: 0,
      connected: true,
      mmr: DEFAULT_STARTING_MMR,
      level: 1,
      matchesPlayed: 0,
      characterId: botChar,
      introReady: true
    };
    this.combatStates.set(botSessionId, createInitialPlayerCombatState(botSessionId));
    this.introReadyPlayers.add(botSessionId);
  }

  private clearTimers(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = undefined;
    }
    if (this.matchTimer) {
      clearInterval(this.matchTimer);
      this.matchTimer = undefined;
    }
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = undefined;
    }
    if (this.rematchTimer) {
      clearTimeout(this.rematchTimer);
      this.rematchTimer = undefined;
    }
    if (this.introFallbackTimer) {
      clearTimeout(this.introFallbackTimer);
      this.introFallbackTimer = undefined;
    }
  }

  private startIntroSync(): void {
    this.generateRoomDeck();
    this.state.status = 'countdown';
    this.state.countdownSeconds = 3;
    this.state.inputEnabled = false;
    this.introReadyPlayers.clear();

    if (this.hasBotOpponent || this.state.players['bot-ai-opponent']) {
      this.introReadyPlayers.add('bot-ai-opponent');
      if (this.state.players['bot-ai-opponent']) {
        this.state.players['bot-ai-opponent'].introReady = true;
      }
    }

    this.broadcastState();
    this.broadcastEvent({
      type: 'intro_sync_update',
      readyPlayers: Array.from(this.introReadyPlayers),
      waitingForOpponent: true
    });

    if (this.introFallbackTimer) clearTimeout(this.introFallbackTimer);
    // Safety timeout (35s) only if a client fails to send skip_intro after loading assets
    this.introFallbackTimer = setTimeout(() => {
      if (this.state.status === 'countdown' && !this.countdownTimer && !this.matchEnded) {
        this.beginCountdown();
      }
    }, 35000);
  }

  private beginCountdown(): void {
    if (this.countdownTimer || this.state.status === 'in_progress' || this.matchEnded) return;
    if (this.introFallbackTimer) {
      clearTimeout(this.introFallbackTimer);
      this.introFallbackTimer = undefined;
    }

    this.state.countdownSeconds = 3;
    this.broadcastState();
    this.broadcastEvent({ type: 'match_start', countdownSeconds: this.state.countdownSeconds });

    this.countdownTimer = setInterval(() => {
      this.state.countdownSeconds -= 1;
      this.broadcastState();
      if (this.state.countdownSeconds <= 0) {
        if (this.countdownTimer) clearInterval(this.countdownTimer);
        this.countdownTimer = undefined;
        this.startMatch();
      }
    }, 1000);
  }

  private startMatch(): void {
    this.state.status = 'in_progress';
    this.state.inputEnabled = true;
    this.matchStartedAt = Date.now();
    this.broadcastState();

    this.matchTimer = setInterval(() => {
      if (this.state.isPaused || this.matchEnded) return;
      this.state.remainingSeconds = Math.max(0, this.state.remainingSeconds - 1);
      const elapsedSec = Math.max(1, (Date.now() - this.matchStartedAt) / 1000);
      for (const [sId, p] of Object.entries(this.state.players)) {
        const cs = this.combatStates.get(sId);
        if (cs) {
          const stats = calculateWpmAndAccuracy(cs, elapsedSec);
          p.acceptedWpm = stats.wpm;
          p.accuracy = stats.accuracy;
        }
      }
      this.broadcastState();

      if (this.state.remainingSeconds <= 0) {
        this.resolveTimeOut();
      }
    }, 1000);

    if (this.hasBotOpponent || this.state.players['bot-ai-opponent']) {
      this.startBotLoop();
    }
  }

  private startBotLoop(): void {
    const botSessionId = 'bot-ai-opponent';
    let botStartTime = Date.now();
    let botKeyIndex = 0;
    let lastDifficulty = this.botDifficulty;
    let botJustMadeTypo = false;

    const scheduleNextKey = () => {
      if (this.matchEnded || this.state.status !== 'in_progress') return;
      if (this.state.isPaused) {
        botStartTime += 200;
        this.botTimer = setTimeout(scheduleNextKey, 200);
        return;
      }

      if (lastDifficulty !== this.botDifficulty) {
        lastDifficulty = this.botDifficulty;
        botStartTime = Date.now();
        botKeyIndex = 0;
        botJustMadeTypo = false;
      }

      const botCombat = this.combatStates.get(botSessionId);
      const botState = this.state.players[botSessionId];
      if (!botCombat || !botState) return;

      const currentWord = this.fullDeck[botCombat.activeWordIndex];
      if (!currentWord) return;
      const targetChar = currentWord[botCombat.wordTypedCharCount];
      if (!targetChar) return;

      const humanEntry = Object.entries(this.state.players).find(([id]) => id !== botSessionId);
      if (!humanEntry) return;
      const [humanSessionId, humanState] = humanEntry;
      const humanCombat = this.combatStates.get(humanSessionId);
      if (!humanCombat) return;

      const botConfig = getBotDifficultyConfig(
        this.botDifficulty,
        humanState.acceptedWpm || 40,
        humanState.accuracy || 90,
        humanState.health - botCombat.health
      );

      const accuracyTarget =
        botConfig.accuracyMin === botConfig.accuracyMax
          ? botConfig.accuracyMin
          : botConfig.accuracyMin + Math.random() * (botConfig.accuracyMax - botConfig.accuracyMin);

      let keyToType = targetChar;
      if (!botJustMadeTypo && Math.random() > accuracyTarget) {
        botJustMadeTypo = true;
        const alphabet = 'abcdefghijklmnopqrstuvwxyz';
        keyToType = alphabet.replace(targetChar, '')[Math.floor(Math.random() * 25)] || 'x';
      } else {
        botJustMadeTypo = false;
      }

      botKeyIndex++;
      const botHealthBefore = botCombat.health;
      const res = processKeyIntent(botCombat, humanCombat, keyToType, this.fullDeck, Date.now(), botKeyIndex, this.eventLog);

      if (!res.success) {
        botCombat.health = botHealthBefore;
        botState.health = botHealthBefore;
        if (res.comboReset) botState.combo = 0;
        if (res.reason === 'wrong_key') {
          this.broadcastEvent({
            type: 'key_error',
            playerId: botSessionId,
            seq: botKeyIndex,
            comboReset: res.comboReset,
            wordIndex: botCombat.activeWordIndex,
            charIndex: botCombat.wordTypedCharCount,
            newHealth: botCombat.health
          });
        }
      } else if (res.type === 'char_advanced') {
        botState.wordTypedCharCount = res.charIndex;
        this.broadcastEvent({
          type: 'key_accepted',
          playerId: botSessionId,
          seq: botKeyIndex,
          char: keyToType,
          wordIndex: res.wordIndex,
          charIndex: res.charIndex
        });
      } else if (res.type === 'word_completed') {
        botState.activeWordIndex = botCombat.activeWordIndex;
        botState.wordTypedCharCount = 0;
        botState.combo = res.newCombo;
        botState.highestCombo = botCombat.highestCombo;
        botState.wordsCompleted = botCombat.wordsCompleted;
        humanState.health = humanCombat.health;

        const elapsedSec = Math.max(1, (Date.now() - this.matchStartedAt) / 1000);
        const stats = calculateWpmAndAccuracy(botCombat, elapsedSec);
        botState.acceptedWpm = stats.wpm;
        botState.accuracy = stats.accuracy;
        this.revealWordsUpTo(botCombat.activeWordIndex + MATCH_RULES.WORD_LOOKAHEAD_BUFFER);

        this.broadcastState();
        this.broadcastEvent({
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
        });

        if (humanCombat.health <= 0) {
          this.endMatch(botSessionId, 'knockout');
          return;
        }
      }

      const charIntervalMs = 12000 / botConfig.targetWpm;
      const nextExpectedTime = botStartTime + botKeyIndex * charIntervalMs;
      const delayMs = Math.max(40, nextExpectedTime - Date.now());
      this.botTimer = setTimeout(scheduleNextKey, delayMs);
    };

    this.botTimer = setTimeout(scheduleNextKey, 800);
  }

  private handleKeyIntent(sessionId: string, seq: number, key: string): void {
    if (this.matchEnded || this.state.status !== 'in_progress' || !this.state.inputEnabled || this.state.isPaused) {
      return;
    }

    const player = this.state.players[sessionId];
    const combat = this.combatStates.get(sessionId);
    const opponentEntry = Object.entries(this.state.players).find(([id]) => id !== sessionId);
    if (!player || !combat || !opponentEntry) return;

    const [oppSessionId, oppState] = opponentEntry;
    const oppCombat = this.combatStates.get(oppSessionId);
    if (!oppCombat) return;

    const res = processKeyIntent(combat, oppCombat, key, this.fullDeck, Date.now(), seq, this.eventLog);
    const elapsedSec = Math.max(1, (Date.now() - this.matchStartedAt) / 1000);

    if (!res.success) {
      player.health = combat.health;
      if (res.comboReset) player.combo = 0;
      const stats = calculateWpmAndAccuracy(combat, elapsedSec);
      player.acceptedWpm = stats.wpm;
      player.accuracy = stats.accuracy;
      this.revealWordsUpTo(combat.activeWordIndex + MATCH_RULES.WORD_LOOKAHEAD_BUFFER);

      this.broadcastState();
      if (res.reason === 'wrong_key') {
        this.broadcastEvent({
          type: 'key_error',
          playerId: sessionId,
          seq,
          comboReset: res.comboReset,
          wordIndex: combat.activeWordIndex,
          charIndex: combat.wordTypedCharCount,
          newHealth: combat.health
        });

        if (combat.health <= 0) {
          this.endMatch(oppSessionId, 'knockout');
        }
      }
      return;
    }

    if (res.type === 'char_advanced') {
      player.wordTypedCharCount = res.charIndex;
      this.broadcastEvent({
        type: 'key_accepted',
        playerId: sessionId,
        seq,
        char: key,
        wordIndex: res.wordIndex,
        charIndex: res.charIndex
      });
      return;
    }

    if (res.type === 'word_completed') {
      player.activeWordIndex = combat.activeWordIndex;
      player.wordTypedCharCount = 0;
      player.combo = res.newCombo;
      player.highestCombo = combat.highestCombo;
      player.wordsCompleted = combat.wordsCompleted;
      oppState.health = oppCombat.health;

      const stats = calculateWpmAndAccuracy(combat, elapsedSec);
      player.acceptedWpm = stats.wpm;
      player.accuracy = stats.accuracy;
      this.revealWordsUpTo(combat.activeWordIndex + MATCH_RULES.WORD_LOOKAHEAD_BUFFER);

      this.broadcastState();
      this.broadcastEvent({
        type: 'word_completed',
        playerId: sessionId,
        word: res.word,
        wordIndex: res.wordIndex,
        nextWordIndex: combat.activeWordIndex,
        nextCharIndex: combat.wordTypedCharCount,
        attackKind: res.attackKind,
        damage: res.damageDealt,
        newHealth: oppCombat.health,
        newCombo: res.newCombo,
        comboBonus: res.comboBonus,
        finisherTier: res.finisherTier
      });

      if (oppCombat.health <= 0) {
        this.endMatch(sessionId, 'knockout');
      }
    }
  }

  private resolveTimeOut(): void {
    if (this.matchEnded) return;

    const players = Object.values(this.state.players).map((p) => {
      const cs = this.combatStates.get(p.sessionId);
      return {
        sessionId: p.sessionId,
        health: cs ? cs.health : p.health,
        acceptedWpm: p.acceptedWpm
      };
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

  private async endMatch(winnerSessionId: string | undefined, reason: 'time' | 'knockout' | 'forfeit'): Promise<void> {
    if (this.matchEnded) return;
    this.matchEnded = true;
    this.clearTimers();

    this.state.inputEnabled = false;
    this.state.winnerSessionId = winnerSessionId || '';
    this.state.endReason = reason;
    this.state.status = reason === 'forfeit' ? 'forfeit' : 'completed';

    const playersList = Object.values(this.state.players);
    const mmrDeltas: Record<string, { delta: number; newMmr: number }> = {};

    const isBotMatch = this.hasBotOpponent || Boolean(this.state.players['bot-ai-opponent']);
    const hasUnverifiedOrBot = playersList.some(
      (p) =>
        p.isGuest ||
        !p.profileId ||
        p.profileId.startsWith('guest-') ||
        p.profileId.startsWith('bot-') ||
        !isValidUuid(p.profileId)
    );
    const isRankedMatch =
      !isBotMatch &&
      !this.state.isChallenge &&
      this.integrityStatus !== 'flagged' &&
      playersList.length === 2 &&
      !hasUnverifiedOrBot;

    const matchMode: 'ranked' | 'bot' | 'challenge' = isBotMatch
      ? 'bot'
      : isRankedMatch
        ? 'ranked'
        : 'challenge';

    if (isRankedMatch) {
      const [p1, p2] = playersList;
      let score1 = 0.5;
      if (winnerSessionId === p1.sessionId) score1 = 1.0;
      else if (winnerSessionId === p2.sessionId) score1 = 0.0;

      const isPlacement = isPlacementMatch(p1.matchesPlayed) || isPlacementMatch(p2.matchesPlayed);
      const elo = calculateElo(p1.mmr, p2.mmr, score1, isPlacement);
      mmrDeltas[p1.sessionId] = { delta: elo.deltaA, newMmr: elo.newRatingA };
      mmrDeltas[p2.sessionId] = { delta: elo.deltaB, newMmr: elo.newRatingB };
      p1.mmr = elo.newRatingA;
      p2.mmr = elo.newRatingB;
    } else {
      for (const p of playersList) {
        mmrDeltas[p.sessionId] = { delta: 0, newMmr: p.mmr };
      }
    }

    if (this.integrityStatus !== 'flagged') {
      for (const p of playersList) {
        if (p.sessionId !== 'bot-ai-opponent' && !p.profileId.startsWith('bot-')) {
          p.matchesPlayed += 1;
        }
      }
    }

    const playersPayload = playersList
      .filter((p) => !p.isGuest && p.profileId && !p.profileId.startsWith('guest-') && !p.profileId.startsWith('bot-'))
      .map((p) => {
        const isWinner = winnerSessionId === p.sessionId;
        const isDraw = !winnerSessionId;
        const eloInfo = mmrDeltas[p.sessionId] || { delta: 0, newMmr: p.mmr };

        return {
          profile_id: p.profileId,
          side: p.side,
          joined_at: this.joinedAtBySession.get(p.sessionId) || new Date(this.matchStartedAt || Date.now()).toISOString(),
          final_health: p.health,
          accepted_wpm: p.acceptedWpm,
          accuracy: p.accuracy,
          highest_combo: p.highestCombo,
          words_completed: p.wordsCompleted,
          result: (isDraw ? 'draw' : isWinner ? 'win' : 'loss') as 'win' | 'loss' | 'draw',
          mmr_delta: eloInfo.delta,
          new_mmr: eloInfo.newMmr
        };
      });

    const winnerProfileId = winnerSessionId ? this.state.players[winnerSessionId]?.profileId : undefined;

    this.ctx.waitUntil(
      persistMatchResult(this.env, {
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
          is_bot_match: isBotMatch,
          match_mode: matchMode,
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
      })
    );

    this.broadcastState();
    this.broadcastEvent({
      type: 'match_end',
      winnerSessionId,
      reason,
      summary: this.state,
      mmrDeltas
    } as Record<string, unknown>);
    this.ctx.waitUntil(this.notifyMatchmaker());
  }

  private resetForRematch(): void {
    this.clearTimers();
    this.matchEnded = false;
    this.integrityStatus = 'normal';
    this.eventLog = [];
    this.rematchVotes.clear();

    this.state.matchId = crypto.randomUUID();
    this.state.winnerSessionId = '';
    this.state.endReason = undefined;
    this.state.remainingSeconds = this.state.matchDuration;
    this.state.isPaused = false;
    this.state.deckSeed = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    this.generateRoomDeck();

    for (const [sId, p] of Object.entries(this.state.players)) {
      p.health = MATCH_RULES.STARTING_HEALTH;
      p.activeWordIndex = 0;
      p.wordTypedCharCount = 0;
      p.combo = 0;
      p.acceptedWpm = 0;
      p.accuracy = 100;
      p.highestCombo = 0;
      p.wordsCompleted = 0;
      p.ready = true;
      p.introReady = sId === 'bot-ai-opponent';
      this.combatStates.set(sId, createInitialPlayerCombatState(sId));
      if (sId !== 'bot-ai-opponent') {
        this.antiCheat.set(sId, createAntiCheatSessionState());
      }
    }

    this.startIntroSync();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    this.initRoom(url.searchParams);

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const humanCount = Object.keys(this.state.players).filter((id) => id !== 'bot-ai-opponent').length;
    if (humanCount >= 2 || (this.hasBotOpponent && humanCount >= 1)) {
      return new Response('Room is full', { status: 409 });
    }

    // Verify JWT token before accepting WebSocket connection; never trust profileId or mmr from query params
    const authHeader = request.headers.get('Authorization');
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const queryToken = url.searchParams.get('token')?.trim() || undefined;
    const token = headerToken || queryToken;

    const sessionId = crypto.randomUUID().slice(0, 12);
    let profileId = `guest-${sessionId}`;
    let mmr = DEFAULT_STARTING_MMR;
    let matchesPlayed = 0;
    let verifiedDisplayName: string | undefined;
    let isGuest = true;

    if (token) {
      const verified = await verifyUserTokenAndFetchProfile(this.env, token);
      if (!verified.valid || !verified.profileId) {
        return new Response('Unauthorized: Invalid JWT token', { status: 401 });
      }
      profileId = verified.profileId;
      mmr = verified.mmr;
      matchesPlayed = verified.matchesPlayed;
      verifiedDisplayName = verified.displayName;
      isGuest = Boolean(verified.isGuest);
    }

    const explicitRanked = url.searchParams.get('isRanked') === 'true' || url.searchParams.get('mode') === 'ranked';
    if (explicitRanked && isGuest) {
      return new Response('Forbidden: Signed-in account required for ranked matches', { status: 403 });
    }

    // Prevent self-match / duplicate profile farming inside the same room
    const duplicateProfile = Object.values(this.state.players).some((p) => p.profileId === profileId);
    if (duplicateProfile) {
      return new Response('Duplicate profile already in room', { status: 409 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    this.sockets.set(sessionId, server);
    this.antiCheat.set(sessionId, createAntiCheatSessionState());

    const side: 'left' | 'right' = Object.keys(this.state.players).length === 0 ? 'left' : 'right';
    const rawName = (url.searchParams.get('displayName') || verifiedDisplayName || `Warrior-${sessionId.slice(0, 4)}`).trim();
    const displayName = rawName.slice(0, 32) || `Warrior-${sessionId.slice(0, 4)}`;
    const level = Math.max(1, Math.floor(mmr / 200));
    const rawCharId = url.searchParams.get('characterId');
    const characterId = isValidCharacterId(rawCharId) ? rawCharId : DEFAULT_CHARACTER_ID;

    this.state.players[sessionId] = {
      sessionId,
      profileId,
      displayName,
      side,
      ready: false,
      health: MATCH_RULES.STARTING_HEALTH,
      activeWordIndex: 0,
      wordTypedCharCount: 0,
      combo: 0,
      acceptedWpm: 0,
      accuracy: 100,
      highestCombo: 0,
      wordsCompleted: 0,
      connected: true,
      mmr,
      level,
      matchesPlayed,
      characterId,
      introReady: false,
      isGuest
    };
    this.combatStates.set(sessionId, createInitialPlayerCombatState(sessionId));
    this.joinedAtBySession.set(sessionId, new Date().toISOString());

    if (this.hasBotOpponent) {
      this.spawnBotOpponent();
    }

    // Send initial handshake to the joining client
    this.sendTo(sessionId, {
      kind: 'welcome',
      sessionId,
      roomId: this.roomId,
      state: this.state
    });
    this.broadcastState();
    this.ctx.waitUntil(this.notifyMatchmaker());

    server.addEventListener('message', (ev) => {
      try {
        const now = Date.now();
        let rl = this.rateLimiter.get(sessionId);
        if (!rl || now > rl.resetAt) {
          rl = { count: 0, resetAt: now + 1000, violations: rl?.violations || 0 };
          this.rateLimiter.set(sessionId, rl);
        }
        rl.count++;
        if (rl.count > MATCH_RULES.MAX_INPUTS_PER_SECOND) {
          rl.violations++;
          if (rl.violations > 5) {
            this.integrityStatus = 'flagged';
          }
          const combat = this.combatStates.get(sessionId);
          this.sendTo(sessionId, {
            kind: 'server_event',
            event: {
              type: 'key_error',
              playerId: sessionId,
              seq: 0,
              comboReset: false,
              wordIndex: combat?.activeWordIndex ?? 0,
              charIndex: combat?.wordTypedCharCount ?? 0
            }
          });
          return;
        }

        const raw = typeof ev.data === 'string' ? JSON.parse(ev.data) : null;
        if (!raw) return;

        const parsed = ClientMessageSchema.safeParse({
          type: raw.type,
          ...(raw.payload || {})
        });
        if (!parsed.success) return;

        const msg = parsed.data;
        if (msg.type === 'key_intent') {
          if (this.matchEnded || this.state.status !== 'in_progress' || !this.state.inputEnabled || this.state.isPaused) {
            return;
          }
          const acState = this.antiCheat.get(sessionId) || createAntiCheatSessionState();
          this.antiCheat.set(sessionId, acState);
          const acRes = evaluateKeystrokeAntiCheat(acState, now);
          if (!acRes.allowed) {
            this.integrityStatus = 'flagged';
            console.warn(`[CF AntiCheat] Rejected key_intent from ${sessionId}: ${acRes.reason}`);
            const combat = this.combatStates.get(sessionId);
            this.sendTo(sessionId, {
              kind: 'server_event',
              event: {
                type: 'key_error',
                playerId: sessionId,
                seq: msg.seq,
                comboReset: true,
                wordIndex: combat?.activeWordIndex ?? 0,
                charIndex: combat?.wordTypedCharCount ?? 0
              }
            });
            if (acRes.shouldForfeit) {
              const oppId = Object.keys(this.state.players).find((id) => id !== sessionId);
              this.endMatch(oppId, 'forfeit');
            }
            return;
          }
          this.handleKeyIntent(sessionId, msg.seq, msg.key);
        } else if (msg.type === 'ready') {
          const p = this.state.players[sessionId];
          if (p && this.state.status === 'waiting') p.ready = true;
          this.broadcastState();

          const allPlayers = Object.values(this.state.players);
          if (allPlayers.length === 2 && allPlayers.every((pl) => pl.ready) && this.state.status === 'waiting') {
            this.startIntroSync();
          }
        } else if (msg.type === 'skip_intro') {
          if (this.state.status !== 'countdown') return;
          this.introReadyPlayers.add(sessionId);
          if (this.state.players[sessionId]) {
            this.state.players[sessionId].introReady = true;
          }
          const allReady = Object.keys(this.state.players).every((id) => this.introReadyPlayers.has(id));
          this.broadcastEvent({
            type: 'intro_sync_update',
            readyPlayers: Array.from(this.introReadyPlayers),
            waitingForOpponent: !allReady
          });
          if (allReady && this.state.status === 'countdown') {
            this.beginCountdown();
          }
        } else if (msg.type === 'toggle_pause') {
          // Pause is strictly limited to practice vs AI bot matches with cooldown
          if (!this.hasBotOpponent || this.state.status !== 'in_progress' || this.matchEnded) return;
          const lastPause = this.pauseCooldown.get(sessionId) || 0;
          if (now - lastPause < 250) return;
          this.pauseCooldown.set(sessionId, now);
          this.state.isPaused = !this.state.isPaused;
          this.broadcastState();
        } else if (msg.type === 'update_options') {
          if (msg.botDifficulty && this.hasBotOpponent && ['novice', 'fighter', 'pro', 'adaptive'].includes(msg.botDifficulty)) {
            this.botDifficulty = msg.botDifficulty;
            this.state.botDifficulty = msg.botDifficulty;
            this.broadcastEvent({ type: 'options_updated', botDifficulty: msg.botDifficulty });
          }
          if (msg.arenaId && this.state.status === 'waiting') {
            const player = this.state.players[sessionId];
            if (player && player.side === 'left' && isValidArenaId(msg.arenaId)) {
              this.state.arenaId = msg.arenaId;
            }
          }
          if (msg.characterId && (this.state.status === 'waiting' || this.state.status === 'countdown')) {
            const player = this.state.players[sessionId];
            if (player && isValidCharacterId(msg.characterId)) {
              player.characterId = msg.characterId;
            }
          }
          this.broadcastState();
        } else if (msg.type === 'rematch_vote') {
          if (!this.matchEnded) return;
          if (!msg.accepted) {
            if (this.rematchTimer) {
              clearTimeout(this.rematchTimer);
              this.rematchTimer = undefined;
            }
            this.rematchVotes.clear();
            this.broadcastEvent({
              type: 'rematch_dismissed',
              reason: 'declined',
              declinedBy: this.state.players[sessionId]?.displayName
            });
            return;
          }
          this.rematchVotes.set(sessionId, true);
          if (this.hasBotOpponent || this.state.players['bot-ai-opponent']) {
            this.rematchVotes.set('bot-ai-opponent', true);
          }
          const votesObj = Object.fromEntries(this.rematchVotes.entries());
          this.broadcastEvent({ type: 'rematch_update', votes: votesObj });

          const playerIds = Object.keys(this.state.players);
          const allAccepted = playerIds.length >= 2 && playerIds.every((id) => Boolean(this.rematchVotes.get(id)));
          if (allAccepted) {
            if (this.rematchTimer) {
              clearTimeout(this.rematchTimer);
              this.rematchTimer = undefined;
            }
            this.resetForRematch();
          } else {
            this.broadcastEvent({
              type: 'rematch_request',
              requesterSessionId: sessionId,
              requesterDisplayName: this.state.players[sessionId]?.displayName || 'Opponent',
              timeoutSeconds: 20
            });
            if (this.rematchTimer) clearTimeout(this.rematchTimer);
            this.rematchTimer = setTimeout(() => {
              if (this.rematchVotes.size < 2 && this.matchEnded) {
                this.rematchVotes.clear();
                this.broadcastEvent({
                  type: 'rematch_dismissed',
                  reason: 'timeout'
                });
              }
            }, 20000);
          }
        } else if (msg.type === 'leave_match') {
          server.close(1000, 'leave_match');
        }
      } catch {
        // Ignore malformed messages
      }
    });

    server.addEventListener('close', () => {
      this.sockets.delete(sessionId);
      this.rateLimiter.delete(sessionId);
      this.pauseCooldown.delete(sessionId);
      this.antiCheat.delete(sessionId);
      const p = this.state.players[sessionId];
      if (p) p.connected = false;

      if (this.state.status === 'in_progress' && !this.matchEnded) {
        const oppId = Object.keys(this.state.players).find((id) => id !== sessionId);
        this.endMatch(oppId, 'forfeit');
      } else if (this.state.status === 'waiting' || this.state.status === 'countdown') {
        if (this.countdownTimer) {
          clearInterval(this.countdownTimer);
          this.countdownTimer = undefined;
        }
        delete this.state.players[sessionId];
        this.combatStates.delete(sessionId);
        this.introReadyPlayers.delete(sessionId);
        this.joinedAtBySession.delete(sessionId);
        this.state.status = 'waiting';
        this.state.inputEnabled = false;
        for (const pl of Object.values(this.state.players)) {
          if (pl.sessionId !== 'bot-ai-opponent') pl.ready = false;
          pl.introReady = pl.sessionId === 'bot-ai-opponent';
        }
        this.broadcastEvent({ type: 'player_disconnect', playerId: sessionId, gracePeriodSeconds: 0 });
        this.broadcastState();
      }

      if (this.sockets.size === 0) {
        this.clearTimers();
      }
      this.ctx.waitUntil(this.notifyMatchmaker());
    });

    return new Response(null, { status: 101, webSocket: client });
  }
}
