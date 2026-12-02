import type { LevelClear } from '../../game/results';
import { esc, formatTime, levelTitle } from '../format';
import type { UiNavigator } from '../navigator';
import { breakdownRows, recordNote } from './model';

/**
 * Results screen (DESIGN.md §4.2, §6): shown over the frozen level once its objective is
 * complete. Lists every breakdown line with the stat behind it and the points it earned
 * or cost, then stamps the rank. Next / Retry / Menu; Next is left out after the final
 * level. Escape or pad B goes to the menu.
 */

export interface ResultsActions {
  onNext(levelId: string): void;
  onRetry(): void;
  onMenu(): void;
}

export interface ResultsScreen {
  show(clear: LevelClear): void;
  hide(): void;
  readonly visible: boolean;
  dispose(): void;
}

/** Seconds between breakdown rows appearing; the rank lands after the last one. */
const ROW_STAGGER = 0.07;

const RANK_COLORS: Record<string, string> = {
  S: '#ffd166',
  A: '#1de9b6',
  B: '#7fd1ff',
  C: '#c9b6ff',
  D: '#ff7a5c',
};

const STYLE = `
.ns-results {
  position: absolute; inset: 0; display: none; overflow: auto;
  align-items: center; justify-content: center;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; color: #bfeee2;
  background:
    linear-gradient(rgba(29, 233, 182, 0.05) 1px, transparent 1px) 0 0 / 40px 40px,
    linear-gradient(90deg, rgba(29, 233, 182, 0.05) 1px, transparent 1px) 0 0 / 40px 40px,
    radial-gradient(ellipse at center, rgba(2, 40, 32, 0.8), rgba(2, 4, 4, 0.95));
  animation: ns-results-in 300ms ease-out;
}
.ns-results.open { display: flex; }
.ns-results .card {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 48px; align-items: start;
  width: min(760px, calc(100% - 32px)); padding: 28px clamp(16px, 4vw, 40px); box-sizing: border-box;
  border: 1px solid rgba(29, 233, 182, 0.45); background: rgba(3, 18, 16, 0.85);
  box-shadow: 0 0 40px rgba(29, 233, 182, 0.12);
}
.ns-results header { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
.ns-results h1 {
  margin: 0; font-size: clamp(22px, 4vw, 34px); letter-spacing: 0.3em; font-weight: 600; color: #1de9b6;
  text-shadow: 0 0 12px rgba(29, 233, 182, 0.6);
}
.ns-results .level { letter-spacing: 0.25em; font-size: 13px; color: #6fbfa9; text-transform: uppercase; }
.ns-results table { border-collapse: collapse; font-size: 14px; width: 100%; }
.ns-results td { padding: 5px 0; border-bottom: 1px solid rgba(29, 233, 182, 0.1); }
.ns-results td + td { text-align: right; padding-left: 18px; }
.ns-results td.pts { width: 8ch; color: #e6fff7; }
.ns-results tr { opacity: 0; animation: ns-results-row 240ms ease-out forwards; }
.ns-results tr.zero td { color: #4d7f72; }
.ns-results tr.cost td.pts { color: #ff8a6b; }
.ns-results tr.total td { border-bottom: none; border-top: 1px solid rgba(29, 233, 182, 0.5); padding-top: 10px; font-size: 18px; color: #1de9b6; }
.ns-results .verdict { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 220px; }
.ns-results .verdict .label { letter-spacing: 0.35em; font-size: 12px; color: #6fbfa9; }
.ns-results .rank {
  font-size: clamp(96px, 16vw, 148px); line-height: 1; font-weight: 700;
  opacity: 0; animation: ns-results-stamp 380ms cubic-bezier(0.2, 1.6, 0.4, 1) forwards;
}
.ns-results .note { min-height: 1.2em; letter-spacing: 0.18em; font-size: 12px; color: #6fbfa9; text-align: center; }
.ns-results .note.new { color: #ffd166; text-shadow: 0 0 10px rgba(255, 209, 102, 0.6); }
.ns-results .capped { font-size: 11px; color: #c47a68; letter-spacing: 0.08em; text-align: center; max-width: 200px; line-height: 1.5; }
.ns-results .buttons { grid-column: 1 / -1; display: flex; gap: 16px; flex-wrap: wrap; margin-top: 20px; }
.ns-results button {
  font: inherit; font-size: 16px; letter-spacing: 0.2em; padding: 10px 26px; cursor: pointer;
  color: #1de9b6; background: rgba(6, 32, 28, 0.8); border: 1px solid #1de9b6;
}
.ns-results button:hover, .ns-results button:focus-visible, .ns-results button:focus {
  outline: none; background: #1de9b6; color: #021210; box-shadow: 0 0 18px #1de9b6;
}
@media (max-width: 620px) {
  .ns-results .card { grid-template-columns: 1fr; }
  .ns-results .verdict { order: -1; width: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .ns-results, .ns-results tr, .ns-results .rank { animation: none; opacity: 1; }
}
@keyframes ns-results-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ns-results-row { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: none; } }
@keyframes ns-results-stamp { from { opacity: 0; transform: scale(2.2); } to { opacity: 1; transform: scale(1); } }
`;

export function createResultsScreen(
  root: HTMLElement,
  actions: ResultsActions,
  navigator: UiNavigator,
): ResultsScreen {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.appendChild(style);

  const el = document.createElement('div');
  el.className = 'ns-results';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'ns-results-title');
  root.appendChild(el);
  // arrows / d-pad move between the buttons (navigator); the game's own keys stay inert
  el.addEventListener('keydown', (e) => e.stopPropagation());

  let open = false;
  let release: (() => void) | null = null;

  const screen: ResultsScreen = {
    show(clear) {
      const { rating } = clear;
      const rows = breakdownRows(rating.breakdown);
      const rowHtml = rows
        .map(
          (r, i) =>
            `<tr class="${r.counts ? (r.points.startsWith('-') ? 'cost' : '') : 'zero'}" style="animation-delay:${(i * ROW_STAGGER).toFixed(2)}s">` +
            `<td>${esc(r.label)}</td><td>${esc(r.value)}</td><td class="pts">${esc(r.points)}</td></tr>`,
        )
        .join('');
      const totalDelay = (rows.length * ROW_STAGGER).toFixed(2);
      const rankDelay = ((rows.length + 2) * ROW_STAGGER).toFixed(2);
      const note = recordNote(clear.newRecord, clear.previousBest);
      el.innerHTML = `
        <div class="card">
          <header>
            <h1 id="ns-results-title">OBJECTIVE COMPLETE</h1>
            <span class="level">${esc(levelTitle(clear.levelId))} · ${formatTime(clear.stats.time)}</span>
          </header>
          <table aria-label="Score breakdown">
            ${rowHtml}
            <tr class="total" style="animation-delay:${totalDelay}s"><td>Score</td><td></td><td class="pts">${rating.score}</td></tr>
          </table>
          <div class="verdict">
            <span class="label">RANK</span>
            <span class="rank" style="color:${RANK_COLORS[rating.rank] ?? '#1de9b6'};text-shadow:0 0 24px ${RANK_COLORS[rating.rank] ?? '#1de9b6'};animation-delay:${rankDelay}s">${rating.rank}</span>
            <span class="note${clear.newRecord ? ' new' : ''}">${esc(note)}</span>
            ${rating.capped ? '<span class="capped">S needs no kills and no alerts on a sneak level</span>' : ''}
          </div>
          <div class="buttons">
            ${clear.nextLevel ? '<button type="button" data-action="next">NEXT</button>' : ''}
            <button type="button" data-action="retry">RETRY</button>
            <button type="button" data-action="menu">MENU</button>
          </div>
        </div>`;
      const close = (then: () => void) => () => {
        if (!open) return;
        screen.hide();
        then();
      };
      const next = clear.nextLevel;
      el.querySelector('[data-action="next"]')?.addEventListener(
        'click',
        close(() => {
          if (next) actions.onNext(next);
        }),
      );
      el.querySelector('[data-action="retry"]')?.addEventListener('click', close(actions.onRetry));
      el.querySelector('[data-action="menu"]')?.addEventListener('click', close(actions.onMenu));
      el.classList.add('open');
      open = true;
      release ??= navigator.activate(el, { onBack: close(actions.onMenu) });
      el.querySelector<HTMLButtonElement>('button')?.focus();
    },
    hide() {
      el.classList.remove('open');
      open = false;
      release?.();
      release = null;
    },
    get visible() {
      return open;
    },
    dispose() {
      el.remove();
      style.remove();
    },
  };
  return screen;
}
