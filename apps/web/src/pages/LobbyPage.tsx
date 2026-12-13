import React, { useState, useEffect } from 'react';
import { Room } from 'colyseus.js';
import { Users, Link, Copy, Check, ArrowLeft, RefreshCw, AlertCircle, Wifi, WifiOff, LogIn, Bot, Swords, Sparkles, MapPin, Compass } from 'lucide-react';
import { joinQuickQueue, createChallengeRoom, joinChallengeRoom, startBotDuel, fetchLiveServerStats, fetchLiveMapStats } from '../lib/colyseus';
import { GuestProfile, UserProfile, getSavedSelectedCharacter, saveSelectedCharacter, getSavedSelectedArena, saveSelectedArena, updateUserProfile } from '../lib/supabase';
import { soundManager } from '../audio/SoundManager';
import { formatWarriorId } from '../lib/warriorId';
import { QueueTimeoutModal } from '../components/matchmaking/QueueTimeoutModal';
import { CharacterSelectModal } from '../components/character/CharacterSelectModal';
import { ArenaSelectModal, getCleanArenaName } from '../components/arena/ArenaSelectModal';
import { getCharacterDefinition, CharacterId, DEFAULT_CHARACTER_ID, getArenaDefinition, ArenaId, DEFAULT_ARENA_ID } from '@keyfury/game-core';
import { RankBadge, getRankTier, DEFAULT_STARTING_MMR } from '../components/ranked/RankBadge';
import { CHARACTER_PORTRAITS } from '../assets/characters';
import { ARENA_BACKGROUNDS } from '../assets/arenas';
import { FriendsColumn } from '../components/friends/FriendsColumn';
import {
  FriendItem,
  ChallengeInvite,
  subscribeToLobbyPresence,
  sendChallengeInvite
} from '../lib/friends';
import { isNativeApp } from '../lib/isNativeApp';
import { MobileGameDashboard } from '../components/mobile/MobileGameDashboard';
import { preloadRemainingAssetsInBackground } from '../lib/assetPreloader';

interface LobbyPageProps {
  guest: GuestProfile;
  userProfile?: UserProfile | null;
  initialRoomCode?: string;
  incomingChallenge?: ChallengeInvite | null;
  onAcceptIncomingChallenge?: (invite: ChallengeInvite) => void;
  onDeclineIncomingChallenge?: (invite: ChallengeInvite) => void;
  onMatchStart: (room: Room) => void;
  onBackToLanding: () => void;
  onOpenAuth?: (mode?: 'login' | 'register' | 'link_id') => void;
  onOpenProfile?: () => void;
}

export const LobbyPage: React.FC<LobbyPageProps> = ({
  guest,
  userProfile,
  initialRoomCode,
  incomingChallenge = null,
  onAcceptIncomingChallenge,
  onDeclineIncomingChallenge,
  onMatchStart,
  onBackToLanding,
  onOpenAuth,
  onOpenProfile
}) => {
  const activeUser = (userProfile && !userProfile.isGuest) ? userProfile : (userProfile || guest);

  const [mode, setMode] = useState<'select' | 'quick' | 'challenge' | 'bot'>(initialRoomCode ? 'challenge' : 'select');
  const [queueType] = useState<'casual' | 'ranked'>('ranked');
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>(() => activeUser.selectedCharacter || activeUser.characterId || getSavedSelectedCharacter());
  const [selectedArena, setSelectedArena] = useState<ArenaId>(() => getSavedSelectedArena());
  const [isCharacterModalOpen, setIsCharacterModalOpen] = useState<boolean>(false);
  const [isArenaModalOpen, setIsArenaModalOpen] = useState<boolean>(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string>(initialRoomCode || '');
  const [inputCode, setInputCode] = useState<string>('');
  const [queueElapsed, setQueueElapsed] = useState<number>(0);
  const [showTimeoutModal, setShowTimeoutModal] = useState<boolean>(false);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [serverWarming, setServerWarming] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [opponentName, setOpponentName] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'Connected' | 'Reconnecting' | 'Connection lost'>('Connected');

  // Map online warrior counts & challenge host/duration states
  const [mapCounts, setMapCounts] = useState<Record<string, number>>({
    highland_sanctuary: 0,
    cyber_rooftop: 0,
    volcanic_caldera: 0,
    celestial_void: 0
  });
  const [challengeDuration, setChallengeDuration] = useState<number>(60);
  const [isChallengeHost, setIsChallengeHost] = useState<boolean>(true);

  // Friends & Real-time Challenge State
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [isChallengingFriend, setIsChallengingFriend] = useState<boolean>(false);

  useEffect(() => {
    preloadRemainingAssetsInBackground();
  }, []);
  const [challengedFriendName, setChallengedFriendName] = useState<string | null>(null);

  // Synchronize character if activeUser profile updates
  useEffect(() => {
    if (activeUser.selectedCharacter || activeUser.characterId) {
      setSelectedCharacter(activeUser.selectedCharacter || activeUser.characterId || DEFAULT_CHARACTER_ID);
    }
  }, [activeUser.selectedCharacter, activeUser.characterId]);

  const handleCharacterSelect = (newCharId: CharacterId) => {
    setSelectedCharacter(newCharId);
    saveSelectedCharacter(newCharId);
    updateUserProfile({
      id: activeUser.id,
      selectedCharacter: newCharId,
      characterId: newCharId
    });
    if (room && mode === 'challenge') {
      try {
        room.send('update_options', { characterId: newCharId });
      } catch (_e) {}
    }
  };

  const handleArenaSelect = (newArenaId: ArenaId) => {
    setSelectedArena(newArenaId);
    saveSelectedArena(newArenaId);
    if (room && isChallengeHost && mode === 'challenge') {
      try {
        room.send('update_options', { arenaId: newArenaId });
      } catch (_e) {}
    }
  };

  // Real live online server stats state
  const [liveStats, setLiveStats] = useState<{ onlineWarriors: number; activeDuels: number }>({
    onlineWarriors: 1,
    activeDuels: 0
  });

  useEffect(() => {
    const updateStats = async () => {
      const stats = await fetchLiveServerStats();
      setLiveStats(stats);
    };
    updateStats();
    const interval = setInterval(updateStats, 5000);
    return () => clearInterval(interval);
  }, []);

  // Poll real-time online warrior count per map every 2.0s
  useEffect(() => {
    let mounted = true;
    const updateMapStats = async () => {
      try {
        const stats = await fetchLiveMapStats();
        if (mounted && stats?.counts) {
          setMapCounts(stats.counts);
        }
      } catch (_e) {}
    };
    updateMapStats();
    const interval = setInterval(updateMapStats, 2000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  // Auto join challenge room if URL parameter or accepted invite present
  useEffect(() => {
    if (initialRoomCode && (!room || (room.id || (room as any).roomId) !== initialRoomCode)) {
      if (room) {
        try {
          room.leave();
        } catch (_e) {}
        setRoom(null);
      }
      handleJoinChallenge(initialRoomCode);
    }
  }, [initialRoomCode]);

  // Subscribe to Lobby Presence for Real-Time Online Friends tracking
  useEffect(() => {
    if (!activeUser?.id) return;
    const unsub = subscribeToLobbyPresence(activeUser.id, activeUser.displayName, (ids) => {
      setOnlineUserIds(ids);
    });
    return () => unsub();
  }, [activeUser.id, activeUser.displayName]);

  // Dynamic tolerance calculations per R3 requirements
  const mmrTolerance = Math.min(1000, 100 + Math.floor(queueElapsed / 3) * 50);
  const levelTolerance = Math.min(10, 2 + Math.floor(queueElapsed / 3) * 1);

  // Quick Queue Wait Timer with 20.0s strict timeout
  useEffect(() => {
    let timer: any;
    if (mode === 'quick' && !opponentName) {
      timer = setInterval(() => {
        setQueueElapsed((prev) => {
          if (prev >= 19) {
            // Strict 20s timeout reached: disconnect from room and trigger QueueTimeoutModal
            if (room) {
              room.leave();
              setRoom(null);
            }
            setMode('select');
            setShowTimeoutModal(true);
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      setQueueElapsed(0);
    }
    return () => clearInterval(timer);
  }, [mode, opponentName, room]);

  const [botDifficulty, setBotDifficulty] = useState<'novice' | 'fighter' | 'pro' | 'adaptive'>('adaptive');
  const [pendingFight, setPendingFight] = useState<{
    type: 'quick' | 'bot' | 'challenge';
    botDifficulty?: 'novice' | 'fighter' | 'pro' | 'adaptive';
    stage?: 'arena' | 'character';
    arenaId?: ArenaId;
  } | null>(null);

  // 1. Quick Duel Flow
  const initiateQuickDuel = () => {
    if (activeUser.isGuest && queueType === 'ranked') {
      if (onOpenAuth) onOpenAuth('register');
      return;
    }
    soundManager.playClick();
    setPendingFight(null);
    executeQuickDuel();
  };

  const executeQuickDuel = async (arenaToUse?: ArenaId, charToUse?: CharacterId) => {
    const arenaId = arenaToUse || selectedArena;
    const charId = charToUse || selectedCharacter;
    setMode('quick');
    setErrorMsg(null);
    setServerWarming(true);

    try {
      const rm = await joinQuickQueue(activeUser.id, activeUser.displayName, activeUser.mmr, charId, arenaId);
      setServerWarming(false);
      attachRoomListeners(rm);
    } catch (_err: any) {
      setServerWarming(false);
      setErrorMsg('Matchmaking server connection timed out. Please click retry.');
    }
  };

  // 2. Bot Duel Flow
  const initiateBotDuel = (chosenDiff: 'novice' | 'fighter' | 'pro' | 'adaptive') => {
    soundManager.playClick();
    setPendingFight(null);
    executeBotDuel(chosenDiff);
  };

  const executeBotDuel = async (chosenDiff: 'novice' | 'fighter' | 'pro' | 'adaptive', arenaToUse?: ArenaId, charToUse?: CharacterId) => {
    const arenaId = arenaToUse || selectedArena;
    const charId = charToUse || selectedCharacter;
    setMode('bot');
    setErrorMsg(null);
    setServerWarming(true);

    try {
      const rm = await startBotDuel(activeUser.id, activeUser.displayName, chosenDiff, activeUser.mmr, charId, arenaId);
      setServerWarming(false);
      attachRoomListeners(rm);
      rm.send('ready', {});
    } catch (_err: any) {
      setServerWarming(false);
      setErrorMsg('Failed to initialize AI Bot arena. Please try again.');
    }
  };

  const handleStartBotFromTimeout = async (chosenDiff: 'novice' | 'fighter' | 'pro' | 'adaptive') => {
    setShowTimeoutModal(false);
    setMode('bot');
    setErrorMsg(null);
    setServerWarming(true);

    try {
      const rm = await startBotDuel(activeUser.id, activeUser.displayName, chosenDiff, activeUser.mmr, selectedCharacter, selectedArena);
      setServerWarming(false);
      attachRoomListeners(rm);
      rm.send('ready', {});
    } catch (_err: any) {
      setServerWarming(false);
      setErrorMsg('Failed to initialize AI Bot arena. Please try again.');
    }
  };

  const handleRequeueFromTimeout = () => {
    setShowTimeoutModal(false);
    initiateQuickDuel();
  };

  const handleBackToLobbyFromTimeout = () => {
    setShowTimeoutModal(false);
    if (room) {
      room.leave();
      setRoom(null);
    }
    setMode('select');
    setOpponentName(null);
    setIsReady(false);
  };

  // 3. Challenge Flow
  const initiateCreateChallenge = () => {
    soundManager.playClick();
    setPendingFight(null);
    executeCreateChallenge();
  };

  const executeCreateChallenge = async (arenaToUse?: ArenaId, charToUse?: CharacterId) => {
    const arenaId = arenaToUse || selectedArena;
    const charId = charToUse || selectedCharacter;
    setMode('challenge');
    setIsChallengeHost(true);
    setErrorMsg(null);
    setServerWarming(true);

    try {
      const rm = await createChallengeRoom(activeUser.id, activeUser.displayName, activeUser.mmr, charId, arenaId, challengeDuration);
      setServerWarming(false);
      const createdRoomId = rm.id || (rm as any).roomId;
      setRoomCode(createdRoomId);
      attachRoomListeners(rm);
    } catch (_err: any) {
      setServerWarming(false);
      setErrorMsg('Failed to create private challenge arena.');
    }
  };

  // Step 1: Prompt map selection once, then advance directly to character selection once
  const handleConfirmArenaFight = (arenaId: ArenaId) => {
    handleArenaSelect(arenaId);
    if (!pendingFight) return;

    setPendingFight((prev) => prev ? { ...prev, stage: 'character', arenaId } : null);
    setIsArenaModalOpen(false);
    setIsCharacterModalOpen(true);
  };

  // Step 2: Prompt character selection once, then immediately enter match without duplicate dialogs
  const handleConfirmCharacterFight = (charId: CharacterId) => {
    handleCharacterSelect(charId);
    if (!pendingFight) return;

    const chosenArena = pendingFight.arenaId || selectedArena;
    const fightType = pendingFight.type;
    const diff = pendingFight.botDifficulty || botDifficulty;

    setPendingFight(null);
    setIsCharacterModalOpen(false);

    if (fightType === 'quick') {
      executeQuickDuel(chosenArena, charId);
    } else if (fightType === 'bot') {
      executeBotDuel(diff, chosenArena, charId);
    } else if (fightType === 'challenge') {
      executeCreateChallenge(chosenArena, charId);
    }
  };

  const handleJoinChallenge = async (codeToJoin?: string) => {
    let rawCode = (codeToJoin || inputCode).trim();
    if (rawCode.includes('?')) {
      try {
        const parsed = new URL(rawCode.startsWith('http') ? rawCode : `https://keyfury.in/${rawCode.replace(/^\/+/, '')}`);
        const roomParam = parsed.searchParams.get('room');
        if (roomParam) {
          rawCode = roomParam.trim();
        }
      } catch (_e) {
        const match = rawCode.match(/[?&]room=([^&#]+)/i);
        if (match?.[1]) {
          rawCode = decodeURIComponent(match[1]).trim();
        }
      }
    }
    const cleanCode = rawCode;
    if (!cleanCode) {
      setErrorMsg('Please enter a valid 6-character room code.');
      return;
    }

    setMode('challenge');
    setIsChallengeHost(false);
    setErrorMsg(null);
    setServerWarming(true);

    try {
      const rm = await joinChallengeRoom(cleanCode, activeUser.id, activeUser.displayName, activeUser.mmr, selectedCharacter);
      setServerWarming(false);
      setRoomCode(cleanCode);
      attachRoomListeners(rm);
    } catch (_err: any) {
      setServerWarming(false);
      setErrorMsg('Room not found or game has already started.');
    }
  };

  const handleJoinSubmittedCode = () => {
    if (inputCode.trim()) {
      handleJoinChallenge(inputCode);
    }
  };

  const handleDirectChallengeFriend = async (friend: FriendItem) => {
    soundManager.playClick();
    setIsChallengingFriend(true);
    setChallengedFriendName(friend.displayName);
    setErrorMsg(null);
    setServerWarming(true);
    setMode('challenge');
    setIsChallengeHost(true);

    try {
      const rm = await createChallengeRoom(
        activeUser.id,
        activeUser.displayName,
        activeUser.mmr,
        selectedCharacter,
        selectedArena,
        challengeDuration
      );
      setServerWarming(false);
      const createdRoomId = rm.id || (rm as any).roomId;
      setRoomCode(createdRoomId);
      attachRoomListeners(rm);

      // Send live challenge invite to friend in Supabase
      const inviteRes = await sendChallengeInvite({
        senderId: activeUser.id,
        senderName: activeUser.displayName,
        receiverId: friend.id,
        roomCode: createdRoomId,
        arenaId: selectedArena,
        characterId: selectedCharacter,
        matchDuration: challengeDuration
      });
      if (!inviteRes.success) {
        setChallengedFriendName(null);
        setErrorMsg(inviteRes.message || 'Failed to send challenge invite to friend.');
      }
    } catch (_err) {
      setServerWarming(false);
      setChallengedFriendName(null);
      setErrorMsg('Failed to challenge friend. Private room could not be created.');
      setMode('select');
    } finally {
      setIsChallengingFriend(false);
    }
  };

  const attachRoomListeners = (rm: Room) => {
    setRoom(rm);
    if (import.meta.env.DEV) {
      (window as any).__colyseusRoom = rm;
    }

    const syncRoomState = (state: any) => {
      if (!state) return;
      if (
        state.status === 'countdown' ||
        state.status === 'in_progress' ||
        state.status === 'in_game' ||
        state.status === 'fighting'
      ) {
        onMatchStart(rm);
      }

      if (state.arenaId) {
        setSelectedArena(state.arenaId);
      }

      if (state.players) {
        const playerMap = state.players instanceof Map ? state.players : (state.players.toJSON ? state.players.toJSON() : state.players);
        const keys = playerMap instanceof Map ? Array.from(playerMap.keys()) : Object.keys(playerMap);
        keys.forEach((sessionId) => {
          if (sessionId === rm.sessionId) {
            const me = playerMap instanceof Map ? playerMap.get(sessionId) : playerMap[sessionId];
            if (me) {
              setIsChallengeHost(me.side !== 'right');
            }
          } else {
            const p = playerMap instanceof Map ? playerMap.get(sessionId) : playerMap[sessionId];
            if (p) setOpponentName(p.displayName || 'Opponent Warrior');
          }
        });
      }
    };

    rm.onStateChange(syncRoomState);
    if (rm.state) {
      syncRoomState(rm.state);
    }

    rm.onMessage('server_event', (event: any) => {
      if (event?.type === 'match_start') {
        onMatchStart(rm);
      }
    });

    rm.onMessage('opponent_joined', (data: { name: string }) => {
      setOpponentName(data.name);
      soundManager.playVictory();
    });

    rm.onLeave(() => {
      setConnectionStatus('Connection lost');
    });

    rm.onError((code, message) => {
      setErrorMsg(`Game server error (${code}): ${message}`);
    });
  };

  const handleLeaveQueue = () => {
    soundManager.playClick();
    if (room) {
      room.leave();
      setRoom(null);
    }
    setMode('select');
    setOpponentName(null);
    setChallengedFriendName(null);
    setIsReady(false);
  };

  const handleCopyCode = () => {
    soundManager.playClick();
    const shareableUrl = `${window.location.origin}?room=${roomCode}`;
    navigator.clipboard.writeText(shareableUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const toggleReady = () => {
    if (room && !isReady) {
      setIsReady(true);
      room.send('ready', {});
    }
  };

  const copyChallengeUrl = handleCopyCode;
  const cancelLobby = handleLeaveQueue;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (isArenaModalOpen || isCharacterModalOpen || showTimeoutModal) return;

      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        soundManager.playClick();
        if (mode === 'select') {
          initiateQuickDuel();
        } else if (room) {
          toggleReady();
        }
      } else if (e.key === 'Escape') {
        if (mode !== 'select') {
          handleLeaveQueue();
        } else {
          onBackToLanding();
        }
      } else if (e.key.toLowerCase() === 'm') {
        soundManager.toggleMuted();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, room, isReady, initiateQuickDuel, toggleReady, handleLeaveQueue, onBackToLanding, isArenaModalOpen, isCharacterModalOpen, showTimeoutModal]);

  const isNative = isNativeApp();
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  if (isNative || isMobileViewport) {
    return (
      <>
        <MobileGameDashboard
          guest={guest}
          userProfile={userProfile}
          selectedCharacter={selectedCharacter}
          onSelectCharacter={handleCharacterSelect}
          selectedArena={selectedArena}
          onSelectArena={handleArenaSelect}
          onOpenCharacterModal={() => setIsCharacterModalOpen(true)}
          onOpenArenaModal={() => setIsArenaModalOpen(true)}
          onOpenAuth={onOpenAuth || (() => {})}
          onInitiateQuickDuel={initiateQuickDuel}
          onInitiateBotDuel={initiateBotDuel}
          onInitiateCreateChallenge={initiateCreateChallenge}
          onJoinChallenge={handleJoinChallenge}
          onDirectChallengeFriend={handleDirectChallengeFriend}
          onAcceptIncomingChallenge={onAcceptIncomingChallenge || (() => {})}
          onDeclineIncomingChallenge={onDeclineIncomingChallenge || (() => {})}
          mode={mode}
          room={room}
          roomCode={roomCode}
          opponentName={opponentName}
          queueElapsed={queueElapsed}
          mmrTolerance={mmrTolerance}
          isReady={isReady}
          onToggleReady={toggleReady}
          onCancelQueue={handleLeaveQueue}
          serverWarming={serverWarming}
          errorMsg={errorMsg}
          liveStats={liveStats}
          onlineUserIds={onlineUserIds}
          incomingChallenge={incomingChallenge}
          mapCounts={mapCounts}
          onProfileUpdated={() => {
            window.dispatchEvent(new Event('keyfury_profile_updated'));
          }}
        />

        {/* Support modals if opened */}
        <QueueTimeoutModal
          isOpen={showTimeoutModal}
          onClose={handleBackToLobbyFromTimeout}
          onStartBotDuel={handleStartBotFromTimeout}
          onRequeue={handleRequeueFromTimeout}
          onBackToLobby={handleBackToLobbyFromTimeout}
        />
        <CharacterSelectModal
          isOpen={isCharacterModalOpen}
          onClose={() => {
            setIsCharacterModalOpen(false);
            setPendingFight(null);
          }}
          selectedCharacterId={selectedCharacter}
          onSelectCharacter={handleCharacterSelect}
          isFightLaunchFlow={Boolean(pendingFight)}
          fightModeLabel={pendingFight?.type === 'quick' ? 'Quick 1v1 Duel' : 'Duel'}
          onConfirmLaunch={handleConfirmCharacterFight}
        />
        <ArenaSelectModal
          isOpen={isArenaModalOpen}
          onClose={() => {
            setIsArenaModalOpen(false);
            setPendingFight(null);
          }}
          selectedArenaId={selectedArena}
          onSelectArena={handleArenaSelect}
          onStartFight={handleConfirmArenaFight}
          isFightLaunchFlow={Boolean(pendingFight)}
          fightModeLabel={pendingFight?.type === 'quick' ? 'Quick 1v1 Duel' : 'Duel'}
          isMapLocked={mode === 'challenge' && !isChallengeHost}
          mapCounts={mapCounts}
        />
      </>
    );
  }

  return (
    <div className="lobby-container">
      {/* Top Status Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
        <button
          className="btn-secondary"
          onClick={() => {
            soundManager.playClick();
            onBackToLanding();
          }}
          style={{ padding: '7px 12px', fontSize: '0.82rem' }}
        >
          <Sparkles size={15} /> How to Play & Roster
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div className="glass-panel" style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem' }}>
            {connectionStatus === 'Connected' ? (
              <>
                <Wifi size={14} color="#34d399" />
                <span style={{ color: '#34d399', fontWeight: 600 }}>Connected</span>
              </>
            ) : (
              <>
                <WifiOff size={14} color="#f43f5e" />
                <span style={{ color: '#f43f5e', fontWeight: 600 }}>{connectionStatus}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Real Active Player Counter Banner */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        flexWrap: 'wrap',
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
        border: '1px solid rgba(56, 189, 248, 0.2)',
        borderRadius: '14px',
        padding: '10px 16px',
        marginBottom: '20px',
        fontSize: '0.82rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontWeight: 800 }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#34d399', boxShadow: '0 0 10px #34d399', display: 'inline-block' }} />
          <span>{liveStats.onlineWarriors} {liveStats.onlineWarriors === 1 ? 'WARRIOR' : 'WARRIORS'} ONLINE</span>
        </div>
        <div style={{ width: '1px', height: '14px', backgroundColor: 'rgba(255, 255, 255, 0.1)', display: 'inline-block' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#38bdf8', fontWeight: 800 }}>
          <Swords size={15} />
          <span>{liveStats.activeDuels} ACTIVE RANKED {liveStats.activeDuels === 1 ? 'DUEL' : 'DUELS'}</span>
        </div>
      </div>

      {/* Warrior Ranked Dashboard Strip */}
      {(() => {
        const warriorMmr = Math.max(0, activeUser.mmr ?? DEFAULT_STARTING_MMR);
        const warriorTier = activeUser.rankTier || getRankTier(warriorMmr);
        const matches = (activeUser as any).matchesPlayed ?? 0;
        const wins = (activeUser as any).wins ?? 0;
        const winrate = matches > 0 ? Math.round((wins / matches) * 100) : 0;
        const avgWpm = (activeUser as any).avgWpm ?? 0;

        return (
          <div
            className="glass-panel"
            onClick={() => {
              if (onOpenProfile) {
                soundManager.playClick();
                onOpenProfile();
              }
            }}
            title={onOpenProfile ? 'View Profile & Stats' : undefined}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 18px',
              borderRadius: '14px',
              marginBottom: '16px',
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(15, 23, 42, 0.85) 100%)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
              flexWrap: 'wrap',
              gap: '12px',
              cursor: onOpenProfile ? 'pointer' : undefined
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <img
                src={activeUser.avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(activeUser.displayName)}`}
                alt={activeUser.displayName}
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  border: '1.5px solid #38bdf8',
                  objectFit: 'cover'
                }}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-heading)' }}>
                    {activeUser.displayName}
                  </span>
                  {activeUser.isGuest && (
                    <span style={{
                      fontSize: '0.65rem',
                      fontWeight: 800,
                      backgroundColor: 'rgba(251, 191, 36, 0.15)',
                      color: '#fbbf24',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      border: '1px solid rgba(251, 191, 36, 0.3)'
                    }}>
                      GUEST
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 900,
                      fontFamily: 'var(--font-mono)',
                      color: '#38bdf8',
                      backgroundColor: 'rgba(56, 189, 248, 0.12)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      borderRadius: '6px',
                      padding: '2px 6px',
                      letterSpacing: '0.5px'
                    }}
                    title="Official 10-character Warrior ID"
                  >
                    ID: {formatWarriorId(activeUser.id)}
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '1px' }}>
                  Competitive Typist • {matches} Matches Played
                </div>
              </div>
            </div>

            {/* Live Rank & Stats Pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(0, 0, 0, 0.35)',
                padding: '6px 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.3)'
              }}>
                <RankBadge tier={warriorTier} rating={warriorMmr} size="sm" showRating showLabel />
              </div>

              {matches > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.8rem', color: '#cbd5e1' }}>
                  <div>
                    <span style={{ color: '#94a3b8' }}>Winrate: </span>
                    <strong style={{ color: winrate >= 50 ? '#34d399' : '#f87171' }}>{winrate}%</strong>
                  </div>
                  <div style={{ width: '1px', height: '12px', backgroundColor: 'rgba(255,255,255,0.1)' }} />
                  <div>
                    <span style={{ color: '#94a3b8' }}>Avg Speed: </span>
                    <strong style={{ color: '#38bdf8' }}>{avgWpm} WPM</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Active Champion & Active Arena Selection Row */}
      <div className="lobby-hero-arena-row">
        {/* Active Champion Lobby Banner */}
        {(() => {
          const activeFighter = getCharacterDefinition(selectedCharacter);
          const portraitSrc = CHARACTER_PORTRAITS[activeFighter.id] || `/assets/characters/${activeFighter.portraitAssetKey}.svg`;
          const ARCHETYPE_ICONS: Record<string, string> = {
            ironman: '🚀',
            captain_america: '🛡️',
            thor: '⚡',
            hulk: '💥'
          };
          const archetypeIcon = ARCHETYPE_ICONS[activeFighter.id] || '⚔️';

          return (
            <div
              className="glass-panel lobby-hero-arena-card"
              onClick={() => {
                soundManager.playClick();
                setIsCharacterModalOpen(true);
              }}
              style={{
                border: `1px solid ${activeFighter.theme.primaryColor}88`,
                boxShadow: `0 0 16px ${activeFighter.theme.glowColor}`,
                background: `linear-gradient(135deg, ${activeFighter.theme.primaryColor}18 0%, rgba(15, 23, 42, 0.85) 100%)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                <div
                  className="lobby-hero-arena-avatar"
                  style={{
                    border: `1px solid ${activeFighter.theme.primaryColor}`,
                  }}
                >
                  <img
                    src={portraitSrc}
                    alt={activeFighter.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ textAlign: 'left', minWidth: 0 }}>
                  <div style={{
                    fontSize: '0.68rem',
                    color: activeFighter.theme.primaryColor,
                    fontWeight: 800,
                    letterSpacing: '0.5px',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    <span>CHAMPION</span>
                    <span>•</span>
                    <span>{archetypeIcon} {activeFighter.archetypeLabel}</span>
                  </div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 900, color: 'var(--text-heading)', marginTop: '1px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {activeFighter.name}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick();
                  setIsCharacterModalOpen(true);
                }}
                style={{
                  padding: '5px 10px',
                  fontSize: '0.72rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  borderColor: `${activeFighter.theme.primaryColor}66`,
                  flexShrink: 0
                }}
              >
                <Sparkles size={12} color={activeFighter.theme.primaryColor} />
                <span>Switch Champion</span>
              </button>
            </div>
          );
        })()}

        {/* Active Combat Arena Banner */}
        {(() => {
          const activeArenaDef = getArenaDefinition(selectedArena);
          const arenaBg = ARENA_BACKGROUNDS[activeArenaDef.id];

          return (
            <div
              className="glass-panel lobby-hero-arena-card"
              onClick={() => {
                soundManager.playClick();
                setIsArenaModalOpen(true);
              }}
              style={{
                border: `1px solid ${activeArenaDef.theme.primaryColor}88`,
                boxShadow: `0 0 16px ${activeArenaDef.theme.ambientGlow}`,
                background: `linear-gradient(135deg, ${activeArenaDef.theme.primaryColor}18 0%, rgba(15, 23, 42, 0.85) 100%)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                <div
                  className="lobby-hero-arena-avatar"
                  style={{
                    border: `1px solid ${activeArenaDef.theme.primaryColor}`,
                  }}
                >
                  <img
                    src={arenaBg}
                    alt={activeArenaDef.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ textAlign: 'left', minWidth: 0 }}>
                  <div style={{
                    fontSize: '0.68rem',
                    color: activeArenaDef.theme.primaryColor,
                    fontWeight: 800,
                    letterSpacing: '0.5px',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    <span>BATTLEGROUND</span>
                    <span>•</span>
                    <span>{activeArenaDef.subtitle}</span>
                  </div>
                  <div style={{ fontSize: '0.94rem', fontWeight: 900, color: 'var(--text-heading)', marginTop: '1px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {getCleanArenaName(activeArenaDef.name)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  soundManager.playClick();
                  setIsArenaModalOpen(true);
                }}
                style={{
                  padding: '5px 10px',
                  fontSize: '0.72rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  borderColor: `${activeArenaDef.theme.primaryColor}66`,
                  flexShrink: 0
                }}
              >
                <Compass size={12} color={activeArenaDef.theme.primaryColor} />
                <span>Switch Map</span>
              </button>
            </div>
          );
        })()}
      </div>

      <div className="glass-panel lobby-duel-select-panel">
        {mode === 'select' && (
          <div className="lobby-duel-select-grid">
            <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Primary CTA: QUICK DUEL — RANKED 1v1 */}
              <button
                type="button"
                className="glass-panel"
                onClick={initiateQuickDuel}
                data-testid="start-quick-duel-btn"
                aria-label="Quick Duel — Ranked 1v1"
                style={{
                  width: '100%',
                  cursor: 'pointer',
                  padding: '16px 18px',
                  borderRadius: '14px',
                  border: '1.5px solid rgba(56, 189, 248, 0.5)',
                  background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.16) 0%, rgba(124, 58, 237, 0.14) 100%)',
                  boxShadow: '0 8px 28px rgba(56, 189, 248, 0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                  textAlign: 'left'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: '1 1 240px' }}>
                  <div style={{
                    width: '44px', height: '44px', borderRadius: '12px',
                    background: 'linear-gradient(135deg, #38bdf8 0%, #818cf8 100%)',
                    color: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                  }}>
                    <Swords size={22} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-heading)' }}>
                        QUICK DUEL — RANKED 1v1
                      </span>
                      <span style={{
                        fontSize: '0.68rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px',
                        backgroundColor: activeUser.isGuest ? 'rgba(244, 63, 94, 0.16)' : 'rgba(52, 211, 153, 0.16)',
                        color: activeUser.isGuest ? '#fb7185' : '#34d399',
                        border: activeUser.isGuest ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid rgba(52, 211, 153, 0.4)'
                      }}>
                        {activeUser.isGuest ? 'Sign-In Required' : 'Live MMR Match'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                      Requires Sign-In · 200 MMR tiers starting at 0
                    </div>
                  </div>
                </div>

                <div style={{
                  padding: '9px 16px',
                  borderRadius: '10px',
                  fontSize: '0.84rem',
                  fontWeight: 900,
                  background: activeUser.isGuest ? 'linear-gradient(135deg, #ec4899 0%, #7c3aed 100%)' : 'var(--accent-cyan)',
                  color: activeUser.isGuest ? '#ffffff' : '#020617',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap'
                }}>
                  {activeUser.isGuest ? (
                    <>
                      <LogIn size={15} /> Sign In to Play Ranked
                    </>
                  ) : (
                    <>
                      <span>Find Ranked Match</span>
                      <span className="kbd-badge" style={{ fontSize: '0.7rem', padding: '1px 5px', backgroundColor: 'rgba(2,6,23,0.2)', color: '#020617', borderColor: 'rgba(2,6,23,0.3)', boxShadow: 'none' }}>↵</span>
                    </>
                  )}
                </div>
              </button>

              {/* Secondary Mode Cards: Practice vs AI & Play with Friend */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
                {/* Practice vs AI (Unranked) */}
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px',
                    borderRadius: '14px',
                    border: '1px solid rgba(74, 222, 128, 0.35)',
                    background: 'linear-gradient(145deg, rgba(74, 222, 128, 0.08) 0%, rgba(15, 23, 42, 0.85) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: '32px', height: '32px', borderRadius: '9px', background: 'rgba(74, 222, 128, 0.15)', color: '#4ade80', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Bot size={18} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#4ade80' }}>PRACTICE VS AI</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Unranked · 0 MMR</div>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <select
                      value={botDifficulty}
                      onChange={(e) => {
                        e.stopPropagation();
                        setBotDifficulty(e.target.value as any);
                      }}
                      className="lobby-mode-compact-select"
                      style={{ flex: 1, border: '1px solid rgba(74, 222, 128, 0.4)', color: '#4ade80', padding: '7px 8px' }}
                    >
                      <option value="adaptive">⚡ Adaptive</option>
                      <option value="pro">🔥 Pro (90 WPM)</option>
                      <option value="fighter">⚔️ Fighter (60 WPM)</option>
                      <option value="novice">🛡️ Novice (35 WPM)</option>
                    </select>
                    <button
                      type="button"
                      className="btn-primary"
                      data-testid="start-bot-fight-btn"
                      onClick={() => initiateBotDuel(botDifficulty)}
                      style={{
                        padding: '7px 14px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        background: '#22c55e',
                        borderColor: '#4ade80',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      Fight Bot
                    </button>
                  </div>
                </div>

                {/* Play with Friend (Unranked Private Room) */}
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px',
                    borderRadius: '14px',
                    border: '1px solid rgba(244, 63, 94, 0.35)',
                    background: 'linear-gradient(145deg, rgba(244, 63, 94, 0.08) 0%, rgba(15, 23, 42, 0.85) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '9px', background: 'rgba(244, 63, 94, 0.15)', color: '#f43f5e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Link size={18} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 900, color: '#f43f5e' }}>PLAY WITH FRIEND</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Unranked Private Room · 0 MMR</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <select
                      value={challengeDuration}
                      onChange={(e) => {
                        e.stopPropagation();
                        setChallengeDuration(Number(e.target.value));
                      }}
                      className="lobby-mode-compact-select"
                      style={{ flex: 1, border: '1px solid rgba(244, 63, 94, 0.4)', color: '#f43f5e', padding: '7px 8px' }}
                    >
                      <option value={60}>⏱️ 60s</option>
                      <option value={75}>⏱️ 75s</option>
                      <option value={90}>⏱️ 90s</option>
                      <option value={120}>⏱️ 120s</option>
                    </select>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={initiateCreateChallenge}
                      style={{
                        padding: '7px 14px',
                        borderRadius: '8px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        background: '#e11d48',
                        borderColor: '#f43f5e',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      Create Room
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact Join Room Code Bar */}
              <div style={{
                display: 'flex', gap: '8px', alignItems: 'center',
                padding: '8px 12px', borderRadius: '10px',
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                border: '1px solid var(--border-card)'
              }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  JOIN CODE:
                </span>
                <input
                  type="text"
                  placeholder="Paste room code or link..."
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleJoinSubmittedCode(); }}
                  style={{
                    flex: 1, minWidth: 0, padding: '6px 10px', borderRadius: '8px',
                    background: 'var(--btn-sec-bg)', border: '1px solid var(--border-card)',
                    color: 'var(--text-main)', fontSize: '0.8rem', outline: 'none'
                  }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleJoinSubmittedCode}
                  style={{ padding: '6px 14px', fontSize: '0.78rem', flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <LogIn size={14} /> Join
                </button>
              </div>
            </div>

            {/* Compact Online Friends / Invites Card */}
            <div id="lobby-friends-panel" style={{ textAlign: 'left' }}>
              <FriendsColumn
                currentUserId={activeUser.id}
                currentDisplayName={activeUser.displayName}
                onlineUserIds={onlineUserIds}
                onChallengeFriend={handleDirectChallengeFriend}
                isChallenging={isChallengingFriend}
              />
            </div>
          </div>
        )}

        {serverWarming && (
          <div style={{ margin: '20px 0', padding: '14px', background: 'rgba(251, 191, 36, 0.1)', borderRadius: '12px', border: '1px solid rgba(251, 191, 36, 0.3)', color: '#fbbf24', fontSize: '0.88rem' }}>
            <RefreshCw size={18} className="spin" style={{ verticalAlign: 'middle', marginRight: '8px' }} />
            Preparing arena... Connecting to Colyseus server.
          </div>
        )}

        {errorMsg && (
          <div style={{ margin: '16px 0', padding: '12px', background: 'rgba(244, 63, 94, 0.15)', color: '#f43f5e', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
            <AlertCircle size={18} />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === 'quick' && !serverWarming && (
          <div>
            <h2 style={{ fontSize: 'clamp(1.4rem, 4vw, 1.8rem)', fontWeight: 800, marginBottom: '6px', color: 'var(--text-heading)' }}>
              {queueType === 'ranked' ? 'Ranked Competitive Matchmaking' : 'Casual Quick Duel'}
            </h2>

            {/* MMR Range Queue Timer Banner */}
            <div style={{
              margin: '16px auto',
              maxWidth: '480px',
              padding: '18px 16px',
              borderRadius: '16px',
              backgroundColor: 'var(--pill-bg)',
              border: '1px solid var(--border-card)',
              boxShadow: '0 0 35px var(--card-shadow)',
              position: 'relative'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginBottom: '8px' }}>
                <RefreshCw size={20} className="spin" color="var(--accent-cyan)" />
                <span style={{ fontSize: '1.8rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: 'var(--accent-cyan)' }}>
                  {String(Math.floor(queueElapsed / 60)).padStart(2, '0')}:{String(queueElapsed % 60).padStart(2, '0')}
                </span>
              </div>

              <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginBottom: '12px' }}>
                {`Searching for live human opponent... (${Math.max(0, 20 - queueElapsed)}s remaining)`}
              </p>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                flexWrap: 'wrap'
              }}>
                <div style={{
                  backgroundColor: 'rgba(56, 189, 248, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  fontSize: '0.78rem',
                  color: 'var(--accent-cyan)',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <Swords size={13} />
                  <span>±{mmrTolerance} MMR Range</span>
                </div>

                <div style={{
                  backgroundColor: 'rgba(168, 85, 247, 0.1)',
                  border: '1px solid rgba(168, 85, 247, 0.25)',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  fontSize: '0.78rem',
                  color: 'var(--accent-purple)',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <span>±{levelTolerance} Level Range</span>
                </div>
              </div>

              <div style={{
                marginTop: '10px',
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '1px'
              }}>
                {queueElapsed < 4
                  ? 'Phase 1: Strict Skill Match'
                  : queueElapsed < 12
                  ? 'Phase 2: Expanding MMR Tolerance'
                  : queueElapsed < 18
                  ? 'Phase 3: Broad Skill Sweep'
                  : 'Phase 4: Final Queue Sweep'}
              </div>
            </div>

            {queueElapsed >= 30 && !opponentName && (
              <div style={{ margin: '20px 0', padding: '14px', background: 'rgba(99, 102, 241, 0.15)', borderRadius: '12px' }}>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '10px' }}>
                  No player paired yet. Create a challenge link to play with a friend.
                </p>
                <button className="btn-primary" onClick={initiateCreateChallenge} style={{ fontSize: '0.9rem', padding: '10px 20px' }}>
                  <Link size={16} /> Create a Challenge Link
                </button>
              </div>
            )}

            {opponentName ? (
              <div style={{ margin: '20px 0' }}>
                <h3 style={{ color: '#34d399', fontSize: '1.15rem', marginBottom: '14px' }}>Opponent Found: {opponentName}</h3>
                <button className="btn-primary" onClick={toggleReady} style={{ padding: '12px 28px', fontSize: '1rem' }}>
                  {isReady ? 'Ready! Waiting for match start...' : 'Click to Ready Up'} <span className="kbd-badge">Enter</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    handleLeaveQueue();
                    executeBotDuel('adaptive');
                  }}
                  style={{ padding: '10px 18px', fontSize: '0.85rem', backgroundColor: '#22c55e', borderColor: '#4ade80' }}
                >
                  <Bot size={16} /> Play vs AI Bot Immediately
                </button>
                <button className="btn-secondary" onClick={cancelLobby} style={{ padding: '10px 18px', fontSize: '0.85rem' }}>
                  Cancel Queue
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'challenge' && !serverWarming && (() => {
          const currentArenaDef = getArenaDefinition(selectedArena);
          const currentCharDef = getCharacterDefinition(selectedCharacter);
          const arenaBg = ARENA_BACKGROUNDS[currentArenaDef.id];
          const lockedDuration = room?.state?.matchDuration || challengeDuration;

          return (
            <div>
              <h2 style={{ fontSize: 'clamp(1.4rem, 4vw, 1.8rem)', fontWeight: 800, marginBottom: '6px', color: 'var(--text-heading)' }}>Private Challenge Room</h2>

              {/* Locked Match Duration Banner */}
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 16px',
                borderRadius: '12px',
                backgroundColor: 'rgba(244, 63, 94, 0.12)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                color: '#f43f5e',
                fontSize: '0.82rem',
                fontWeight: 800,
                marginBottom: '14px'
              }}>
                <span>⏱️ Match Timer: {lockedDuration}s</span>
                <span>•</span>
                <span>{isChallengeHost ? 'Locked for match' : 'Locked by host'}</span>
              </div>

              {/* Grid with Battleground Card and Fighter Card */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', maxWidth: '520px', margin: '0 auto 16px' }}>
                {/* Battleground Card */}
                <div
                  onClick={() => {
                    if (isChallengeHost) {
                      soundManager.playClick();
                      setIsArenaModalOpen(true);
                    }
                  }}
                  style={{
                    borderRadius: '16px',
                    overflow: 'hidden',
                    position: 'relative',
                    height: '110px',
                    border: `1.5px solid ${currentArenaDef.theme.primaryColor}88`,
                    boxShadow: `0 8px 24px rgba(0,0,0,0.5), 0 0 20px ${currentArenaDef.theme.ambientGlow}`,
                    cursor: isChallengeHost ? 'pointer' : 'default',
                    display: 'flex',
                    alignItems: 'flex-end',
                    padding: '12px 14px',
                    textAlign: 'left'
                  }}
                >
                  <img
                    src={arenaBg}
                    alt={currentArenaDef.name}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(9, 13, 22, 0.95) 0%, rgba(9, 13, 22, 0.3) 100%)' }} />

                  <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: currentArenaDef.theme.accentColor, fontWeight: 800, textTransform: 'uppercase' }}>
                        {isChallengeHost ? 'ARENA (HOST)' : 'ARENA (LOCKED BY HOST)'}
                      </div>
                      <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#ffffff' }}>
                        {getCleanArenaName(currentArenaDef.name)}
                      </div>
                    </div>
                    {isChallengeHost ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          soundManager.playClick();
                          setIsArenaModalOpen(true);
                        }}
                        style={{ padding: '4px 8px', fontSize: '0.70rem', borderColor: `${currentArenaDef.theme.primaryColor}88` }}
                      >
                        <Compass size={12} color={currentArenaDef.theme.primaryColor} /> Change
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700, padding: '3px 6px', background: 'rgba(0,0,0,0.4)', borderRadius: '6px' }}>
                        🔒 Locked
                      </span>
                    )}
                  </div>
                </div>

                {/* Fighter Selection Card (joining player & host can change character) */}
                <div
                  onClick={() => {
                    soundManager.playClick();
                    setIsCharacterModalOpen(true);
                  }}
                  style={{
                    borderRadius: '16px',
                    overflow: 'hidden',
                    position: 'relative',
                    height: '110px',
                    border: '1.5px solid rgba(56, 189, 248, 0.5)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-end',
                    padding: '12px 14px',
                    textAlign: 'left',
                    background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.9) 0%, rgba(30, 41, 59, 0.8) 100%)'
                  }}
                >
                  <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <img
                        src={CHARACTER_PORTRAITS[currentCharDef.id]}
                        alt={currentCharDef.name}
                        style={{ width: '40px', height: '40px', borderRadius: '10px', objectFit: 'cover', border: '1px solid rgba(56, 189, 248, 0.5)' }}
                      />
                      <div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--accent-cyan)', fontWeight: 800, textTransform: 'uppercase' }}>
                          YOUR FIGHTER
                        </div>
                        <div style={{ fontSize: '0.98rem', fontWeight: 900, color: '#ffffff' }}>
                          {currentCharDef.name}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundManager.playClick();
                        setIsCharacterModalOpen(true);
                      }}
                      style={{ padding: '4px 8px', fontSize: '0.70rem', borderColor: 'rgba(56, 189, 248, 0.5)' }}
                    >
                      Change
                    </button>
                  </div>
                </div>
              </div>

              {!isChallengeHost && (
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '12px' }}>
                  The host has chosen the battleground. You may customize your fighter.
                </div>
              )}

              {roomCode && (
                <div style={{ margin: '16px 0' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Share room link or Room ID with your opponent:</span>
                  <div style={{ display: 'flex', gap: '8px', maxWidth: '520px', margin: '8px auto', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}/?room=${roomCode}`}
                      style={{
                        flex: '1 1 200px', padding: '10px 12px', borderRadius: '8px', background: 'var(--btn-sec-bg)',
                        border: '1px solid var(--border-card)', color: 'var(--text-main)', fontSize: '0.85rem'
                      }}
                    />
                    <button className="btn-secondary" onClick={copyChallengeUrl} style={{ padding: '10px 16px', fontSize: '0.85rem' }}>
                      {copied ? <Check size={16} color="#34d399" /> : <Copy size={16} />}
                      {copied ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>
                </div>
              )}

              {opponentName ? (
                <div style={{ margin: '20px 0' }}>
                  <h3 style={{ color: '#34d399', fontSize: '1.15rem', marginBottom: '14px' }}>Opponent Joined: {opponentName}</h3>
                  <button className="btn-primary" onClick={toggleReady} style={{ padding: '12px 28px', fontSize: '1rem' }}>
                    {isReady ? 'Ready! Waiting for opponent...' : 'Click to Ready Up'}
                  </button>
                </div>
              ) : (
                <div style={{ margin: '20px 0' }}>
                  <p style={{ color: challengedFriendName ? '#38bdf8' : 'var(--text-muted)', fontStyle: 'italic', marginBottom: '8px', fontSize: '0.88rem' }}>
                    {challengedFriendName
                      ? `⚡ Direct challenge sent to ${challengedFriendName}! Waiting for them to accept...`
                      : 'Waiting for your opponent to open the link or enter the Room ID...'}
                  </p>
                  {challengedFriendName && (
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                      (The shareable room link below is also active if they prefer joining via link)
                    </div>
                  )}
                </div>
              )}

              <button className="btn-secondary" onClick={cancelLobby} style={{ padding: '10px 20px', fontSize: '0.85rem' }}>
                Cancel Room
              </button>
            </div>
          );
        })()}

        {mode === 'bot' && !serverWarming && (() => {
          const currentArenaDef = getArenaDefinition(selectedArena);
          const arenaBg = ARENA_BACKGROUNDS[currentArenaDef.id];

          return (
            <div>
              <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '6px', color: 'var(--text-heading)' }}>Solo Practice vs AI Bot</h2>
              <p style={{ color: '#4ade80', fontSize: '0.95rem', margin: '4px 0 16px' }}>
                Opponent Ready: AI Bot Fighter ({botDifficulty.toUpperCase()})
              </p>

              {/* Selected Arena Preview & Quick-Switch in Practice Lobby */}
              <div
                onClick={() => {
                  soundManager.playClick();
                  setIsArenaModalOpen(true);
                }}
                style={{
                  maxWidth: '480px',
                  margin: '0 auto 20px',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  position: 'relative',
                  height: '110px',
                  border: `1.5px solid ${currentArenaDef.theme.primaryColor}88`,
                  boxShadow: `0 8px 24px rgba(0,0,0,0.5), 0 0 20px ${currentArenaDef.theme.ambientGlow}`,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-end',
                  padding: '14px 18px',
                  textAlign: 'left'
                }}
              >
                <img
                  src={arenaBg}
                  alt={currentArenaDef.name}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(0deg, rgba(9, 13, 22, 0.95) 0%, rgba(9, 13, 22, 0.3) 100%)' }} />

                <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', width: '100%' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: currentArenaDef.theme.accentColor, fontWeight: 800, textTransform: 'uppercase' }}>
                      SELECTED BATTLEGROUND • {currentArenaDef.subtitle}
                    </div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#ffffff' }}>
                      {getCleanArenaName(currentArenaDef.name)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={(e) => {
                      e.stopPropagation();
                      soundManager.playClick();
                      setIsArenaModalOpen(true);
                    }}
                    style={{ padding: '6px 12px', fontSize: '0.75rem', borderColor: `${currentArenaDef.theme.primaryColor}88` }}
                  >
                    <Compass size={13} color={currentArenaDef.theme.primaryColor} /> Change Arena
                  </button>
                </div>
              </div>

              <div style={{ margin: '24px 0' }}>
                <button data-testid="ready-up-btn" className="btn-primary" onClick={toggleReady} style={{ padding: '14px 32px', fontSize: '1.1rem' }}>
                  <Swords size={20} /> {isReady ? 'Ready! Starting 3-2-1 Countdown...' : 'Ready Up & Fight Bot!'}
                </button>
              </div>
              <button className="btn-secondary" onClick={cancelLobby}>
                Cancel Practice
              </button>
            </div>
          );
        })()}
      </div>

      {/* Queue Timeout Prompt Modal */}
      <QueueTimeoutModal
        isOpen={showTimeoutModal}
        onClose={handleBackToLobbyFromTimeout}
        onStartBotDuel={handleStartBotFromTimeout}
        onRequeue={handleRequeueFromTimeout}
        onBackToLobby={handleBackToLobbyFromTimeout}
      />

      {/* Character Selection Modal */}
      <CharacterSelectModal
        isOpen={isCharacterModalOpen}
        onClose={() => {
          setIsCharacterModalOpen(false);
          setPendingFight(null);
        }}
        selectedCharacterId={selectedCharacter}
        onSelectCharacter={handleCharacterSelect}
        isFightLaunchFlow={Boolean(pendingFight)}
        fightModeLabel={
          pendingFight?.type === 'quick'
            ? 'Quick 1v1 Duel'
            : pendingFight?.type === 'bot'
            ? `Solo Practice (${(pendingFight.botDifficulty || botDifficulty).toUpperCase()})`
            : pendingFight?.type === 'challenge'
            ? 'Private Challenge Duel'
            : 'Duel'
        }
        onConfirmLaunch={handleConfirmCharacterFight}
      />

      {/* Arena Selection Modal */}
      <ArenaSelectModal
        isOpen={isArenaModalOpen}
        onClose={() => {
          setIsArenaModalOpen(false);
          setPendingFight(null);
        }}
        selectedArenaId={selectedArena}
        onSelectArena={handleArenaSelect}
        onStartFight={handleConfirmArenaFight}
        isFightLaunchFlow={Boolean(pendingFight)}
        fightModeLabel={
          pendingFight?.type === 'quick'
            ? 'Quick 1v1 Duel'
            : pendingFight?.type === 'bot'
            ? `Solo Practice (${(pendingFight.botDifficulty || botDifficulty).toUpperCase()})`
            : pendingFight?.type === 'challenge'
            ? 'Private Challenge Duel'
            : 'Duel'
        }
        isMapLocked={mode === 'challenge' && !isChallengeHost}
        mapCounts={mapCounts}
      />
    </div>
  );
};

export default LobbyPage;
