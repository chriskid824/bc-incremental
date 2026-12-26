/**
 * The renderer's character-run wiring (B1): a v3 character run (RendererOptions.character) gets
 * its construct, arena, hit colour and attack language; the M1 page and `?hive` get none of it.
 * The Renderer needs a canvas, so its wiring is read from its source, as v3Events.test.ts does.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLAST_SPIRIT_SKIN, HIVE_DRONE_SKIN } from './drones';
import { CONSTRUCT_COLORS } from './palette';

/** Comments blanked out, so only code is read. */
const code = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');
const source = code(readFileSync(new URL('renderer.ts', import.meta.url), 'utf8'));

describe('the renderer on a character run', () => {
  it('makes the character layers only from options.character', () => {
    expect(source).toMatch(/const look = options\.character \?\? null;/);
    expect(source).toMatch(/this\.magma =\s*look\?\.construct === 'magmaCore'/);
    expect(source).toMatch(/this\.slashes =\s*look === null\s*\? null/);
    expect(source).toMatch(
      /this\.construct =\s*look !== null && look\.construct !== 'hive' \? new ConstructCoreView/,
    );
    expect(source).toMatch(
      /if \(look !== null\) this\.numbers\.setHitColor\(hitNumberColor\(look\)\);/,
    );
    expect(source).toMatch(
      /const backdrop = look === null \? createBackdrop\(\) : createArenaBackdrop\(look\.arena\);/,
    );
  });

  it('keeps `?hive` as it was: the hive skin, its comb and its shots; summons add the shots', () => {
    expect(source).toMatch(
      /const hive = options\.construct === 'hive' \|\| look\?\.construct === 'hive';/,
    );
    expect(source).toMatch(/\? new DroneLayer\(app\.renderer, trails\)\s*:/);
    // Any other character's homing shots (an effect's, 熔核's 餘燼彈) in their looks (V2).
    expect(source).toMatch(
      /this\.poolShots =\s*hive \|\| summons\s*\? new PoolShotLayer\(textures, trails\)\s*: look !== null\s*\? new PoolShotLayer\(textures, trails, this\.sourceLooks\)\s*: null;/,
    );
    expect(source).toMatch(/const summons = look !== null && !hive && look\.summons;/);
  });

  it('makes 蜂巢’s swarm layer and slot skins only on a hive character run', () => {
    expect(source).toMatch(
      /const swarmLook = hive && look !== null \? swarmLooks\(slotSkins\(look\)\) : null;/,
    );
    expect(source).toMatch(/this\.swarm =\s*swarmLook === null\s*\? null\s*: new SwarmLayer\(/);
    expect(source).toMatch(/new DroneLayer\(app\.renderer, trails, swarmDroneSkin\(swarmLook\)\)/);
    // `?hive` and the summons on another construct keep the plain impact ring.
    expect(source).toMatch(
      /case 'impact':\s*if \(this\.swarm !== null\) \{\s*this\.swarm\.impact\([\s\S]*?\} else \{\s*this\.rings\.impact\(event\.x, event\.y, event\.radius\);/,
    );
    expect(source).toMatch(/if \(this\.swarm !== null\) this\.onTurretFire\(event\);/);
  });

  it('routes each character event to a layer that is null without a character', () => {
    expect(source).toMatch(
      /case 'lob':\s*this\.construct\?\.attack\(Math\.atan2\(event\.y - event\.fromY, event\.x - event\.fromX\)\);/,
    );
    expect(source).toMatch(
      /case 'explosion':\s*this\.magma\?\.explosion\(event\.x, event\.y, event\.radius\);/,
    );
    expect(source).toMatch(/case 'burst':\s*if \(this\.magma !== null\) this\.onBurst\(event\);/);
    expect(source).toMatch(
      /case 'slash':\s*this\.slashes\?\.add\(event\.x1, event\.y1, event\.x2, event\.y2, event\.width\);/,
    );
    expect(source).toMatch(
      /case 'pulse':\s*if \(event\.kind === 'zone' && event\.hits > 0\) \{\s*this\.magma\?\.zonePulse\(event\.id\);\s*this\.zones\?\.zonePulse\(event\.id\);\s*\}/,
    );
    expect(source).toMatch(
      /case 'ailmentApplied':\s*if \(this\.magma !== null && event\.ailment === 'poison'\)/,
    );
    expect(source).toMatch(
      /case 'ailmentSpread':\s*if \(event\.ailment === 'poison'\) \{\s*if \(this\.magma !== null\) \{\s*this\.magma\.poisonSpread/,
    );
    expect(source).toMatch(/case 'waveCleared':\s*this\.magma\?\.waveCleared\(\);/);
    expect(source).toMatch(/this\.magma\?\.flushTick\(\);/);
  });

  it('pops the green ring for a poison spread only (熔核’s own, else one that reached an enemy), and draws 血河’s red trail (E9) for a bleed one that reached an enemy', () => {
    // Planted bugs: the poison pop drawn for every spread; a trail for a spread that reached none.
    const spread = /case 'ailmentSpread':([\s\S]*?)break;/.exec(source)?.[1] ?? '';
    expect(spread.replace(/\s+/g, ' ').trim()).toBe(
      "if (event.ailment === 'poison') { " +
        'if (this.magma !== null) { ' +
        'this.magma.poisonSpread(event.x, event.y, event.radius, event.targets); ' +
        '} else if (this.zones !== null && event.targets > 0) { ' +
        'this.bursts.poisonSpread(event.x, event.y, event.radius); } ' +
        "} else if (event.ailment === 'bleed' && event.targets > 0) { " +
        'this.bloodTrail(event.x, event.y, event.radius); }',
    );
    expect(source.match(/poisonSpread\(/g)).toHaveLength(2);
    const trail = /private bloodTrail\([^)]*\): void \{([\s\S]*?)\n {2}\}/.exec(source)?.[1] ?? '';
    // Outward from the centre, `radius` long.
    expect(trail).toMatch(/x - CENTER_X/);
    expect(trail).toMatch(/\(dx \/ d\) \* radius/);
  });

  it('draws the effect zones, the straight shots and the bursts’ looks on every character run (V2)', () => {
    expect(source).toMatch(/this\.sourceLooks = new SourceLooks\(look\?\.construct \?\? null\);/);
    expect(source).toMatch(
      /this\.zones =\s*look === null\s*\? null\s*: new ZoneLayer\(\s*textures,\s*this\.fx,\s*this\.flames,\s*sourceLooks,\s*\{ skipSignature: this\.magma !== null \},/,
    );
    expect(source).toMatch(
      /this\.straightShots =\s*look === null \? null : new StraightShotLayer\(textures, trails, sourceLooks\);/,
    );
    // Off 熔核's run a burst waits for its first area hit to name its look, drawn at the tick's
    // end; 熔核's are its own.
    expect(source).toMatch(
      /case 'burst':\s*if \(this\.magma !== null\) this\.onBurst\(event\);\s*else if \(this\.zones !== null\) \{\s*this\.pendingBursts\.queue\(event\.kind === 'nova', event\.x, event\.y, event\.radius\);/,
    );
    expect(source).toMatch(
      /case 'hit':\s*this\.onHit\(event\);\s*if \(this\.pendingBursts\.size > 0 && \(event\.tags & TAG\.area\) !== 0\) \{\s*const own = this\.sourceLooks\.of\(this\.sources, event\.source\);\s*this\.pendingBursts\.name\(event\.x, event\.y, event\.tags, own\);/,
    );
    expect(source).toMatch(
      /this\.magma\?\.flushTick\(\);\s*if \(this\.pendingBursts\.size > 0\) \{\s*this\.pendingBursts\.flush\(this\.drawBurst, this\.sourceLooks\.of\(this\.sources, 0\)\);/,
    );
    // Each frame: the sources' names, the straight shots (霜晶's pose toward each new fan round,
    // which raises no event) and the zones.
    const render = /\n {2}render\([^)]*\): void \{([\s\S]*?)\n {2}\}/.exec(source)?.[1] ?? '';
    expect(render).toMatch(/this\.sources = state\.sources;/);
    expect(render).toMatch(
      /this\.straightShots\.update\(state\.shots, state\.shotCount, state\.tick, alpha, state\.sources\);\s*const round = this\.straightShots\.newRoundAngle;\s*if \(!Number\.isNaN\(round\)\) this\.construct\?\.attack\(round\);/,
    );
    expect(render).toMatch(
      /this\.zones\?\.update\(state\.zones, state\.zoneCount, state\.tick, alpha, dt, state\.sources\);/,
    );
    // The zones under the crowd, their snow over it; the straight shots with the other shots.
    const at = (layer: string): number => source.indexOf(layer);
    expect(at('this.zones.groundViews')).toBeLessThan(at('this.enemies.view,'));
    expect(at('this.zones.airView')).toBeGreaterThan(at('this.enemies.view,'));
    expect(at('[this.straightShots.view]')).toBeGreaterThan(at('this.projectiles.view,'));
    expect(at('[this.straightShots.view]')).toBeLessThan(at('[this.poolShots.view]'));
  });

  it('opens the trails’ and the floor’s frames before every layer that draws light in them, and closes them after', () => {
    // Planted bugs: a slash drawn after the trails' frame has closed, or a zone after the floor's.
    const render = /\n {2}render\([^)]*\): void \{([\s\S]*?)\n {2}\}/.exec(source)?.[1] ?? '';
    const at = (call: string): number => {
      expect(render.split(call)).toHaveLength(2);
      return render.indexOf(call);
    };
    const inTrails = [
      'drones?',
      'straightShots',
      'poolShots?',
      'magma?',
      'slashes?',
      'bloodTrails?',
    ];
    for (const layer of inTrails) {
      expect(at(`this.${layer}.update(`)).toBeGreaterThan(at('this.trails.begin();'));
      expect(at(`this.${layer}.update(`)).toBeLessThan(at('this.trails.end();'));
    }
    for (const layer of ['magma?', 'zones?']) {
      expect(at(`this.${layer}.update(`)).toBeGreaterThan(at('this.floor?.begin();'));
      expect(at(`this.${layer}.update(`)).toBeLessThan(at('this.floor?.update(dt);'));
    }
    // Every layer given the trails is among them.
    expect(source.match(/\btrails,|\btrails\)/g)).toHaveLength(9);
  });

  it('draws a nova at the player as 火環, an explode as a small blast', () => {
    const burst = /private onBurst\([^)]*\): void \{([\s\S]*?)\n {2}\}/.exec(source)?.[1];
    expect(burst).toMatch(/event\.kind === 'explode'\)\s*\{\s*magma\.smallBlast/);
    expect(burst).toMatch(/Math\.abs\(event\.x - CENTER_X\) < 1/);
    expect(burst).toMatch(/magma\.thresholdNova\(event\.x, event\.y, event\.radius\)/);
  });
});

describe('爆靈’s skin (gd §5.2: orange kites with a yellow-green tail)', () => {
  it('fills the kite in 熔核 orange and trails it in summon green; the hive’s stays green', () => {
    expect(BLAST_SPIRIT_SKIN.fill).toBe(CONSTRUCT_COLORS.magmaCore.main);
    expect(BLAST_SPIRIT_SKIN.trail).toBe(CONSTRUCT_COLORS.hive.main);
    expect([HIVE_DRONE_SKIN.fill, HIVE_DRONE_SKIN.trail]).toEqual([
      CONSTRUCT_COLORS.hive.main,
      CONSTRUCT_COLORS.hive.main,
    ]);
  });
});
