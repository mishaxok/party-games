# Party Games

Party games for a group of friends in the same room. Everyone plays from their own phone: no app,
no sign-up. Open a link or scan a QR code, type your name, and you're in.

The first game is **Spy**, a social deduction game. Everyone gets the same secret location except one
player, the spy. Players take turns asking each other questions. The others try to find the spy, and
the spy tries to work out the location without giving themselves away.

**Live:** [play.peresypkin.dev](https://play.peresypkin.dev) (the game's interface is in Russian)

![Three phones playing one round of Spy: create a room, join by link, peek at the card, vote, results](docs/demo.gif)

## Features

- **Rooms with a 4-letter code.** Friends join by code, by invite link or by QR code.
- **Host settings:** round length (6, 8 or 10 minutes) and which location sets to play.
- **Hold-to-reveal card.** Your role is visible only while your finger is on the screen, so the
  person next to you can't peek.
- **Server-side timer.** Every phone counts down to the same moment, even if its clock is off.
- **Voting and guessing.** Players can vote against a suspect at any time, and a majority ends the
  round. The spy can try to guess the location, once.
- **Results screen** showing who the spy was, the location and who voted for whom. One tap starts
  another round.
- **Reconnects.** If a player's phone loses connection or reloads the page, they keep their place for
  5 minutes.
- **Made for phones.** The screen stays on during the game, the site can be added to the home screen,
  and it works one-handed.
- **40 original locations** in 4 sets, each with 7 roles.

**No cheating from the browser.** The server sends each phone its own copy of the room state. Other
players' cards, and who the spy is, never reach your browser.

## Stack

| Part | What |
|---|---|
| Language | TypeScript (strict) everywhere, npm workspaces monorepo |
| Server | Node.js 26, Socket.IO (one namespace per game); also serves the built frontend |
| Frontend | React 19 + Vite, mobile-first, no UI framework |
| Shared | `shared/`: event and type definitions used by both server and client |
| Tests | Vitest: game rules as pure functions `(state, action) → state`, plus socket-level tests |
| Packaging | Multi-stage Docker image, non-root, read-only filesystem |
| CI/CD | GitHub Actions → GitHub Container Registry → pull-based deploy by a systemd timer |
| Hosting | Home server, Docker, Cloudflare Tunnel (no open ports) |
| Monitoring | Uptime Kuma + Telegram alerts |

## Infrastructure

```mermaid
flowchart LR
  phones(["Friends' phones"]) -->|"HTTPS +<br/>WebSocket"| edge["Cloudflare"]
  edge -->|tunnel| cloudflared

  push(["git push<br/>to main"]) --> ci["GitHub Actions<br/>tests + Docker<br/>smoke test"]
  ci -->|image| ghcr[("GHCR")]
  ghcr -->|pull| timer

  subgraph home ["Home server · Docker"]
    cloudflared["cloudflared"] --> party["party<br/>Node.js + Socket.IO"]
    timer["systemd timer<br/>deploy.sh, every 5 min"] -->|"restart when<br/>no rooms are open"| party
    timer -->|heartbeat| kuma["Uptime Kuma"]
  end

  kuma -->|alerts| telegram(["Telegram"])
```

- **No open ports.** `cloudflared` keeps an outgoing tunnel to Cloudflare and reaches the app over an
  internal Docker network.
- **CI** runs on every pull request: typecheck, tests and build, then it builds the Docker image and
  starts it read-only to smoke-test it. On `main`, the exact image that passed is pushed to GHCR.
- **Pull-based deploy.** Every 5 minutes, [`scripts/deploy.sh`](scripts/deploy.sh) pulls the image
  and, if it's new, restarts the container and waits for `/health`. Two safety rules:
  - Rooms live in memory, so the script waits while anyone is playing (`/health` reports the number
    of open rooms).
  - If the new image doesn't come up, the script rolls back to the last good one.
- **Monitoring** has two checks:
  - Uptime Kuma checks the public `/health` endpoint through the whole chain (Cloudflare → tunnel →
    app).
  - The deploy script reports every run to a push monitor. A failed pull, a rollback or a stopped
    timer sends an alert to Telegram.

## Run it locally

You need Node.js 26 (see [`.nvmrc`](.nvmrc)).

```bash
npm install
npm run dev          # server on :3000 + Vite on :5173
```

Open <http://localhost:5173/spy>. To play alone, open a few tabs in different browsers or profiles:
each one is a separate player.

```bash
npm test             # Vitest
npm run typecheck
npm run build        # shared + server + web → server/dist, web/dist
```

Or run it in Docker, the same way the server does:

```bash
docker build -t party-games .
docker run --rm -p 3000:3000 --read-only party-games
```

## Project layout

```
shared/src/spy.ts          events, types and constants shared by server and client
shared/src/packs.ts        pack schema and limits (zod), used by server and client
server/src/spy/            game rules (pure functions) + socket.ts (rooms in memory)
server/src/packs/          built-in packs and players' packs (SQLite) behind one interface
server/src/db/             SQLite database and its migrations
web/src/spy/               screens: home, lobby, game, results
content/packs/             built-in packs (JSON), checked when the server starts
scripts/                   deploy script and Docker smoke test
deploy/systemd/            the deploy timer
```

## License

[PolyForm Noncommercial 1.0.0](LICENSE)
