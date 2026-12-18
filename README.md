# Home HQ for Laravel Rust

A family dashboard for a wall-mounted Android photo frame: today's schedule, the shared
grocery list, home controls, photos and more, built for a 1280×800 touch screen.

**It's a starting point, not a product.** Fork it, point your coding agent at it to make it yours
(your calendar, your smart home), and run it on your own homelab.

This is a port of **[Wes Bos's photo-frame-dashboard](https://github.com/wesbos/photo-frame-dashboard)**,
which shows how to unlock cheap Android photo frames and run your own dashboard on them. The design,
the sample household and the frame research are his work, used under the MIT license. Go read his
project first: everything about getting a frame ready (ADB, root, the kiosk app) lives there.

![Home HQ's Today screen](docs/screenshot.png)

## What's different here

The original demo is a static page with its data baked into the browser. This port moves the data
behind a real server, built with [Laravel for Rust](https://laravel.com/rust):

- **A functional server for the data.** Every list, event and device lives on the server and
  every tap is a real request. Each area reads a real service (fetched and translated server-side,
  so keys never reach the frame), and one that isn't set up or can't be reached says so in its place
  on the screen rather than showing anything made up.
- **Works great with agents.** The server is small, typed and conventional: one Rust module per
  domain in `src/dashboard/`, thin handlers, validated input, and feature tests for every endpoint.
  Point a coding agent at it and ask for "my real calendar" or "groceries from our database"; the
  structure tells it where things go, and `cargo test` tells it when it's done.
- **The page stays current.** It refreshes its data every 90 seconds, shows changes instantly, and
  rolls them back if the server says no.
- **Ships as one Docker image.** Build from source and run it on Dockge, a NAS, Dokku or any Docker host.

The frontend is React + TypeScript with [Inertia](https://inertiajs.com), keeping the original's look
and plain CSS. It still targets the frames' old WebView (Chrome 106): no newer JavaScript or CSS
features, no third-party CDNs, and it runs over plain HTTP by IP.

## Fork it!

This repo is meant to be forked and changed, a lot. Start by telling it who lives with you: copy
`household.example.toml` to `household.toml` (git ignores it) and list your people, their colours and
their Google Calendars' secret iCal addresses. The calendar shows their events, fetched on the server.
The fun part is replacing the rest with your own life.

1. **Fork** this repo on GitHub and clone your fork.
2. **Hand it to your agent.** `AGENTS.md` tells coding agents how the app is laid out, the frame's
   browser limits, and how to check their work. Ask for things like:
   - "Keep a separate shopping list for the hardware store."
   - "Add our Home Assistant lights to the Home screen."
   - "Let us add events from the frame, through the Google Calendar API."
3. **Let the tests keep it honest.** `cargo test` and `npm run test:e2e` drive the real server and
   page the way the frame does; the agent runs them to know its change works.
4. **Deploy your fork** to your homelab (below) and point your frame at it.

Each area's data lives in one module in `src/dashboard/`. Point it at another API (called on the
server, so keys never reach the frame) or a database model; the screens don't change.

**People and calendars** come from `household.toml` (or the file `HOUSEHOLD_FILE` names). With Docker,
mount it at `/app/household.toml` (see `compose.yaml`).

**Weather** is already real: set `WEATHER_LATITUDE` and `WEATHER_LONGITUDE` (in `.env`, or in
`compose.yaml`'s `environment`) and the server fetches the forecast from [Open-Meteo](https://open-meteo.com)
(free, no key) at most every 15 minutes, in °F and mph. Without them the weather says it isn't set up.

**Photos** are your favourites in [Immich](https://immich.app). Set `IMMICH_URL` and `IMMICH_API_KEY`
(see `.env.example`); the server keeps each image, so the frame never talks to Immich. Without them, the
photo spots say photos aren't connected.

**The Home screen** shows a thermostat and a few sensors from [Home Assistant](https://www.home-assistant.io).
Set `HOME_ASSISTANT_URL`, `HOME_ASSISTANT_TOKEN` (a long-lived access token from your Home Assistant
profile), `HOME_ASSISTANT_THERMOSTAT` (a `climate` entity) and `HOME_ASSISTANT_SENSORS` (entities to show
the state of, comma-separated, each optionally `entity_id=Name`); see `.env.example`. The server talks to
Home Assistant, so the token never reaches the frame. Without it, the screen says it isn't connected.

A door, garage door (`binary_sensor` with that device class) or `lock` among the sensors that is open or
unlocked turns Today's Home tile red and shows on the photo frame. After dark, by Home Assistant's
`sun.sun`, it takes over Next Up and runs along the bottom of the photo frame and the night clock.
While every garage door is closed, the night clock says so.

**The shopping list** lives in Home Assistant's to-do lists too, so it's the same list as in its app.
`HOME_ASSISTANT_SHOPPING_LISTS` names the `todo` entities, one per store (comma-separated, each
optionally `entity_id=Name`); it defaults to the built-in Shopping List, `todo.shopping_list`. Aisles are
worked out from each item's name, and a quantity is written into it, like `Eggs ×2` (`Eggs x2` typed in
the app counts too). Items added in the app show up within the page's 90-second refresh.

## Run it on your homelab

It's one Docker image, built from source, that listens on port 8000. Its only state is the `/app/storage`
volume (an SQLite database and the app key, generated on first start). Anything that runs a
`Dockerfile` or a `compose.yaml` works. Set `APP_URL` in `compose.yaml` to the address you'll open it
at (e.g. `http://192.168.0.50:8000`): it answers only requests for that host.

**Docker Compose** (on any machine with Docker):

```sh
git clone https://github.com/<you>/<your-fork>.git && cd <your-fork>
docker compose up -d --build
```

**Dockge, Portainer, or a NAS** (Synology Container Manager, Unraid, TrueNAS): create a stack from
`compose.yaml`. To build straight from your fork without a checkout, change `build: .` to your repo
URL, e.g. `build: https://github.com/<you>/<your-fork>.git#main`.

**`npm run deploy`** pushes your committed code to a Docker host over SSH (yours must be in its
`docker` group), builds the image there, and runs it as a Dockge stack (`/opt/stacks/home-hq`). Put
`DEPLOY_HOST=user@<host>` (and optionally `DEPLOY_PORT`, default 8000) in your `.env`, which git ignores.
It passes your `WEATHER_*`, `IMMICH_*`, `HOME_ASSISTANT_*` settings on to the stack, and copies your `household.toml`.

**Dokku** builds the `Dockerfile` on `git push`:

```sh
dokku apps:create home-hq
dokku storage:ensure-directory home-hq
sudo chown 10001:10001 /var/lib/dokku/data/storage/home-hq   # the image runs as uid 10001
dokku storage:mount home-hq /var/lib/dokku/data/storage/home-hq:/app/storage
dokku ports:set home-hq http:80:8000
git remote add dokku dokku@<host>:home-hq && git push dokku main
```

**Without Docker:** build with `cargo build --release` and `npm ci && npm run build`, then run
`target/release/home-hq migrate --force` and `target/release/home-hq serve` from the repo folder,
with `APP_KEY` set (`home-hq key:generate --show`) and `SERVER_HOST=0.0.0.0`. Keep it running with
systemd or similar.

Then open `http://<host>:8000/`. To show it on a frame, save that URL in the kiosk app (see the original project's
`dashboard/kiosk/README.md`). Frames on old Android can't verify modern HTTPS certificates, so plain
HTTP on your home network is the dependable choice.

## Develop

You need Rust 1.99+ and Node 24.

```sh
cp .env.example .env
cargo run -- key:generate
npm ci
cargo run -- migrate
npm run dev           # the server and Vite, reloading on changes: http://127.0.0.1:8000
```

## Test

```sh
cargo test             # the server: data, validation, endpoints
npx playwright install chromium   # once
npm run test:e2e       # the whole app, end to end
npm run check:frame    # nothing the frame's old browser lacks (after npm run build)
```

The end-to-end tests run the real server and page in Chromium set up like a frame: 1280×800, touch,
New York time, with both clocks pinned to the same Wednesday afternoon. Each test gets its own fresh
server, so they run in parallel; the whole suite takes seconds. They also compare every screen with
approved screenshots and check that the page stays fast on a slow CPU. It's the loop a coding agent
uses to check its own work.

## Where things live

| Path | What |
| --- | --- |
| `src/dashboard/` | The data, one module per domain (calendar, groceries, home, photos, weather, people). Start here to plug in real data. |
| `src/http/handlers/`, `src/routes/web.rs` | The endpoints the page calls to change things. |
| `tests/` | Feature tests for every endpoint and the dashboard props. |
| `e2e/` | Playwright tests of every screen, with approved screenshots. |
| `resources/js/pages/Dashboard.tsx` | The single page: the sidebar, the views, idle, ambient and night modes. |
| `resources/js/views/` | One component per screen. |
| `resources/css/` | The original's plain CSS. |

With a keyboard, **A** shows the photo frame, **N** the night clock, and **1–5** switch screens.

## License

MIT. The original design and sample data are © Wes Bos; see [LICENSE](LICENSE).
