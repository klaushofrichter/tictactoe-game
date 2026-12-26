# Game Table Developer Guide Feedback

Notes collected while building `tictactoe-game` against [`games-service`](https://github.com/klaushofrichter/games-service) (commit `3bb6875`) using `https://games.skylar.technology/llms.txt` and `docs/developers/game-development.md`.

## 1. Cover pictures are not documented

- **Where:** `docs/developers/game-development.md` (sections 3, 4, 9, 11) and `llms.txt`.
- **What was unclear:** Neither the guide nor `llms.txt` mentions any cover-picture convention, and `manifestSchema` (`packages/protocol/src/index.ts`) and lobby tile rendering (`apps/table-host/public/board/board.js`, `tileHtml`) have no cover-image support. Finding out where artwork belongs required inspecting `games-service` and `extra-games` (`games/<id>/assets/` for `how-to-play.md`, `pictures` on enum settings, and repo `README.md`).
- **Suggestion:** Either document a convention for cover pictures (path, format, aspect ratio, and where it is shown) or explicitly note that lobby tiles are text-only and game artwork lives in `assets/` for `how-to-play.md` and the repo `README.md`.

## 2. Section 14 (`Testing`) mentions `rt.over` but omits `rt.summary`

- **Where:** `docs/developers/game-development.md`, Section 14 (*Testing — Rules*).
- **What was unclear / wrong:** The guide says *"read `rt.view(seat)`, `rt.boardView()`, `rt.state` and `rt.over`, and check `expect(expectReplay(game, rt)).toBe(true)` once the game has ended."* Because `isOver(state)` returns `GameSummary | null`, it is easy to assume `rt.over` holds the summary. In `GameRuntime` (`apps/table-host/src/runtime.ts`), `rt.over` is a `boolean` and the `GameSummary | null` is on **`rt.summary`**.
- **Suggestion:** List both `rt.over` (boolean) and `rt.summary` (`GameSummary | null`), and mention that `rt.submit(...)` returns `{ ok: true } | { ok: false; reason: string }`.

## 3. Section 15 (`.games-service/` in `.gitignore`) breaks when symlinked

- **Where:** `docs/developers/game-development.md`, Section 15 (*A game repository of your own*).
- **What was unclear:** The layout describes `.games-service/` as git-ignored, and `scripts/games-service.sh` supports `GAMES_SERVICE_DIR=../games-service`, which creates `.games-service` as a **symlink**. A `.gitignore` rule with a trailing slash (`.games-service/`) only matches directories, not symlinks, so `git add .` stages the symlink.
- **Suggestion:** Note that `.gitignore` should list `.games-service` without a trailing slash.

## 4. Section 4 (`players`) & Section 7 (`AI players`): 1-person-vs-AI manifest setup

- **Where:** `docs/developers/game-development.md`, Sections 4 and 7.
- **What was unclear:** For a 2-player game that supports 1 human playing against 1 AI (such as Chess, Backgammon, or Tic-Tac-Toe), the manifest must set `"players": [2]` (not `{ "min": 1, "max": 2 }`) alongside `"ai": { "supported": true }`. With `min: 1`, the table allows starting with only 1 seat and no AI opponent (`ctx.seats` has length 1).
- **Suggestion:** Add one sentence under `players` in Section 4 clarifying that two-player games playable solo against an AI use `[2]` + `ai.supported: true`, not `min: 1`.

## 5. Section 5 & Section 6: `onSeatChanged` / `onSeatJoined` parameter name and shape

- **Where:** `docs/developers/game-development.md`, Section 5 (*The rules*) and Section 6 (*Players and seats*).
- **What was unclear / inconsistent:**
  - The top code block in Section 5 writes `onSeatChanged(state, seat, ctx)` and `onSeatJoined(state, seat, ctx)`, reusing the parameter name `seat` that means a numeric seat index in `onIntent(state, seat, ...)` and `view(state, seat)` just lines above. The prose below correctly uses `seatInfo` (`SeatInfo`).
  - Section 6's table writes `onSeatChanged(state, { seat, playerId, name, kind })`, omitting `edge` (which is present on `SeatInfo`).
- **Suggestion:** Use `seatInfo` consistently in the Section 5 code block and include `edge` in Section 6's table.

## 6. Section 10 (`deck.js`) omits the `result()` export and end-of-game phone transition

- **Where:** `docs/developers/game-development.md`, Section 8 (*The end of a game*) and Section 10 (*The phone UI (`deck.js`)*).
- **What was unclear:** `export function result(summary, { seat, name, color, assetUrl })` is documented only in Section 8, while Section 10's `deck.js` skeleton shows only `export function mount(root, ctx)`. It is also not stated in Section 10 that the phone automatically switches to the platform result page once the game ends, making `result()` the primary way to customize what players see at game end.
- **Suggestion:** Mention and cross-link `export function result(...)` in Section 10's overview and snippet.

## 7. Section 14 (`tests/helpers.ts`): testing `boardIntents` and `waitView` behavior

- **Where:** `docs/developers/game-development.md`, Section 14 (*Testing — Host*).
- **What was unclear:**
  - The guide doesn't show how to connect a fake board socket in host tests (`Deck.connect(t.base, { role: "board", key: "test-key" })`) or submit a board intent (`board.request("game", "intent", { playerId, name, payload })`).
  - `deck.waitView(pred)` scans `deck.messages` from the beginning (including already-received views). Looping turns with `waitView((v) => v.view.myTurn)` immediately re-matches an older turn's view unless the predicate also checks state progression (e.g., move count or turn/round number).
- **Suggestion:** Add a short example of sending a board intent in host tests and note that `waitView` checks previously received messages first.

## 8. Section 14 (`local-table.sh`): redundant `CLOUD_URL=` vs `--offline`

- **Where:** `docs/developers/game-development.md`, Section 14 (*Testing — A table on your computer*).
- **What was unclear:** One paragraph and example recommend `CLOUD_URL= scripts/local-table.sh --extra ../my-games`, while the next line and `llms.txt` use `--offline` (which already sets `CLOUD_URL=""`).
- **Suggestion:** Standardize on `scripts/local-table.sh --offline --extra ../my-games` across Section 14.

## 9. Platform UI note (observed during browser testing)

- **Where:** `apps/table-host/public/board/board.js`.
- **What happened:** If a game-selection modal (e.g. another game's *"Choose this game"* dialog) is open on `/board/` and a game is started via the Board Control API (`POST /game/select` + `POST /game/start`), that modal stays open over the running game instead of closing automatically when `phase` transitions to `"active"`.
