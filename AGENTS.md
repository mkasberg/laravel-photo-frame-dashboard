# Laravel for Rust Application

This is a full-stack Laravel for Rust application with an Inertia + React + TypeScript + Tailwind frontend.

## This App: Home HQ

A family dashboard for a 1280×800 Android photo frame, ported from Wes Bos's photo-frame-dashboard. No sign-in; one household.

- **Branches**: work on `main`. The public demo lives on the `demo` branch.
- **This is a public repository.** Never commit private or secure information (API keys, tokens, passwords, personal details, home network addresses). Keep it in an ignored file such as `.env`, or in a secret, and read it from config.

- **Data** lives in `src/dashboard/`, one module per domain, as plain async, `Result`-returning functions. It is always real: `main` has no sample or demo data and no demo controls. Home and Shopping read and change Home Assistant (`home_assistant.rs`; the shopping list is its `todo` lists), weather comes from Open-Meteo and photos from Immich; a service that isn't set up or can't be reached reports `unconfigured`/`unreachable`, and the page shows that in its place. Test data lives in `tests/fixtures/`, and the e2e tests give each test its own fake Home Assistant, Open-Meteo and Immich (`e2e/home-assistant.ts`, `e2e/fake-services.ts`).
- **The page** is a single Inertia page, `resources/js/pages/Dashboard.tsx`, whose props are one lazy prop per domain (`src/http/handlers/dashboard.rs`). Views live in `resources/js/views/`, switch client-side, and receive their domain's props. The page polls every 90 seconds.
- **Changes** go through `save()` in `resources/js/lib/visit.ts`: an Inertia visit that reloads only the touched prop, with an optimistic update. Endpoints redirect back. Keep `resources/js/types/dashboard.ts` in step with the Rust serde output.
- **People and calendars** come from the git-ignored `household.toml` (`HOUSEHOLD_FILE`; see `household.example.toml`): each person's secret Google Calendar iCal address, fetched and expanded on the server and never sent to the page. Tests use `tests/fixtures/household.toml` (no calendars) and `tests/fixtures/calendars/` (the demo family's week as iCal feeds, which the e2e tests serve themselves).
- **Time zone** comes from the browser's `tz` cookie (set in `resources/views/app.html`), falling back to `APP_TIMEZONE`. Use `Today::for_request` for day-relative data.

### The frame's browser (hard limits)

Android System WebView 106 on a slow CPU with ~1 GB RAM, served over plain HTTP by IP.

- No JavaScript newer than Chrome 106 and no CSS it lacks: no nesting, `:has()`, `oklch()`, `color-mix()`, `dvh`, or 4/8-digit hex colours. Plain CSS only (no Tailwind) in `resources/css/`.
- No third-party CDNs or fonts, no `alert()`/`confirm()`, no infinite animations.
- Re-render as little as possible: hidden views must not tick (`ViewActive`, `useMinute`/`useHour` in small components) or force layout.
- `npm run types:check` type-checks against ES2022 APIs only, and `npm run check:frame` (stylelint, then a scan of the built assets) catches CSS and output the frame lacks. Run it after `npm run build`.

### Verify your work

Lean on the end-to-end tests: they are the closest thing to the frame, and the fastest way to know a change works.

- `cargo test` covers the server: data, validation, endpoints and props.
- `npm run test:e2e` builds everything, then drives the real server and page in Chromium set up like the frame (1280×800 touch, New York time). Each test gets a fresh server, pinned to Wednesday June 10, 2026 at 3:18 PM (`DASHBOARD_NOW`), with the page's clock pinned to match and controlled by the test (`dashboard.advance(ms)`), so timers, idle and polling run instantly.
- Add or update a spec in `e2e/` for every behaviour you change, using the helpers in `e2e/fixtures.ts`. Prove server changes with `dashboard.reload()`.
- `e2e/screenshots.spec.ts` compares every screen with the approved pictures in `e2e/__screenshots__/`. After an intended visual change, look at the diff in `test-results/`, then approve it with `npm run test:e2e -- --update-snapshots`.
- `e2e/performance.spec.ts` checks that hidden screens stay still and screen switches stay fast at 6× CPU throttling.
- Before calling work done: `cargo test`, `cargo clippy --all-targets`, `npm run types:check`, `npm run check`, `npm run test:e2e`, `npm run check:frame`.

## Project Layout

- `src/app.rs` — Application configuration (`Application::configure()`), migrations, auth, routing, and middleware.
- `src/routes/` — Route definitions (`web.rs`).
- `src/dashboard/` — The dashboard's data, one module per domain.
- `src/http/handlers/` — Request handlers organized by resource.
- `src/http/middleware/` — Application middleware (including `HandleInertiaRequests`).
- `src/config/` — Application configuration structs.
- `database/migrations/` — Database migrations.
- `resources/js/pages/` — Inertia React page components.
- `resources/js/views/`, `components/`, `lib/` — The dashboard's screens, shared components and client logic.
- `Dockerfile`, `compose.yaml` — The production image, built from source.
- `tests/` — Feature and direct component tests (`#[laravel::test]`).
- `e2e/` — Playwright end-to-end tests against the real server and built page.

## Commands

- Run tests: `cargo test` (filter by name, e.g. `cargo test posts`)
- Run app commands: `laravel <command>` (e.g. `laravel route:list`, `laravel list`, `laravel migrate`), or `cargo run -- <command>` if the `laravel` CLI is not installed
- Lint Rust: `cargo clippy --all-targets`
- Format Rust: `cargo fmt`
- Typecheck frontend: `npm run types:check`
- End-to-end tests: `npm run test:e2e` (one file: `npm run test:e2e -- e2e/shopping.spec.ts`; skip the build when nothing changed: `E2E_SKIP_BUILD=1`)
- Frame compatibility: `npm run check:frame` (after `npm run build`)
- Lint/format frontend: `npm run check` / `npm run check:fix`
- Build frontend assets: `npm run build` (or `npm run build:ssr` for SSR)
- Deploy the committed HEAD to the homelab's Dockge: `npm run deploy` (host and port come from `DEPLOY_*` in the ignored `.env`)

## Conventions

- Check the installed framework docs first. Never guess Laravel for Rust APIs from Laravel PHP or other Rust frameworks—use the `writing-laravel-rust-apps` skill to locate and read the exact Markdown docs for the installed `laravel-rust` version.
- Check sibling files before adding new code and match the application's existing patterns. Be disciplined about creating new folders—organize cleanly by domain, keep a model's factory and policy in the same file as the model, and group small sets of events or listeners together rather than splitting every type into its own file.
- Keep handlers lean and resource-oriented, using standard CRUD actions (`index`, `show`, `create`, `store`, `edit`, `update`, `destroy`). When an operation doesn't fit those verbs, create a focused sub-resource handler module rather than adding custom verb functions to an existing resource.
- Write expressive, direct, idiomatic Rust. Favor clear domain names, short cohesive functions, and shallow structure over layers of indirection (no speculative repositories or abstract wrappers). Use comments sparingly—only for a non-obvious *why*, never to narrate what the code does.
- Keep tests straightforward and focused on app behavior. Write HTTP feature tests (`app.get`, `app.post`, etc.) with subsystem fakes (`queue::fake`, `mail::fake`, etc.), and test jobs, listeners, and scheduled logic directly in their own test files. Verify changes with real tests rather than throwaway scripts, and do not test framework behavior itself.

## Skills

Load the relevant skill under `.agents/skills/` when working on these areas:

- `writing-laravel-rust-apps` — Locating version-matched framework docs, application structure, resource handlers, action functions, and Rust style.
- `database-and-models` — Models, typed queries, relationships, forward-only migrations, schema builder, and factories.
- `validation-and-input` — Typed request bodies (`Valid<T>`), query structs (`Query<T>`), authorization hooks, and custom rules.
- `auth-and-authorization` — Session/request authentication, auth pages, `#[policy]` structs, and permission checks.
- `queues-and-workflows` — Queued jobs, durable workflows, events, listeners, and scheduled tasks.
- `testing-laravel-rust-apps` — Writing feature tests, database/factory/seeder setup, faking subsystems, and testing jobs and scheduled code directly.
- `inertia-frontend` — Building Inertia v3 + React + TypeScript pages, forms, shared props, and Vite Plus assets.
- `upgrading-laravel-rust` — Upgrading `laravel-rust` to the latest release and applying applicable changes from the bundled `docs/upgrade.md`.
