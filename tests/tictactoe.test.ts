import { describe, expect, it } from "vitest";
import { createRng, type Intent } from "@game-table/sdk";
import { loadGame, replaysExactly, seats, start } from "./harness.ts";
import type { TicTacToeView } from "../games/tictactoe/rules.ts";

const game = await loadGame("tictactoe");

function runAiMove(view: TicTacToeView, seat: number, seed: number, level: string): Intent | null {
  const rand = createRng(seed);
  const randomInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const res = game.def.ai!(view, seat, { random: rand, randomInt, signal: new AbortController().signal, deadline: Date.now() + 10000 }, { level });
  if (res instanceof Promise) throw new Error("expected synchronous AI");
  return res;
}

function rejectReason(r: { ok: true } | { ok: false; reason: string }): string {
  expect(r.ok).toBe(false);
  return r.ok ? "" : r.reason;
}

describe("Tic-Tac-Toe rules", () => {
  it("plays a complete game to a diagonal win and replays identically", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south", turnSeconds: 0 }, 42);

    // X (seat 0, Ann) wins on diagonal 0-4-8
    const moves: [number, number][] = [
      [0, 0],
      [1, 1],
      [0, 4],
      [1, 2],
      [0, 8],
    ];
    for (const [seat, cell] of moves) {
      const r = rt.submit(seat, { name: "mark", payload: { cell } }, "board");
      expect(r.ok).toBe(true);
    }

    expect(rt.over).toBe(true);
    expect(rt.summary).not.toBeNull();
    expect(rt.summary!.text).toContain("Ann wins");
    expect(rt.summary!.highlights).toMatchObject({ winner: 0, winnerName: "Ann", isDraw: false, winLine: [0, 4, 8] });
    expect(rt.summary!.table?.columns[0]).toBe("Player");
    // A 1-round game awards only genuinely notable achievements, not a pile of redundant trophies
    expect((rt.summary!.awards ?? []).length).toBeGreaterThan(0);
    expect((rt.summary!.awards ?? []).length).toBeLessThanOrEqual(3);
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("plays a complete game to a draw and replays identically", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 7);
    // X: 0, 2, 3, 7, 8? Let's play a classic draw:
    // X O X
    // X O O
    // O X X
    const moves: [number, number][] = [
      [0, 0], // X
      [1, 1], // O
      [0, 2], // X
      [1, 4], // O
      [0, 7], // X
      [1, 5], // O
      [0, 3], // X
      [1, 6], // O
      [0, 8], // X
    ];
    for (const [seat, cell] of moves) {
      expect(rt.submit(seat, { name: "mark", payload: { cell } }, "board").ok).toBe(true);
    }
    expect(rt.over).toBe(true);
    expect(rt.summary!.highlights).toMatchObject({ winner: null, isDraw: true });
    expect(rt.summary!.text).toContain("draw");
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("supports multi-round matches, swaps X and O between rounds, and replays identically", () => {
    const { rt, clock } = start(game, 2, { rounds: 3, firstMark: "south" }, 11);

    // Round 1: seat 0 is X and wins top row 0-1-2
    expect((rt.view(0) as TicTacToeView).myMark).toBe("X");
    expect((rt.view(1) as TicTacToeView).myMark).toBe("O");
    for (const [s, c] of [[0, 0], [1, 3], [0, 1], [1, 4], [0, 2]] as [number, number][]) {
      expect(rt.submit(s, { name: "mark", payload: { cell: c } }, "board").ok).toBe(true);
    }
    expect(rt.over).toBe(false);
    expect((rt.boardView() as any).phase).toBe("between");

    // Attempting to move during pause is rejected politely
    const duringPause = rt.submit(0, { name: "mark", payload: { cell: 5 } }, "board");
    expect(rejectReason(duringPause)).toContain("next round");

    // Advance clock to start round 2: marks must swap!
    clock.advance();
    expect((rt.view(1) as TicTacToeView).myMark).toBe("X");
    expect((rt.view(0) as TicTacToeView).myMark).toBe("O");
    expect((rt.view(1) as TicTacToeView).myTurn).toBe(true);

    // Round 2: seat 1 (now X) wins left column 0-3-6
    for (const [s, c] of [[1, 0], [0, 1], [1, 3], [0, 2], [1, 6]] as [number, number][]) {
      expect(rt.submit(s, { name: "mark", payload: { cell: c } }, "board").ok).toBe(true);
    }
    clock.advance();

    // Round 3: seat 0 (back to X) wins anti-diagonal 2-4-6
    expect((rt.view(0) as TicTacToeView).myMark).toBe("X");
    for (const [s, c] of [[0, 2], [1, 0], [0, 4], [1, 1], [0, 6]] as [number, number][]) {
      expect(rt.submit(s, { name: "mark", payload: { cell: c } }, "board").ok).toBe(true);
    }

    expect(rt.over).toBe(true);
    expect(rt.summary!.highlights).toMatchObject({ winner: 0, winnerName: "Ann", scores: { 0: 2, 1: 1 } });
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("rejects illegal intents with clear messages and never mutates state", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 3);
    const snap = JSON.stringify(rt.state);

    // Wrong player's turn
    const r1 = rt.submit(1, { name: "mark", payload: { cell: 4 } }, "board");
    expect(rejectReason(r1)).toMatch(/Ann's turn/);

    // Invalid payload shapes / ranges
    for (const bad of [null, {}, { cell: -1 }, { cell: 9 }, { cell: 1.5 }, { cell: "4" }]) {
      const r = rt.submit(0, { name: "mark", payload: bad }, "board");
      expect(rejectReason(r)).toBeTruthy();
    }

    // Unknown intent
    const rUnknown = rt.submit(0, { name: "resign" }, "human");
    expect(rejectReason(rUnknown)).toContain("Unknown move");

    // State untouched after all rejections
    expect(JSON.stringify(rt.state)).toBe(snap);

    // Occupied square rejected
    expect(rt.submit(0, { name: "mark", payload: { cell: 4 } }, "board").ok).toBe(true);
    const rTaken = rt.submit(1, { name: "mark", payload: { cell: 4 } }, "board");
    expect(rejectReason(rTaken)).toContain("already taken");
  });

  it("auto-plays a random open square when turn timer expires (does not hand out winning moves) and replays cleanly", () => {
    // Set up a board where X has an immediate winning square at cell 2 (0 and 1 already X);
    // timing out across multiple seeds must pick varied open squares rather than always winning.
    const chosen = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      const { rt, clock } = start(game, 2, { rounds: 1, firstMark: "south", turnSeconds: 10 }, seed);
      rt.submit(0, { name: "mark", payload: { cell: 0 } }, "board");
      rt.submit(1, { name: "mark", payload: { cell: 3 } }, "board");
      rt.submit(0, { name: "mark", payload: { cell: 1 } }, "board");
      rt.submit(1, { name: "mark", payload: { cell: 4 } }, "board");
      clock.advance();
      const lm = (rt.boardView() as any).lastMove;
      chosen.add(lm.cell);
    }
    expect(chosen.size).toBeGreaterThan(2);

    // A full game driven purely by turn timeouts finishes and replays identically
    const { rt, clock } = start(game, 2, { rounds: 1, firstMark: "south", turnSeconds: 10 }, 5);
    while (!rt.over) {
      clock.advance();
    }
    expect(rt.over).toBe(true);
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("keeps recentMoves in boardView so mid-game reloads show the real move list", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 1);
    expect((rt.boardView() as any).recentMoves).toEqual([]);
    rt.submit(0, { name: "mark", payload: { cell: 4 } }, "board");
    rt.submit(1, { name: "mark", payload: { cell: 0 } }, "board");
    const bv = rt.boardView() as any;
    expect(bv.recentMoves).toHaveLength(2);
    expect(bv.recentMoves[0]).toMatchObject({ seat: 1, mark: "O", cell: 0, name: "Ben" });
    expect(bv.recentMoves[1]).toMatchObject({ seat: 0, mark: "X", cell: 4, name: "Ann" });
  });

  it("updates names cleanly on mid-game seat exchange and replays identically", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 9);
    expect(rt.submit(0, { name: "mark", payload: { cell: 0 } }, "board").ok).toBe(true);
    expect(rt.submit(1, { name: "mark", payload: { cell: 3 } }, "board").ok).toBe(true);

    // Exchange seat 0 from Ann to Zara mid-game
    rt.seatChanged({ seat: 0, playerId: "p99", name: "Zara", kind: "human", edge: "south" });
    expect((rt.view(0) as TicTacToeView).turnName).toBe("Zara");
    expect((rt.boardView() as any).players.find((p: any) => p.seat === 0).name).toBe("Zara");

    expect(rt.submit(0, { name: "mark", payload: { cell: 1 } }, "board").ok).toBe(true);
    expect(rt.submit(1, { name: "mark", payload: { cell: 4 } }, "board").ok).toBe(true);
    expect(rt.submit(0, { name: "mark", payload: { cell: 2 } }, "board").ok).toBe(true);

    expect(rt.summary!.text).toContain("Zara wins");
    expect(rt.summary!.table!.rows[0][0]).toBe("Zara");
    expect(replaysExactly(game, rt)).toBe(true);
  });

  it("sets myTurn accurately and leaks no private data in views", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 1);
    const v0 = rt.view(0) as TicTacToeView;
    const v1 = rt.view(1) as TicTacToeView;
    expect(v0.myTurn).toBe(true);
    expect(v0.legal).toHaveLength(9);
    expect(v1.myTurn).toBe(false);
    expect(v1.legal).toHaveLength(0);
    // AI returns null when it is not its turn
    expect(runAiMove(v1, 1, 1, "unbeatable")).toBeNull();
  });

  it("works with non-contiguous seat numbers", () => {
    const customSeats = [
      { seat: 2, playerId: "a", name: "Alice", kind: "human" as const, edge: "south" as const },
      { seat: 5, playerId: "b", name: "Bob", kind: "ai" as const, edge: "north" as const },
    ];
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 1, { seats: customSeats });
    expect((rt.view(2) as TicTacToeView).myTurn).toBe(true);
    expect(rt.submit(2, { name: "mark", payload: { cell: 4 } }, "board").ok).toBe(true);
    expect((rt.view(5) as TicTacToeView).myTurn).toBe(true);
  });

  it("plays unbeatable AI to a draw against unbeatable AI and never loses against casual AI", () => {
    // Unbeatable vs Unbeatable always draws
    for (let seed = 1; seed <= 12; seed++) {
      const { rt } = start(game, 2, { rounds: 1, firstMark: "random" }, seed, { seats: seats(2, "ai") });
      let step = 0;
      while (!rt.over) {
        const turn = (rt.state as any).turn as number;
        const move = runAiMove(rt.view(turn) as TicTacToeView, turn, seed * 100 + step++, "unbeatable");
        expect(move).not.toBeNull();
        expect(rt.submit(turn, move!, "ai").ok).toBe(true);
      }
      expect(rt.summary!.highlights.isDraw).toBe(true);
      expect(replaysExactly(game, rt)).toBe(true);
    }

    // Unbeatable (seat 1) never loses against Casual (seat 0)
    for (let seed = 1; seed <= 25; seed++) {
      const { rt } = start(game, 2, { rounds: 1, firstMark: seed % 2 === 0 ? "south" : "north" }, seed, { seats: seats(2, "ai") });
      let step = 0;
      while (!rt.over) {
        const turn = (rt.state as any).turn as number;
        const level = turn === 1 ? "unbeatable" : "casual";
        const move = runAiMove(rt.view(turn) as TicTacToeView, turn, seed * 200 + step++, level);
        expect(rt.submit(turn, move!, "ai").ok).toBe(true);
      }
      expect(rt.summary!.highlights.winner).not.toBe(0);
      expect(replaysExactly(game, rt)).toBe(true);
    }
  });

  it("describes steps clearly for the Game Viewer", () => {
    const { rt } = start(game, 2, { rounds: 1, firstMark: "south" }, 1);
    const before = structuredClone(rt.state);
    rt.submit(0, { name: "mark", payload: { cell: 4 } }, "board");
    const after = structuredClone(rt.state);
    const desc = game.def.describe!({
      kind: "intent",
      seat: 0,
      intent: { name: "mark", payload: { cell: 4 } },
      by: "board",
      accepted: true,
      events: [{ name: "marked", data: { seat: 0, cell: 4, mark: "X", round: 1 } }],
      before,
      after,
      names: { 0: "Ann", 1: "Ben" },
    });
    expect(desc).not.toBeNull();
    expect(desc!.text).toContain("B2");
    expect(desc!.columns).toMatchObject({ round: 1, mark: "X", square: "B2" });
  });
});
