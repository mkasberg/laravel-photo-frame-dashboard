# Home HQ for Laravel Rust

A family dashboard for a wall-mounted Android photo frame: today's schedule, chores, the shared
grocery list, home controls, photos and more, built for a 1280×800 touch screen.

This is a port of **[Wes Bos's photo-frame-dashboard](https://github.com/wesbos/photo-frame-dashboard)**,
which shows how to unlock cheap Android photo frames and run your own dashboard on them. The design,
the sample household and the frame research are his work, used under the MIT license. Go read his
project first: everything about getting a frame ready (ADB, root, the kiosk app) lives there.

![Home HQ's Today screen](docs/screenshot.png)

## What's different here

The original demo is a static page with its data baked into the browser. This port moves the data
behind a real server, built with [Laravel for Rust](https://laravel.com/rust):

- **A functional server for the data.** Every list, event, chore and device lives on the server and
  every tap is a real request. Swap the sample data for an API (fetched and translated server-side,
  so keys never reach the frame) or a database model without touching the page.
- **Works great with agents.** The server is small, typed and conventional: one Rust module per
  domain in `src/dashboard/`, thin handlers, validated input, and feature tests for every endpoint.
  Point a coding agent at it and ask for "my real calendar" or "chores from our database"; the
  structure tells it where things go, and `cargo test` tells it when it's done.
- **The page stays current.** It refreshes its data every 90 seconds, shows changes instantly, and
  rolls them back if the server says no.
- **Ships as one Docker image.** Build from source and run it on Dockge, a NAS or any Docker host.

The frontend is React + TypeScript with [Inertia](https://inertiajs.com), keeping the original's look
and plain CSS. It still targets the frames' old WebView (Chrome 106): no newer JavaScript or CSS
features, no third-party CDNs, and it runs over plain HTTP by IP.

## Run it

With Docker (or Dockge, pointing a stack at this repo's `compose.yaml`):

```sh
docker compose up -d --build
```

Then open `http://<host>:8000/`. Data lives in the `storage` volume; the sample data resets when the
container restarts. To show it on a frame, save that URL in the kiosk app (see the original
project's `dashboard/kiosk/README.md`).

## Develop

You need Rust 1.99+ and Node 24.

```sh
cp .env.example .env
cargo run -- key:generate
npm ci
cargo run -- migrate
npm run dev           # Vite, in one terminal
cargo run -- serve    # the server, in another: http://127.0.0.1:8000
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
| `src/dashboard/` | The data, one module per domain (calendar, chores, groceries, home, photos, weather, agents, people). Start here to plug in real data. |
| `src/http/handlers/`, `src/routes/web.rs` | The endpoints the page calls to change things. |
| `tests/` | Feature tests for every endpoint and the dashboard props. |
| `e2e/` | Playwright tests of every screen, with approved screenshots. |
| `resources/js/pages/Dashboard.tsx` | The single page: the sidebar, the views, idle, ambient and night modes. |
| `resources/js/views/` | One component per screen. |
| `resources/css/` | The original's plain CSS. |

Hold the clock in the sidebar (or press **D**) for demo controls: time of day, ambient and night
modes, a busy calendar, and doorbell and leak alerts.

## License

MIT. The original design and sample data are © Wes Bos; see [LICENSE](LICENSE).
