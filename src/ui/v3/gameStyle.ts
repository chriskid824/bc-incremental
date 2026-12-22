/**
 * The v3 page's own styles, on top of the shared sheet (src/ui/style.ts): the select screen and
 * its cards, the start-wave picker, the pause control and the save notices.
 * Injected once.
 */

const STYLE_ID = 'bc-game-game-style';

const CSS = `
/* The result card: it scrolls inside the window, its buttons staying in view at the bottom. */
.bc-result-card.bc-game-result {
  box-sizing: border-box;
  width: min(542px, calc(100vw - 24px));
  padding-bottom: 0;
}
.bc-game-result .bc-result-actions {
  position: sticky;
  bottom: 0;
  margin: 0 -30px;
  padding: 18px 30px 20px;
  background: linear-gradient(rgba(14, 17, 26, 0), #0e111a 16px);
}
/* 破關, and the Demo's ending. */
.bc-game-clear {
  margin: 4px 0 10px;
  padding: 12px 14px;
  border: 1px solid #ffd23f;
  border-radius: 8px;
  background: linear-gradient(180deg, rgba(255, 210, 63, 0.16), rgba(255, 210, 63, 0.04));
}
.bc-game-clear-title { font-size: 36px; font-weight: 900; color: #ffd23f; letter-spacing: 0.04em; }
.bc-game-clear-line { margin-top: 4px; }
.bc-game-clear-wishlist {
  display: block;
  width: 100%;
  margin-top: 12px;
  background: #ffe27a;
  border-color: #ffe27a;
  color: #0b0d12;
}
.bc-game-clear-wishlist:hover { background: #fff0b0; border-color: #fff0b0; }
/* 傷害分佈 on the result card. */
.bc-game-damage { margin-top: 14px; }
.bc-game-damage-title { font-size: 15px; font-weight: 700; margin-bottom: 4px; }
.bc-game-damage-heading { margin: 8px 0 4px; }
.bc-game-damage-row {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto 52px;
  gap: 10px;
  padding: 3px 8px;
  font-size: 13px;
  border-radius: 4px;
  overflow: hidden;
}
.bc-game-damage-bar {
  position: absolute;
  inset: 0 auto 0 0;
  background: rgba(255, 122, 47, 0.22);
  pointer-events: none;
}
.bc-game-damage-name,
.bc-game-damage-amount,
.bc-game-damage-share {
  position: relative;
}
.bc-game-damage-name { display: block; }
.bc-game-damage-note { margin-top: 4px; font-size: 12px; color: #8b93a3; }
.bc-game-damage-name::first-letter { text-transform: uppercase; }
.bc-game-damage-amount { color: #b8bfcc; font-variant-numeric: tabular-nums; }
.bc-game-damage-share { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
/* The talent web over the arena canvas: in flow it would sit below the full-height canvas. */
#app > .v3p {
  position: absolute;
  inset: 0;
}
.bc-game-select {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 22px;
  background: radial-gradient(circle at 50% 40%, #151a28, #0b0d12 70%);
  overflow: auto;
}
.bc-game-select-header { text-align: center; }
.bc-game-select-corner {
  position: absolute;
  top: 16px;
  right: 20px;
  display: flex;
  align-items: center;
  gap: 14px;
}
.bc-game-select-lang {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: #8e98b3;
}
.bc-game-select-settings {
  font: inherit;
  font-size: 14px;
  color: #e8ecf6;
  background: #1a1d28;
  border: 1px solid #343a4f;
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
}
.bc-game-select-settings:hover { border-color: #8e98b3; }
.bc-game-select-settings.bc-wishlist { color: #ffe27a; border-color: #6b5a2a; }
.bc-game-select-settings.bc-wishlist:hover { border-color: #ffe27a; }
.bc-game-select-lang-list {
  font: inherit;
  color: #e8ecf6;
  background: #1a1d28;
  border: 1px solid #343a4f;
  border-radius: 6px;
  padding: 4px 8px;
  cursor: pointer;
}
.bc-game-select-lang-list:hover { border-color: #8e98b3; }
.bc-game-select-title { font-size: 34px; font-weight: 800; }
.bc-game-select-sub { font-size: 15px; color: #8e98b3; margin-top: 4px; }
.bc-game-select-hint { font-size: 14px; color: #8e98b3; }
.bc-game-select-credit { position: absolute; right: 14px; bottom: 10px; font-size: 12px; color: #5d667f; }
.bc-game-select-codex {
  margin-top: 10px;
  padding: 6px 16px;
  font: inherit;
  font-size: 14px;
  color: #e8c46a;
  background: #1a1d28;
  border: 1px solid #6b5a2a;
  border-radius: 6px;
  cursor: pointer;
}
.bc-game-select-codex:hover { border-color: #e8c46a; }
.bc-codex {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(5, 6, 10, 0.78);
  z-index: 5;
}
.bc-codex-panel {
  max-width: min(1180px, 96vw);
  max-height: 92vh;
  overflow: auto;
  padding: 18px 22px;
  background: #11141d;
  border: 1px solid #2a3042;
  border-radius: 10px;
}
.bc-codex-head { display: flex; align-items: baseline; gap: 16px; }
.bc-codex-title { font-size: 24px; font-weight: 800; }
.bc-codex-count { font-size: 15px; color: #8e98b3; flex: 1; }
.bc-codex-close { font: inherit; font-size: 14px; padding: 4px 12px; color: #d6dbe8; background: #1d2130; border: 1px solid #39405a; border-radius: 6px; cursor: pointer; }
.bc-codex-hint { font-size: 13px; color: #8e98b3; margin: 6px 0 12px; }
.bc-codex-row { margin-bottom: 12px; }
.bc-codex-char { font-size: 15px; font-weight: 700; margin-bottom: 6px; }
.bc-codex-cells { display: grid; grid-template-columns: repeat(11, minmax(88px, 1fr)); gap: 6px; }
.bc-codex-cell {
  padding: 6px 6px 5px;
  min-height: 52px;
  background: #181c28;
  border: 1px solid #343b52;
  border-radius: 6px;
  font-size: 12px;
}
.bc-codex-hand { border-color: #b8923a; box-shadow: inset 0 0 0 1px rgba(232, 196, 106, 0.25); }
.bc-codex-unknown { opacity: 0.55; }
.bc-codex-name { font-size: 13px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bc-codex-unknown .bc-codex-name { color: #6d7590; }
.bc-codex-pair { color: #8e98b3; margin-top: 2px; }
.bc-codex-best { color: #7fe7ff; margin-top: 2px; }
.bc-game-select-cards { display: flex; flex-wrap: wrap; justify-content: center; gap: 16px; padding: 0 16px; }
.bc-game-card {
  --c: #b6bfd6;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 272px;
  padding: 12px;
  border-radius: 14px;
  border: 2px solid rgba(255, 255, 255, 0.1);
  background: rgba(20, 24, 36, 0.92);
  color: inherit;
  text-align: left;
  cursor: pointer;
  pointer-events: auto;
  transition: border-color 120ms, transform 120ms;
}
.bc-game-card-cursor { border-color: var(--c); transform: translateY(-3px); }
.bc-game-card-locked { cursor: default; }
.bc-game-card-store { cursor: pointer; }
.bc-game-card-locked .bc-game-card-name, .bc-game-card-locked .bc-game-card-intro { opacity: 0.6; }
.bc-game-card-preview {
  position: relative;
  border-radius: 10px;
  overflow: hidden;
  background: #0b0d12;
  align-self: center;
}
.bc-game-card-canvas { display: block; width: 100%; height: 100%; }
.bc-game-card-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 1;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--c);
  color: #0b0d12;
  font-size: 13px;
  font-weight: 800;
  text-shadow: none;
}
.bc-game-card-wip { background: rgba(14, 17, 26, 0.85); color: #ffe27a; border: 1px solid #ffe27a; }
.bc-game-card-name { font-size: 22px; font-weight: 800; color: var(--c); }
.bc-game-card-stars { display: flex; align-items: baseline; gap: 8px; }
.bc-game-card-star { color: #ffe27a; font-size: 17px; letter-spacing: 2px; }
.bc-game-card-intro { font-size: 15px; line-height: 1.35; color: #c8d0e4; min-height: 40px; }
.bc-game-card-rows { display: flex; flex-direction: column; gap: 4px; }
.bc-game-card-enemies { display: flex; align-items: center; gap: 8px; }
.bc-game-card-enemies .bc-label { min-width: 104px; font-size: 12px; }
.bc-game-card-icons { display: flex; gap: 4px; }
.bc-game-enemy-icon { width: 22px; height: 22px; fill: none; stroke: #c8d0e4; stroke-width: 1.8; }
.bc-game-card-strong .bc-game-enemy-icon { stroke: #9bf25c; }
.bc-game-card-weak .bc-game-enemy-icon { stroke: #ff8fa3; }
.bc-game-enemy-gold { stroke: #ffd24a !important; }
.bc-game-card-best { font-size: 14px; color: #8e98b3; }
.bc-game-card-wishlist { font-size: 14px; font-weight: 700; color: #ffe27a; }
.bc-game-wave { inset: auto auto 24px 24px; width: 300px; }
.bc-game-wave-box {
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(20, 24, 36, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.1);
  pointer-events: auto;
}
.bc-game-wave-hint { font-size: 13px; color: #8e98b3; margin-top: 6px; }
/* The web's hint stands beside the start wave's box, not under it. */
.v3p .v3p-hint { left: 336px; bottom: 24px; }
.bc-game-pause { inset: auto auto 20px 24px; display: flex; gap: 8px; }
/* The first run's hint sits above the run's bar, which the ⚙ button made too wide to share a row. */
.bc-hud-hint { bottom: 66px; }
.bc-game-paused {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 40px;
  font-weight: 800;
  letter-spacing: 0.1em;
}
.bc-game-notices {
  inset: 16px 16px auto auto;
  width: min(420px, calc(100vw - 32px));
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 20;
}
.bc-game-notice {
  pointer-events: auto;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(20, 24, 36, 0.97);
  border: 1px solid #ffe27a;
  font-size: 15px;
  line-height: 1.35;
}
.bc-game-notice-buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.bc-settings {
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(5, 6, 10, 0.72);
  z-index: 30;
  outline: none;
}
.bc-settings-panel {
  width: min(460px, 94vw);
  max-height: 92vh;
  overflow: auto;
  padding: 18px 22px;
  background: #11141d;
  border: 1px solid #2a3042;
  border-radius: 12px;
  text-shadow: none;
  user-select: none;
}
.bc-settings-title { font-size: 22px; font-weight: 800; }
.bc-settings-section { margin-top: 16px; }
.bc-settings-label {
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #8e98b3;
}
.bc-settings-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  font-size: 15px;
}
.bc-settings-check { cursor: pointer; }
.bc-settings-box { width: 18px; height: 18px; margin: 0; accent-color: #9fe8ff; cursor: pointer; }
.bc-settings-level .bc-settings-name { flex: 1; padding-left: 28px; color: #c8d0e4; }
.bc-settings-range { width: 170px; accent-color: #9fe8ff; cursor: pointer; }
.bc-settings-range:disabled { opacity: 0.4; cursor: default; }
.bc-settings-value { min-width: 48px; text-align: right; color: #b6bfd6; }
.bc-settings-hint { margin: -4px 0 2px 28px; font-size: 13px; color: #8e98b3; }
.bc-settings-foot { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.bc-settings-quit { margin-right: auto; color: #ff8fa3; border-color: rgba(255, 143, 163, 0.45); }
.bc-settings-quit:hover { border-color: #ff8fa3; }
`;

export function injectGameStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID) !== null) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.append(style);
}
