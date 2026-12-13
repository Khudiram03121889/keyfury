import React from 'react';
import { Trophy, Users, LogIn } from 'lucide-react';
import { UserProfile } from '../../lib/supabase';
import { RankBadge, DEFAULT_STARTING_MMR } from '../ranked/RankBadge';

interface NavbarProps {
  userProfile: UserProfile | null;
  friendsBadgeCount?: number;
  onOpenLeaderboard: () => void;
  onOpenFriends: () => void;
  onOpenProfile: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  userProfile,
  friendsBadgeCount = 0,
  onOpenLeaderboard,
  onOpenFriends,
  onOpenProfile,
  onOpenAuth
}) => {
  const isSignedIn = Boolean(userProfile && !userProfile.isGuest);
  const mmr = Math.max(0, userProfile?.mmr ?? DEFAULT_STARTING_MMR);

  return (
    <header className="glass-panel navbar-header">
      {/* Brand / Logo Left */}
      <div
        style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', flexShrink: 0 }}
        onClick={() => { window.location.href = '/'; }}
      >
        <img
          src="/logo.jpg"
          alt="KeyFury Logo"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            objectFit: 'cover',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            boxShadow: '0 0 14px rgba(56, 189, 248, 0.4), 0 0 24px rgba(249, 115, 22, 0.2)'
          }}
        />
        <div>
          <span
            className="nav-brand-title"
            style={{ fontSize: '1.25rem', fontWeight: 900, letterSpacing: '-0.5px', lineHeight: 1, color: 'var(--text-heading)', display: 'block' }}
          >
            KEY<span style={{ color: 'var(--accent-cyan)' }}>FURY</span>
          </span>
          <span className="nav-brand-subtext" style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
            ESPORTS 1V1
          </span>
        </div>
      </div>

      {/* Right Navigation: Ranks, Friends (with live badge), Player Profile Pill or Sign In / Register */}
      <div className="navbar-actions-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap', minWidth: 0 }}>
        {/* Ranks Button */}
        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="btn-secondary"
          style={{ padding: '7px 12px', fontSize: '0.82rem', borderRadius: '10px', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <Trophy size={15} color="var(--accent-amber)" />
          <span className="nav-btn-text">Ranks</span>
        </button>

        {/* Friends Button with Live Badge */}
        <button
          type="button"
          onClick={onOpenFriends}
          className="btn-secondary"
          style={{ position: 'relative', padding: '7px 12px', fontSize: '0.82rem', borderRadius: '10px', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px' }}
        >
          <Users size={15} color="#38bdf8" />
          <span className="nav-btn-text">Friends</span>
          {friendsBadgeCount > 0 && (
            <span style={{
              backgroundColor: '#f43f5e',
              color: '#fff',
              fontSize: '0.68rem',
              fontWeight: 900,
              borderRadius: '999px',
              padding: '1px 6px',
              lineHeight: 1.3,
              boxShadow: '0 0 8px rgba(244, 63, 94, 0.6)'
            }}>
              {friendsBadgeCount}
            </span>
          )}
        </button>

        {/* Player Profile Pill OR Sign In / Register */}
        {isSignedIn && userProfile ? (
          <div
            onClick={onOpenProfile}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              backgroundColor: 'var(--pill-bg)',
              border: '1px solid var(--border-card)',
              boxShadow: '0 4px 14px var(--card-shadow)',
              borderRadius: '12px',
              padding: '5px 10px',
              cursor: 'pointer',
              flexShrink: 0
            }}
            title="View Profile & Stats"
          >
            <img
              src={userProfile.avatarUrl}
              alt={userProfile.displayName}
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '8px',
                objectFit: 'cover',
                border: '1px solid var(--accent-cyan)'
              }}
            />
            <span className="nav-btn-text" style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {userProfile.displayName}
            </span>
            <RankBadge
              tier={userProfile.rankTier}
              rating={mmr}
              size="sm"
              showRating
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="btn-primary"
            style={{ padding: '7px 14px', fontSize: '0.82rem', borderRadius: '10px', whiteSpace: 'nowrap', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <LogIn size={15} />
            <span>Sign In / Register</span>
          </button>
        )}
      </div>
    </header>
  );
};

export default Navbar;
