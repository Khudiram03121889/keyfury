const HERO_GLB_MAP: Record<string, string> = {
  ironman: '/assets/3d/characters/ironman.glb',
  captain_america: '/assets/3d/characters/captain_america.glb',
  thor: '/assets/3d/characters/thor.glb',
  hulk: '/assets/3d/characters/hulk.glb'
};

const ARENA_GLB_MAP: Record<string, string> = {
  highland_sanctuary: '/assets/3d/KeyFury_3D_HighlandSanctuary.glb',
  cyber_rooftop: '/assets/3d/KeyFury_3D_CyberRooftop_True3D.glb',
  volcanic_caldera: '/assets/3d/KeyFury_3D_VolcanicCaldera_True3D.glb',
  celestial_void: '/assets/3d/KeyFury_3D_CelestialVoid_True3D.glb'
};

const prefetchedUrls = new Set<string>();

function prefetchUrl(url: string): Promise<void> {
  if (!url || prefetchedUrls.has(url) || typeof fetch === 'undefined') {
    return Promise.resolve();
  }
  prefetchedUrls.add(url);
  return fetch(url, { cache: 'force-cache' })
    .then(() => undefined)
    .catch(() => {
      prefetchedUrls.delete(url);
    });
}

/**
 * Preload the player's currently selected hero + arena during the initial splash screen.
 */
export function preloadSelectedAssets(): void {
  if (typeof localStorage === 'undefined') return;
  const hero = localStorage.getItem('keyfury_selected_character') || 'ironman';
  const arena = localStorage.getItem('keyfury_selected_arena') || 'highland_sanctuary';

  if (HERO_GLB_MAP[hero]) void prefetchUrl(HERO_GLB_MAP[hero]);
  if (ARENA_GLB_MAP[arena]) void prefetchUrl(ARENA_GLB_MAP[arena]);
}

/**
 * Quietly preload remaining heroes & arenas in the Lobby background (sequentially to avoid saturating bandwidth).
 */
export function preloadRemainingAssetsInBackground(): void {
  const urls = [
    ...Object.values(HERO_GLB_MAP),
    ...Object.values(ARENA_GLB_MAP)
  ].filter((u) => !prefetchedUrls.has(u));

  if (urls.length === 0) return;

  let idx = 0;
  const next = () => {
    if (idx >= urls.length) return;
    const url = urls[idx++];
    prefetchUrl(url).finally(() => {
      setTimeout(next, 250);
    });
  };

  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (window as any).requestIdleCallback(() => next(), { timeout: 1500 });
  } else {
    setTimeout(next, 500);
  }
}
