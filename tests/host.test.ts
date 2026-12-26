// Runs Tic-Tac-Toe on a real games-service Table Host with fake phones and a board socket.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Deck, testHost, until } from "../.games-service/tests/helpers.ts";
import { LogStore } from "../.games-service/apps/table-host/src/logs.ts";
import { replay } from "../.games-service/apps/table-host/src/runtime.ts";
import { GAMES_DIR, loadGame } from "./harness.ts";

type Host = Awaited<ReturnType<typeof testHost>>;

describe("Tic-Tac-Toe on the real Table Host", () => {
  let t: Host | undefined;
  let board: Deck | undefined;

  beforeEach(async () => {
    t = await testHost({ gamesDir: GAMES_DIR, aiDelayMs: 1 });
    board = await Deck.connect(t.base, { role: "board", key: "test-key" } as never);
  });

  afterEach(async () => {
    board?.close();
    await t?.close();
  });

  it("plays a full 1-human vs 1-AI game via board taps, updates the phone, and replays the log", async () => {
    const host = t!;
    const brd = board!;
    const ann = await host.joinDeck("Ann");
    await host.ok("POST", "/ai", {});
    await host.ok("POST", "/game/select", { gameId: "tictactoe", settings: { rounds: 1, firstMark: "south", turnSeconds: 0 } });
    await ann.request("lobby", "ready", { ready: true });
    await host.ok("POST", "/game/start");

    const state0 = await host.ok("GET", "/state");
    const annPlayer = state0.players.find((p: any) => p.name === "Ann");
    expect(annPlayer).toBeTruthy();

    // Play out the game by tapping open squares on the board whenever it's Ann's turn
    let minMarks = 0;
    for (let guard = 0; guard < 12; guard++) {
      const msg = await ann.waitView((v) => v.view.over || (v.view.myTurn && v.view.board.filter(Boolean).length >= minMarks));
      if (msg.view.over) break;
      const cell = msg.view.legal[0];
      const marksNow = msg.view.board.filter(Boolean).length;
      const ack = await brd.request("game", "intent", { playerId: annPlayer.id, name: "mark", payload: { cell } });
      expect(ack.type).toBe("ack");
      minMarks = marksNow + 2; // wait for Ann's mark + AI's reply (or game over)
    }

    // Wait for game to finish and phone to see the final state
    const finalMsg = await ann.waitView((v) => v.view.over);
    expect(finalMsg.view.over).toBe(true);
    expect(finalMsg.view.isDraw || finalMsg.view.winnerName !== null).toBe(true);

    // Verify the saved game log replays identically
    const game = await loadGame("tictactoe");
    const entry = await until(async () => ((await host.ok("GET", "/logs")) as { id: string }[]).find((l) => l.id.includes("tictactoe")), 10000);
    const { games } = await LogStore.unzip((await host.api("GET", `/logs/${entry.id}.zip`)).body as Buffer);
    expect(games.length).toBeGreaterThan(0);
    for (const log of games) {
      expect(replay(game.manifest, game.def, log)).toBe((log.at(-1) as any).stateHash);
    }
  });

  it("plays a 2-human game with board taps and shows both phones who won", async () => {
    const host = t!;
    const brd = board!;
    const ann = await host.joinDeck("Ann");
    const ben = await host.joinDeck("Ben");
    await host.ok("POST", "/game/select", { gameId: "tictactoe", settings: { rounds: 1, firstMark: "south", turnSeconds: 0 } });
    await ann.request("lobby", "ready", { ready: true });
    await ben.request("lobby", "ready", { ready: true });
    await host.ok("POST", "/game/start");

    const players = (await host.ok("GET", "/state")).players as { id: string; name: string; seat: number }[];
    const bySeat = Object.fromEntries(players.map((p) => [p.seat, p]));

    const firstView = await ann.waitView((v) => v.view.phase === "playing");
    const xSeat = firstView.view.turn as number;
    const oSeat = xSeat === 0 ? 1 : 0;

    // X wins top row 0-1-2
    for (const [seat, cell] of [[xSeat, 0], [oSeat, 3], [xSeat, 1], [oSeat, 4], [xSeat, 2]] as [number, number][]) {
      const ack = await brd.request("game", "intent", { playerId: bySeat[seat].id, name: "mark", payload: { cell } });
      expect(ack.type).toBe("ack");
    }

    const annEnd = await ann.waitView((v) => v.view.over);
    const benEnd = await ben.waitView((v) => v.view.over);
    expect(annEnd.view.winner).toBe(xSeat);
    expect(benEnd.view.winner).toBe(xSeat);
  });
});
