import React, { useState, useEffect } from 'react';
import { Room } from 'colyseus.js';
import {
  Swords,
  Shield,
  Trophy,
  Users,
  User,
  Settings,
  Volume2,
  VolumeX,
  Sparkles,
  Bot,
  Link,
  Copy,
  Check,
  Crown,
  Search,
  RefreshCw,
  LogIn,
  LogOut,
  Compass,
  AlertCircle,
  Play
} from 'lucide-react';
import {
  CharacterId,
  getAllCharacters,
  getCharacterDefinition,
  ArenaId,
  getAllArenas,
  getArenaDefinition
} from '@keyfury/game-core';
import {
  GuestProfile,
  UserProfile,
  MatchHistoryItem,
  updateUserProfile,
  getGlobalLeaderboard,
  getMatchHistory,
  signOut
} from '../../lib/supabase';
import { soundManager } from '../../audio/SoundManager';
import { RankBadge, getRankTier, RankTier, DEFAULT_STARTING_MMR } from '../ranked/RankBadge';
import { CHARACTER_PORTRAITS } from '../../assets/characters';
import { ARENA_BACKGROUNDS } from '../../assets/arenas';
import { getCleanArenaName } from '../arena/ArenaSelectModal';
import {
  FriendItem,
  FriendRequestItem,
  ChallengeInvite,
  fetchFriendsList,
  fetchFriendRequests,
  sendFriendRequest,
  acceptFriendRequest,
  declineOrCancelFriendRequest,
  subscribeToFriendshipUpdates
} from '../../lib/friends';
import { formatWarriorId } from '../../lib/warriorId';

export type MobileTab = 'battle' | 'loadout' | 'friends' | 'ranks' | 'profile';

interface MobileGameDashboardProps {
  guest: GuestProfile;
  userProfile?: UserProfile | null;
  selectedCharacter: CharacterId;
  onSelectCharacter: (charId: CharacterId) => void;
  selectedArena: ArenaId;
  onSelectArena: (arenaId: ArenaId) => void;
  onOpenCharacterModal: () => void;
  onOpenArenaModal: () => void;
  onOpenAuth: (mode?: 'login' | 'register' | 'link_id') => void;
  // Matchmaking actions
  onInitiateQuickDuel: () => void;
  onInitiateBotDuel: (diff: 'novice' | 'fighter' | 'pro' | 'adaptive') => void;
  onInitiateCreateChallenge: () => void;
  onJoinChallenge: (code: string) => void;
  onDirectChallengeFriend: (friend: FriendItem) => void;
  onAcceptIncomingChallenge: (invite: ChallengeInvite) => void;
  onDeclineIncomingChallenge: (invite: ChallengeInvite) => void;
  // Matchmaking state
  mode: 'select' | 'quick' | 'challenge' | 'bot';
  room: Room | null;
  roomCode: string;
  opponentName: string | null;
  queueElapsed: number;
  mmrTolerance: number;
  isReady: boolean;
  onToggleReady: () => void;
  onCancelQueue: () => void;
  serverWarming: boolean;
  errorMsg: string | null;
  liveStats: { onlineWarriors: number; activeDuels: number };
  onlineUserIds: Set<string>;
  incomingChallenge: ChallengeInvite | null;
  mapCounts: Record<string, number>;
  onProfileUpdated?: () => void;
}

export const MobileGameDashboard: React.FC<MobileGameDashboardProps> = ({
  guest,
  userProfile,
  selectedCharacter,
  onSelectCharacter,
  selectedArena,
  onSelectArena,
  onOpenCharacterModal: _onOpenCharacterModal,
  onOpenArenaModal: _onOpenArenaModal,
  onOpenAuth,
  onInitiateQuickDuel,
  onInitiateBotDuel,
  onInitiateCreateChallenge,
  onJoinChallenge,
  onDirectChallengeFriend,
  onAcceptIncomingChallenge,
  onDeclineIncomingChallenge,
  mode,
  room: _room,
  roomCode,
  opponentName,
  queueElapsed,
  mmrTolerance,
  isReady,
  onToggleReady,
  onCancelQueue,
  serverWarming,
  errorMsg,
  liveStats,
  onlineUserIds,
  incomingChallenge,
  mapCounts: _mapCounts,
  onProfileUpdated
}) => {
  const activeUser = userProfile && !userProfile.isGuest ? userProfile : userProfile || guest;
  const warriorMmr = Math.max(0, activeUser.mmr ?? DEFAULT_STARTING_MMR);
  const warriorTier = activeUser.rankTier || getRankTier(warriorMmr);

  // Tabs
  const [activeTab, setActiveTab] = useState<MobileTab>('battle');
  const [muted, setMuted] = useState<boolean>(() => soundManager.isMuted());

  // Loadout sub-segment
  const [loadoutSegment, setLoadoutSegment] = useState<'champions' | 'arenas'>('champions');
  const [botDifficulty, setBotDifficulty] = useState<'novice' | 'fighter' | 'pro' | 'adaptive'>('adaptive');
  const [inputRoomCode, setInputRoomCode] = useState<string>('');
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState<boolean>(false);

  // Friends tab state
  const [friendsSubTab, setFriendsSubTab] = useState<'friends' | 'requests' | 'add'>('friends');
  const [friendsList, setFriendsList] = useState<FriendItem[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [addFriendQuery, setAddFriendQuery] = useState<string>('');
  const [friendsActionMsg, setFriendsActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Leaderboard tab state
  const [leaderboardList, setLeaderboardList] = useState<UserProfile[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);
  const [tierFilter, setTierFilter] = useState<'All' | RankTier>('All');
  const [searchWarrior, setSearchWarrior] = useState<string>('');
  const [matchHistory, setMatchHistory] = useState<MatchHistoryItem[]>([]);

  // Sound toggle
  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    soundManager.setMuted(next);
  };

  // Friends loader
  const loadFriendsData = async () => {
    if (!activeUser?.id) return;
    try {
      const [fl, fr] = await Promise.all([
        fetchFriendsList(activeUser.id, onlineUserIds),
        fetchFriendRequests(activeUser.id)
      ]);
      setFriendsList(fl);
      setFriendRequests(fr);
    } catch (_e) {}
  };

  useEffect(() => {
    if (!activeUser?.id) return;
    loadFriendsData();
    const unsub = subscribeToFriendshipUpdates(activeUser.id, loadFriendsData);
    return () => unsub();
  }, [activeUser.id, onlineUserIds]);

  // Leaderboard & Profile history loader
  useEffect(() => {
    if (activeTab === 'ranks') {
      setLeaderboardLoading(true);
      getGlobalLeaderboard(50).then((data) => {
        setLeaderboardList(data);
        setLeaderboardLoading(false);
      });
    } else if (activeTab === 'profile' && activeUser?.id) {
      getMatchHistory(activeUser.id, 20).then((hist) => {
        setMatchHistory(hist);
      }).catch(() => {});
    }
  }, [activeTab, activeUser?.id]);

  const handleCopyId = () => {
    soundManager.playClick();
    const warriorCode = formatWarriorId(activeUser.id);
    navigator.clipboard.writeText(warriorCode);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCopyRoomCode = () => {
    soundManager.playClick();
    const url = `${window.location.origin}?room=${roomCode}`;
    navigator.clipboard.writeText(url);
    setCopiedRoomCode(true);
    setTimeout(() => setCopiedRoomCode(false), 2000);
  };

  const handleSendFriendReq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addFriendQuery.trim()) return;
    soundManager.playClick();
    const res = await sendFriendRequest(activeUser.id, addFriendQuery);
    if (res.success) {
      setFriendsActionMsg({ type: 'success', text: res.message });
      setAddFriendQuery('');
      loadFriendsData();
    } else {
      setFriendsActionMsg({ type: 'error', text: res.message });
    }
  };

  const handleLogout = async () => {
    soundManager.playClick();
    await signOut();
    window.location.reload();
  };

  const allCharacters = getAllCharacters();
  const allArenas = getAllArenas();
  const focusedFighter = getCharacterDefinition(selectedCharacter);
  const focusedArenaDef = getArenaDefinition(selectedArena);

  return (
    <div className="mobile-dashboard-shell">
      {/* 1. TOP COMBAT STATUS BAR (52px) */}
      <header className="mobile-top-hud">
        {/* Left: Player identity & rank */}
        <div className="mobile-hud-player" onClick={() => setActiveTab('profile')}>
          <div className="mobile-hud-avatar-wrap">
            <img
              src={activeUser.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(activeUser.displayName)}`}
              alt={activeUser.displayName}
              className="mobile-hud-avatar"
            />
          </div>
          <div className="mobile-hud-info">
            <div className="mobile-hud-name-row">
              <span className="mobile-hud-name">{activeUser.displayName}</span>
              {activeUser.isGuest && <span className="mobile-guest-tag">GUEST</span>}
            </div>
            <div className="mobile-hud-rank-pill">
              <RankBadge tier={warriorTier} rating={warriorMmr} size="sm" showRating />
            </div>
          </div>
        </div>

        {/* Right: Live online server pill & quick action buttons */}
        <div className="mobile-hud-actions">
          <div className="mobile-live-pill" title="Real-time Online Players">
            <span className="mobile-live-dot" />
            <span className="mobile-live-count">{liveStats.onlineWarriors} Online</span>
          </div>

          <button
            type="button"
            className="mobile-hud-icon-btn"
            onClick={toggleSound}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX size={16} color="#f43f5e" /> : <Volume2 size={16} color="#38bdf8" />}
          </button>

          {activeUser.isGuest && (
            <button
              type="button"
              className="mobile-hud-login-btn"
              onClick={() => onOpenAuth('login')}
            >
              <LogIn size={13} />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </header>

      {/* Real-time Incoming Challenge Toast Banner */}
      {incomingChallenge && (
        <div className="mobile-incoming-challenge-toast">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="mobile-pulse-sword">⚔️</span>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: '#38bdf8' }}>
                DUEL INVITE FROM {incomingChallenge.senderName.toUpperCase()}!
              </div>
              <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                {incomingChallenge.matchDuration}s Blitz Duel
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className="mobile-toast-accept-btn"
              onClick={() => onAcceptIncomingChallenge(incomingChallenge)}
            >
              Accept
            </button>
            <button
              type="button"
              className="mobile-toast-decline-btn"
              onClick={() => onDeclineIncomingChallenge(incomingChallenge)}
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* 2. CENTER STAGE (Fixed Height, No Page Scroll) */}
      <main className="mobile-center-stage">
        {/* ========================================================================= */}
        {/* TAB 1: BATTLE (Main Combat Dashboard) */}
        {/* ========================================================================= */}
        {activeTab === 'battle' && (
          <div className="mobile-tab-content">
            {/* Server warming / error banners */}
            {serverWarming && (
              <div className="mobile-alert-banner warning">
                <RefreshCw size={15} className="spin" />
                <span>Connecting to Colyseus Arena server...</span>
              </div>
            )}
            {errorMsg && (
              <div className="mobile-alert-banner error">
                <AlertCircle size={15} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* When In Queue or Challenge Room */}
            {mode === 'quick' && (
              <div className="mobile-in-queue-card">
                <div className="mobile-queue-header">
                  <RefreshCw size={18} className="spin" color="#38bdf8" />
                  <span className="mobile-queue-timer">
                    {String(Math.floor(queueElapsed / 60)).padStart(2, '0')}:
                    {String(queueElapsed % 60).padStart(2, '0')}
                  </span>
                </div>
                <div className="mobile-queue-sub">
                  Searching for 1v1 human opponent... ({Math.max(0, 20 - queueElapsed)}s remaining)
                </div>
                <div className="mobile-queue-tolerance">
                  <span className="mobile-tolerance-tag">±{mmrTolerance} MMR Range</span>
                </div>

                {opponentName ? (
                  <div className="mobile-opponent-found-box">
                    <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#34d399' }}>
                      Opponent: {opponentName}
                    </div>
                    <button
                      type="button"
                      className="mobile-ready-btn"
                      onClick={onToggleReady}
                    >
                      {isReady ? 'Ready! Waiting...' : 'READY UP'}
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                    <button
                      type="button"
                      className="mobile-btn-green"
                      onClick={() => {
                        onCancelQueue();
                        onInitiateBotDuel('adaptive');
                      }}
                    >
                      <Bot size={15} /> Play vs Bot Now
                    </button>
                    <button
                      type="button"
                      className="mobile-btn-ghost"
                      onClick={onCancelQueue}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'challenge' && (
              <div className="mobile-in-queue-card">
                <div style={{ fontSize: '1rem', fontWeight: 900, color: '#f43f5e', marginBottom: '4px' }}>
                  Private Challenge Arena
                </div>
                {roomCode && (
                  <div className="mobile-room-code-strip">
                    <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Room ID:</span>
                    <strong style={{ fontSize: '0.95rem', color: '#38bdf8', letterSpacing: '1px' }}>
                      {roomCode}
                    </strong>
                    <button
                      type="button"
                      className="mobile-copy-btn"
                      onClick={handleCopyRoomCode}
                    >
                      {copiedRoomCode ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                      {copiedRoomCode ? 'Copied' : 'Share'}
                    </button>
                  </div>
                )}
                {opponentName ? (
                  <div className="mobile-opponent-found-box">
                    <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#34d399' }}>
                      Opponent: {opponentName}
                    </div>
                    <button
                      type="button"
                      className="mobile-ready-btn"
                      onClick={onToggleReady}
                    >
                      {isReady ? 'Ready! Waiting...' : 'READY UP'}
                    </button>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8', margin: '8px 0' }}>
                    Waiting for friend to join with Room ID or share link...
                  </div>
                )}
                <button
                  type="button"
                  className="mobile-btn-ghost"
                  onClick={onCancelQueue}
                  style={{ marginTop: '8px' }}
                >
                  Cancel Room
                </button>
              </div>
            )}

            {/* Standard Mode Selection (When not waiting) */}
            {mode === 'select' && (
              <>
                {/* Dual Loadout Preview Cards */}
                <div className="mobile-loadout-dual-row">
                  {/* Selected Champion Card */}
                  <div
                    className="mobile-loadout-card champion"
                    onClick={() => {
                      soundManager.playClick();
                      setActiveTab('loadout');
                      setLoadoutSegment('champions');
                    }}
                  >
                    <img
                      src={CHARACTER_PORTRAITS[focusedFighter.id] || `/assets/characters/${focusedFighter.portraitAssetKey}.svg`}
                      alt={focusedFighter.name}
                      className="mobile-loadout-thumb"
                    />
                    <div className="mobile-loadout-text">
                      <div className="mobile-loadout-header-row">
                        <span className="mobile-loadout-label">CHAMPION</span>
                        <span className="mobile-card-switch-pill">Switch Champion</span>
                      </div>
                      <strong className="mobile-loadout-title">{focusedFighter.name}</strong>
                      <span className="mobile-loadout-archetype">{focusedFighter.archetypeLabel}</span>
                    </div>
                  </div>

                  {/* Selected Arena Card */}
                  <div
                    className="mobile-loadout-card arena"
                    onClick={() => {
                      soundManager.playClick();
                      setActiveTab('loadout');
                      setLoadoutSegment('arenas');
                    }}
                  >
                    <img
                      src={ARENA_BACKGROUNDS[focusedArenaDef.id]}
                      alt={focusedArenaDef.name}
                      className="mobile-loadout-thumb"
                    />
                    <div className="mobile-loadout-text">
                      <div className="mobile-loadout-header-row">
                        <span className="mobile-loadout-label">ARENA</span>
                        <span className="mobile-card-switch-pill">Switch Map</span>
                      </div>
                      <strong className="mobile-loadout-title">{getCleanArenaName(focusedArenaDef.name)}</strong>
                      <span className="mobile-loadout-archetype">{focusedArenaDef.subtitle}</span>
                    </div>
                  </div>
                </div>

                {/* 3 Tactical Battle Mode Cards */}
                <div className="mobile-modes-stack">
                  {/* Mode 1: Ranked 1v1 Duel (Primary CTA) */}
                  <div className="mobile-mode-card ranked" onClick={onInitiateQuickDuel}>
                    <div className="mobile-mode-card-badge">
                      {activeUser.isGuest ? '🔒 REQUIRES SIGN-IN' : '🏆 COMPETITIVE MMR'}
                    </div>
                    <div className="mobile-mode-card-body">
                      <div className="mobile-mode-icon-circle ranked">
                        <Swords size={24} />
                      </div>
                      <div className="mobile-mode-info">
                        <div className="mobile-mode-title">QUICK DUEL — RANKED 1v1</div>
                        <div className="mobile-mode-desc">
                          Requires Sign-In · 200 MMR tiers starting at 0
                        </div>
                      </div>
                    </div>
                    <button type="button" className="mobile-mode-cta ranked">
                      <span>{activeUser.isGuest ? 'SIGN IN TO PLAY RANKED' : 'FIND RANKED MATCH'}</span>
                      <Play size={15} fill="currentColor" />
                    </button>
                  </div>

                  {/* Mode 2: Practice vs AI */}
                  <div className="mobile-mode-card bot">
                    <div className="mobile-mode-card-body">
                      <div className="mobile-mode-icon-circle bot">
                        <Bot size={22} />
                      </div>
                      <div className="mobile-mode-info">
                        <div className="mobile-mode-title">PRACTICE VS AI (Unranked)</div>
                        <div className="mobile-mode-desc">Unranked · 0 MMR</div>
                      </div>
                      <select
                        value={botDifficulty}
                        onChange={(e) => setBotDifficulty(e.target.value as any)}
                        className="mobile-bot-diff-select"
                      >
                        <option value="adaptive">⚡ Adaptive</option>
                        <option value="pro">🔥 Pro (90)</option>
                        <option value="fighter">⚔️ Fighter (60)</option>
                        <option value="novice">🛡️ Novice (35)</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="mobile-mode-cta bot"
                      onClick={() => onInitiateBotDuel(botDifficulty)}
                    >
                      <span>FIGHT BOT</span>
                      <Play size={14} fill="currentColor" />
                    </button>
                  </div>

                  {/* Mode 3: Private Challenge */}
                  <div className="mobile-mode-card challenge">
                    <div className="mobile-mode-card-body">
                      <div className="mobile-mode-icon-circle challenge">
                        <Link size={20} />
                      </div>
                      <div className="mobile-mode-info">
                        <div className="mobile-mode-title">PLAY WITH FRIEND (Unranked)</div>
                        <div className="mobile-mode-desc">Unranked Private Room · 0 MMR</div>
                      </div>
                      <button
                        type="button"
                        className="mobile-mode-action-btn challenge"
                        onClick={onInitiateCreateChallenge}
                      >
                        Create
                      </button>
                    </div>

                    {/* Quick Join Input Strip */}
                    <div className="mobile-join-strip">
                      <input
                        type="text"
                        placeholder="Paste Room ID or link"
                        value={inputRoomCode}
                        onChange={(e) => setInputRoomCode(e.target.value)}
                        className="mobile-join-input"
                      />
                      <button
                        type="button"
                        className="mobile-join-btn"
                        onClick={() => {
                          if (inputRoomCode.trim()) onJoinChallenge(inputRoomCode.trim());
                        }}
                      >
                        Join
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: LOADOUT (Champions & Arenas Dashboard) */}
        {/* ========================================================================= */}
        {activeTab === 'loadout' && (
          <div className="mobile-tab-content">
            {/* Top Segment Toggle */}
            <div className="mobile-segment-toggle">
              <button
                type="button"
                className={`mobile-segment-btn ${loadoutSegment === 'champions' ? 'active' : ''}`}
                onClick={() => {
                  soundManager.playClick();
                  setLoadoutSegment('champions');
                }}
              >
                <Sparkles size={14} />
                <span>CHAMPIONS ({allCharacters.length})</span>
              </button>
              <button
                type="button"
                className={`mobile-segment-btn ${loadoutSegment === 'arenas' ? 'active' : ''}`}
                onClick={() => {
                  soundManager.playClick();
                  setLoadoutSegment('arenas');
                }}
              >
                <Compass size={14} />
                <span>ARENAS ({allArenas.length})</span>
              </button>
            </div>

            {loadoutSegment === 'champions' ? (
              <div className="mobile-loadout-view">
                {/* Hero Showcase Card */}
                <div
                  className="mobile-hero-stage-card"
                  style={{
                    borderColor: `${focusedFighter.theme.primaryColor}88`,
                    boxShadow: `0 0 20px ${focusedFighter.theme.glowColor}`
                  }}
                >
                  <div className="mobile-hero-stage-header">
                    <div>
                      <span
                        className="mobile-hero-archetype-tag"
                        style={{ color: focusedFighter.theme.primaryColor }}
                      >
                        {focusedFighter.archetypeLabel}
                      </span>
                      <h2 className="mobile-hero-name">{focusedFighter.name}</h2>
                    </div>
                    <button
                      type="button"
                      className="mobile-test-strike-btn"
                      onClick={() => {
                        soundManager.playClick();
                        soundManager.playHit(true);
                      }}
                    >
                      <Sparkles size={12} /> Test Strike
                    </button>
                  </div>

                  <div className="mobile-hero-stage-img-wrap">
                    <img
                      src={CHARACTER_PORTRAITS[focusedFighter.id]}
                      alt={focusedFighter.name}
                      className="mobile-hero-stage-img"
                    />
                  </div>

                  {/* Attributes Bars */}
                  <div className="mobile-hero-stats-row">
                    <div className="mobile-hero-stat">
                      <span className="stat-label">SPEED</span>
                      <div className="stat-bar-track">
                        <div
                          className="stat-bar-fill"
                          style={{
                            width: `${(focusedFighter.attributes?.speed ?? 8) * 10}%`,
                            backgroundColor: focusedFighter.theme.primaryColor
                          }}
                        />
                      </div>
                    </div>
                    <div className="mobile-hero-stat">
                      <span className="stat-label">POWER</span>
                      <div className="stat-bar-track">
                        <div
                          className="stat-bar-fill"
                          style={{
                            width: `${(focusedFighter.attributes?.power ?? 7) * 10}%`,
                            backgroundColor: '#f43f5e'
                          }}
                        />
                      </div>
                    </div>
                    <div className="mobile-hero-stat">
                      <span className="stat-label">DEFENSE</span>
                      <div className="stat-bar-track">
                        <div
                          className="stat-bar-fill"
                          style={{
                            width: `${(focusedFighter.attributes?.defense ?? 6) * 10}%`,
                            backgroundColor: '#34d399'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2x2 Champions Roster Selector */}
                <div className="mobile-roster-grid">
                  {allCharacters.map((char) => {
                    const isSelected = char.id === selectedCharacter;
                    return (
                      <div
                        key={char.id}
                        className={`mobile-roster-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          soundManager.playClick();
                          onSelectCharacter(char.id);
                        }}
                        style={{
                          borderColor: isSelected ? char.theme.primaryColor : undefined
                        }}
                      >
                        <img
                          src={CHARACTER_PORTRAITS[char.id]}
                          alt={char.name}
                          className="mobile-roster-avatar"
                        />
                        <div className="mobile-roster-info">
                          <span className="mobile-roster-name">{char.name}</span>
                          <span className="mobile-roster-type">
                            {char.id === 'ironman'
                              ? 'Armored'
                              : char.id === 'captain_america'
                              ? 'Tactician'
                              : char.id === 'thor'
                              ? 'Thunder'
                              : 'Goliath'}
                          </span>
                        </div>
                        {isSelected && (
                          <span
                            className="mobile-roster-badge"
                            style={{ backgroundColor: char.theme.primaryColor }}
                          >
                            <Check size={12} color="#000" />
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="mobile-loadout-view">
                {/* Active Arena Showcase Card */}
                <div
                  className="mobile-arena-stage-card"
                  style={{
                    borderColor: `${focusedArenaDef.theme.primaryColor}88`,
                    boxShadow: `0 0 20px ${focusedArenaDef.theme.ambientGlow}`
                  }}
                >
                  <img
                    src={ARENA_BACKGROUNDS[focusedArenaDef.id]}
                    alt={focusedArenaDef.name}
                    className="mobile-arena-stage-bg"
                  />
                  <div className="mobile-arena-stage-overlay">
                    <span
                      className="mobile-hero-archetype-tag"
                      style={{ color: focusedArenaDef.theme.primaryColor }}
                    >
                      BATTLEGROUND • {focusedArenaDef.subtitle}
                    </span>
                    <h2 className="mobile-hero-name">
                      {getCleanArenaName(focusedArenaDef.name)}
                    </h2>
                    <p style={{ fontSize: '0.74rem', color: '#cbd5e1', margin: '4px 0 0' }}>
                      {focusedArenaDef.tagline || focusedArenaDef.lore}
                    </p>
                  </div>
                </div>

                {/* 2x2 Arenas Selector */}
                <div className="mobile-roster-grid arenas">
                  {allArenas.map((arena) => {
                    const isSelected = arena.id === selectedArena;
                    return (
                      <div
                        key={arena.id}
                        className={`mobile-roster-card arena ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          soundManager.playClick();
                          onSelectArena(arena.id);
                        }}
                        style={{
                          borderColor: isSelected ? arena.theme.primaryColor : undefined
                        }}
                      >
                        <div className="mobile-roster-arena-img-container">
                          <img
                            src={ARENA_BACKGROUNDS[arena.id]}
                            alt={arena.name}
                            className="mobile-roster-arena-thumb"
                          />
                          {isSelected && (
                            <span
                              className="mobile-roster-badge"
                              style={{ backgroundColor: arena.theme.primaryColor }}
                            >
                              <Check size={12} color="#000" />
                            </span>
                          )}
                        </div>
                        <div className="mobile-roster-info">
                          <span className="mobile-roster-name">{getCleanArenaName(arena.name)}</span>
                          <span className="mobile-roster-type">{arena.subtitle}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: FRIENDS (Social & Challenge Hub) */}
        {/* ========================================================================= */}
        {activeTab === 'friends' && (
          <div className="mobile-tab-content">
            {/* My Warrior ID Card */}
            <div className="mobile-warrior-id-card">
              <div>
                <span className="mobile-id-label">YOUR WARRIOR ID</span>
                <div className="mobile-id-code">{formatWarriorId(activeUser.id)}</div>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="mobile-copy-id-btn"
                  onClick={handleCopyId}
                >
                  {copiedId ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
                  <span>{copiedId ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  className="mobile-copy-id-btn"
                  onClick={() => onOpenAuth('link_id')}
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: '#e2e8f0',
                    borderColor: 'rgba(255, 255, 255, 0.2)'
                  }}
                  title="Link your Warrior ID from PC browser"
                >
                  <span>Link ID</span>
                </button>
              </div>
            </div>

            {/* Segmented Sub Tabs */}
            <div className="mobile-segment-toggle">
              <button
                type="button"
                className={`mobile-segment-btn ${friendsSubTab === 'friends' ? 'active' : ''}`}
                onClick={() => setFriendsSubTab('friends')}
              >
                <span>Friends ({friendsList.length})</span>
              </button>
              <button
                type="button"
                className={`mobile-segment-btn ${friendsSubTab === 'requests' ? 'active' : ''}`}
                onClick={() => setFriendsSubTab('requests')}
              >
                <span>Requests ({friendRequests.length})</span>
              </button>
              <button
                type="button"
                className={`mobile-segment-btn ${friendsSubTab === 'add' ? 'active' : ''}`}
                onClick={() => setFriendsSubTab('add')}
              >
                <span>+ Add Warrior</span>
              </button>
            </div>

            {friendsActionMsg && (
              <div
                className={`mobile-alert-banner ${friendsActionMsg.type === 'success' ? 'success' : 'error'}`}
              >
                <span>{friendsActionMsg.text}</span>
              </div>
            )}

            {/* Sub Tab: Friends List */}
            {friendsSubTab === 'friends' && (
              <div className="mobile-friends-stack">
                {friendsList.length === 0 ? (
                  <div className="mobile-empty-state">
                    <Users size={32} color="#64748b" />
                    <p>No friends added yet.</p>
                    <button
                      type="button"
                      className="mobile-btn-cyan-sm"
                      onClick={() => setFriendsSubTab('add')}
                    >
                      Add a Friend
                    </button>
                  </div>
                ) : (
                  friendsList.map((f) => (
                    <div key={f.friendshipId} className="mobile-friend-card">
                      <div className="mobile-friend-left">
                        <div className="mobile-friend-avatar-wrap">
                          <img
                            src={f.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(f.displayName)}`}
                            alt={f.displayName}
                            className="mobile-friend-avatar"
                          />
                          <span className={`mobile-status-dot ${f.status}`} />
                        </div>
                        <div>
                          <div className="mobile-friend-name">{f.displayName}</div>
                          <div className="mobile-friend-meta">
                            {f.status === 'online' ? '🟢 Online' : f.status === 'in_match' ? '⚔️ In Duel' : '⚪ Offline'} • {f.mmr} MMR
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="mobile-duel-friend-btn"
                        onClick={() => {
                          setActiveTab('battle');
                          onDirectChallengeFriend(f);
                        }}
                      >
                        <Swords size={14} /> Duel
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Sub Tab: Requests */}
            {friendsSubTab === 'requests' && (
              <div className="mobile-friends-stack">
                {friendRequests.length === 0 ? (
                  <div className="mobile-empty-state">
                    <p>No pending friend requests.</p>
                  </div>
                ) : (
                  friendRequests.map((req) => (
                    <div key={req.friendshipId} className="mobile-friend-card">
                      <div className="mobile-friend-left">
                        <div className="mobile-friend-name">{req.displayName}</div>
                        <span className="mobile-friend-meta">
                          {req.direction === 'incoming' ? 'Incoming request' : 'Sent by you'}
                        </span>
                      </div>
                      {req.direction === 'incoming' && (
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            className="mobile-toast-accept-btn"
                            onClick={async () => {
                              await acceptFriendRequest(req.friendshipId);
                              loadFriendsData();
                            }}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className="mobile-toast-decline-btn"
                            onClick={async () => {
                              await declineOrCancelFriendRequest(req.friendshipId);
                              loadFriendsData();
                            }}
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Sub Tab: Add Friend */}
            {friendsSubTab === 'add' && (
              <form onSubmit={handleSendFriendReq} className="mobile-add-friend-form">
                <input
                  type="text"
                  placeholder="Enter Warrior ID or display name"
                  value={addFriendQuery}
                  onChange={(e) => setAddFriendQuery(e.target.value)}
                  className="mobile-add-input"
                />
                <button type="submit" className="mobile-btn-cyan">
                  Send Friend Request
                </button>
              </form>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: RANKS (Global Leaderboard Dashboard) */}
        {/* ========================================================================= */}
        {activeTab === 'ranks' && (
          <div className="mobile-tab-content">
            {/* Season Header */}
            <div className="mobile-season-banner">
              <div>
                <span className="mobile-season-title">SEASON 4: CYBER ONSLAUGHT</span>
                <div className="mobile-season-timer">Ends in 6d 14h</div>
              </div>
              <Trophy size={20} color="#fbbf24" />
            </div>

            {/* Tier Filters Strip */}
            <div className="mobile-tier-filters-scroll">
              {(['All', 'Grandmaster', 'Master', 'Diamond', 'Platinum', 'Gold', 'Silver', 'Bronze'] as Array<'All' | RankTier>).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={`mobile-tier-filter-pill ${tierFilter === tier ? 'active' : ''}`}
                  onClick={() => setTierFilter(tier)}
                >
                  {tier.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="mobile-ranks-search-box">
              <Search size={14} color="#94a3b8" />
              <input
                type="text"
                placeholder="Search warrior alias..."
                value={searchWarrior}
                onChange={(e) => setSearchWarrior(e.target.value)}
                className="mobile-ranks-search-input"
              />
            </div>

            {/* Leaderboard Rows */}
            {leaderboardLoading ? (
              <div className="mobile-empty-state">
                <RefreshCw size={24} className="spin" color="#38bdf8" />
                <p>Loading ranked leaderboard...</p>
              </div>
            ) : (
              <div className="mobile-ranks-list">
                {leaderboardList
                  .filter((p) => {
                    if (p.isGuest || String(p.id || '').startsWith('bot')) return false;
                    const matchesName = p.displayName.toLowerCase().includes(searchWarrior.toLowerCase());
                    const matchesTier = tierFilter === 'All' || getRankTier(p.mmr ?? DEFAULT_STARTING_MMR) === tierFilter;
                    return matchesName && matchesTier;
                  })
                  .slice(0, 25)
                  .map((player, idx) => {
                    const rankNum = idx + 1;
                    const isTop3 = rankNum <= 3;
                    const pMmr = Math.max(0, player.mmr ?? DEFAULT_STARTING_MMR);
                    return (
                      <div key={player.id} className={`mobile-rank-row ${isTop3 ? 'top3' : ''}`}>
                        <div className="mobile-rank-num">
                          {rankNum === 1 ? '🥇' : rankNum === 2 ? '🥈' : rankNum === 3 ? '🥉' : `#${rankNum}`}
                        </div>
                        <img
                          src={player.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(player.displayName)}`}
                          alt={player.displayName}
                          className="mobile-rank-avatar"
                        />
                        <div className="mobile-rank-info">
                          <span className="mobile-rank-name">{player.displayName}</span>
                          <span className="mobile-rank-tier-sub">
                            {getRankTier(pMmr)} • {player.wins || 0} Wins
                          </span>
                        </div>
                        <div className="mobile-rank-score">
                          <strong>{pMmr}</strong>
                          <span>MMR</span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: PROFILE (Warrior Dossier & Career Profile) */}
        {/* ========================================================================= */}
        {activeTab === 'profile' && (
          <div className="mobile-tab-content">
            {/* Identity Banner */}
            <div className="mobile-profile-card">
              <div className="mobile-profile-avatar-wrap">
                <img
                  src={activeUser.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(activeUser.displayName)}`}
                  alt={activeUser.displayName}
                  className="mobile-profile-avatar"
                />
              </div>
              <div className="mobile-profile-details">
                <div className="mobile-profile-title-tag">{warriorTier.toUpperCase()} WARRIOR</div>
                <h2 className="mobile-profile-name">{activeUser.displayName}</h2>
                <div className="mobile-profile-id-row" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span className="mobile-profile-id-text">ID: {formatWarriorId(activeUser.id)}</span>
                  <button
                    type="button"
                    className="mobile-copy-inline-btn"
                    onClick={handleCopyId}
                    title="Copy Warrior ID"
                  >
                    {copiedId ? <Check size={12} color="#34d399" /> : <Copy size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('link_id')}
                    style={{
                      marginLeft: 'auto',
                      background: 'rgba(56, 189, 248, 0.15)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      borderRadius: '6px',
                      color: '#38bdf8',
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      cursor: 'pointer'
                    }}
                    title="Sync with your PC browser or another device"
                  >
                    Sync / Link ID
                  </button>
                </div>
                <div style={{ marginTop: '4px' }}>
                  <RankBadge tier={warriorTier} rating={warriorMmr} size="sm" showRating showLabel />
                </div>
              </div>
            </div>

            {/* 4-Quadrant Stats Telemetry Grid */}
            <div className="mobile-telemetry-grid">
              <div className="mobile-telemetry-cell">
                <span className="telemetry-label">WIN RATE</span>
                <strong className="telemetry-value" style={{ color: '#34d399' }}>
                  {(activeUser.matchesPlayed ?? 0) > 0
                    ? Math.round(((activeUser.wins ?? 0) / (activeUser.matchesPlayed ?? 1)) * 100)
                    : 0}%
                </strong>
                <span className="telemetry-sub">{activeUser.wins ?? 0}W / {activeUser.matchesPlayed ?? 0}M</span>
              </div>

              <div className="mobile-telemetry-cell">
                <span className="telemetry-label">AVG SPEED</span>
                <strong className="telemetry-value" style={{ color: '#38bdf8' }}>
                  {(activeUser as any).avgWpm ?? 0} WPM
                </strong>
                <span className="telemetry-sub">Flawless Cadence</span>
              </div>

              <div className="mobile-telemetry-cell">
                <span className="telemetry-label">BEST STREAK</span>
                <strong className="telemetry-value" style={{ color: '#f59e0b' }}>
                  {(activeUser as any).bestStreak ?? 0} HITS
                </strong>
                <span className="telemetry-sub">Combo Multiplier</span>
              </div>

              <div className="mobile-telemetry-cell">
                <span className="telemetry-label">RANK RATING</span>
                <strong className="telemetry-value" style={{ color: '#ec4899' }}>
                  {warriorMmr}
                </strong>
                <span className="telemetry-sub">Tier: {warriorTier}</span>
              </div>
            </div>

            {/* Mode-Classified Record & Recent History */}
            {(() => {
              const isBotItem = (item: MatchHistoryItem) =>
                Boolean(item.mode?.toLowerCase().includes('bot') || item.mode?.toLowerCase().includes('practice') || item.opponent_name?.toLowerCase().includes('bot'));
              const isChallengeItem = (item: MatchHistoryItem) =>
                !isBotItem(item) && Boolean(item.mode?.toLowerCase().includes('challenge') || item.mode?.toLowerCase().includes('friend') || item.mode?.toLowerCase().includes('private'));

              const rankedItems = matchHistory.filter((i) => !isBotItem(i) && !isChallengeItem(i));
              const botItems = matchHistory.filter(isBotItem);
              const friendItems = matchHistory.filter(isChallengeItem);
              const countW = (arr: MatchHistoryItem[]) => arr.filter((i) => String(i.result).toUpperCase() === 'WIN').length;
              const countL = (arr: MatchHistoryItem[]) => arr.filter((i) => String(i.result).toUpperCase() === 'LOSS').length;

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                    <div style={{ padding: '8px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#38bdf8' }}>RANKED 1v1</div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                        {countW(rankedItems)}W-{countL(rankedItems)}L
                      </div>
                    </div>
                    <div style={{ padding: '8px', borderRadius: '10px', background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.25)', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#4ade80' }}>BOT (UNRANKED)</div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                        {countW(botItems)}W-{countL(botItems)}L
                      </div>
                    </div>
                    <div style={{ padding: '8px', borderRadius: '10px', background: 'rgba(244, 63, 94, 0.08)', border: '1px solid rgba(244, 63, 94, 0.25)', textAlign: 'center' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#fb7185' }}>FRIEND (UNRANKED)</div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                        {countW(friendItems)}W-{countL(friendItems)}L
                      </div>
                    </div>
                  </div>

                  {matchHistory.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {matchHistory.slice(0, 5).map((item, idx) => {
                        const isBot = isBotItem(item);
                        const isChallenge = isChallengeItem(item);
                        const isRankedItem = !isBot && !isChallenge;
                        const delta = item.mmr_delta ?? 0;
                        const resUpper = String(item.result).toUpperCase();
                        return (
                          <div key={idx} style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '6px 10px', borderRadius: '8px',
                            background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(255, 255, 255, 0.07)',
                            fontSize: '0.72rem'
                          }}>
                            <span style={{ fontWeight: 800, color: resUpper === 'WIN' ? '#34d399' : resUpper === 'DRAW' ? '#38bdf8' : '#f43f5e' }}>
                              {resUpper} · {isBot ? 'Bot' : isChallenge ? 'Friend' : 'Ranked'}
                            </span>
                            <span style={{ color: '#cbd5e1' }}>{item.accepted_wpm} WPM · {item.accuracy}%</span>
                            <span style={{ fontWeight: 800, fontFamily: 'var(--font-mono)', color: !isRankedItem ? '#64748b' : delta >= 0 ? '#34d399' : '#f43f5e' }}>
                              {isRankedItem ? (delta >= 0 ? `+${delta}` : delta) : 'Unranked'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}



            {/* Account Actions */}
            <div className="mobile-account-actions">
              {activeUser.isGuest ? (
                <button
                  type="button"
                  className="mobile-btn-cyan"
                  onClick={() => onOpenAuth('register')}
                >
                  <Crown size={16} /> Create Account to Save Rank
                </button>
              ) : (
                <button
                  type="button"
                  className="mobile-btn-danger"
                  onClick={handleLogout}
                >
                  <LogOut size={16} /> Sign Out
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* 3. DOCKED GAMING BOTTOM NAVIGATION BAR (64px) */}
      <nav className="mobile-bottom-dock">
        <button
          type="button"
          className={`mobile-dock-btn ${activeTab === 'battle' ? 'active' : ''}`}
          onClick={() => {
            soundManager.playClick();
            setActiveTab('battle');
          }}
        >
          <Swords size={20} />
          <span>Battle</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeTab === 'loadout' ? 'active' : ''}`}
          onClick={() => {
            soundManager.playClick();
            setActiveTab('loadout');
          }}
        >
          <Shield size={20} />
          <span>Loadout</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeTab === 'friends' ? 'active' : ''}`}
          onClick={() => {
            soundManager.playClick();
            setActiveTab('friends');
          }}
        >
          <div className="mobile-dock-badge-wrap">
            <Users size={20} />
            {friendRequests.length > 0 && <span className="mobile-dock-badge">{friendRequests.length}</span>}
          </div>
          <span>Friends</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeTab === 'ranks' ? 'active' : ''}`}
          onClick={() => {
            soundManager.playClick();
            setActiveTab('ranks');
          }}
        >
          <Trophy size={20} />
          <span>Ranks</span>
        </button>

        <button
          type="button"
          className={`mobile-dock-btn ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => {
            soundManager.playClick();
            setActiveTab('profile');
          }}
        >
          <User size={20} />
          <span>Profile</span>
        </button>
      </nav>
    </div>
  );
};

export default MobileGameDashboard;
