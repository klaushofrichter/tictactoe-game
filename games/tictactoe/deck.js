// Tic-Tac-Toe phone UI: shows whose turn it is, who won, your mark, scores, and a live preview of the board.
// Players tap the squares on the board itself.
import { esc, playerColor, remainingMs, useStyles } from "/shared/board-kit.js";

function markSvg(mark) {
  if (mark === "X") {
    return `<svg viewBox="0 0 100 100" aria-hidden="true">
      <line x1="22" y1="22" x2="78" y2="78" stroke="currentColor" stroke-width="14" stroke-linecap="round"/>
      <line x1="78" y1="22" x2="22" y2="78" stroke="currentColor" stroke-width="14" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" stroke-width="14"/>
  </svg>`;
}

function miniBoardHtml(board, winLine, colorForMark) {
  const winSet = new Set(winLine ?? []);
  return `<div class="ttd-mini" aria-label="Current board">
    ${board
      .map((cell, idx) => {
        const col = cell ? colorForMark(cell) : "";
        return `<div class="ttd-mini-cell ${cell ? "filled" : ""} ${winSet.has(idx) ? "win" : ""}" style="${col ? `--mc:${col}` : ""}">
          ${cell ? markSvg(cell) : ""}
        </div>`;
      })
      .join("")}
  </div>`;
}

/** Custom phone result banner above the summary text and statistics table (D-470). */
export function result(summary, { seat, color }) {
  useStyles("/games/tictactoe/deck.css");
  const h = summary?.highlights ?? {};
  const isDraw = Boolean(h.isDraw);
  const winner = typeof h.winner === "number" ? h.winner : null;
  const winnerName = typeof h.winnerName === "string" ? h.winnerName : "";
  const board = Array.isArray(h.board) ? h.board : null;
  const winLine = Array.isArray(h.winLine) ? h.winLine : null;
  const marks = h.marks && typeof h.marks === "object" ? h.marks : {};

  let headline = "Game over";
  let sub = "";
  let accent = "#d6a94a";
  if (isDraw) {
    headline = "It’s a draw!";
    sub = "Evenly matched.";
  } else if (winner !== null) {
    accent = color?.(winner) ?? "#ffd23f";
    headline = seat === winner ? "You win!" : `${esc(winnerName)} wins!`;
    sub = seat === winner ? "Nicely played." : "Better luck next round.";
  }

  const colorForMark = (m) => {
    const entry = Object.entries(marks).find(([, v]) => v === m);
    return entry ? (color?.(Number(entry[0])) ?? "#f2d24b") : m === "X" ? "#f2d24b" : "#5fb7e8";
  };

  return `<div class="ttd-result-card" style="--accent:${accent}">
    <div class="eyebrow">Final result</div>
    <div class="display ttd-result-title">${headline}</div>
    ${sub ? `<div class="muted ttd-result-sub">${sub}</div>` : ""}
    ${board ? `<div class="ttd-result-board">${miniBoardHtml(board, winLine, colorForMark)}</div>` : ""}
  </div>`;
}

export function mount(root, ctx) {
  useStyles("/games/tictactoe/deck.css");

  root.innerHTML = `<div class="ttd-root">
    <div class="card ttd-status-card">
      <div class="ttd-top-row">
        <div class="eyebrow ttd-eyebrow"></div>
        <div class="ttd-round-tag" hidden></div>
      </div>
      <div class="ttd-hero">
        <div class="ttd-badge" aria-hidden="true"></div>
        <div class="ttd-hero-text">
          <div class="display ttd-headline"></div>
          <div class="muted ttd-sub"></div>
        </div>
      </div>
      <div class="ttd-clock" hidden></div>
    </div>

    <div class="card ttd-players-card">
      <div class="eyebrow ttd-sec-title">Players</div>
      <div class="ttd-players"></div>
    </div>

    <div class="card ttd-board-card">
      <div class="ttd-board-head">
        <span class="eyebrow">Board</span>
        <span class="muted ttd-board-note">Tap squares on the table</span>
      </div>
      <div class="ttd-board-slot"></div>
    </div>
  </div>`;

  const $ = (sel) => root.querySelector(sel);
  let view = null;
  let info = null;

  const tick = setInterval(() => {
    const clockEl = $(".ttd-clock");
    if (!view || !info || view.over) {
      clockEl.hidden = true;
      return;
    }
    if (view.phase === "playing" && view.myTurn) {
      const ms = remainingMs(info, "turn");
      if (ms !== null) {
        clockEl.hidden = false;
        clockEl.textContent = `${Math.ceil(ms / 1000)} s left — then the table plays for you`;
        return;
      }
    }
    clockEl.hidden = true;
  }, 200);

  return {
    update(v, _events, i) {
      const wasMyTurn = Boolean(view?.myTurn);
      view = v;
      info = i;

      if (v.myTurn && !wasMyTurn) {
        ctx.vibrate?.(60);
      }

      const myColor = playerColor(i, i.seat ?? v.seat);
      const turnColor = playerColor(i, v.turn);
      const colorForMark = (mark) => {
        const p = v.players.find((pl) => pl.mark === mark);
        return p ? playerColor(i, p.seat) : mark === "X" ? "#f2d24b" : "#5fb7e8";
      };

      const statusCard = $(".ttd-status-card");
      const eyebrow = $(".ttd-eyebrow");
      const roundTag = $(".ttd-round-tag");
      const badge = $(".ttd-badge");
      const headline = $(".ttd-headline");
      const sub = $(".ttd-sub");

      if (v.rounds > 1) {
        roundTag.hidden = false;
        roundTag.textContent = `Round ${v.round} / ${v.rounds}`;
      } else {
        roundTag.hidden = true;
      }

      statusCard.classList.toggle("my-turn", v.myTurn && !v.over);
      statusCard.classList.toggle("is-over", v.over);

      if (v.over) {
        eyebrow.textContent = "Game over";
        if (v.isDraw) {
          statusCard.style.setProperty("--accent", "var(--brass)");
          badge.style.color = "var(--brass)";
          badge.innerHTML = `<span class="ttd-draw-sym">×○</span>`;
          headline.textContent = "It’s a draw!";
          sub.textContent = v.rounds > 1 ? `Tied after ${v.rounds} rounds.` : "Neither side made three in a row.";
        } else if (v.winner === v.seat) {
          statusCard.style.setProperty("--accent", myColor);
          badge.style.color = myColor;
          badge.innerHTML = markSvg(v.myMark);
          headline.innerHTML = `<span style="color:${myColor}">You win!</span>`;
          sub.textContent = v.rounds > 1 ? "You took the match." : `Three ${v.myMark}s in a row!`;
        } else {
          const wColor = playerColor(i, v.winner ?? 0);
          const wMark = v.players.find((p) => p.seat === v.winner)?.mark ?? "O";
          statusCard.style.setProperty("--accent", wColor);
          badge.style.color = wColor;
          badge.innerHTML = markSvg(wMark);
          headline.innerHTML = `<span style="color:${wColor}">${esc(v.winnerName)}</span> wins`;
          sub.textContent = v.rounds > 1 ? `${v.winnerName} won the match.` : `${v.winnerName} got three in a row.`;
        }
      } else if (v.phase === "between") {
        eyebrow.textContent = `Round ${v.round} finished`;
        if (v.roundWinner === v.seat) {
          statusCard.style.setProperty("--accent", myColor);
          badge.style.color = myColor;
          badge.innerHTML = markSvg(v.myMark);
          headline.innerHTML = `<span style="color:${myColor}">You won round ${v.round}!</span>`;
        } else if (v.roundWinner !== null) {
          const rwColor = playerColor(i, v.roundWinner);
          const rwMark = v.players.find((p) => p.seat === v.roundWinner)?.mark ?? "O";
          statusCard.style.setProperty("--accent", rwColor);
          badge.style.color = rwColor;
          badge.innerHTML = markSvg(rwMark);
          headline.innerHTML = `<span style="color:${rwColor}">${esc(v.roundWinnerName)}</span> won round ${v.round}`;
        } else {
          statusCard.style.setProperty("--accent", "var(--brass)");
          badge.style.color = "var(--brass)";
          badge.innerHTML = `<span class="ttd-draw-sym">×○</span>`;
          headline.textContent = `Round ${v.round} was a draw`;
        }
        sub.textContent = "Next round starting soon — X and O swap sides.";
      } else if (v.myTurn) {
        eyebrow.textContent = "Your turn";
        statusCard.style.setProperty("--accent", myColor);
        badge.style.color = myColor;
        badge.innerHTML = markSvg(v.myMark);
        headline.innerHTML = `<span style="color:${myColor}">Your move</span>`;
        sub.textContent = `Tap an open square on the board to place ${v.myMark}.`;
      } else {
        eyebrow.textContent = "Waiting";
        statusCard.style.setProperty("--accent", turnColor);
        badge.style.color = turnColor;
        badge.innerHTML = markSvg(v.turnMark);
        headline.innerHTML = `<span style="color:${turnColor}">${esc(v.turnName)}</span>’s turn`;
        sub.textContent = `You play ${v.myMark}. Waiting for ${v.turnName} (${v.turnMark})…`;
      }

      // Players list
      $(".ttd-players").innerHTML = v.players
        .map((p) => {
          const col = playerColor(i, p.seat);
          const isMe = p.seat === v.seat;
          const isTurn = !v.over && v.phase === "playing" && v.turn === p.seat;
          return `<div class="ttd-player ${isTurn ? "active" : ""}" style="--pcolor:${col}">
            <span class="ttd-dot" style="background:${col}"></span>
            <span class="ttd-pname">${esc(p.name)}${isMe ? " <span class=\"muted\">(you)</span>" : ""}</span>
            <span class="ttd-pmark" style="color:${col}">${p.mark}</span>
            ${v.rounds > 1 ? `<span class="ttd-pscore">${p.score}</span>` : ""}
          </div>`;
        })
        .join("");

      // Live board preview
      $(".ttd-board-note").textContent = v.over ? "Final position" : v.myTurn ? "Tap a square on the table" : "Live board";
      $(".ttd-board-slot").innerHTML = miniBoardHtml(v.board, v.winLine, colorForMark);
    },

    destroy() {
      clearInterval(tick);
    },
  };
}
