# Tic-Tac-Toe for Game Table

![Tic-Tac-Toe cover art: walnut and brushed-brass 3x3 board on emerald card-table felt](games/tictactoe/assets/cover.jpg)

A classic **Tic-Tac-Toe** game built for [Game Table](https://games.skylar.technology) ([`games-service`](https://github.com/klaushofrichter/games-service)): play head-to-head with a friend or solo against an AI player at three difficulty levels, tapping squares directly on the tabletop touchscreen while each player's phone tracks whose turn it is and who won.

## Features

- **1 or 2 players:** Two people can play head-to-head across the table, or one person can sit down and add an AI player in the second seat.
- **Tap on the board:** Large 3×3 tactile squares on the table surface (`boardIntents: ["mark"]`), with crisp X/O animations, a glowing winning strike-through line, board-facing rotation (`north`/`south`), and subtle Web Audio feedback.
- **Phone status deck:** Each player's phone displays their mark (`X` or `O`), whose turn it is, a live board preview, and who won (including a custom end-of-game result card).
- **Three AI strengths:**
  - **Casual** — relaxed play that occasionally misses threats.
  - **Smart** *(default)* — always takes winning moves and blocks threats, with varied mid-game play.
  - **Unbeatable** — optimal full minimax search (never loses).
- **Match settings:** Configurable rounds (`1–9`, swapping X and O each round), starting seat (`South seat`, `North seat`, or `Random`), optional per-turn clock, and three board themes (*Walnut & Brass*, *Emerald Felt*, *Midnight Slate*) in board settings.
- **Game Table integration:** Pure deterministic rules, exact replay verification, mid-game player exchange (`onSeatChanged`), Game Viewer descriptions (`describe`), end-of-game awards, and in-phone player rules (`how-to-play.md`).

## Screenshots

| Board (mid-game) | Board (win) |
| --- | --- |
| ![Board mid-game](docs/media/board-midgame.png) | ![Board end-game win](docs/media/board-endgame.png) |

| Phone (your turn) | Phone (winner screen) |
| --- | --- |
| <img src="docs/media/phone-midgame.png" width="280" alt="Phone mid-game turn status"> | <img src="docs/media/phone-endgame.png" width="280" alt="Phone end-game winner screen"> |

## Running locally

Requires **Node.js 26** on macOS or Linux. Clone [`games-service`](https://github.com/klaushofrichter/games-service) beside this repository and start a local offline table:

```sh
git clone https://github.com/klaushofrichter/games-service
cd games-service
scripts/local-table.sh --offline --extra ../tictactoe-game
```

The board opens at `http://localhost:8080/board/` (or the next free port if 8080 is in use). Scan the QR code on the board from a phone on the same Wi-Fi, or turn on *Advanced › Developer settings › Play from the board* to play solo right on your computer.

## Development & testing

```sh
npm install
GAMES_SERVICE_DIR=../games-service npm run setup   # or plain `npm run setup` to clone .games-service/
npm run typecheck
npm test
```

When modifying anything under `games/tictactoe/`, bump its calendar version (`YYYY.MM.DD.N`) in `games/tictactoe/manifest.json`:

```sh
node .games-service/scripts/check-game-versions.ts --base origin/main --fix
```

## Repository layout

| Path | Description |
| --- | --- |
| `games/tictactoe/manifest.json` | Game manifest, settings, AI options, and viewer columns |
| `games/tictactoe/rules.ts` | Pure deterministic game rules and AI (`@game-table/sdk`) |
| `games/tictactoe/board.js`, `board.css` | 1920×1080 tabletop board UI, touch input, animations, and sound |
| `games/tictactoe/deck.js`, `deck.css` | Phone deck UI showing turn status, live board preview, and winner |
| `games/tictactoe/how-to-play.md` | In-phone rules for players |
| `games/tictactoe/assets/cover.jpg` | Custom cover artwork |
| `games/tictactoe/assets/board.svg` | Board coordinate & winning-line diagram for rules |
| `tests/` | Vitest suite: rules, AI, replay, real Table Host, and bundle validation |
| `scripts/games-service.sh` | Links or clones `games-service` into `.games-service/` for local tests and CI |
| `docs/guide-feedback.md` | Notes on unclear or missing details in the Game Table developer guide |

## License

[MIT](LICENSE)

Developed by Gemini Neon (High).
