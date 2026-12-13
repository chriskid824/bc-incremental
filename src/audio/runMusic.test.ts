import { describe, expect, it } from 'vitest';
import { ZERO } from '../core/num';
import type { EnemyId } from '../data/types';
import type { SimEvent } from '../sim/types';
import { BOSS_HOLD_TICKS, RunMusic } from './runMusic';

const BOSSES: readonly EnemyId[] = ['onion', 'brood', 'prism', 'singularity'];
const tierOf = (enemy: EnemyId): number =>
  BOSSES.includes(enemy) ? 2 : enemy === 'hexagon' ? 1 : 0;

const spawned = (enemyId: number, enemy: EnemyId): SimEvent => ({
  type: 'enemySpawned',
  enemyId,
  enemy,
});
const killed = (enemyId: number, enemy: EnemyId): SimEvent => ({
  type: 'enemyKilled',
  enemyId,
  enemy,
  x: 0,
  y: 0,
  shards: ZERO,
  cores: 0,
});
const phase = (enemyId: number, n: number): SimEvent => ({
  type: 'singularityPhase',
  enemyId,
  phase: n,
  x: 0,
  y: 0,
});
const contact = (enemyId: number): SimEvent => ({
  type: 'playerHit',
  enemyId,
  damage: 1,
  lifeLeft: 10,
});

function steps(music: RunMusic, count: number): void {
  for (let i = 0; i < count; i++) music.handleEvents([]);
}

describe('RunMusic', () => {
  it("plays the run's character piece", () => {
    const music = new RunMusic(tierOf);
    music.reset('lightning');
    expect(music.piece()).toBe('lightning');
    music.reset('summon');
    expect(music.piece()).toBe('summon');
  });

  it('plays the boss piece while a boss lives, and a few seconds after', () => {
    const music = new RunMusic(tierOf);
    music.reset('fire');
    music.handleEvents([spawned(1, 'triangle'), spawned(2, 'hexagon')]);
    expect(music.piece()).toBe('fire');
    music.handleEvents([spawned(3, 'onion')]);
    expect(music.piece()).toBe('boss');
    music.handleEvents([killed(3, 'onion')]);
    steps(music, BOSS_HOLD_TICKS - 1);
    expect(music.piece()).toBe('boss');
    steps(music, 1);
    expect(music.piece()).toBe('fire');
  });

  it('keeps the boss piece while any of several bosses lives, or one comes back in time', () => {
    const music = new RunMusic(tierOf);
    music.reset('ice');
    music.handleEvents([spawned(1, 'brood'), spawned(2, 'prism')]);
    music.handleEvents([killed(1, 'brood')]);
    steps(music, BOSS_HOLD_TICKS + 5);
    expect(music.piece()).toBe('boss');
    music.handleEvents([killed(2, 'prism')]);
    steps(music, 10);
    music.handleEvents([spawned(3, 'onion')]);
    steps(music, BOSS_HOLD_TICKS);
    expect(music.piece()).toBe('boss');
  });

  it('lets a boss that reached the player go, as it leaves the field', () => {
    const music = new RunMusic(tierOf);
    music.reset('fire');
    music.handleEvents([spawned(4, 'onion')]);
    music.handleEvents([contact(4)]);
    steps(music, BOSS_HOLD_TICKS);
    expect(music.piece()).toBe('fire');
  });

  it("follows 奇點's phases, and drops back at once when it falls", () => {
    const music = new RunMusic(tierOf);
    music.reset('summon');
    music.handleEvents([spawned(9, 'singularity')]);
    expect(music.piece()).toBe('final1');
    music.handleEvents([phase(9, 2)]);
    expect(music.piece()).toBe('final2');
    music.handleEvents([phase(9, 3)]);
    expect(music.piece()).toBe('final3');
    music.handleEvents([killed(9, 'singularity')]);
    expect(music.piece()).toBe('summon');
  });

  it('forgets the last run on reset', () => {
    const music = new RunMusic(tierOf);
    music.reset('fire');
    music.handleEvents([spawned(1, 'onion'), spawned(2, 'singularity')]);
    music.reset('ice');
    expect(music.piece()).toBe('ice');
  });
});
