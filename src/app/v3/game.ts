/**
 * The v3 game page (game.html; docs/v3/game-design-v3.md §1, §1.1, §7, A.4; the B1 row of
 * docs/v3/implementation-plan-v3.md §8.1): select a character → its talent web → a run from the
 * chosen start wave (HUD, 1x/2x/4x, pause, the new-enemy banner) → the result screen → back to the
 * web, each step saved as save v2 through the ProfileStore with the M1 import. The Demo build
 * (FLAVOR 'demo') assembles every web in DEMO_SCOPE_A (./scope.ts), which locks 霜晶 and 雷塔 with
 * 「完整版」 and caps runs at its wave 40; the full build in FULL_SCOPE. The M1 page
 * (src/app/main.ts) is untouched; this page shares its loop, HUD and renderer.
 */

import type { Application } from 'pixi.js';
import {
  AudioEngine,
  browserAudioContext,
  clampLevel,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_VOLUME,
  levelVolume,
  MUSIC_VOLUME_KEY,
  MusicPlayer,
  progressCue,
  readLevel,
  readMusicOn,
  readMuted,
  RunMusic,
  SFX_VOLUME_KEY,
  SimAudio,
  writeLevel,
  writeMusicOn,
  writeMuted,
} from '../../audio';
import type { MusicPieceId } from '../../audio';
import { MUSIC_PIECES } from '../../audio/musicPieces';
import { add, div, ZERO } from '../../core/num';
import type { Num } from '../../core/num';
import { characterGameData } from '../../data';
import { CHARACTER_IDS } from '../../data/sources';
import type { CharacterId } from '../../data/sources';
import type { EnemyId, GameData } from '../../data/types';
import { assembleWeb } from '../../data/web';
import type { AssembledWeb, CharacterDef, Content, WebScope } from '../../data/web';
import { FIRST_PICK } from '../../data/characters';
import { t } from '../../i18n';
import type { Locale } from '../../i18n';
import { suggest } from '../../meta/web';
import type { CharacterProgress, Suggestions } from '../../meta/web';
import type { Achievements } from '../../platform/achievements';
import { FLAVOR } from '../../platform/flavor';
import { wishlistUrl } from '../../platform/storePage';
import type { WishlistPlace } from '../../platform/storePage';
import { browserGameWindow } from '../../platform/platform';
import type { GameWindow } from '../../platform/platform';
import { earnedAchievements } from '../../save/achievements';
import { Renderer } from '../../render';
import { killTier } from '../../render/killTier';
import {
  accountProgress,
  legacyOf,
  addPlaySeconds,
  recordRun,
  recordSeenEnemies,
  selectCharacter,
  setLoadout,
  setProgress,
  setSpeed,
  setStartWave,
} from '../../save/profile';
import type { SaveProfile } from '../../save/profile';
import { MAX_RUN_SECONDS, TICK_RATE } from '../../sim';
import type { RunResult } from '../../sim';
import { EnemyBanner } from '../../ui/banner';
import { BannerLine } from '../../ui/bannerView';
import { Hud } from '../../ui/hud';
import {
  MusicControl,
  MuteControl,
  NoticeList,
  PauseControl,
  StartWavePicker,
} from '../../ui/v3/controls';
import { V3ResultPanel } from '../../ui/v3/result';
import type { V3ResultInfo } from '../../ui/v3/result';
import type { FullGameFacts } from '../../ui/v3/wishlist';
import { damageBreakdown } from '../../ui/v3/damageBreakdown';
import { ControlTally } from './controlTally';
import { codexModel } from '../../ui/v3/codexModel';
import { SelectScreen } from '../../ui/v3/select';
import { SettingsPanel, settingsButton } from '../../ui/v3/settings';
import { WebPanel } from '../../ui/v3/webPanel';
import { nodeName } from '../../ui/web/names';
import { GameLoop, SPEEDS } from '../loop';
import type { Speed } from '../loop';
import type { ProfileStore } from '../profileStore';
import { openKeyValueStore } from '../../platform';
import { readWebZoom, writeWebZoom } from './webZoom';
import type { KeyValueStore } from '../../platform/analytics';
import { bindSpeedKeys } from '../input';
import { readReducedMotion, systemReducedMotion, writeReducedMotion } from './prefs';
import { ConstructStills, mountCardPreview } from './preview';
import { characterRendererOptions } from './renderOptions';
import { CharacterRunState, maxStartWave, startWaveOf, storedPick } from './run';
import type { FinishedRun } from './run';
import { cardLock, fullGameFacts, gameScope, showsSwitchHint } from './scope';

/** The pieces a run keeps loaded so a boss's music starts at once; the Demo never meets 奇點. */
const RUN_PRELOADS: readonly MusicPieceId[] =
  FLAVOR === 'demo' ? ['boss'] : ['boss', 'final1', 'final2', 'final3'];

/** The Demo's: opens the full game's store page, which the Steam shell hands to the Steam client. */
const openWishlist: ((place: WishlistPlace) => void) | null =
  FLAVOR === 'demo' ? (place) => void window.open(wishlistUrl(place), '_blank', 'noopener') : null;

type Screen = 'select' | 'web' | 'run' | 'result';

/** Sum of a run's damage by source: the result screen's average DPS. */
function totalDamage(result: RunResult): Num {
  let total = ZERO;
  for (const value of Object.values(result.damageBySource)) total = add(total, value);
  return total;
}

export interface GamePageOptions {
  readonly root: HTMLElement;
  readonly app: Application;
  readonly locale: Locale;
  readonly content: Content;
  readonly store: ProfileStore;
  /** Steam's achievements, or the local record; none in the tests. */
  readonly achievements?: Achievements;
  /** The scope the webs are assembled in; gameScope(FLAVOR) when omitted. */
  readonly scope?: WebScope;
  /** Switches to the language the player picked; the select screen shows no picker without it. */
  readonly onLocale?: (locale: Locale) => void;
  /** The game's window, for the settings panel; the browser's when omitted. */
  readonly window?: GameWindow;
}

export class GamePage {
  private readonly root: HTMLElement;
  private readonly app: Application;
  private readonly locale: Locale;
  private readonly onLocale: ((locale: Locale) => void) | null;
  private readonly content: Content;
  private readonly store: ProfileStore;
  private readonly achievements: Achievements | null;
  private readonly window: GameWindow;
  private readonly scope: WebScope;
  private readonly data: GameData = characterGameData();
  private readonly webs = new Map<CharacterId, AssembledWeb | null>();
  /** The run's freezes and shatters, for the result screen's 控場. */
  private readonly control = new ControlTally();
  private readonly hud: Hud<Speed>;
  private readonly loop: GameLoop;
  private readonly results: V3ResultPanel;
  private readonly picker: StartWavePicker;
  private readonly pause: PauseControl;
  private readonly mute: MuteControl;
  /** The settings' store: per device, outside the save (src/audio/prefs.ts, ./prefs.ts). */
  private readonly prefs: KeyValueStore = openKeyValueStore();
  /** The settings panel's volume levels, 0 to 100 (src/audio/prefs.ts). */
  private soundLevel = readLevel(this.prefs, SFX_VOLUME_KEY);
  private musicLevel = readLevel(this.prefs, MUSIC_VOLUME_KEY);
  private settings: SettingsPanel | null = null;
  /** The panel paused the run it opened over, and resumes it on closing. */
  private pausedBySettings = false;
  private readonly audio: AudioEngine;
  private readonly simAudio: SimAudio;
  /** The background music (src/audio/music.ts), switched per device like the mute. */
  private readonly music: MusicPlayer;
  private readonly runMusic: RunMusic;
  private readonly musicControl: MusicControl;
  private readonly notices: NoticeList;
  private readonly bannerLine: BannerLine;
  private readonly stills = new ConstructStills();
  private screen: Screen = 'select';
  private character: CharacterId | null = null;
  private select: SelectScreen | null = null;
  private panel: WebPanel | null = null;
  /** The last death's 建議 (gd §8 items 8 and 14): its nodes ringed on that character's web. */
  private suggested: { readonly character: CharacterId; readonly ids: readonly string[] } | null =
    null;
  private run: CharacterRunState | null = null;
  private banner: EnemyBanner | null = null;
  private renderer: Renderer | null = null;
  private rendererKey: string | null = null;
  /** Play time not yet added to the profile (it is added on each save). */
  private unsavedSeconds = 0;

  constructor(options: GamePageOptions) {
    this.root = options.root;
    this.app = options.app;
    this.locale = options.locale;
    this.onLocale = options.onLocale ?? null;
    this.content = options.content;
    this.store = options.store;
    this.achievements = options.achievements ?? null;
    this.window = options.window ?? browserGameWindow();
    this.scope = options.scope ?? gameScope(FLAVOR);
    const doc = this.root.ownerDocument;
    this.hud = new Hud(doc, SPEEDS, (speed) => this.setSpeed(speed));
    this.hud.root.hidden = true;
    this.results = new V3ResultPanel(doc, this.data.enemies, {
      toWeb: () => this.openWeb(),
      nextRun: () => this.startRun(),
      toSelect: () => {
        if (this.screen === 'result') this.showSelect();
      },
      wishlist: () => openWishlist?.('ending'),
    });
    this.picker = new StartWavePicker(doc, (wave) => this.pickStartWave(wave));
    this.pause = new PauseControl(doc, () => this.togglePause());
    this.music = new MusicPlayer({
      pieces: MUSIC_PIECES,
      enabled: readMusicOn(this.prefs),
      volume: levelVolume(this.musicLevel, DEFAULT_MUSIC_VOLUME),
    });
    this.audio = new AudioEngine({
      createContext: browserAudioContext,
      volume: levelVolume(this.soundLevel, DEFAULT_VOLUME),
      muted: readMuted(this.prefs),
      music: this.music,
    });
    this.simAudio = new SimAudio(this.audio, (id) => killTier(this.data.enemies[id]));
    this.runMusic = new RunMusic((id) => killTier(this.data.enemies[id]));
    this.mute = new MuteControl(doc, () => this.toggleMute());
    this.mute.muted = this.audio.muted;
    this.musicControl = new MusicControl(doc, () => this.toggleMusic());
    this.musicControl.on = this.music.enabled;
    this.pause.root.append(
      this.mute.button,
      this.musicControl.button,
      settingsButton(doc, 'bc-button bc-button-small bc-game-settings-button', () =>
        this.openSettings(),
      ),
    );
    this.notices = new NoticeList(doc, (c) => t(this.def(c).nameKey));
    this.bannerLine = new BannerLine(doc);
    this.loop = new GameLoop(
      {
        isRunning: () =>
          this.screen === 'run' && !this.pause.paused && this.run !== null && !this.run.finished,
        step: () => this.step(),
        frame: (alpha, elapsedMs, speed) => this.frame(alpha, elapsedMs, speed),
      },
      {
        reducedMotion: readReducedMotion(
          this.prefs,
          systemReducedMotion(doc.defaultView ?? undefined),
        ),
      },
    );
    this.root.append(
      this.hud.root,
      this.pause.root,
      this.bannerLine.root,
      this.results.root,
      this.picker.root,
      this.notices.root,
    );
  }

  /** Opens the store, shows its notices and the select screen, and starts the frame loop. */
  start(): void {
    const opened = this.store.open();
    this.unlockAchievements();
    this.notices.show(opened.notices, () => {
      const again = this.store.startOver();
      this.notices.show(again.notices);
      this.showSelect();
    });
    if (FLAVOR === 'demo') {
      // The demo plays at 1× only: no buttons, no keys (Hoshi's playtest, 2026-11-03).
      this.hud.showSpeed(false);
      this.loop.speed = 1;
    } else {
      this.loop.speed = this.store.profile.account.settings.speed;
      bindSpeedKeys(window, (speed) => {
        if (this.screen === 'run') this.setSpeed(speed);
      });
    }
    window.addEventListener('keydown', (event) => this.key(event));
    // Browsers start audio only from a user gesture; capture runs before the page's own handlers.
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    this.root.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('button') !== null) {
        this.audio.play('uiClick');
      }
    });
    if (import.meta.env.DEV || new URLSearchParams(window.location.search).has('audioDebug')) {
      const debug = window as { bcAudio?: AudioEngine; bcMusic?: MusicPlayer };
      debug.bcAudio = this.audio;
      debug.bcMusic = this.music;
    }
    // Not before the first pick: a fresh profile written by a visit that picked nothing would
    // take the place of the M1 save's one-time import (profileStore.ts' fresh path).
    window.addEventListener('pagehide', () => {
      if (this.character !== null) this.save();
    });
    this.app.stage.visible = false;
    this.showSelect();
    this.app.ticker.add((ticker) => this.loop.tick(ticker.elapsedMS));
  }

  private get profile(): SaveProfile {
    return this.store.profile;
  }

  private update(profile: SaveProfile): void {
    this.store.set(profile);
  }

  private save(): void {
    if (this.unsavedSeconds > 0) {
      this.update(addPlaySeconds(this.profile, this.unsavedSeconds));
      this.unsavedSeconds = 0;
    }
    const outcome = this.store.save();
    if (outcome === 'failed' || outcome === 'invalid') console.warn(`The save was ${outcome}`);
    this.unlockAchievements();
  }

  /**
   * Unlocks every achievement the profile has earned (src/save/achievements.ts): at start and
   * after each save, so an unlock a lost call missed is made good the next time. The Demo app
   * lists the Demo's only.
   */
  private unlockAchievements(): void {
    const achievements = this.achievements;
    if (achievements === null) return;
    for (const id of earnedAchievements(this.profile, FLAVOR === 'demo')) {
      if (!achievements.isUnlocked(id)) achievements.unlock(id);
    }
  }

  private def(c: CharacterId): CharacterDef {
    return this.content.characters[c];
  }

  /** c's web in the page's scope, or null while c is 「製作中」 (no center) or outside the scope. */
  private webOf(c: CharacterId): AssembledWeb | null {
    if (!this.webs.has(c)) {
      const playable = cardLock(this.content, this.scope, c) === null;
      this.webs.set(c, playable ? assembleWeb(this.content, c, this.scope) : null);
    }
    return this.webs.get(c) ?? null;
  }

  private current(): { readonly c: CharacterId; readonly web: AssembledWeb } {
    const c = this.character;
    const web = c === null ? null : this.webOf(c);
    if (c === null || web === null) throw new Error('GamePage: no playable character picked');
    return { c, web };
  }

  private progressOf(c: CharacterId): CharacterProgress {
    return this.profile.characters[c].progress;
  }

  // Screens.

  private showSelect(): void {
    this.leaveScreens();
    this.screen = 'select';
    this.menuMusic();
    const last = this.profile.account.lastCharacter;
    const cursor = last !== null && this.webOf(last) !== null ? last : FIRST_PICK;
    this.select = new SelectScreen(this.root.ownerDocument, {
      cards: CHARACTER_IDS.map((c) => ({
        def: this.def(c),
        playable: this.webOf(c) !== null,
        lock: cardLock(this.content, this.scope, c),
        bestWave: this.progressOf(c).bestWave,
      })),
      cursor,
      firstPick: FIRST_PICK,
      mountPreview: mountCardPreview(this.stills),
      onPick: (c) => this.pick(c),
      codex: () => codexModel(this.profile.account.codex, this.scope),
      ...(this.onLocale === null ? {} : { locale: this.locale, onLocale: this.onLocale }),
      onSettings: () => this.openSettings(),
      ...(openWishlist === null ? {} : { onWishlist: openWishlist }),
    });
    this.root.append(this.select.root);
  }

  private pick(c: CharacterId): void {
    if (this.screen !== 'select' || this.webOf(c) === null) return;
    const { profile, claimed } = selectCharacter(this.profile, c);
    this.update(profile);
    if (claimed !== null) {
      this.notices.dismiss('v1Waiting');
      this.notices.show([{ kind: 'v1Claimed', character: c, pending: claimed }]);
    }
    this.character = c;
    this.save();
    this.openWeb();
  }

  private openWeb(): void {
    const { c, web } = this.current();
    this.leaveScreens();
    this.screen = 'web';
    this.menuMusic();
    this.panel = new WebPanel(this.root, {
      web,
      account: accountProgress(this.profile),
      legacy: () => legacyOf(this.profile),
      loadouts: {
        slots: () => this.profile.characters[c].loadouts,
        onSave: (slot, loadout) => {
          this.update(setLoadout(this.profile, c, slot, loadout));
          this.save();
        },
      },
      locale: this.locale,
      initial: this.progressOf(c),
      onChange: (progress) => {
        this.audio.play(progressCue(this.progressOf(c), progress));
        this.update(setProgress(this.profile, c, progress));
        this.save();
        this.showPicker();
      },
      onStartRun: () => this.startRun(),
      onBack: () => this.showSelect(),
      onSettings: () => this.openSettings(),
      ...(openWishlist === null ? {} : { onWishlist: () => openWishlist('web') }),
      suggested: this.suggested?.character === c ? this.suggested.ids : [],
      data: this.data,
      zoom: readWebZoom(this.prefs),
      onZoom: (level) => writeWebZoom(this.prefs, level),
      reducedMotion: this.loop.reducedMotion,
    });
    // Over the panel, which was appended after it.
    this.root.append(this.picker.root);
    this.showPicker();
  }

  private showPicker(): void {
    const { c, web } = this.current();
    const progress = this.progressOf(c);
    this.picker.set(
      startWaveOf(web, progress, this.profile.characters[c].startWave, legacyOf(this.profile)),
      maxStartWave(web, progress, legacyOf(this.profile)),
    );
    this.picker.root.hidden = false;
  }

  private pickStartWave(wave: number): void {
    const { c, web } = this.current();
    this.update(
      setStartWave(
        this.profile,
        c,
        storedPick(web, this.progressOf(c), wave, legacyOf(this.profile)),
      ),
    );
    this.showPicker();
    this.save();
  }

  /** Tears down whatever screen shows, keeping the arena's last frame. */
  private leaveScreens(): void {
    this.settings?.close();
    this.select?.destroy();
    this.select = null;
    this.panel?.destroy();
    this.panel = null;
    this.picker.root.hidden = true;
    this.results.hide();
    this.hud.root.hidden = true;
    this.pause.root.hidden = true;
    this.pause.paused = false;
    this.bannerLine.hide();
    this.app.stage.visible = false;
  }

  // Runs.

  private rendererFor(web: AssembledWeb, progress: CharacterProgress): Renderer {
    const options = characterRendererOptions(web, progress);
    const key = JSON.stringify(options);
    if (this.renderer === null || this.rendererKey !== key) {
      this.renderer?.destroy();
      this.renderer = new Renderer(this.app, this.data, {
        reducedMotion: this.loop.reducedMotion,
        hitStop: (ms) => this.loop.hitStop(ms),
        ...options,
      });
      this.rendererKey = key;
    }
    return this.renderer;
  }

  private startRun(): void {
    if (this.screen !== 'web' && this.screen !== 'result') return;
    const { c, web } = this.current();
    const progress = this.progressOf(c);
    const legacy = legacyOf(this.profile);
    const startWave = startWaveOf(web, progress, this.profile.characters[c].startWave, legacy);
    this.leaveScreens();
    this.screen = 'run';
    const run = new CharacterRunState(web, progress, startWave, this.data, legacy);
    this.run = run;
    this.rendererFor(web, progress).beginRun(run.typicalHit);
    this.simAudio.reset();
    this.runMusic.reset(c);
    this.music.preload(RUN_PRELOADS);
    this.music.play(this.runMusic.piece());
    this.control.reset();
    this.banner = new EnemyBanner(
      this.data.enemies,
      this.profile.account.seenEnemies as readonly EnemyId[],
      this.bannerLine,
      (id) => this.update(recordSeenEnemies(this.profile, [id])),
    );
    this.app.stage.visible = true;
    this.hud.root.hidden = false;
    this.hud.setHint(run.number === 1 ? t('hud.hintAuto') : null);
    this.pause.root.hidden = false;
    this.loop.resetClock();
  }

  private step(): void {
    const run = this.run;
    if (run === null) return;
    const events = run.step();
    this.renderer?.handleEvents(events);
    this.simAudio.handleEvents(events);
    this.runMusic.handleEvents(events);
    this.music.play(this.runMusic.piece());
    this.control.handleEvents(events);
    this.control.observe(run.sim.state);
    this.banner?.events(events);
    if (run.finished) this.finishRun(run);
  }

  private finishRun(run: CharacterRunState): void {
    const { c, web } = this.current();
    const finished = run.finish();
    const firstClear =
      finished.result.beatSingularity === true && !accountProgress(this.profile).singularityBeaten;
    let profile = setProgress(this.profile, c, finished.progress);
    profile = recordRun(profile, c, {
      highestWave: finished.result.highestWaveReached,
      beatSingularity: finished.result.beatSingularity === true,
    });
    this.update(profile);
    this.save();
    this.screen = 'result';
    this.menuMusic();
    this.hud.setHint(null);
    this.pause.root.hidden = true;
    const suggestions =
      finished.result.endReason === 'death'
        ? suggest(web, finished.progress, accountProgress(this.profile), finished.result)
        : null;
    this.suggested =
      suggestions === null ? null : { character: c, ids: suggestions.nodes.map((s) => s.id) };
    this.results.show({
      ...this.resultInfo(run, finished, web, suggestions),
      cleared: finished.result.beatSingularity === true ? { firstClear } : null,
      demoEnd: this.demoEnd(finished.result),
    });
  }

  /** The Demo's ending, on a run that cleared its last wave; null otherwise. */
  private demoEnd(result: RunResult): FullGameFacts | null {
    const finalBoss = this.data.waves.v3?.finalBoss;
    if (FLAVOR !== 'demo' || result.endReason !== 'waveCap' || finalBoss === undefined) return null;
    return fullGameFacts(this.content, this.scope, finalBoss.wave);
  }

  private resultInfo(
    run: CharacterRunState,
    finished: FinishedRun,
    web: AssembledWeb,
    suggestions: Suggestions | null,
  ): V3ResultInfo {
    const { result, settlement, progress } = finished;
    const seconds = result.ticks / TICK_RATE;
    return {
      runNumber: run.number,
      characterName: t(web.def.nameKey),
      endReason: result.endReason,
      startWave: result.startWave,
      clearedStartWave: result.clearedStartWave,
      nextStartWave: startWaveOf(
        web,
        progress,
        this.profile.characters[web.character].startWave,
        legacyOf(this.profile),
      ),
      highestWave: result.highestWaveReached,
      limitSec: (run.config.maxTicks ?? MAX_RUN_SECONDS * TICK_RATE) / TICK_RATE,
      maxLife: run.sim.state.player.maxLife,
      glassCannon: false,
      leaks: result.leaks,
      damageTaken: result.damageTaken,
      damageTakenBy: result.damageTakenBy,
      bulletTakenBy: result.bulletTakenBy,
      killedBy: result.killedBy,
      killedByBullet: finished.killedByBullet,
      reflectTakenBy: result.reflectTakenBy,
      killedByReflect: finished.killedByReflect,
      kills: result.kills,
      averageDps: seconds > 0 ? div(totalDamage(result), seconds) : ZERO,
      shardsFromRun: settlement.shardsFromRun,
      interestFromRun: settlement.interestFromRun,
      coresFromRun: settlement.coresFromRun,
      skipShards: settlement.skipShards,
      skipCores: settlement.skipCores,
      bestWave: progress.bestWave,
      walletShards: progress.wallet.shards,
      switchHint: showsSwitchHint(
        this.profile.account.stats.runs,
        CHARACTER_IDS.filter((c) => this.webOf(c) !== null).length,
      ),
      damage: damageBreakdown(result.damageBySource, result.damage, t(web.def.nameKey)),
      control: this.control.counts,
      suggestions:
        suggestions === null
          ? null
          : {
              nodes: suggestions.nodes.map((s) => nodeName(web, s.id)),
              outer:
                suggestions.outer === null
                  ? null
                  : {
                      outer: t(`web.outer.${suggestions.outer.outer}.name`),
                      enemy: t(`web.enemy.${suggestions.outer.enemy}`),
                      cover: suggestions.outer.cover,
                    },
            },
    };
  }

  private frame(alpha: number, elapsedMs: number, speed: Speed): void {
    this.music.update();
    if (document.visibilityState === 'visible') this.unsavedSeconds += elapsedMs / 1000;
    const run = this.run;
    if (run === null || (this.screen !== 'run' && this.screen !== 'result')) return;
    this.renderer?.render(run.sim.state, alpha, this.pause.paused ? 0 : elapsedMs);
    this.banner?.update(this.pause.paused ? 0 : elapsedMs);
    const state = run.sim.state;
    this.hud.update({
      runNumber: run.number,
      startWave: run.config.startWave,
      wave: state.wave,
      life: state.player.life,
      maxLife: state.player.maxLife,
      shards: state.shards,
      interest: state.interestShards,
      cores: state.cores,
      elapsedSec: state.tick / TICK_RATE,
      limitSec: (run.config.maxTicks ?? MAX_RUN_SECONDS * TICK_RATE) / TICK_RATE,
      speed,
    });
  }

  private setSpeed(speed: Speed): void {
    this.loop.speed = speed;
    this.update(setSpeed(this.profile, speed));
  }

  private toggleMute(): void {
    this.audio.muted = !this.audio.muted;
    this.mute.muted = this.audio.muted;
    writeMuted(this.prefs, this.audio.muted);
  }

  private toggleMusic(): void {
    this.music.enabled = !this.music.enabled;
    this.musicControl.on = this.music.enabled;
    writeMusicOn(this.prefs, this.music.enabled);
  }

  // The settings panel (src/ui/v3/settings.ts).

  /** Opens the panel over the screen; over a run, the run waits paused until it closes. */
  private openSettings(): void {
    if (this.settings !== null) return;
    const inRun = this.screen === 'run';
    if (inRun && !this.pause.paused) {
      this.togglePause();
      this.pausedBySettings = true;
    }
    const onLocale = this.onLocale;
    const quit = this.window.quit;
    const panel = new SettingsPanel(this.root.ownerDocument, {
      values: {
        fullScreen: this.window.isFullScreen(),
        reducedMotion: this.loop.reducedMotion,
        sound: !this.audio.muted,
        soundLevel: this.soundLevel,
        music: this.music.enabled,
        musicLevel: this.musicLevel,
      },
      isFullScreen: () => this.window.isFullScreen(),
      onFullScreen: (on) => this.window.setFullScreen(on),
      onReducedMotion: (on) => this.setReducedMotion(on),
      onSound: (on) => {
        if (this.audio.muted === on) this.toggleMute();
      },
      onSoundLevel: (level) => this.setSoundLevel(level),
      onSoundLevelSet: () => this.audio.play('uiClick'),
      onMusic: (on) => {
        if (this.music.enabled !== on) this.toggleMusic();
      },
      onMusicLevel: (level) => this.setMusicLevel(level),
      // A language switch reloads the page, and 離開遊戲 closes it: neither during a run.
      language: inRun || onLocale === null ? null : { locale: this.locale, onLocale },
      quit: inRun || quit === null ? null : () => this.quitGame(quit),
      onClose: () => this.settingsClosed(),
    });
    this.settings = panel;
    this.root.append(panel.root);
    panel.focus();
  }

  private settingsClosed(): void {
    this.settings = null;
    if (!this.pausedBySettings) return;
    this.pausedBySettings = false;
    if (this.screen === 'run' && this.pause.paused) this.togglePause();
  }

  private setReducedMotion(on: boolean): void {
    this.loop.reducedMotion = on;
    if (this.renderer !== null) this.renderer.reducedMotion = on;
    if (this.panel !== null) this.panel.reducedMotion = on;
    writeReducedMotion(this.prefs, on);
  }

  private setSoundLevel(level: number): void {
    this.soundLevel = clampLevel(level);
    this.audio.volume = levelVolume(this.soundLevel, DEFAULT_VOLUME);
    writeLevel(this.prefs, SFX_VOLUME_KEY, this.soundLevel);
  }

  private setMusicLevel(level: number): void {
    this.musicLevel = clampLevel(level);
    this.music.volume = levelVolume(this.musicLevel, DEFAULT_MUSIC_VOLUME);
    writeLevel(this.prefs, MUSIC_VOLUME_KEY, this.musicLevel);
  }

  /** Saves, then closes the game (the Steam build's 離開遊戲). */
  private quitGame(quit: () => void): void {
    if (this.character !== null) this.save();
    quit();
  }

  /** The select, web and result screens' music; a run's preloads are let go. */
  private menuMusic(): void {
    this.music.preload([]);
    this.music.play('menu');
  }

  private togglePause(): void {
    if (this.screen !== 'run') return;
    this.pause.paused = !this.pause.paused;
    if (!this.pause.paused) this.loop.resetClock();
  }

  private key(event: KeyboardEvent): void {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement && event.key !== 'Enter') return;
    if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
      this.togglePause();
    } else if (event.key === 'm' || event.key === 'M') {
      this.toggleMute();
    } else if (event.key === 'b' || event.key === 'B') {
      this.toggleMusic();
    } else if (event.key === ' ' || event.key === 'Enter') {
      if (this.screen === 'web') {
        event.preventDefault();
        this.startRun();
      } else if (this.screen === 'result') {
        event.preventDefault();
        this.openWeb();
      }
    }
  }
}
