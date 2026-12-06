# Orbitfall

An online strategy war for family play, fought across Earth, its oceans and the Moon. Bid energy for the turn order,
deploy MODs, hire five kinds of Commanders, build Space Stations, play Command cards and invade. After five years the
commander with the most points wins. Two ranked ladders (Duel and Free-for-all) and bots at four levels, so there is
always a war to join.

Everything here is original: the name, the logo, the map art, the territory, Commander and card names, and the rules
text. The rules follow the classic future-war board game exactly (map of 42 land, 13 water and 14 lunar territories,
yearly bidding, the six turn phases, all 100 Command cards and the Army Status Report), so families who know it can
play straight away.

## Ways to play

| Mode | What's different |
| --- | --- |
| **The Five Year War** | The official game: five years, then the most points wins. The only ranked mode. |
| **Quick War** | Three years. Same rules, a shorter evening. Casual. |
| **Endless War** | Fight until one commander is left (stops after 12 years). Casual. |

Every war starts the way the rulebook does: four land territories are devastated, everyone rolls a d6 and the high
roller goes first, then players take turns claiming one empty land territory at a time until Earth is full, place the
rest of their starting armies 3 MODs at a time (35, 30 or 25 each for 3, 4 or 5 players), and finally set down a Land
Commander, a Diplomat and a Space Station. Casual tables can pick **Quick deal** instead, which deals all of that out at
random; quick-deal wars are never ranked.

Two players use the official two-player rules (neutral armies hold part of the board and only defend) and play on the
**Duel** ladder. Three to five players play on the **Free-for-all** ladder. There is no turn timer, and every battle
plays out in full with dice and units fighting by role (ground charge, naval torpedoes, orbital beams, nuclear
missiles, station and Commander shields). Tables have no spectators: only seated commanders see the war, with voice
and cameras.

## What's in here

| Folder | What it is |
| --- | --- |
| `packages/rules` | The whole game as one pure TypeScript module: the map and adjacency, bidding, the six turn phases, all 100 Command cards and reactions, combat with d6 and d8, scoring, what each player may see (hands, bids and secret card targets stay hidden), and the four bot levels. |
| `packages/server` | The game server (Node.js + [Colyseus](https://colyseus.io) 0.16): lobby with live table list and chat, tables of two to five with bots, reconnects, autopilot for dropped players, host kick, reports. Holds the next bot move until each battle or card animation has played. Sends signed match results to the launcher and hands out LiveKit voice tokens. |
| `packages/client` | The web client (Vite + plain TypeScript, CSS 3D boards): lobby with quick match per ladder, create-table screen, the tilted 3D war table (Earth with the Moon board in front, pan and zoom, territory names), 3D Command cards with cast effects, the battle field, Army Status Report, webcams on each commander tile, results, rankings and profile. Landscape on phones. Installs as a web app. |
| `packages/launcher-mock` | A small stand-in for the Game Launcher for local play: sign-in, settings, stats, ladders. |
| `deploy/` | Dockerfile (one image: game server + built client) and an optional LiveKit compose file. |

## Run it locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

This starts the dev launcher on :4000, the game server on :2567 and the client on http://localhost:5173. Type a name
to sign in through the dev launcher, then pick Duel or Free-for-all under Quick match. Open a private window with another
name to play against yourself, or press Start to fill the seats with bots.

The game server reads its dev defaults from `packages/server/dev.env` (they match the dev launcher). Copy
`packages/server/.env.example` to `packages/server/.env` to change them. Voice needs a LiveKit server; without one the
game runs fine and the mic button stays hidden.

## Test

```bash
npm run build
npm test
```

The rules tests check the map (42 land, 13 water, 14 lunar territories), setup, bidding, illegal moves, that hands and
bids never leak, full bot games for two to five players and every mode, seeded replays, and that a Warlord bot beats a
Recruit. The server test plays a ranked Duel between two people (hidden hands, spectators and late joins refused,
signed result reaches the launcher) and a Quick War against three bots of mixed levels.

## Deploy behind the Game Launcher

Orbitfall runs as its own container behind the launcher's proxy at `/play/orbitfall/`, the same way as Skyline
Syndicate.

```bash
docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/orbitfall/ -t orbitfall .
```

The container serves the client and the WebSocket on port 2567 and keeps undelivered results in `/data`. Set
`LAUNCHER_JWKS_URL` (or `LAUNCHER_JWT_SECRET`), `LAUNCHER_API_URL`, `LAUNCHER_RESULT_SECRET` and, for voice,
`LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`. See `docs/launcher-sync.md` for the full list.

## Bots

| Level | How it plays |
| --- | --- |
| Recruit | Learning the ropes: deploys anywhere, attacks on a whim. Good for young players. |
| Soldier | Steady: hires a Tidecaller, pushes its borders and finishes off weak neighbours. |
| Commander | Goes for continents, builds Space Stations, reaches the Moon and plays cards with a plan. |
| Warlord | Plays the bidding, saves reactions for big invasions and nukes your biggest stacks. |

Bots only know what a player at the table would know: never your hand, your bid or a secret card target.
