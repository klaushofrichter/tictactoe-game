// Tic-Tac-Toe board UI: inlaid 3x3 tabletop board on the 1920x1080 surface.
// Players tap open squares directly on the board (boardIntents: ["mark"]).
import { esc, html, ping, playerColor, playSound, remainingMs, seatPlates, useStyles } from "/shared/board-kit.js";

const SQUARE_NAMES = ["A1", "B1", "C1", "A2", "B2", "C2", "A3", "B3", "C3"];

const TROPHY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 15.9V18h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 13H8a4 4 0 0 1-4-4V6h3V4zm-1 4v1a2 2 0 0 0 2 2V8H6zm12 0h-2v3a2 2 0 0 0 2-2V8z"/></svg>`;

function markSvg(mark, animate = false) {
  const cls = animate ? "ttt-mark-svg fresh" : "ttt-mark-svg";
  if (mark === "X") {
    return `<svg class="${cls} mark-x" viewBox="0 0 100 100" aria-hidden="true">
      <line class="s1" x1="22" y1="22" x2="78" y2="78" stroke="currentColor" stroke-width="14" stroke-linecap="round"/>
      <line class="s2" x1="78" y1="22" x2="22" y2="78" stroke="currentColor" stroke-width="14" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg class="${cls} mark-o" viewBox="0 0 100 100" aria-hidden="true">
    <circle class="s1" cx="50" cy="50" r="30" fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round"/>
  </svg>`;
}

function smallMarkSvg(mark) {
  if (mark === "X") {
    return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="3.2"/></svg>`;
}

// ---------- Web Audio sound effects ----------

function placeSound(mark) {
  return (ctx, t, out) => {
    const base = mark === "X" ? 587 : 494; // D5 vs B4
    ping(ctx, out, t, { freq: base, partials: [1, 2.02], decay: 0.16, gain: 0.24 });
    ping(ctx, out, t + 0.03, { freq: base * 1.5, partials: [1], decay: 0.12, gain: 0.12 });
  };
}

function winSound(ctx, t, out) {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    ping(ctx, out, t + i * 0.08, { freq, partials: [1, 2.0], decay: 0.42, gain: 0.24 });
  });
}

function drawSound(ctx, t, out) {
  ping(ctx, out, t, { freq: 440, partials: [1, 1.5], decay: 0.24, gain: 0.2 });
  ping(ctx, out, t + 0.14, { freq: 392, partials: [1, 1.5], decay: 0.3, gain: 0.18 });
}

function cellCenter(idx) {
  const col = idx % 3;
  const row = Math.floor(idx / 3);
  return { x: (col + 0.5) * 100, y: (row + 0.5) * 100 };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

const THEMES = [
  { value: "walnut", label: "Walnut & Brass" },
  { value: "felt", label: "Emerald Felt" },
  { value: "slate", label: "Midnight Slate" },
];

export function mount(root, ctx = {}) {
  useStyles("/games/tictactoe/board.css");

  const box = html(`<div class="ttt-root" data-theme="walnut">
    <div class="ttt-wrap">
      <div class="ttt-side left">
        <div class="ttt-round-pill eyebrow" hidden></div>
        <div class="ttt-emblem" aria-hidden="true"></div>
        <div class="ttt-turn display"></div>
        <div class="ttt-hint"></div>
        <div class="ttt-clock"></div>
      </div>

      <div class="ttt-frame">
        <div class="ttt-corner tl"></div>
        <div class="ttt-corner tr"></div>
        <div class="ttt-corner bl"></div>
        <div class="ttt-corner br"></div>
        <div class="ttt-grid" role="grid" aria-label="Tic-Tac-Toe board">
          ${Array.from({ length: 9 }, (_, i) => `<button type="button" class="ttt-cell" data-cell="${i}" aria-label="Square ${SQUARE_NAMES[i]}"><span class="ttt-coord">${SQUARE_NAMES[i]}</span><span class="ttt-glyph"></span></button>`).join("")}
        </div>
        <svg class="ttt-win-overlay" viewBox="0 0 300 300" aria-hidden="true">
          <line class="ttt-win-line" x1="0" y1="0" x2="0" y2="0" hidden />
        </svg>
      </div>

      <div class="ttt-side right">
        <div class="ttt-score-card">
          <div class="eyebrow ttt-score-head">Match</div>
          <div class="ttt-scores"></div>
          <div class="ttt-draws" hidden></div>
        </div>
        <button type="button" class="primary ttt-next-btn" hidden>Next round</button>
        <div class="ttt-log-card">
          <div class="eyebrow ttt-log-head">Recent moves</div>
          <div class="ttt-log"></div>
        </div>
      </div>
    </div>
  </div>`);

  root.appendChild(box);

  const wrap = box.querySelector(".ttt-wrap");
  const grid = box.querySelector(".ttt-grid");
  const cells = [...grid.querySelectorAll(".ttt-cell")];
  const winLineEl = box.querySelector(".ttt-win-line");
  const nextBtn = box.querySelector(".ttt-next-btn");

  let view = null;
  let info = null;
  let pendingCell = null;
  let renderedBoard = Array(9).fill("");
  let renderedWinKey = "";
  const moveLog = [];

  // Idle tracking for board pacing (whenIdle)
  let idleTimer = null;
  let idleResolvers = [];
  function settleNow() {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    const list = idleResolvers;
    idleResolvers = [];
    for (const resolve of list) resolve();
  }
  function holdForAnimation(ms) {
    if (prefersReducedMotion() || ms <= 0) return;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(settleNow, ms);
  }

  function seatColorForMark(v, i, mark) {
    const p = v.players.find((pl) => pl.mark === mark);
    return p ? playerColor(i, p.seat) : mark === "X" ? "#f2d24b" : "#5fb7e8";
  }

  grid.addEventListener("click", (e) => {
    const btn = e.target.closest?.(".ttt-cell");
    if (!btn || !view || !info || !ctx.act) return;
    if (view.phase !== "playing" || view.over) return;
    if (!(info.controlSeats ?? []).includes(view.turn)) return;
    const cell = Number(btn.dataset.cell);
    if (view.board[cell] !== "" || pendingCell !== null) return;

    pendingCell = cell;
    btn.classList.add("pending");
    ctx.act(view.turn, "mark", { cell }).then((r) => {
      if (!r?.ok) {
        pendingCell = null;
        btn.classList.remove("pending");
      }
    });
  });

  nextBtn.addEventListener("click", () => {
    if (!view || !info || view.phase !== "between" || !info.boardControl || !ctx.skipTimer) return;
    nextBtn.disabled = true;
    ctx.skipTimer("nextRound").then(() => {
      nextBtn.disabled = false;
    });
  });

  const tick = setInterval(() => {
    const clockEl = box.querySelector(".ttt-clock");
    if (!view || !info || view.over) {
      clockEl.textContent = "";
      return;
    }
    if (view.phase === "playing") {
      const ms = remainingMs(info, "turn");
      clockEl.textContent = ms === null ? "" : `${Math.ceil(ms / 1000)} s`;
    } else if (view.phase === "between") {
      const ms = remainingMs(info, "nextRound");
      clockEl.textContent = ms === null ? "" : `Next round in ${Math.ceil(ms / 1000)} s`;
    } else {
      clockEl.textContent = "";
    }
  }, 200);

  return {
    update(v, events, i) {
      view = v;
      info = i;
      pendingCell = null;

      const theme = THEMES.some((t) => t.value === i.prefs?.theme) ? i.prefs.theme : "walnut";
      box.dataset.theme = theme;
      wrap.style.transform = `rotate(${i.rotation ?? 0}deg)`;

      // Handle events for sounds, log and pacing
      let animMs = 0;
      const markedEvent = events.find((e) => e.name === "marked");
      const endedEvent = events.find((e) => e.name === "roundEnded");
      const startedEvent = events.find((e) => e.name === "roundStarted");

      if (startedEvent) {
        renderedBoard = Array(9).fill("");
        renderedWinKey = "";
        moveLog.unshift({ text: `Round ${startedEvent.data.round} started`, meta: true });
      }
      if (markedEvent) {
        const d = markedEvent.data;
        const pName = v.players.find((p) => p.seat === d.seat)?.name ?? "?";
        playSound(i, `ttt-mark-${d.mark.toLowerCase()}`, placeSound(d.mark));
        moveLog.unshift({
          seat: d.seat,
          mark: d.mark,
          text: `${pName} → ${SQUARE_NAMES[d.cell]}${d.auto ? " (auto)" : ""}`,
        });
        animMs = Math.max(animMs, 300);
      }
      if (endedEvent) {
        const d = endedEvent.data;
        if (d.winner !== null) {
          const wName = v.players.find((p) => p.seat === d.winner)?.name ?? "?";
          playSound(i, "ttt-win", winSound);
          moveLog.unshift({ text: `${wName} wins round ${d.round}!`, meta: true });
          animMs = Math.max(animMs, 450);
        } else {
          playSound(i, "ttt-draw", drawSound);
          moveLog.unshift({ text: `Round ${d.round} is a draw.`, meta: true });
          animMs = Math.max(animMs, 350);
        }
      }
      moveLog.length = Math.min(moveLog.length, 6);
      if (animMs > 0) holdForAnimation(animMs);

      // Update grid squares
      const canTap = v.phase === "playing" && !v.over && !!ctx.act && (i.controlSeats ?? []).includes(v.turn);
      const winSet = new Set(v.winLine ?? []);

      cells.forEach((btn, idx) => {
        const cellVal = v.board[idx] ?? "";
        const prevVal = renderedBoard[idx] ?? "";
        const glyph = btn.querySelector(".ttt-glyph");

        btn.classList.remove("pending");
        btn.classList.toggle("filled", cellVal !== "");
        btn.classList.toggle("tappable", canTap && cellVal === "");
        btn.classList.toggle("win-cell", winSet.has(idx));
        btn.classList.toggle("last-move", v.lastMove?.cell === idx);
        btn.disabled = !(canTap && cellVal === "");

        if (cellVal !== prevVal) {
          if (cellVal) {
            const color = seatColorForMark(v, i, cellVal);
            btn.style.setProperty("--mark-color", color);
            glyph.innerHTML = markSvg(cellVal, true);
          } else {
            btn.style.removeProperty("--mark-color");
            glyph.innerHTML = "";
          }
        } else if (cellVal) {
          btn.style.setProperty("--mark-color", seatColorForMark(v, i, cellVal));
        }

        const label = cellVal ? `Square ${SQUARE_NAMES[idx]}, ${cellVal}` : `Square ${SQUARE_NAMES[idx]}, open`;
        btn.setAttribute("aria-label", label);
      });
      renderedBoard = v.board.slice();

      // Winning strike-through line
      const winKey = v.winLine ? v.winLine.join("-") : "";
      if (v.winLine && v.winLine.length === 3) {
        const a = cellCenter(v.winLine[0]);
        const b = cellCenter(v.winLine[2]);
        winLineEl.setAttribute("x1", String(a.x));
        winLineEl.setAttribute("y1", String(a.y));
        winLineEl.setAttribute("x2", String(b.x));
        winLineEl.setAttribute("y2", String(b.y));
        winLineEl.removeAttribute("hidden");
        if (winKey !== renderedWinKey) {
          winLineEl.classList.remove("draw");
          void winLineEl.getBoundingClientRect();
          winLineEl.classList.add("draw");
        }
      } else {
        winLineEl.setAttribute("hidden", "");
        winLineEl.classList.remove("draw");
      }
      renderedWinKey = winKey;

      // Left panel: turn or result
      const roundPill = box.querySelector(".ttt-round-pill");
      if (v.rounds > 1) {
        roundPill.hidden = false;
        roundPill.textContent = `Round ${v.round} of ${v.rounds}`;
      } else {
        roundPill.hidden = true;
      }

      const emblemEl = box.querySelector(".ttt-emblem");
      const turnEl = box.querySelector(".ttt-turn");
      const hintEl = box.querySelector(".ttt-hint");

      if (v.over) {
        if (v.winner !== null) {
          const wColor = playerColor(i, v.winner);
          const wMark = v.players.find((p) => p.seat === v.winner)?.mark ?? "X";
          emblemEl.innerHTML = markSvg(wMark, false);
          emblemEl.style.color = wColor;
          turnEl.innerHTML = `<span style="color:${wColor}">${esc(v.winnerName)}</span> wins!`;
          hintEl.textContent = v.rounds > 1 ? `Match finished after ${v.rounds} rounds` : `Three ${wMark}s in a row`;
        } else {
          emblemEl.innerHTML = `<span class="ttt-draw-glyph">×○</span>`;
          emblemEl.style.color = "var(--brass)";
          turnEl.textContent = "It’s a draw!";
          hintEl.textContent = "Well played by both sides";
        }
      } else if (v.phase === "between") {
        if (v.roundWinner !== null) {
          const rwColor = playerColor(i, v.roundWinner);
          const rwMark = v.players.find((p) => p.seat === v.roundWinner)?.mark ?? "X";
          emblemEl.innerHTML = markSvg(rwMark, false);
          emblemEl.style.color = rwColor;
          turnEl.innerHTML = `<span style="color:${rwColor}">${esc(v.roundWinnerName)}</span> takes round ${v.round}`;
          hintEl.textContent = "Sides swap X and O next round";
        } else {
          emblemEl.innerHTML = `<span class="ttt-draw-glyph">×○</span>`;
          emblemEl.style.color = "var(--brass)";
          turnEl.textContent = `Round ${v.round} tied`;
          hintEl.textContent = "Sides swap X and O next round";
        }
      } else {
        const tColor = playerColor(i, v.turn);
        emblemEl.innerHTML = markSvg(v.turnMark, false);
        emblemEl.style.color = tColor;
        turnEl.innerHTML = `<span style="color:${tColor}">${esc(v.turnName)}</span>’s turn`;
        const activePlayer = i.players?.find((p) => p.seat === v.turn);
        hintEl.textContent =
          activePlayer?.kind === "ai"
            ? `AI thinking (${v.turnMark})…`
            : canTap
              ? `Tap an open square to place ${v.turnMark}`
              : `Playing ${v.turnMark}`;
      }

      // Right panel: scores, skip button, log
      box.querySelector(".ttt-score-head").textContent = v.rounds > 1 ? `Score · ${v.rounds} rounds` : "Players";
      box.querySelector(".ttt-scores").innerHTML = v.players
        .map((p) => {
          const col = playerColor(i, p.seat);
          const isTurn = !v.over && v.phase === "playing" && v.turn === p.seat;
          return `<div class="ttt-score-row ${isTurn ? "active" : ""}" style="--pcolor:${col}">
            <span class="ttt-s-mark">${smallMarkSvg(p.mark)}</span>
            <span class="ttt-s-name">${esc(p.name)}</span>
            ${v.rounds > 1 ? `<span class="ttt-s-val">${p.score}</span>` : `<span class="ttt-s-tag">${p.mark}</span>`}
          </div>`;
        })
        .join("");

      const drawsEl = box.querySelector(".ttt-draws");
      if (v.rounds > 1 && v.draws > 0) {
        drawsEl.hidden = false;
        drawsEl.textContent = `${v.draws} ${v.draws === 1 ? "draw" : "draws"}`;
      } else {
        drawsEl.hidden = true;
      }

      nextBtn.hidden = !(v.phase === "between" && i.boardControl && !!ctx.skipTimer);
      nextBtn.disabled = false;

      box.querySelector(".ttt-log").innerHTML =
        moveLog.length === 0
          ? `<div class="ttt-log-empty">Tap any square to start</div>`
          : moveLog
              .map((entry) => {
                if (entry.meta) return `<div class="ttt-log-line meta">${esc(entry.text)}</div>`;
                const c = playerColor(i, entry.seat);
                return `<div class="ttt-log-line"><span class="ttt-log-dot" style="background:${c}"></span><span class="ttt-log-mark">${entry.mark}</span> ${esc(entry.text)}</div>`;
              })
              .join("");

      // Standard Game Table seat plates + Winner badge (section 9)
      const activeSeat = v.over ? v.winner : v.phase === "between" ? v.roundWinner : v.turn;
      seatPlates(
        root,
        i,
        (seat) => {
          const p = v.players.find((x) => x.seat === seat);
          if (!p) return "";
          const badge =
            v.over && v.winner === seat
              ? `<span class="ttt-winner-badge">${TROPHY_SVG}Winner</span>`
              : "";
          const turnNote = !v.over && v.phase === "playing" && seat === v.turn ? " · Your turn" : "";
          const scoreNote = v.rounds > 1 ? ` · ${p.score} ${p.score === 1 ? "win" : "wins"}` : "";
          return `${badge}Playing <strong>${p.mark}</strong>${scoreNote}${turnNote}`;
        },
        { active: activeSeat },
      );
    },

    whenIdle() {
      if (idleTimer === null) return Promise.resolve();
      return new Promise((resolve) => idleResolvers.push(resolve));
    },

    settings({ info: curInfo, setPrefs }) {
      const current = THEMES.some((t) => t.value === curInfo.prefs?.theme) ? curInfo.prefs.theme : "walnut";
      return [
        {
          type: "choice",
          label: "Board style",
          value: current,
          options: THEMES,
          onChange: (value) => setPrefs({ theme: value }),
        },
      ];
    },

    destroy() {
      clearInterval(tick);
      settleNow();
    },
  };
}
