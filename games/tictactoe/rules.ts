import {
  count,
  defineGame,
  leastAward,
  list,
  mostAward,
  type AiContext,
  type GameAward,
  type GameContext,
  type GameEvent,
  type Intent,
  type StepDescription,
  type StepInfo,
} from "@game-table/sdk";

export type Mark = "X" | "O";
export type Cell = "" | Mark;

export const LINES: readonly [number, number, number][] = [
  [0, 1, 2], // top row
  [3, 4, 5], // middle row
  [6, 7, 8], // bottom row
  [0, 3, 6], // left col
  [1, 4, 7], // middle col
  [2, 5, 8], // right col
  [0, 4, 8], // main diagonal
  [2, 4, 6], // anti-diagonal
];

const CORNERS = new Set([0, 2, 6, 8]);
const EDGES = new Set([1, 3, 5, 7]);
const NEXT_ROUND_MS = 2500;

export const SQUARE_NAMES = ["A1", "B1", "C1", "A2", "B2", "C2", "A3", "B3", "C3"] as const;

interface SeatStats {
  wins: number;
  moves: number;
  centerPlays: number;
  cornerPlays: number;
  edgePlays: number;
  blocks: number;
  forks: number;
  diagonalWins: number;
  rowWins: number;
  colWins: number;
  xWins: number;
  oWins: number;
  fastestWin: number | null;
  missedWins: number;
  autoMoves: number;
}

interface RoundRecord {
  round: number;
  winner: number | null;
  mark: Mark | null;
  moves: number;
  line: number[] | null;
}

interface State {
  seats: [number, number];
  names: Record<number, string>;
  edges: Record<number, string>;
  marks: Record<number, Mark>;
  board: Cell[];
  turn: number;
  phase: "playing" | "between" | "over";
  round: number;
  rounds: number;
  turnMs: number;
  winLine: number[] | null;
  roundWinner: number | null;
  lastMove: { seat: number; cell: number; mark: Mark } | null;
  moveCount: number;
  scores: Record<number, number>;
  draws: number;
  history: RoundRecord[];
  stats: Record<number, SeatStats>;
}

interface PlayerSummary {
  seat: number;
  name: string;
  mark: Mark;
  score: number;
}

export interface TicTacToeView {
  seat: number;
  myMark: Mark;
  myTurn: boolean;
  turn: number;
  turnName: string;
  turnMark: Mark;
  phase: "playing" | "between" | "over";
  board: Cell[];
  winLine: number[] | null;
  round: number;
  rounds: number;
  roundWinner: number | null;
  roundWinnerName: string | null;
  winner: number | null;
  winnerName: string | null;
  isDraw: boolean;
  over: boolean;
  lastMove: { seat: number; cell: number; mark: Mark } | null;
  players: PlayerSummary[];
  legal: number[];
  draws: number;
  turnMs: number;
}

function emptyStats(): SeatStats {
  return {
    wins: 0,
    moves: 0,
    centerPlays: 0,
    cornerPlays: 0,
    edgePlays: 0,
    blocks: 0,
    forks: 0,
    diagonalWins: 0,
    rowWins: 0,
    colWins: 0,
    xWins: 0,
    oWins: 0,
    fastestWin: null,
    missedWins: 0,
    autoMoves: 0,
  };
}

function emptyBoard(): Cell[] {
  return ["", "", "", "", "", "", "", "", ""];
}

function findWinLine(board: readonly Cell[]): number[] | null {
  for (const [a, b, c] of LINES) {
    if (board[a] !== "" && board[a] === board[b] && board[a] === board[c]) {
      return [a, b, c];
    }
  }
  return null;
}

function openCells(board: readonly Cell[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === "") out.push(i);
  }
  return out;
}

function winningMovesFor(board: readonly Cell[], mark: Mark): number[] {
  const wins: number[] = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] !== "") continue;
    const copy = board.slice();
    copy[i] = mark;
    if (findWinLine(copy) !== null) wins.push(i);
  }
  return wins;
}

function lineKind(line: readonly number[]): "row" | "col" | "diag" {
  const [a, b, c] = line;
  if (Math.floor(a / 3) === Math.floor(b / 3) && Math.floor(b / 3) === Math.floor(c / 3)) return "row";
  if (a % 3 === b % 3 && b % 3 === c % 3) return "col";
  return "diag";
}

function overallWinner(state: State): { winner: number | null; isDraw: boolean } {
  if (state.phase !== "over") return { winner: null, isDraw: false };
  const [s0, s1] = state.seats;
  const a = state.scores[s0] ?? 0;
  const b = state.scores[s1] ?? 0;
  if (a > b) return { winner: s0, isDraw: false };
  if (b > a) return { winner: s1, isDraw: false };
  return { winner: null, isDraw: true };
}

function otherSeat(seats: readonly [number, number], seat: number): number {
  return seats[0] === seat ? seats[1] : seats[0];
}

function setTurnTimer(state: State, ctx: GameContext): void {
  if (state.turnMs > 0) ctx.setTimer("turn", state.turnMs);
  else ctx.clearTimer("turn");
}

function applyMark(state: State, seat: number, cell: number, ctx: GameContext, auto = false): { state: State; events: GameEvent[] } {
  const mark = state.marks[seat];
  const oppSeat = otherSeat(state.seats, seat);
  const oppMark = state.marks[oppSeat];

  const myImmediateWins = winningMovesFor(state.board, mark);
  const oppImmediateWins = winningMovesFor(state.board, oppMark);

  const board = state.board.slice();
  board[cell] = mark;
  const moveCount = state.moveCount + 1;
  const winLine = findWinLine(board);
  const isBoardFull = !winLine && openCells(board).length === 0;

  // Compute tactical stats for this move
  const prevStats = state.stats[seat];
  const nextSeatStats: SeatStats = {
    ...prevStats,
    moves: prevStats.moves + 1,
    centerPlays: prevStats.centerPlays + (cell === 4 ? 1 : 0),
    cornerPlays: prevStats.cornerPlays + (CORNERS.has(cell) ? 1 : 0),
    edgePlays: prevStats.edgePlays + (EDGES.has(cell) ? 1 : 0),
    blocks: prevStats.blocks + (!winLine && oppImmediateWins.includes(cell) ? 1 : 0),
    forks: prevStats.forks + (!winLine && winningMovesFor(board, mark).length >= 2 ? 1 : 0),
    missedWins: prevStats.missedWins + (myImmediateWins.length > 0 && !myImmediateWins.includes(cell) ? 1 : 0),
    autoMoves: prevStats.autoMoves + (auto ? 1 : 0),
  };

  const events: GameEvent[] = [{ name: "marked", data: { seat, cell, mark, round: state.round, ...(auto ? { auto: true } : {}) } }];
  const lastMove = { seat, cell, mark };

  if (winLine || isBoardFull) {
    ctx.clearTimer("turn");
    const scores = { ...state.scores };
    let draws = state.draws;
    let roundWinner: number | null = null;

    if (winLine) {
      roundWinner = seat;
      scores[seat] = (scores[seat] ?? 0) + 1;
      nextSeatStats.wins += 1;
      const kind = lineKind(winLine);
      if (kind === "row") nextSeatStats.rowWins += 1;
      else if (kind === "col") nextSeatStats.colWins += 1;
      else nextSeatStats.diagonalWins += 1;
      if (mark === "X") nextSeatStats.xWins += 1;
      else nextSeatStats.oWins += 1;
      if (nextSeatStats.fastestWin === null || moveCount < nextSeatStats.fastestWin) {
        nextSeatStats.fastestWin = moveCount;
      }
    } else {
      draws += 1;
    }

    const stats = { ...state.stats, [seat]: nextSeatStats };
    const history: RoundRecord[] = [
      ...state.history,
      { round: state.round, winner: roundWinner, mark: winLine ? mark : null, moves: moveCount, line: winLine },
    ];
    events.push({ name: "roundEnded", data: { round: state.round, winner: roundWinner, mark: winLine ? mark : null, line: winLine } });

    const done = state.round >= state.rounds;
    const phase: State["phase"] = done ? "over" : "between";
    if (!done) ctx.setTimer("nextRound", NEXT_ROUND_MS);

    return {
      state: {
        ...state,
        board,
        moveCount,
        winLine,
        roundWinner,
        lastMove,
        scores,
        draws,
        history,
        stats,
        phase,
      },
      events,
    };
  }

  const nextTurn = oppSeat;
  const stats = { ...state.stats, [seat]: nextSeatStats };
  const nextState: State = {
    ...state,
    board,
    moveCount,
    turn: nextTurn,
    lastMove,
    stats,
  };
  setTurnTimer(nextState, ctx);
  return { state: nextState, events };
}

function startNextRound(state: State, ctx: GameContext): { state: State; events: GameEvent[] } {
  ctx.clearTimer("nextRound");
  const [s0, s1] = state.seats;
  // Swap X and O each round so both players share first-move advantage
  const prevX = state.marks[s0] === "X" ? s0 : s1;
  const nextX = prevX === s0 ? s1 : s0;
  const nextO = nextX === s0 ? s1 : s0;
  const marks: Record<number, Mark> = { [nextX]: "X", [nextO]: "O" };
  const next: State = {
    ...state,
    marks,
    board: emptyBoard(),
    turn: nextX,
    phase: "playing",
    round: state.round + 1,
    winLine: null,
    roundWinner: null,
    lastMove: null,
    moveCount: 0,
  };
  setTurnTimer(next, ctx);
  return {
    state: next,
    events: [{ name: "roundStarted", data: { round: next.round, xSeat: nextX } }],
  };
}

function buildPlayers(state: State): PlayerSummary[] {
  return state.seats.map((s) => ({
    seat: s,
    name: state.names[s],
    mark: state.marks[s],
    score: state.scores[s] ?? 0,
  }));
}

// ---------- Minimax for AI ----------

function minimax(board: Cell[], current: Mark, aiMark: Mark, depth: number): number {
  const win = findWinLine(board);
  if (win) {
    const winnerMark = board[win[0]];
    return winnerMark === aiMark ? 10 - depth : depth - 10;
  }
  const open = openCells(board);
  if (open.length === 0) return 0;

  const isMax = current === aiMark;
  const nextMark: Mark = current === "X" ? "O" : "X";
  let best = isMax ? -Infinity : Infinity;
  for (const idx of open) {
    board[idx] = current;
    const score = minimax(board, nextMark, aiMark, depth + 1);
    board[idx] = "";
    if (isMax) {
      if (score > best) best = score;
    } else {
      if (score < best) best = score;
    }
  }
  return best;
}

function bestMinimaxMoves(board: readonly Cell[], aiMark: Mark): number[] {
  const open = openCells(board);
  if (open.length === 9) {
    // Opening move: center and corners are all optimal (0); pick among them immediately
    return [0, 2, 4, 6, 8];
  }
  const copy = board.slice();
  const nextMark: Mark = aiMark === "X" ? "O" : "X";
  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  for (const idx of open) {
    copy[idx] = aiMark;
    const score = minimax(copy, nextMark, aiMark, 1);
    copy[idx] = "";
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves;
}

function pickRandom<T>(items: readonly T[], randomInt: (min: number, max: number) => number): T {
  return items[randomInt(0, items.length - 1)];
}

function chooseAutoMove(board: readonly Cell[], mark: Mark, randomInt: (min: number, max: number) => number): number {
  const opp: Mark = mark === "X" ? "O" : "X";
  const wins = winningMovesFor(board, mark);
  if (wins.length > 0) return pickRandom(wins, randomInt);
  const blocks = winningMovesFor(board, opp);
  if (blocks.length > 0) return pickRandom(blocks, randomInt);
  if (board[4] === "") return 4;
  return pickRandom(openCells(board), randomInt);
}

// ---------- Game Viewer description ----------

function describeStep(step: StepInfo<State>): StepDescription | null {
  const { before, after } = step;
  const [s0, s1] = after.seats;
  const scoreLabel = `${after.scores[s0] ?? 0}–${after.scores[s1] ?? 0}`;

  if (step.kind === "intent" && step.intent?.name === "mark") {
    const payload = step.intent.payload as { cell?: unknown } | undefined;
    const cell = typeof payload?.cell === "number" && Number.isInteger(payload.cell) && payload.cell >= 0 && payload.cell < 9 ? payload.cell : null;
    const sq = cell !== null ? SQUARE_NAMES[cell] : "?";
    const mark = step.seat !== null ? before.marks[step.seat] : null;
    if (!step.accepted) {
      return {
        text: `tries to mark ${sq}`,
        columns: { round: before.round, mark: mark ?? null, square: sq, score: scoreLabel },
      };
    }
    const ended = step.events.find((e) => e.name === "roundEnded");
    const steps: NonNullable<StepDescription["steps"]> = [];
    if (ended) {
      const data = ended.data as { winner: number | null; mark: Mark | null; line: number[] | null };
      if (data.winner !== null && data.line) {
        const lineText = data.line.map((i) => SQUARE_NAMES[i]).join("–");
        steps.push({ text: `${after.names[data.winner]} wins round ${before.round} (${lineText})`, auto: true });
      } else {
        steps.push({ text: `Round ${before.round} ends in a draw`, auto: true });
      }
    }
    return {
      text: `marks ${sq} (${mark})`,
      columns: { round: before.round, mark: mark ?? null, square: sq, score: scoreLabel },
      ...(steps.length > 0 ? { steps } : {}),
    };
  }

  if (step.kind === "timer" && step.timer === "turn") {
    const marked = step.events.find((e) => e.name === "marked");
    if (marked) {
      const d = marked.data as { seat: number; cell: number; mark: Mark };
      const sq = SQUARE_NAMES[d.cell];
      return {
        text: `Time is up: ${after.names[d.seat]} plays ${sq} (${d.mark})`,
        columns: { round: before.round, mark: d.mark, square: sq, score: scoreLabel },
      };
    }
  }

  if (step.kind === "timer" && step.timer === "nextRound") {
    return {
      text: `Starts round ${after.round}`,
      columns: { round: after.round, mark: null, square: null, score: scoreLabel },
    };
  }

  return null;
}

// ---------- Game Definition ----------

export default defineGame<State>({
  setup(ctx, settings) {
    if (ctx.seats.length !== 2) throw new Error(`Tic-Tac-Toe requires 2 seats, got ${ctx.seats.length}`);
    const s0 = ctx.seats[0];
    const s1 = ctx.seats[1];
    const seats: [number, number] = [s0.seat, s1.seat];
    const names: Record<number, string> = { [s0.seat]: s0.name, [s1.seat]: s1.name };
    const edges: Record<number, string> = { [s0.seat]: s0.edge ?? "south", [s1.seat]: s1.edge ?? "north" };

    const firstMark = String(settings.firstMark ?? "south");
    let xSeat = s0.seat;
    if (firstMark === "south") {
      xSeat = ctx.seats.find((s) => s.edge === "south")?.seat ?? s0.seat;
    } else if (firstMark === "north") {
      xSeat = ctx.seats.find((s) => s.edge === "north")?.seat ?? s1.seat;
    } else {
      xSeat = ctx.random() < 0.5 ? s0.seat : s1.seat;
    }
    const oSeat = otherSeat(seats, xSeat);

    const state: State = {
      seats,
      names,
      edges,
      marks: { [xSeat]: "X", [oSeat]: "O" },
      board: emptyBoard(),
      turn: xSeat,
      phase: "playing",
      round: 1,
      rounds: Math.max(1, Math.min(9, Math.round(Number(settings.rounds ?? 1)))),
      turnMs: Math.max(0, Math.round(Number(settings.turnSeconds ?? 0))) * 1000,
      winLine: null,
      roundWinner: null,
      lastMove: null,
      moveCount: 0,
      scores: { [s0.seat]: 0, [s1.seat]: 0 },
      draws: 0,
      history: [],
      stats: { [s0.seat]: emptyStats(), [s1.seat]: emptyStats() },
    };
    setTurnTimer(state, ctx);
    return state;
  },

  onIntent(state, seat, intent, ctx) {
    if (state.phase === "over") return { reject: "The game is already over." };
    if (state.phase === "between") return { reject: "Wait for the next round to start." };
    if (!state.seats.includes(seat)) return { reject: "You are not playing in this game." };
    if (intent.name !== "mark") return { reject: `Unknown move: ${intent.name}.` };
    if (seat !== state.turn) return { reject: `Wait for your turn — it is ${state.names[state.turn]}'s turn.` };

    const payload = intent.payload as { cell?: unknown } | null | undefined;
    if (!payload || typeof payload !== "object" || typeof payload.cell !== "number" || !Number.isInteger(payload.cell) || payload.cell < 0 || payload.cell > 8) {
      return { reject: "Choose a square from 1 to 9." };
    }
    if (state.board[payload.cell] !== "") {
      return { reject: "That square is already taken." };
    }

    return applyMark(state, seat, payload.cell, ctx, false);
  },

  onTimer(state, id, ctx) {
    if (id === "turn" && state.phase === "playing") {
      const seat = state.turn;
      const cell = chooseAutoMove(state.board, state.marks[seat], ctx.randomInt);
      return applyMark(state, seat, cell, ctx, true);
    }
    if (id === "nextRound" && state.phase === "between") {
      return startNextRound(state, ctx);
    }
    return { state };
  },

  onSeatChanged(state, seatInfo) {
    if (!state.seats.includes(seatInfo.seat)) return { state };
    return {
      state: {
        ...state,
        names: { ...state.names, [seatInfo.seat]: seatInfo.name },
      },
    };
  },

  view(state, seat): TicTacToeView {
    const myTurn = state.phase === "playing" && state.turn === seat;
    const { winner, isDraw } = overallWinner(state);
    return {
      seat,
      myMark: state.marks[seat] ?? "X",
      myTurn,
      turn: state.turn,
      turnName: state.names[state.turn] ?? "",
      turnMark: state.marks[state.turn] ?? "X",
      phase: state.phase,
      board: state.board.slice(),
      winLine: state.winLine ? state.winLine.slice() : null,
      round: state.round,
      rounds: state.rounds,
      roundWinner: state.roundWinner,
      roundWinnerName: state.roundWinner !== null ? state.names[state.roundWinner] : null,
      winner,
      winnerName: winner !== null ? state.names[winner] : null,
      isDraw,
      over: state.phase === "over",
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      players: buildPlayers(state),
      legal: myTurn ? openCells(state.board) : [],
      draws: state.draws,
      turnMs: state.turnMs,
    };
  },

  boardView(state) {
    const { winner, isDraw } = overallWinner(state);
    return {
      board: state.board.slice(),
      phase: state.phase,
      turn: state.turn,
      turnName: state.names[state.turn] ?? "",
      turnMark: state.marks[state.turn] ?? "X",
      winLine: state.winLine ? state.winLine.slice() : null,
      round: state.round,
      rounds: state.rounds,
      roundWinner: state.roundWinner,
      roundWinnerName: state.roundWinner !== null ? state.names[state.roundWinner] : null,
      winner,
      winnerName: winner !== null ? state.names[winner] : null,
      isDraw,
      over: state.phase === "over",
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      players: buildPlayers(state),
      draws: state.draws,
      turnMs: state.turnMs,
    };
  },

  isOver(state) {
    if (state.phase !== "over") return null;
    const [s0, s1] = state.seats;
    const { winner, isDraw } = overallWinner(state);

    let text: string;
    if (state.rounds === 1) {
      if (winner !== null) {
        text = `${state.names[winner]} wins as ${state.marks[winner]} in ${count(state.moveCount, "move")}.`;
      } else {
        text = `${list([state.names[s0], state.names[s1]])} play to a draw.`;
      }
    } else if (winner !== null) {
      const loser = otherSeat(state.seats, winner);
      const wScore = state.scores[winner] ?? 0;
      const lScore = state.scores[loser] ?? 0;
      const drawPart = state.draws > 0 ? `, with ${count(state.draws, "draw")}` : "";
      text = `${state.names[winner]} wins the match ${wScore}–${lScore}${drawPart}.`;
    } else {
      text = `${list([state.names[s0], state.names[s1]])} tie the match ${state.scores[s0] ?? 0}–${state.scores[s1] ?? 0} across ${count(state.rounds, "round")}.`;
    }

    const perSeat = (fn: (st: SeatStats) => number) => state.seats.map((s) => ({ seat: s, score: fn(state.stats[s]) }));

    const fastestCandidates = state.seats
      .filter((s) => state.stats[s].fastestWin !== null)
      .map((s) => ({ seat: s, score: state.stats[s].fastestWin as number }));

    const cleanSweepSeats = state.seats.filter((s) => state.stats[s].wins > 0 && state.stats[s].missedWins === 0);

    const rawAwards: (GameAward | null)[] = [
      mostAward(
        { id: "champion", icon: "🏆", title: "Three in a Row", blurb: "Won the most rounds." },
        perSeat((st) => st.wins),
        (n) => count(n, "win"),
      ),
      mostAward(
        { id: "center-stage", icon: "🎯", title: "Center Stage", blurb: "Claimed the middle square most often." },
        perSeat((st) => st.centerPlays),
        (n) => count(n, "time"),
      ),
      mostAward(
        { id: "corner-strategist", icon: "📐", title: "Corner Strategist", blurb: "Controlled the most corner squares." },
        perSeat((st) => st.cornerPlays),
        (n) => count(n, "corner"),
      ),
      mostAward(
        { id: "edge-runner", icon: "🧭", title: "Edge Runner", blurb: "Played the most side squares." },
        perSeat((st) => st.edgePlays),
        (n) => count(n, "edge"),
      ),
      mostAward(
        { id: "the-wall", icon: "🛡️", title: "The Wall", blurb: "Blocked the most winning threats." },
        perSeat((st) => st.blocks),
        (n) => count(n, "block"),
      ),
      mostAward(
        { id: "double-threat", icon: "🔱", title: "Double Threat", blurb: "Created the most two-way forks." },
        perSeat((st) => st.forks),
        (n) => count(n, "fork"),
      ),
      mostAward(
        { id: "diagonal-ace", icon: "⚡", title: "Diagonal Ace", blurb: "Won the most rounds on a diagonal." },
        perSeat((st) => st.diagonalWins),
        (n) => count(n, "diagonal win"),
      ),
      mostAward(
        { id: "row-ruler", icon: "➖", title: "Row Ruler", blurb: "Completed the most horizontal lines." },
        perSeat((st) => st.rowWins),
        (n) => count(n, "row win"),
      ),
      mostAward(
        { id: "column-commander", icon: "🏛️", title: "Column Commander", blurb: "Completed the most vertical lines." },
        perSeat((st) => st.colWins),
        (n) => count(n, "column win"),
      ),
      fastestCandidates.length >= 2
        ? leastAward(
            { id: "swift-victory", icon: "🚀", title: "Swift Victory", blurb: "Won a round in the fewest total moves." },
            fastestCandidates,
            (n) => count(n, "move"),
          )
        : fastestCandidates.length === 1
          ? {
              id: "swift-victory",
              icon: "🚀",
              title: "Swift Victory",
              blurb: "Closed out a round cleanly.",
              seats: [fastestCandidates[0].seat],
              value: count(fastestCandidates[0].score, "move"),
            }
          : null,
      mostAward(
        { id: "first-strike", icon: "✖️", title: "First Strike", blurb: "Won the most rounds playing X." },
        perSeat((st) => st.xWins),
        (n) => count(n, "X win"),
      ),
      mostAward(
        { id: "against-the-odds", icon: "⭕", title: "Against the Odds", blurb: "Won the most rounds playing O." },
        perSeat((st) => st.oWins),
        (n) => count(n, "O win"),
      ),
      mostAward(
        { id: "most-marks", icon: "✋", title: "Active Hand", blurb: "Placed the most marks on the board." },
        perSeat((st) => st.moves),
        (n) => count(n, "mark"),
      ),
      cleanSweepSeats.length === 1
        ? {
            id: "sharp-eye",
            icon: "🧠",
            title: "Sharp Eye",
            blurb: "Won without ever missing a winning move.",
            seats: cleanSweepSeats,
          }
        : null,
    ];

    const awards = rawAwards.filter((a): a is GameAward => a !== null);

    return {
      text,
      highlights: {
        winner,
        winnerName: winner !== null ? state.names[winner] : null,
        isDraw,
        rounds: state.rounds,
        scores: { ...state.scores },
        draws: state.draws,
        board: state.board.slice(),
        winLine: state.winLine ? state.winLine.slice() : null,
        marks: { ...state.marks },
      },
      table: {
        columns: ["Player", "Wins", "Marks", "Blocks", "Forks"],
        rows: state.seats.map((s) => {
          const st = state.stats[s];
          return [state.names[s], st.wins, st.moves, st.blocks, st.forks];
        }),
      },
      awards,
    };
  },

  ai(view: unknown, _seat: number, ctx: AiContext, options: Record<string, unknown>): Intent | null {
    const v = view as TicTacToeView;
    if (!v || !v.myTurn || v.over || v.legal.length === 0) return null;

    const level = String(options.level ?? "smart");
    const oppMark: Mark = v.myMark === "X" ? "O" : "X";

    if (level === "unbeatable") {
      const best = bestMinimaxMoves(v.board, v.myMark);
      return { name: "mark", payload: { cell: pickRandom(best, ctx.randomInt) } };
    }

    if (level === "casual") {
      const wins = winningMovesFor(v.board, v.myMark);
      if (wins.length > 0 && ctx.random() < 0.5) {
        return { name: "mark", payload: { cell: pickRandom(wins, ctx.randomInt) } };
      }
      const blocks = winningMovesFor(v.board, oppMark);
      if (blocks.length > 0 && ctx.random() < 0.35) {
        return { name: "mark", payload: { cell: pickRandom(blocks, ctx.randomInt) } };
      }
      return { name: "mark", payload: { cell: pickRandom(v.legal, ctx.randomInt) } };
    }

    // "smart" (default): always take an immediate win or block an immediate threat;
    // otherwise mix optimal minimax (65%) with varied open play (35%) so a sharp human can still outplay it.
    const wins = winningMovesFor(v.board, v.myMark);
    if (wins.length > 0) {
      return { name: "mark", payload: { cell: pickRandom(wins, ctx.randomInt) } };
    }
    const blocks = winningMovesFor(v.board, oppMark);
    if (blocks.length > 0) {
      return { name: "mark", payload: { cell: pickRandom(blocks, ctx.randomInt) } };
    }
    if (ctx.random() < 0.65) {
      const best = bestMinimaxMoves(v.board, v.myMark);
      return { name: "mark", payload: { cell: pickRandom(best, ctx.randomInt) } };
    }
    return { name: "mark", payload: { cell: pickRandom(v.legal, ctx.randomInt) } };
  },

  aiFallback(view, _seat, ctx) {
    const v = view as TicTacToeView;
    if (!v || !v.myTurn || v.over || v.legal.length === 0) return null;
    const wins = winningMovesFor(v.board, v.myMark);
    const cell = wins.length > 0 ? pickRandom(wins, ctx.randomInt) : pickRandom(v.legal, ctx.randomInt);
    return { name: "mark", payload: { cell } };
  },

  describe: describeStep,
});
