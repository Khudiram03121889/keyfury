import React, { useState, useEffect } from 'react';
import { Room } from 'colyseus.js';
import { GuestProfile, UserProfile } from '../lib/supabase';
import { soundManager } from '../audio/SoundManager';
import { PostMatchScreen, MatchPlayerStats } from '../components/ranked/PostMatchScreen';
import { DEFAULT_STARTING_MMR } from '../components/ranked/RankBadge';

interface ResultPageProps {
  room: Room;
  guest: GuestProfile;
  matchResult: any;
  userProfile?: UserProfile | null;
  onReturnToLobby: () => void;
  onOpenProfile?: () => void;
  onRematchStart?: () => void;
}

export const ResultPage: React.FC<ResultPageProps> = ({
  room,
  guest,
  matchResult,
  userProfile,
  onReturnToLobby,
  onOpenProfile,
  onRematchStart
}) => {
  const winnerId = matchResult?.winnerSessionId ?? null;
  const endReason = matchResult?.reason || matchResult?.endReason;
  const isDraw = !winnerId || endReason === 'draw';
  const isWinner = !isDraw && winnerId === room.sessionId;
  const isBotMatch = Boolean(
    (room as any)?.metadata?.withBot ||
    matchResult?.withBot ||
    (matchResult?.players && Object.values(matchResult.players).some((p: any) => p?.profileId?.startsWith?.('bot')))
  );
  const isChallengeMatch = Boolean((room as any)?.metadata?.isChallenge || matchResult?.isChallenge);
  const isRankedMatch = !isBotMatch && !isChallengeMatch;

  const [rematchStatus, setRematchStatus] = useState<'idle' | 'pending' | 'received' | 'accepted' | 'dismissed'>('idle');
  const [rematchRequesterName, setRematchRequesterName] = useState<string>('');
  const [dismissReason, setDismissReason] = useState<string>('');

  useEffect(() => {
    if (!room) return;
    let dismissTimer: ReturnType<typeof setTimeout> | null = null;

    const stateSub = room.onStateChange((state: any) => {
      if (state.status === 'countdown' || state.status === 'in_progress') {
        onRematchStart?.();
      }
    });

    const msgSub = room.onMessage('server_event', (event: any) => {
      if (event.type === 'rematch_request') {
        if (event.requesterSessionId !== room.sessionId) {
          setRematchStatus('received');
          setRematchRequesterName(event.requesterDisplayName || 'Opponent');
        }
      } else if (event.type === 'rematch_dismissed') {
        setRematchStatus('dismissed');
        setDismissReason(event.reason || 'declined');
        if (dismissTimer) clearTimeout(dismissTimer);
        dismissTimer = setTimeout(() => {
          setRematchStatus('idle');
        }, 3500);
      } else if (event.type === 'match_start') {
        onRematchStart?.();
      }
    });

    return () => {
      if (dismissTimer) clearTimeout(dismissTimer);
      try {
        (stateSub as any)?.remove?.();
        (msgSub as any)?.remove?.();
      } catch (_e) {}
    };
  }, [room, onRematchStart]);

  let myRawStats: any = null;
  let oppRawStats: any = null;

  if (matchResult?.players) {
    if (typeof matchResult.players.forEach === 'function') {
      matchResult.players.forEach((p: any, sId: string) => {
        if (sId === room.sessionId) myRawStats = p;
        else oppRawStats = p;
      });
    } else {
      Object.keys(matchResult.players).forEach((sId) => {
        if (sId === room.sessionId) myRawStats = matchResult.players[sId];
        else oppRawStats = matchResult.players[sId];
      });
    }
  }

  let calculatedMmrDelta = 0;
  let calculatedNewMmr: number | undefined = undefined;
  const baseMmr = Math.max(0, typeof userProfile?.mmr === 'number' ? userProfile.mmr : ((guest as any)?.mmr ?? DEFAULT_STARTING_MMR));

  if (!isRankedMatch) {
    // Bot & Friend Challenges are strictly Unranked (0 MMR delta, MMR unchanged)
    calculatedMmrDelta = 0;
    calculatedNewMmr = baseMmr;
  } else if (matchResult?.mmrDeltas && matchResult.mmrDeltas[room.sessionId]) {
    calculatedMmrDelta = matchResult.mmrDeltas[room.sessionId].delta;
    calculatedNewMmr = matchResult.mmrDeltas[room.sessionId].newMmr;
  } else if (myRawStats?.mmrDelta !== undefined || myRawStats?.mmr_delta !== undefined) {
    calculatedMmrDelta = myRawStats?.mmrDelta ?? myRawStats?.mmr_delta ?? 0;
    calculatedNewMmr = myRawStats?.newMmr ?? myRawStats?.new_mmr ?? (typeof myRawStats?.mmr === 'number' ? myRawStats.mmr : Math.max(0, baseMmr + calculatedMmrDelta));
  } else {
    calculatedMmrDelta = 0;
    calculatedNewMmr = typeof myRawStats?.mmr === 'number' ? myRawStats.mmr : baseMmr;
  }

  const playerStats: MatchPlayerStats = {
    displayName:
      (userProfile?.displayName && userProfile.displayName !== 'undefined' ? userProfile.displayName : null) ||
      (guest.displayName && guest.displayName !== 'undefined' ? guest.displayName : null) ||
      (myRawStats?.displayName && myRawStats.displayName !== 'undefined' ? myRawStats.displayName : null) ||
      'Warrior',
    avatarUrl: userProfile?.avatarUrl || guest.avatarUrl,
    wpm: myRawStats?.acceptedWpm ?? myRawStats?.accepted_wpm ?? 0,
    accuracy: myRawStats?.accuracy ?? 0,
    maxCombo: myRawStats?.highestCombo ?? myRawStats?.highest_combo ?? 0,
    finalHealth: myRawStats?.health ?? myRawStats?.final_health ?? 0,
    wordsCompleted: myRawStats?.wordsCompleted ?? myRawStats?.words_completed ?? 0,
    mmrDelta: calculatedMmrDelta,
    newMmr: calculatedNewMmr
  };

  const opponentStats: MatchPlayerStats = {
    displayName: oppRawStats?.displayName || 'Opponent Warrior',
    avatarUrl: oppRawStats?.avatarUrl || 'https://api.dicebear.com/7.x/bottts/svg?seed=Opponent',
    wpm: oppRawStats?.acceptedWpm ?? oppRawStats?.accepted_wpm ?? 0,
    accuracy: oppRawStats?.accuracy ?? 0,
    maxCombo: oppRawStats?.highestCombo ?? oppRawStats?.highest_combo ?? 0,
    finalHealth: oppRawStats?.health ?? oppRawStats?.final_health ?? 0,
    wordsCompleted: oppRawStats?.wordsCompleted ?? oppRawStats?.words_completed ?? 0
  };

  const handleRequestRematch = () => {
    soundManager.playClick();
    setRematchStatus('pending');
    try {
      room.send('rematch_vote', { accepted: true });
    } catch (_e) {}
  };

  const handleAcceptRematch = () => {
    soundManager.playClick();
    setRematchStatus('pending');
    try {
      room.send('rematch_vote', { accepted: true });
    } catch (_e) {}
  };

  const handleDeclineRematch = () => {
    soundManager.playClick();
    setRematchStatus('idle');
    try {
      room.send('rematch_vote', { accepted: false });
    } catch (_e) {}
  };

  return (
    <PostMatchScreen
      isWinner={isWinner}
      isDraw={isDraw}
      endReason={endReason}
      isBotMatch={isBotMatch}
      isRanked={!isBotMatch && !isChallengeMatch}
      matchSaveId={matchResult?.matchSaveId}
      skipSave={Boolean(matchResult?.statsAlreadySaved)}
      playerStats={playerStats}
      opponentStats={opponentStats}
      userProfile={userProfile || (guest as any)}
      onPlayAgain={handleRequestRematch}
      onReturnToLobby={onReturnToLobby}
      onViewProfile={onOpenProfile}
      rematchStatus={rematchStatus}
      rematchRequesterName={rematchRequesterName}
      dismissReason={dismissReason}
      onAcceptRematch={handleAcceptRematch}
      onDeclineRematch={handleDeclineRematch}
    />
  );
};

export default ResultPage;
