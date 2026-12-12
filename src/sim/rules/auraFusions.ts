/**
 * The two template overrides that add rules (TEMPLATE_RULE_OVERRIDES, docs/v3 C6 design D12),
 * both over the aura payload's 2 s zone (gd:567), each acting on its own fusion's zones only (the
 * zones its source laid: ZonePool.source):
 * - thunderZone (雷光「雷域」, v2 雷暴環, gd:630 「每個脈衝區每 0.5 秒朝區內 1 隻敵人放 1 跳閃電」):
 *   every everySec, each such zone sends a bolt of damagePct at the first alive enemy within it
 *   (in the grid's order), drawn from the zone's center, with one shock stack. A tick hook, so
 *   the bolts raise no chainJump (rule 8). The zone's own 「區內自動感電」 is the override's data
 *   (its groundZone's shock term).
 * - permafrostGrowth (冰光「永凍」, v2 永凍, gd:614 「在區內碎裂的敵人讓本波的脈衝區範圍 +5%（可疊，
 *   最多 +50%）」): an enemy that dies frozen (a shatter) while one of the fusion's zones holds it
 *   (Enemy.zoneSource, the inZone mark the aura bonus already asks for) raises the run's growth
 *   by `growth`, at most maxGrowth; each zone the fusion lays from then on has its radius ×
 *   (1 + growth), applied by a tick hook before its first pulse. A new wave resets it to 0.
 */

import type { RuleSpec } from '../../data/rules';
import type { Enemy } from '../systems/context';
import { TICK_RATE } from '../types';
import { enqueueModuleEffect } from './api';
import type { RuleModule } from './module';

export const thunderZone: RuleModule<Extract<RuleSpec, { id: 'thunderZone' }>> = {
  id: 'thunderZone',
  compile(b, specs) {
    const { name, source } = b.credit();
    const within: Enemy[] = [];
    for (const spec of specs) {
      const bolt = b.addEffect(name, {
        kind: 'chainBolt',
        jumps: 0,
        damagePct: spec.damagePct,
        arc: true,
        shockStacks: 1,
      });
      const period = Math.max(1, Math.round(spec.everySec * TICK_RATE));
      const trigger = b.hook('tick', (ctx) => {
        if (ctx.now % period !== 0) return;
        const z = ctx.sys.zones;
        for (let s = 0; s < z.count; s++) {
          const i = z.record[s] as number;
          if (z.source[i] !== source || z.signature[s] === 1) continue;
          const x = z.x[s] as number;
          const y = z.y[s] as number;
          const n = ctx.grid.within(x, y, z.radiusSq[s] as number, within);
          for (let j = 0; j < n; j++) {
            const enemy = within[j] as Enemy;
            if (!enemy.alive) continue;
            enqueueModuleEffect(ctx, trigger, bolt, {
              depth: z.depth[i] as number,
              origin: z.origin[i] as number,
              target: enemy,
              x,
              y,
              flags: 0,
            });
            break;
          }
        }
        within.length = 0;
      });
    }
  },
};

export const permafrostGrowth: RuleModule<Extract<RuleSpec, { id: 'permafrostGrowth' }>> = {
  id: 'permafrostGrowth',
  compile(b, specs) {
    const { source } = b.credit();
    let step = 0;
    let max = 0;
    for (const spec of specs) {
      step += spec.growth;
      max = Math.max(max, spec.maxGrowth);
    }
    if (step <= 0) return;
    let growth = 0;
    let wave = -1;
    let lastId = -1;
    b.hook('onKill', (ctx, victim) => {
      if (victim.frozenUntil <= ctx.now) return;
      if (victim.zoneSource !== source || victim.zoneUntil <= ctx.now) return;
      growth = Math.min(max, growth + step);
    });
    b.hook('tick', (ctx) => {
      if (ctx.state.wave !== wave) {
        wave = ctx.state.wave;
        growth = 0;
      }
      const z = ctx.sys.zones;
      const scale = (1 + growth) * (1 + growth);
      // Live zones sit in id order: the new ones are at the end.
      for (let s = z.count - 1; s >= 0; s--) {
        const id = z.id[s] as number;
        if (id <= lastId) break;
        const i = z.record[s] as number;
        if (z.source[i] === source && z.signature[s] !== 1 && growth > 0) {
          z.radiusSq[s] = (z.radiusSq[s] as number) * scale;
        }
      }
      if (z.count > 0) lastId = Math.max(lastId, z.id[z.count - 1] as number);
    });
  },
};
