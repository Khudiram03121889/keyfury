import React, { useState, useEffect } from 'react';
import { X, User, Trophy, Zap, Target, Flame, Palette, Edit2, Check, LogOut, History, Shield, Sparkles, Award, Lock, CheckCircle2, Download, Copy, Link2 } from 'lucide-react';
import { UserProfile, MatchHistoryItem, updateUserProfile, getRecentGuestMatches, signOut, getUserAchievements, UserAchievement, DEFAULT_ACHIEVEMENTS, Achievement } from '../../lib/supabase';
import { RankBadge } from '../ranked/RankBadge';
import { RankTiersModal } from '../ranked/RankTiersModal';
import { downloadMatchCard } from '../../lib/downloadMatchCard';
import { formatWarriorId } from '../../lib/warriorId';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile | null;
  onProfileUpdated?: () => void;
  onUpgradeGuest?: () => void;
  onOpenAuth?: (mode: 'login' | 'register' | 'link_id') => void;
}

const PRESET_AVATARS = [
  'https://api.dicebear.com/7.x/bottts/svg?seed=ViperType',
  'https://api.dicebear.com/7.x/bottts/svg?seed=NeonStrike',
  'https://api.dicebear.com/7.x/bottts/svg?seed=CyberDash',
  'https://api.dicebear.com/7.x/bottts/svg?seed=Quantum',
  'https://api.dicebear.com/7.x/bottts/svg?seed=Warrior',
  'https://api.dicebear.com/7.x/bottts/svg?seed=SwiftFalcon'
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onProfileUpdated,
  onUpgradeGuest,
  onOpenAuth
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'achievements' | 'avatars' | 'history'>('overview');
  const [matchHistory, setMatchHistory] = useState<MatchHistoryItem[]>([]);
  const [userAchievements, setUserAchievements] = useState<UserAchievement[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showRankTiersModal, setShowRankTiersModal] = useState(false);
  const [achCategoryFilter, setAchCategoryFilter] = useState<'all' | 'combat' | 'speed' | 'ranked' | 'skill'>('all');
  const [copiedId, setCopiedId] = useState(false);

  // Edit fields
  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [bio, setBio] = useState(userProfile?.bio || '');
  const [selectedAvatar, setSelectedAvatar] = useState(userProfile?.avatarUrl || PRESET_AVATARS[0]);
  const [saving, setSaving] = useState(false);

  const handleCopyWarriorId = () => {
    if (!userProfile?.id) return;
    const code = formatWarriorId(userProfile.id);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code);
    }
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName);
      setBio(userProfile.bio);
      setSelectedAvatar(userProfile.avatarUrl);
    }
  }, [userProfile]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab('overview');
      setIsEditing(false);
    }
    if (isOpen && userProfile?.id) {
      setLoadingHistory(true);
      getRecentGuestMatches(userProfile.id).then((history) => {
        setMatchHistory(history);
        setLoadingHistory(false);
      });
      getUserAchievements(userProfile.id).then((achievements) => {
        setUserAchievements(achievements);
      });
    }
  }, [isOpen, userProfile?.id]);

  if (!isOpen || !userProfile) return null;

  const handleSaveProfile = async () => {
    setSaving(true);
    await updateUserProfile(userProfile.id, {
      displayName,
      bio,
      avatarUrl: selectedAvatar
    });
    localStorage.setItem('keyfury_avatar', selectedAvatar);
    localStorage.setItem('keyfury_guest_name', displayName);
    setSaving(false);
    setIsEditing(false);
    if (onProfileUpdated) onProfileUpdated();
  };

  const handleLogout = async () => {
    await signOut();
    onClose();
    window.location.reload();
  };

  const winRate = userProfile.matchesPlayed > 0
    ? Math.round((userProfile.wins / userProfile.matchesPlayed) * 100)
    : 0;

  const unlockedCount = DEFAULT_ACHIEVEMENTS.filter((ach) =>
    userAchievements.some((ua) => ua.achievementId === ach.id && ua.unlocked)
  ).length;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        backgroundColor: 'rgba(5, 7, 13, 0.85)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel modal-dialog-content"
        style={{
          width: '100%',
          maxWidth: '720px',
          maxHeight: 'calc(100vh - 32px)',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid rgba(129, 140, 248, 0.3)',
          boxShadow: '0 0 50px rgba(99, 102, 241, 0.25)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            background: 'none',
            border: 'none',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '6px',
            borderRadius: '8px',
            zIndex: 10
          }}
        >
          <X size={22} />
        </button>

        {/* Profile Card Header Banner */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.4), rgba(236, 72, 153, 0.3))',
          padding: '20px 56px 16px 24px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          position: 'relative',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            {/* Avatar */}
            <div style={{ position: 'relative' }}>
              <img
                src={selectedAvatar}
                alt={userProfile.displayName}
                style={{
                  width: '68px',
                  height: '68px',
                  borderRadius: '16px',
                  backgroundColor: 'rgba(15, 23, 42, 0.9)',
                  border: '2px solid #38bdf8',
                  padding: '3px',
                  boxShadow: '0 0 20px rgba(56, 189, 248, 0.4)',
                  objectFit: 'cover'
                }}
              />
              {userProfile.isGuest && (
                <span style={{
                  position: 'absolute',
                  bottom: '-4px',
                  right: '-4px',
                  backgroundColor: '#fbbf24',
                  color: '#090d16',
                  fontSize: '0.65rem',
                  fontWeight: 900,
                  padding: '2px 6px',
                  borderRadius: '6px',
                  textTransform: 'uppercase'
                }}>
                  GUEST
                </span>
              )}
            </div>

            {/* Name & Bio */}
            <div style={{ flex: 1, minWidth: '200px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <h2 style={{ fontSize: '1.5rem', fontWeight: 900, letterSpacing: '-0.5px' }}>
                  {displayName || userProfile.displayName}
                </h2>
                <button
                  onClick={() => setIsEditing(!isEditing)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#f8fafc',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Edit2 size={14} /> {isEditing ? 'Cancel' : 'Edit'}
                </button>
              </div>
              <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: '2px' }}>
                {bio || userProfile.bio || 'KeyFury competitive typist warrior.'}
              </p>

              {/* Official 10-character Warrior ID Row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  border: '1.5px solid rgba(56, 189, 248, 0.35)',
                  borderRadius: '8px',
                  padding: '3px 8px'
                }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: '#38bdf8', letterSpacing: '0.6px' }}>
                    ID: {formatWarriorId(userProfile.id)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyWarriorId}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: copiedId ? '#34d399' : '#94a3b8',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                    title="Copy 10-character Warrior ID"
                  >
                    {copiedId ? <Check size={13} color="#34d399" /> : <Copy size={13} />}
                  </button>
                </div>

                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('link_id')}
                    style={{
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      borderRadius: '8px',
                      color: '#cbd5e1',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title="Sync with your Android APK or another browser"
                  >
                    <Link2 size={12} /> Sync / Link ID
                  </button>
                )}
              </div>
            </div>

            {/* Rank Badge Header (Clickable to view all Rank Tiers & Progression) */}
            <div
              onClick={() => setShowRankTiersModal(true)}
              title="Click to view all Rank Tiers & Progression"
              style={{
                cursor: 'pointer',
                padding: '6px 12px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.15)',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(56, 189, 248, 0.15)';
                e.currentTarget.style.borderColor = 'rgba(56, 189, 248, 0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
              }}
            >
              <RankBadge
                tier={userProfile.rankTier}
                rating={userProfile.mmr}
                size="lg"
                showLabel
                showRating
              />
            </div>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          flexShrink: 0,
          overflowX: 'auto'
        }}>
          <button
            onClick={() => setActiveTab('overview')}
            style={{
              flex: 1,
              padding: '12px 10px',
              border: 'none',
              borderBottom: activeTab === 'overview' ? '3px solid #38bdf8' : '3px solid transparent',
              background: 'none',
              color: activeTab === 'overview' ? '#f8fafc' : '#94a3b8',
              fontWeight: 800,
              fontSize: '0.82rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            <Trophy size={16} /> Overview
          </button>
          <button
            onClick={() => setActiveTab('achievements')}
            style={{
              flex: 1,
              padding: '12px 10px',
              border: 'none',
              borderBottom: activeTab === 'achievements' ? '3px solid #38bdf8' : '3px solid transparent',
              background: 'none',
              color: activeTab === 'achievements' ? '#f8fafc' : '#94a3b8',
              fontWeight: 800,
              fontSize: '0.82rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            <Award size={16} /> Achievements ({unlockedCount}/{DEFAULT_ACHIEVEMENTS.length})
          </button>
          <button
            onClick={() => setActiveTab('avatars')}
            style={{
              flex: 1,
              padding: '12px 10px',
              border: 'none',
              borderBottom: activeTab === 'avatars' ? '3px solid #38bdf8' : '3px solid transparent',
              background: 'none',
              color: activeTab === 'avatars' ? '#f8fafc' : '#94a3b8',
              fontWeight: 800,
              fontSize: '0.82rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            <Sparkles size={16} /> Avatars
          </button>
          <button
            onClick={() => setActiveTab('history')}
            style={{
              flex: 1,
              padding: '12px 10px',
              border: 'none',
              borderBottom: activeTab === 'history' ? '3px solid #38bdf8' : '3px solid transparent',
              background: 'none',
              color: activeTab === 'history' ? '#f8fafc' : '#94a3b8',
              fontWeight: 800,
              fontSize: '0.82rem',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            <History size={16} /> Match History
          </button>
        </div>

        {/* Modal Body Content */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
          {/* Edit Form Popup */}
          {isEditing && (
            <div style={{
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              borderRadius: '14px',
              padding: '16px',
              marginBottom: '20px'
            }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, marginBottom: '12px', color: '#38bdf8' }}>
                EDIT WARRIOR PROFILE
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    style={{
                      width: '100%',
                      backgroundColor: 'rgba(30, 41, 59, 0.8)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '8px',
                      padding: '8px 10px',
                      color: '#fff',
                      fontSize: '0.9rem'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Bio
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    style={{
                      width: '100%',
                      backgroundColor: 'rgba(30, 41, 59, 0.8)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '8px',
                      padding: '8px 10px',
                      color: '#fff',
                      fontSize: '0.9rem'
                    }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button className="btn-secondary" onClick={() => setIsEditing(false)} style={{ padding: '6px 14px', fontSize: '0.8rem' }}>
                  Cancel
                </button>
                <button className="btn-primary" onClick={handleSaveProfile} disabled={saving} style={{ padding: '6px 14px', fontSize: '0.8rem' }}>
                  <Check size={14} /> {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div>
              {/* Stats Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px', marginBottom: '20px' }}>
                <div style={{
                  backgroundColor: 'var(--pill-bg)',
                  border: '1px solid var(--border-card)',
                  borderRadius: '12px',
                  padding: '14px',
                  textAlign: 'center'
                }}>
                  <Zap size={20} color="var(--accent-amber)" style={{ marginBottom: '4px' }} />
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
                    {userProfile.avgWpm}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>AVG WPM</div>
                </div>

                <div style={{
                  backgroundColor: 'var(--pill-bg)',
                  border: '1px solid var(--border-card)',
                  borderRadius: '12px',
                  padding: '14px',
                  textAlign: 'center'
                }}>
                  <Flame size={20} color="var(--accent-pink)" style={{ marginBottom: '4px' }} />
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
                    {userProfile.peakWpm}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>PEAK WPM</div>
                </div>

                <div style={{
                  backgroundColor: 'var(--pill-bg)',
                  border: '1px solid var(--border-card)',
                  borderRadius: '12px',
                  padding: '14px',
                  textAlign: 'center'
                }}>
                  <Target size={20} color="var(--accent-green)" style={{ marginBottom: '4px' }} />
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
                    {userProfile.accuracy}%
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>ACCURACY</div>
                </div>

                <div style={{
                  backgroundColor: 'var(--pill-bg)',
                  border: '1px solid var(--border-card)',
                  borderRadius: '12px',
                  padding: '14px',
                  textAlign: 'center'
                }}>
                  <Trophy size={20} color="var(--accent-purple)" style={{ marginBottom: '4px' }} />
                  <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-main)' }}>
                    {winRate}%
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>WIN RATE</div>
                </div>
              </div>

              {/* Combat Record Card — Classified by Mode */}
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
                  <div style={{
                    backgroundColor: 'var(--pill-bg)',
                    border: '1px solid var(--border-card)',
                    borderRadius: '14px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                  }}>
                    <h4 style={{ fontSize: '0.85rem', fontWeight: 800, margin: 0, color: 'var(--text-muted)', letterSpacing: '1px' }}>
                      MATCH RECORD BY MODE
                    </h4>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.28)' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#38bdf8', marginBottom: '4px' }}>RANKED 1v1</div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)' }}>
                          {rankedItems.length > 0 ? `${countW(rankedItems)}W - ${countL(rankedItems)}L` : `${userProfile.wins}W - ${userProfile.losses}L`}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          MMR: <strong style={{ color: '#38bdf8' }}>{Math.max(0, userProfile.mmr || 0)}</strong>
                        </div>
                      </div>

                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.28)' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#4ade80', marginBottom: '4px' }}>BOT MATCHES (UNRANKED)</div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)' }}>
                          {countW(botItems)}W - {countL(botItems)}L
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>0 MMR · Practice</div>
                      </div>

                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(244, 63, 94, 0.08)', border: '1px solid rgba(244, 63, 94, 0.28)' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#fb7185', marginBottom: '4px' }}>FRIEND CHALLENGES (UNRANKED)</div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)' }}>
                          {countW(friendItems)}W - {countL(friendItems)}L
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>0 MMR · Private Room</div>
                      </div>
                    </div>

                    {/* Overall Summary & Progress Bar */}
                    <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <span>Total Matches: <strong style={{ color: 'var(--text-main)' }}>{userProfile.matchesPlayed}</strong></span>
                      <span>Overall Wins: <strong style={{ color: '#34d399' }}>{userProfile.wins}</strong></span>
                      <span>Overall Losses: <strong style={{ color: '#f43f5e' }}>{userProfile.losses}</strong></span>
                    </div>
                    <div style={{ width: '100%', height: '8px', backgroundColor: 'rgba(244, 63, 94, 0.4)', borderRadius: '999px', overflow: 'hidden', display: 'flex' }}>
                      <div style={{ width: `${winRate}%`, height: '100%', backgroundColor: '#34d399', transition: 'width 0.5s ease' }} />
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB: ACHIEVEMENTS */}
          {activeTab === 'achievements' && (
            <div>
              {/* Category Filter Pills */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: 'All', icon: '🌟' },
                  { id: 'combat', label: 'Combat', icon: '🥊' },
                  { id: 'speed', label: 'Speed', icon: '⚡' },
                  { id: 'ranked', label: 'Ranked', icon: '🏆' },
                  { id: 'skill', label: 'Skill', icon: '🎯' }
                ].map((cat) => {
                  const count = cat.id === 'all' 
                    ? DEFAULT_ACHIEVEMENTS.length 
                    : DEFAULT_ACHIEVEMENTS.filter((a) => a.category === cat.id).length;
                  const isActive = achCategoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => setAchCategoryFilter(cat.id as any)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '20px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: isActive ? '1px solid #38bdf8' : '1px solid var(--border-card)',
                        background: isActive ? 'rgba(56, 189, 248, 0.2)' : 'var(--btn-sec-bg)',
                        color: isActive ? '#38bdf8' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                      <span style={{
                        fontSize: '0.7rem',
                        opacity: 0.75,
                        backgroundColor: isActive ? 'rgba(56, 189, 248, 0.3)' : 'rgba(255,255,255,0.08)',
                        padding: '1px 6px',
                        borderRadius: '10px'
                      }}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(1, 1fr)', gap: '10px' }}>
                {DEFAULT_ACHIEVEMENTS
                  .filter((ach) => achCategoryFilter === 'all' || ach.category === achCategoryFilter)
                  .map((ach) => {
                    const ua = userAchievements.find((a) => a.achievementId === ach.id);
                    const isUnlocked = ua ? ua.unlocked : false;
                    const progress = ua ? ua.progress : 0;
                    const pct = Math.min(100, Math.round((progress / ach.maxProgress) * 100));

                    return (
                      <div
                        key={ach.id}
                        style={{
                          backgroundColor: isUnlocked ? 'var(--pill-bg)' : 'var(--btn-sec-bg)',
                          border: isUnlocked ? '1px solid var(--accent-cyan)' : '1px solid var(--border-card)',
                          boxShadow: isUnlocked ? '0 0 16px var(--card-shadow)' : 'none',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '14px',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <div style={{
                          fontSize: '1.6rem',
                          width: '46px',
                          height: '46px',
                          borderRadius: '12px',
                          backgroundColor: isUnlocked ? 'rgba(56, 189, 248, 0.15)' : 'var(--pill-bg)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: isUnlocked ? '1px solid var(--accent-cyan)' : '1px solid var(--border-card)',
                          flexShrink: 0,
                          opacity: isUnlocked ? 1 : 0.7
                        }}>
                          {ach.icon}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <h4 style={{ fontSize: '0.9rem', fontWeight: 900, color: 'var(--text-main)' }}>
                                {ach.title}
                              </h4>
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.12)', padding: '1px 6px', borderRadius: '4px' }}>
                                +{ach.rewardXp} XP
                              </span>
                            </div>
                            {isUnlocked ? (
                              <span style={{
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                color: '#34d399',
                                backgroundColor: 'rgba(52, 211, 153, 0.15)',
                                padding: '2px 6px',
                                borderRadius: '6px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                flexShrink: 0
                              }}>
                                <CheckCircle2 size={12} /> UNLOCKED
                              </span>
                            ) : (
                              <span style={{
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                color: 'var(--text-muted)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                flexShrink: 0
                              }}>
                                <Lock size={12} /> {progress} / {ach.maxProgress}
                              </span>
                            )}
                          </div>

                          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {ach.description}
                          </p>

                          {!isUnlocked && (
                            <div style={{
                              width: '100%',
                              height: '5px',
                              backgroundColor: 'var(--border-card)',
                              borderRadius: '3px',
                              marginTop: '8px',
                              overflow: 'hidden'
                            }}>
                              <div style={{
                                width: `${pct}%`,
                                height: '100%',
                                backgroundColor: 'var(--accent-cyan)',
                                borderRadius: '3px'
                              }} />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* TAB 2: AVATARS */}
          {activeTab === 'avatars' && (
            <div>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 800, marginBottom: '10px', color: '#f8fafc' }}>
                SELECT AVATAR
              </h4>
              <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', flexWrap: 'wrap' }}>
                {PRESET_AVATARS.map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`Avatar ${idx}`}
                    onClick={() => setSelectedAvatar(url)}
                    style={{
                      width: '56px',
                      height: '56px',
                      borderRadius: '14px',
                      backgroundColor: 'rgba(15, 23, 42, 0.8)',
                      border: selectedAvatar === url ? '3px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.1)',
                      boxShadow: selectedAvatar === url ? '0 0 15px rgba(56, 189, 248, 0.5)' : 'none',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  />
                ))}
              </div>

              <button className="btn-primary" onClick={handleSaveProfile} disabled={saving} style={{ width: '100%', justifyContent: 'center', padding: '10px' }}>
                <Check size={18} /> {saving ? 'Saving...' : 'Apply Avatar'}
              </button>
            </div>
          )}

          {/* TAB 3: MATCH HISTORY */}
          {activeTab === 'history' && (
            <div>
              {loadingHistory ? (
                <div style={{ textAlign: 'center', padding: '30px', color: '#94a3b8' }}>
                  Loading match history...
                </div>
              ) : matchHistory.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: '#94a3b8' }}>
                  No match history recorded yet. Enter Ranked Match to start competing!
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', color: '#94a3b8' }}>
                        <th style={{ padding: '8px 10px' }}>RESULT</th>
                        <th style={{ padding: '8px 10px' }}>MODE</th>
                        <th style={{ padding: '8px 10px' }}>OPPONENT</th>
                        <th style={{ padding: '8px 10px' }}>WPM</th>
                        <th style={{ padding: '8px 10px' }}>ACC</th>
                        <th style={{ padding: '8px 10px' }}>HP%</th>
                        <th style={{ padding: '8px 10px' }}>MMR</th>
                        <th style={{ padding: '8px 10px' }}>DATE</th>
                        <th style={{ padding: '8px 10px', textAlign: 'right' }}>CARD</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchHistory.map((item, idx) => {
                        const resUpper = String(item.result).toUpperCase();
                        const isWin = resUpper === 'WIN';
                        const isDraw = resUpper === 'DRAW';
                        const isBot = Boolean(item.mode?.toLowerCase().includes('bot') || item.mode?.toLowerCase().includes('practice') || item.opponent_name?.toLowerCase().includes('bot'));
                        const isChallenge = !isBot && Boolean(item.mode?.toLowerCase().includes('challenge') || item.mode?.toLowerCase().includes('friend') || item.mode?.toLowerCase().includes('private'));
                        const modeLabel = isBot ? 'Bot (Unranked)' : isChallenge ? 'Friend (Unranked)' : 'Ranked 1v1';
                        const isRankedItem = !isBot && !isChallenge;
                        const delta = item.mmr_delta ?? 0;

                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                            <td style={{ padding: '8px 10px' }}>
                              <span style={{
                                backgroundColor: isDraw ? 'rgba(56, 189, 248, 0.15)' : isWin ? 'rgba(52, 211, 153, 0.15)' : 'rgba(244, 63, 94, 0.15)',
                                color: isDraw ? '#38bdf8' : isWin ? '#34d399' : '#f43f5e',
                                fontWeight: 900,
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '0.75rem'
                              }}>
                                {isDraw ? 'DRAW' : isWin ? 'WIN' : 'LOSS'}
                              </span>
                            </td>
                            <td style={{ padding: '8px 10px', fontSize: '0.75rem', fontWeight: 700, color: isRankedItem ? '#38bdf8' : '#94a3b8' }}>
                              {modeLabel}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#f8fafc', fontWeight: 700 }}>
                              {isBot ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#a855f7', fontWeight: 800 }}>
                                  🤖 {item.opponent_name}
                                </span>
                              ) : (
                                item.opponent_name || 'Opponent Warrior'
                              )}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#fbbf24', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                              {item.accepted_wpm}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>
                              {item.accuracy}%
                            </td>
                            <td style={{ padding: '8px 10px', color: '#94a3b8' }}>
                              {Math.round((Math.min(200, Math.max(0, item.final_health ?? 0)) / 200) * 100)}%
                            </td>
                            <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: '0.78rem', color: !isRankedItem ? '#64748b' : delta >= 0 ? '#34d399' : '#f43f5e' }}>
                              {isRankedItem ? (delta >= 0 ? `+${delta}` : delta) : 'Unranked'}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#64748b', fontSize: '0.8rem' }}>
                              {new Date(item.joined_at).toLocaleDateString()}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                              <button
                                onClick={() => downloadMatchCard({
                                  playerName: userProfile.displayName,
                                  playerAvatarUrl: userProfile.avatarUrl,
                                  playerTier: userProfile.rankTier,
                                  playerMmr: userProfile.mmr,
                                  mmrDelta: item.mmr_delta,
                                  opponentName: item.opponent_name || 'Opponent Warrior',
                                  isWinner: isWin,
                                  wpm: item.accepted_wpm,
                                  accuracy: item.accuracy,
                                  maxCombo: item.highest_combo || 0,
                                  finalHealth: item.final_health,
                                  wordsCompleted: item.words_completed || 0,
                                  matchId: item.match_id,
                                  joinedAt: item.joined_at
                                })}
                                style={{
                                  background: 'rgba(56, 189, 248, 0.15)',
                                  border: '1px solid rgba(56, 189, 248, 0.35)',
                                  color: '#38bdf8',
                                  padding: '4px 10px',
                                  borderRadius: '6px',
                                  fontSize: '0.75rem',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  transition: 'all 0.15s ease'
                                }}
                                title="Download Match Certificate PNG"
                              >
                                <Download size={13} /> Card
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div style={{
          padding: '14px 24px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: 'rgba(15, 23, 42, 0.8)',
          display: 'flex',
          justifyContent: userProfile.isGuest ? 'flex-end' : 'space-between',
          alignItems: 'center',
          flexShrink: 0
        }}>
          {!userProfile.isGuest && (
            <button
              onClick={handleLogout}
              style={{
                background: 'rgba(244, 63, 94, 0.12)',
                border: '1px solid rgba(244, 63, 94, 0.3)',
                color: '#f43f5e',
                padding: '6px 14px',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <LogOut size={16} /> Sign Out
            </button>
          )}

          <button className="btn-secondary" onClick={onClose} style={{ padding: '6px 18px', fontSize: '0.85rem' }}>
            Close
          </button>
        </div>
      </div>

      <RankTiersModal
        isOpen={showRankTiersModal}
        onClose={() => setShowRankTiersModal(false)}
        userMmr={userProfile.mmr}
        userTier={userProfile.rankTier}
      />
    </div>
  );
};

export default ProfileModal;
