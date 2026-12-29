# Party Games

Party games for a group of friends. Everyone plays from their own phone: no app, no sign-up. Open a
link or scan a QR code, type your name, and you're in.

The first game is **Spy**, a social deduction game. Everyone gets the same secret location or word
except one player, the spy. Players take turns asking each other questions. The others try to find the
spy, and the spy tries to work out the secret without giving themselves away.

**Play:** [play.peresypkin.dev](https://play.peresypkin.dev), in English, Ukrainian or Russian

![Three phones playing one round of Spy: create a room, join by code, look at the cards, ask, vote, see the results](docs/demo.gif)

## Features

**The game**

- **Rooms with a four-letter code**, an invite link and a QR code, for 3 to 10 players.
- **Two modes:** locations with roles, or single words. Three difficulty levels decide how much the spy
  gets to see.
- **In one room or online.** Friends who aren't together can ask and answer in a feed inside the game.
- **26 built-in packs:** 80 original locations and 450 words, each in three languages. Players in one
  room can read them in different languages.
- **Your own packs.** Write them in the editor and share them with a four-letter code.
- **Companies.** Pin a room and it keeps its code, its settings and its statistics: who finds the spy,
  who gets suspected, which locations are the hardest.

**On the phone**

- **Hold to look.** The card is open only while your finger is on it.
- **Your place is kept.** After a lost connection or a reload you have 5 minutes to come back.
- **Your own look:** five colour themes, light and dark, five fonts, three text sizes, optional sounds
  and vibration.

**Fair play.** The server sends each phone its own copy of the room. Other players' cards, and who the
spy is, never reach your browser, so there is nothing to find in the developer tools. Sounds are the
same for everyone, the spy included.

## Stack

| Part | What |
|---|---|
| Language | TypeScript (strict) everywhere, npm workspaces monorepo |
| Server | Node.js 26, Socket.IO (one namespace for all games); also serves the built site |
| Database | SQLite through the built-in `node:sqlite`, numbered migrations |
| Site | React 19 + Vite, mobile-first, no UI framework |
| Shared | `shared/`: events, types and the pack schema (zod), used by both sides |
| Tests | Vitest for the rules, sockets and SQL; Playwright plays whole rounds in several browsers |
| Packaging | Multi-stage Docker image: not root, read-only, limited memory and CPU |
| CI/CD | GitHub Actions → GitHub Container Registry → pull-based deploy by a systemd timer |
| Hosting | Home server, Docker, Cloudflare Tunnel (no open ports) |
| Monitoring | Prometheus and Grafana, Uptime Kuma with Telegram alerts |

## How it works

- **The rules are pure functions**, `(state, action) → state`, tested without a network. `socket.ts`
  only connects them to the phones.
- **Rooms live in memory**, the database keeps what has to last: packs, companies, statistics.
- **The statistics are plain SQL.** Every query is explained step by step in
  [`docs/STATS-SQL.md`](docs/STATS-SQL.md) (in Russian).
- **Security:** a strict Content-Security-Policy, limits per address against guessing codes and
  flooding, no player's words in the logs. See [SECURITY.md](SECURITY.md).

## Infrastructure

```mermaid
flowchart LR
  phones(["Friends' phones"]) -->|"HTTPS +<br/>WebSocket"| edge["Cloudflare"]
  edge -->|tunnel| cloudflared

  push(["merge<br/>to main"]) --> ci["GitHub Actions<br/>tests, E2E, Docker<br/>smoke test"]
  ci -->|image| ghcr[("GHCR")]
  ghcr -->|pull| timer

  subgraph home ["Home server · Docker"]
    cloudflared["cloudflared"] --> party["party<br/>Node.js + Socket.IO"]
    party --- db[("SQLite<br/>volume")]
    timer["systemd timer<br/>deploy.sh, every 5 min"] -->|"restart when<br/>no rooms are open"| party
    prometheus["Prometheus<br/>+ Grafana"] -->|"/metrics"| party
    timer -->|heartbeat| kuma["Uptime Kuma"]
  end

  kuma -->|alerts| telegram(["Telegram"])
```

- **No open ports.** `cloudflared` keeps an outgoing tunnel to Cloudflare and reaches the app over an
  internal Docker network.
- **CI** checks every pull request: vulnerable dependencies, types, tests, the build, whole rounds in
  real browsers, and the Docker image. On `main`, the exact image that passed is published.
- **Deploys pull, nobody pushes.** Every 5 minutes [`scripts/deploy.sh`](scripts/deploy.sh) looks for a
  new image. It waits while rooms are open (3 hours at most), and if the new version doesn't come up
  healthy, it puts the last good one back.
- **One command** rolls back to an earlier version ([`scripts/rollback.sh`](scripts/rollback.sh)) or
  restores a daily backup of the database ([`scripts/restore.sh`](scripts/restore.sh)).

## Run it locally

You need Node.js 26 (see [`.nvmrc`](.nvmrc)).

```bash
npm install
npm run dev          # server on :3000 + Vite on :5173
```

Open <http://localhost:5173/spy>. To play alone, use several browsers or profiles: each one is a
separate player.

```bash
npm test                          # Vitest
npm run typecheck
npm run build && npm run e2e      # Playwright, with the installed Google Chrome
```

A second copy of the repository can run at the same time on ports of its own:

```bash
PORT=3010 INTERNAL_PORT=9310 WEB_PORT=5183 npm run dev
E2E_PORT=3300 npm run e2e         # also takes the next port, and the two from +10
```

Or run it in Docker:

```bash
docker build -t party-games .
docker run --rm -p 3000:3000 --read-only -v party-data:/app/data party-games
```

Then open <http://localhost:3000/spy>.

## Project layout

```
shared/src/            events, types and the pack schema, used by the server and the site
server/src/core/       rooms, connections and what a game is, the same for every game
server/src/games/spy/  the rules of the game (pure functions)
server/src/games/who/  the next game, in the making
server/src/            packs, companies, statistics, database, limits, metrics
web/src/room/          coming in, the lobby, the connection: the same for every game
web/src/games/         the screens of each game, a file of their own in the build
web/src/               pack editor, statistics, settings, translations
content/packs/         built-in packs (JSON), checked when the server starts
content/who/           questions of the next game (in Russian), checked the same way
e2e/                   Playwright: several phones play whole rounds
scripts/, deploy/      deploy, rollback, backup, restore; systemd timers
docs/                  reference, spec and SQL notes (in Russian)
```

## License

Copyright 2026 Mykhailo Peresypkin. The source is available under the
[PolyForm Noncommercial License 1.0.0](LICENSE): use it, change it and share it for any noncommercial
purpose, and keep the license and the `Required Notice` line with every copy. Selling it or using it
in a commercial product is not allowed.

The fonts in `web/src/settings/fonts` have a license of their own, the SIL Open Font License. Names of
games, films and brands in the word packs belong to their owners.
