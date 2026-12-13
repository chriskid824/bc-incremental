/**
 * The web's purchase sound: a prestige and a first ascendancy choice get their own cues; every
 * other change of a character's progress (a node bought or refunded) plays the plain blip.
 */

import type { CharacterProgress } from '../meta/web/types';
import type { CueId } from './cues';

export function progressCue(
  before: CharacterProgress,
  after: CharacterProgress,
): Extract<CueId, 'prestige' | 'ascend' | 'buy'> {
  if (after.prestiges > before.prestiges) return 'prestige';
  if (after.ascendancy !== null && after.ascendancy !== before.ascendancy) return 'ascend';
  return 'buy';
}
