/**
 * Picks a run's music piece (./music.ts) from its sim events, as SimAudio picks cues: the
 * character's own piece; 'boss' while a boss of waves 10-90 lives, and for a few seconds after it
 * goes, so two bosses close together do not flip the music back and forth; and 奇點's stage while
 * it lives, final1 to final3 by its phase (src/sim/systems/singularity.ts). The page calls
 * handleEvents with each step's events, beside SimAudio.
 */

import type { CharacterId } from '../data/sources';
import type { EnemyId } from '../data/types';
import { TICK_RATE } from '../sim/types';
import type { SimEvent } from '../sim/types';
import type { MusicPieceId } from './music';
import type { KillTierOf } from './simAudio';

/** Steps the boss music outlasts the last boss. */
export const BOSS_HOLD_TICKS = 3 * TICK_RATE;
/** The final boss, whose phases are the stages of its own piece. */
const FINAL_BOSS: EnemyId = 'singularity';
const BOSS_TIER = 2;
const FINAL_PIECES = ['final1', 'final2', 'final3'] as const satisfies readonly MusicPieceId[];

/** A character's id names its own piece. */
const CHARACTER_PIECE: Readonly<Record<CharacterId, MusicPieceId>> = {
  fire: 'fire',
  ice: 'ice',
  lightning: 'lightning',
  summon: 'summon',
};

export class RunMusic {
  private character: CharacterId = 'fire';
  /** Living bosses (not 奇點) by enemy id. */
  private readonly bosses = new Set<number>();
  private final: { readonly id: number; readonly phase: number } | null = null;
  private holdTicks = 0;

  constructor(private readonly tierOf: KillTierOf) {}

  /** Forgets the last run's bosses; call as a run of `character` begins. */
  reset(character: CharacterId): void {
    this.character = character;
    this.bosses.clear();
    this.final = null;
    this.holdTicks = 0;
  }

  /** Follows one step's bosses. Call after every sim step. */
  handleEvents(events: readonly SimEvent[]): void {
    // A step that begins with no boss counts down the hold; the one a boss goes in does not.
    if (this.bosses.size === 0 && this.holdTicks > 0) this.holdTicks--;
    for (let i = 0; i < events.length; i++) {
      const event = events[i] as SimEvent;
      switch (event.type) {
        case 'enemySpawned':
          if (event.enemy === FINAL_BOSS) this.final = { id: event.enemyId, phase: 1 };
          else if (this.tierOf(event.enemy) >= BOSS_TIER) this.bosses.add(event.enemyId);
          break;
        case 'singularityPhase':
          if (this.final?.id === event.enemyId)
            this.final = { id: event.enemyId, phase: event.phase };
          break;
        // A boss that reaches the player hits it and leaves the field (src/sim/systems/contact.ts).
        case 'enemyKilled':
        case 'playerHit':
          this.bosses.delete(event.enemyId);
          if (this.final?.id === event.enemyId) this.final = null;
          break;
        default:
          break;
      }
    }
    if (this.bosses.size > 0) this.holdTicks = BOSS_HOLD_TICKS;
  }

  /** The piece the run wants now. */
  piece(): MusicPieceId {
    if (this.final !== null) {
      return (
        FINAL_PIECES[Math.min(FINAL_PIECES.length, Math.max(1, this.final.phase)) - 1] ?? 'final1'
      );
    }
    if (this.bosses.size > 0 || this.holdTicks > 0) return 'boss';
    return CHARACTER_PIECE[this.character];
  }
}
