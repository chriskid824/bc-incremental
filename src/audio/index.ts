/**
 * The game's sound: procedural cues (./cues.ts) and background music (./music.ts, the loops in
 * assets/music/). Web Audio is the same in a browser and in the Electron shell, so no platform
 * interface is needed for it.
 */

export { browserAudioContext } from './context';
export type { AudioContextFactory, AudioContextLike } from './context';
export { CUE_IDS, CUES } from './cues';
export type { CueDef, CueId, SynthLayer } from './cues';
export { AudioEngine, DEFAULT_VOLUME, MAX_VOICES } from './engine';
export type { AudioEngineOptions, AudioStats, PlayOptions } from './engine';
export { DEFAULT_MUSIC_VOLUME, MUSIC_PIECE_IDS, MusicPlayer } from './music';
export type { MusicLoop, MusicPiece, MusicPieceId, MusicPieces, MusicPlayerOptions } from './music';
export { readMuted, writeMuted, MUTED_KEY, readMusicOn, writeMusicOn, MUSIC_KEY } from './prefs';
export { progressCue } from './progressCue';
export { BOSS_HOLD_TICKS, RunMusic } from './runMusic';
export { SimAudio, explosionOptions, EXPLOSION_RADIUS_REF } from './simAudio';
export type { CuePlayer, KillTierOf } from './simAudio';
