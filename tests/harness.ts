// Runs Tic-Tac-Toe on games-service's real runtime (in .games-service/, see scripts/games-service.sh).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { manifestSchema, seatEdges, type Manifest, type SeatLayout } from "../.games-service/packages/protocol/src/index.ts";
import type { GameDefinition, SeatInfo } from "../.games-service/packages/sdk/src/index.ts";
import { GameRuntime, replay, VirtualClock } from "../.games-service/apps/table-host/src/runtime.ts";
import { settingsWithDefaults } from "../.games-service/apps/table-host/src/games.ts";

export { GameRuntime, VirtualClock, manifestSchema, replay, settingsWithDefaults };
export type { GameDefinition, Manifest, SeatInfo };

export const ROOT = join(import.meta.dirname, "..");
export const GAMES_DIR = join(ROOT, "games");

export interface Game {
  manifest: Manifest;
  def: GameDefinition<any>;
}

export async function loadGame(id: string): Promise<Game> {
  const dir = join(GAMES_DIR, id);
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")));
  const def = (await import(join(dir, "rules.ts"))).default;
  return { manifest, def };
}

const NAMES = ["Ann", "Ben", "Cleo", "Dev"];

export function seats(n: number, kind: "human" | "ai" = "human", layout?: SeatLayout): SeatInfo[] {
  const edges = seatEdges(layout ?? ((n <= 2 ? 2 : 4) as SeatLayout));
  return Array.from({ length: n }, (_, i) => ({ seat: i, playerId: `p${i}`, name: NAMES[i], kind, edge: edges[i] }));
}

export function start(
  game: Game,
  n = 2,
  settings: Record<string, unknown> = {},
  seed = 1,
  opts: { aiOptions?: Record<number, Record<string, unknown>>; seats?: SeatInfo[] } = {},
) {
  const clock = new VirtualClock();
  const rt = new GameRuntime(game.manifest, game.def, seed, settingsWithDefaults(game.manifest, settings), opts.seats ?? seats(n), clock, {
    aiOptions: opts.aiOptions ?? {},
  });
  return { rt, clock, state: () => rt.state as any };
}

export function replaysExactly(game: Game, rt: GameRuntime): boolean {
  const end = rt.log.at(-1) as { t: string; stateHash?: string };
  if (end.t !== "end") throw new Error("game did not end");
  return replay(game.manifest, game.def, rt.log) === end.stateHash;
}
