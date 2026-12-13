/**
 * The music pieces (./music.ts): loops from the Abstraction Music Loop Bundle (CC0), picked by
 * the bundle's own tags and ratings and by measurement (assets/music/CREDITS.md). Each loop's gain
 * brings it to -16 LUFS; 奇點's stages share one gain so the song keeps its own build.
 * seconds are the files' exact lengths (a decoder may pad past them).
 */

import sketchbook20241107 from '../../assets/music/sketchbook-2024-11-07.ogg';
import week38ShimmerScintellate from '../../assets/music/week-38-shimmer-scintellate.ogg';
import week38ShimmerSparkle from '../../assets/music/week-38-shimmer-sparkle.ogg';
import ludumDare3805 from '../../assets/music/ludum-dare-38-05.ogg';
import sketchbook20240704 from '../../assets/music/sketchbook-2024-07-04.ogg';
import sketchbook20241221 from '../../assets/music/sketchbook-2024-12-21.ogg';
import week6NeverMissFire from '../../assets/music/week-6-never-miss-fire.ogg';
import sketchbook20251112 from '../../assets/music/sketchbook-2025-11-12.ogg';
import sketchbook2024060501 from '../../assets/music/sketchbook-2024-06-05-01.ogg';
import sketchbook2024060502 from '../../assets/music/sketchbook-2024-06-05-02.ogg';
import sketchbook20240207 from '../../assets/music/sketchbook-2024-02-07.ogg';
import sketchbook20251203 from '../../assets/music/sketchbook-2025-12-03.ogg';
import sketchbook20240807 from '../../assets/music/sketchbook-2024-08-07.ogg';
import ludumDare2808 from '../../assets/music/ludum-dare-28-08.ogg';
import sketchbook20241030 from '../../assets/music/sketchbook-2024-10-30.ogg';
import ludumDare3009 from '../../assets/music/ludum-dare-30-09.ogg';
import sketchbook20251214 from '../../assets/music/sketchbook-2025-12-14.ogg';
import sketchbook20241023 from '../../assets/music/sketchbook-2024-10-23.ogg';
import week4CloakOfDarknessStage1 from '../../assets/music/week-4-cloak-of-darkness-stage-1.ogg';
import week4CloakOfDarknessStage2Trans from '../../assets/music/week-4-cloak-of-darkness-stage-2-trans.ogg';
import week4CloakOfDarknessStage2 from '../../assets/music/week-4-cloak-of-darkness-stage-2.ogg';
import week4CloakOfDarknessStage3Trans from '../../assets/music/week-4-cloak-of-darkness-stage-3-trans.ogg';
import week4CloakOfDarknessStage3 from '../../assets/music/week-4-cloak-of-darkness-stage-3.ogg';
import type { MusicLoop, MusicPieces } from './music';

const loop = (url: string, seconds: number, gain: number, bars?: number): MusicLoop =>
  bars === undefined ? { url, seconds, gain } : { url, seconds, gain, bars };

/** 奇點's song (Week 4 - Cloak of Darkness): 140 BPM, 8-bar stages, 3-bar transitions. */
const FINAL_BARS = 8;

export const MUSIC_PIECES: MusicPieces = {
  menu: {
    turnSeconds: 100,
    loops: [
      loop(sketchbook20241107, 115.384626, 0.841),
      loop(week38ShimmerScintellate, 50.086961, 0.989),
      loop(week38ShimmerSparkle, 50.086961, 0.977),
      loop(ludumDare3805, 55.990975, 0.767),
    ],
  },
  fire: {
    turnSeconds: 90,
    loops: [
      loop(sketchbook20240704, 58.666667, 0.624),
      loop(sketchbook20241221, 60.631587, 1.0),
      loop(week6NeverMissFire, 27.428571, 0.7),
    ],
  },
  ice: {
    turnSeconds: 90,
    loops: [
      loop(sketchbook20251112, 69.818186, 0.871),
      loop(sketchbook2024060501, 38.4, 0.977),
      loop(sketchbook2024060502, 45.869683, 1.023),
    ],
  },
  lightning: {
    turnSeconds: 90,
    loops: [
      loop(sketchbook20240207, 84.705896, 0.832),
      loop(sketchbook20251203, 44.021746, 0.902),
      loop(sketchbook20240807, 56.47059, 0.7),
    ],
  },
  summon: {
    turnSeconds: 90,
    loops: [
      loop(ludumDare2808, 137.142857, 0.668),
      loop(sketchbook20241030, 53.538481, 0.638),
      loop(ludumDare3009, 55.578957, 0.861),
    ],
  },
  boss: {
    turnSeconds: 70,
    loops: [loop(sketchbook20251214, 75.0, 0.776), loop(sketchbook20241023, 60.0, 0.733)],
  },
  final1: {
    turnSeconds: 0,
    loops: [loop(week4CloakOfDarknessStage1, 13.714286, 0.756, FINAL_BARS)],
  },
  final2: {
    turnSeconds: 0,
    onBar: true,
    intro: loop(week4CloakOfDarknessStage2Trans, 5.142857, 0.756),
    loops: [loop(week4CloakOfDarknessStage2, 13.714286, 0.756, FINAL_BARS)],
  },
  final3: {
    turnSeconds: 0,
    onBar: true,
    intro: loop(week4CloakOfDarknessStage3Trans, 5.142857, 0.756),
    loops: [loop(week4CloakOfDarknessStage3, 13.714286, 0.756, FINAL_BARS)],
  },
};
