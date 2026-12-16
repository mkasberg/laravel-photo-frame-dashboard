# Laravel for Rust Application

This is a full-stack Laravel for Rust application with an Inertia + React + TypeScript + Tailwind frontend.

## This App: Home HQ

A family dashboard for a 1280×800 Android photo frame, ported from Wes Bos's photo-frame-dashboard. No sign-in; one household.

- **Data** lives in `src/dashboard/`, one module per domain. Mutable domains are `#[singleton]` services holding sample data in memory (it resets on restart); read-only ones are plain async functions. Keep their async, `Result`-returning signatures when swapping in an API client or a model, so handlers and tests don't change.
- **The page** is a single Inertia page, `resources/js/pages/Dashboard.tsx`, whose props are one lazy prop per domain (`src/http/handlers/dashboard.rs`). Views live in `resources/js/views/`, switch client-side, and receive their domain's props. The page polls every 90 seconds.
- **Changes** go through `save()` in `resources/js/lib/visit.ts`: an Inertia visit that reloads only the touched prop, with an optimistic update. Endpoints redirect back. Keep `resources/js/types/dashboard.ts` in step with the Rust serde output.
- **Time zone** comes from the browser's `tz` cookie (set in `resources/views/app.html`), falling back to `APP_TIMEZONE`. Use `Today::for_request` for day-relative data.

### The frame's browser (hard limits)

Android System WebView 106 on a slow CPU with ~1 GB RAM, served over plain HTTP by IP.

- No JavaScript newer than Chrome 106 and no CSS it lacks: no nesting, `:has()`, `oklch()`, `color-mix()`, `dvh`, or 4/8-digit hex colours. Plain CSS only (no Tailwind) in `resources/css/`.
- No third-party CDNs or fonts, no `alert()`/`confirm()`, no infinite animations.
- Re-render as little as possible: hidden views must not tick (`ViewActive`, `useMinute`/`useHour` in small components) or force layout.
- After frontend changes, run `npm run build` and grep `public/build/assets` for features newer than Chrome 106.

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

## Commands

- Run tests: `cargo test` (filter by name, e.g. `cargo test posts`)
- Run app commands: `laravel <command>` (e.g. `laravel route:list`, `laravel list`, `laravel migrate`), or `cargo run -- <command>` if the `laravel` CLI is not installed
- Lint Rust: `cargo clippy --all-targets`
- Format Rust: `cargo fmt`
- Typecheck frontend: `npm run types:check`
- Lint/format frontend: `npm run check` / `npm run check:fix`
- Build frontend assets: `npm run build` (or `npm run build:ssr` for SSR)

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
