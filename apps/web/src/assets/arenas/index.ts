import highlandSanctuaryUrl from './highland_sanctuary.jpg';
import cyberRooftopUrl from './cyber_rooftop.jpg';
import volcanicCalderaUrl from './volcanic_caldera.jpg';
import celestialVoidUrl from './celestial_void.jpg';
import quarry3dUrl from './quarry_3d.png';
import forgottenKingdomUrl from './forgotten_kingdom.png';
import cyberDockyardUrl from './cyber_dockyard.png';
import type { ArenaId } from '@keyfury/game-core';

export const ARENA_BACKGROUNDS: Record<ArenaId, string> = {
  highland_sanctuary: highlandSanctuaryUrl,
  cyber_rooftop: cyberRooftopUrl,
  volcanic_caldera: volcanicCalderaUrl,
  celestial_void: celestialVoidUrl,
  quarry_3d: quarry3dUrl,
  forgotten_kingdom: forgottenKingdomUrl,
  cyber_dockyard: cyberDockyardUrl,
};

export {
  highlandSanctuaryUrl,
  cyberRooftopUrl,
  volcanicCalderaUrl,
  celestialVoidUrl,
  quarry3dUrl,
  forgottenKingdomUrl,
  cyberDockyardUrl,
};
