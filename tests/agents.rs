use laravel::cache;
use laravel::http::Method;
use laravel::http::client::{self, Request};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

const USAGE: &str = "api.anthropic.com/api/oauth/usage";
const TOKEN: &str = "platform.claude.com/v1/oauth/token";

/// A real reply from Claude's usage endpoint, with its times moved to June 10, 2026.
fn usage() -> Value {
    serde_json::from_str(include_str!("fixtures/claude-usage.json")).unwrap()
}

fn signed_in(access_token: &str, refresh_token: &str) -> Value {
    json!({
        "token_type": "Bearer",
        "access_token": access_token,
        "refresh_token": refresh_token,
        "expires_in": 28800,
        "scope": "user:inference user:profile",
    })
}

fn with_claude() -> Application {
    let app = app::testing::configure()
        .with_env("CLAUDE_OAUTH_REFRESH_TOKEN", "seed-refresh")
        .create();
    app.travel_to("2026-06-10T19:18:00Z".parse::<Timestamp>().unwrap());
    app
}

fn sent_refresh_token(request: &Request) -> Option<String> {
    let data = request.data();
    (request.url().contains(TOKEN) && data["grant_type"] == "refresh_token")
        .then(|| data["refresh_token"].as_str().unwrap_or_default().to_owned())
}

#[laravel::test]
async fn without_a_sign_in_claude_shows_sample_usage(app: Application) {
    app.travel_to("2026-06-10T18:00:00Z".parse::<Timestamp>().unwrap());
    let http = client::fake().prevent_stray_requests();

    app.get("/")
        .await
        .assert_inertia()
        .has_count("agents", 1)
        .scope("agents.0", |claude| {
            claude
                .equals("id", "claude")
                .equals("plan", "Pro")
                .equals("stale", false)
                .equals("problem", json!(null))
                .equals(
                    "meters.0",
                    json!({
                        "label": "Session",
                        "windowMinutes": 300,
                        "usedPercent": 62,
                        "resetsAt": "2026-06-10T20:14:00Z",
                    }),
                )
                .has_count("breakdown", 2)
                .etc()
        });

    http.assert_nothing_sent();
}

#[laravel::test(app = with_claude)]
async fn claude_usage_comes_from_the_subscription_usage_endpoint(app: Application) {
    let http = client::fake()
        .with(TOKEN, signed_in("access-1", "refresh-2"))
        .with(USAGE, usage())
        .prevent_stray_requests();

    app.get("/")
        .await
        .assert_inertia()
        .has_count("agents", 1)
        .scope("agents.0", |claude| {
            claude
                .equals("name", "Claude")
                .equals("plan", "Pro")
                .equals("checkedAt", "2026-06-10T19:18:00Z")
                .equals("stale", false)
                .equals("problem", json!(null))
                .has_count("meters", 2)
                .equals(
                    "meters.0",
                    json!({
                        "label": "Session",
                        "windowMinutes": 300,
                        "usedPercent": 62,
                        "resetsAt": "2026-06-10T21:32:00Z",
                    }),
                )
                .equals("meters.1.label", "Weekly · all models")
                .equals("meters.1.windowMinutes", 10080)
                .equals("meters.1.usedPercent", 41)
                .equals("meters.1.resetsAt", "2026-06-14T01:18:00Z")
                .equals(
                    "breakdown",
                    json!([
                        { "label": "Claude Code", "percent": 91 },
                        { "label": "Chats", "percent": 9 },
                    ]),
                )
                .etc()
        });

    http.assert_sent(|request| {
        request.method() == Method::POST
            && sent_refresh_token(request).as_deref() == Some("seed-refresh")
            && request.data()["client_id"] == "9d1c250a-e61b-44d9-88ed-5944d1962f5e"
    });
    http.assert_sent(|request| {
        request.url().contains(USAGE)
            && request.has_header("authorization", "Bearer access-1")
            && request.has_header("anthropic-beta", "oauth-2025-04-20")
    });
}

#[laravel::test(app = with_claude)]
async fn usage_is_checked_at_most_every_five_minutes(app: Application) {
    let http = client::fake()
        .with(TOKEN, signed_in("access-1", "refresh-2"))
        .with(USAGE, usage());

    app.get("/").await.assert_ok();
    app.travel(4.minutes());
    app.get("/").await.assert_ok();
    http.assert_sent_count(2);

    app.travel(2.minutes());
    app.get("/").await.assert_ok();
    http.assert_sent_count(3);
}

#[laravel::test(app = with_claude)]
async fn the_access_token_is_reused_until_it_expires_then_refreshed_with_the_rotated_token(app: Application) {
    let http = client::fake()
        .with(
            TOKEN,
            client::sequence()
                .push(signed_in("access-1", "refresh-2"))
                .push(signed_in("access-2", "refresh-3")),
        )
        .with(USAGE, usage());

    app.get("/").await.assert_ok();
    app.travel(1.hour());
    app.get("/").await.assert_ok();
    app.travel(8.hours());
    app.get("/").await.assert_ok();

    let refreshes: Vec<String> = http.sent().iter().filter_map(sent_refresh_token).collect();
    assert_eq!(refreshes, ["seed-refresh", "refresh-2"]);
    http.assert_sent(|request| request.url().contains(USAGE) && request.has_header("authorization", "Bearer access-2"));
}

#[laravel::test(app = with_claude)]
async fn a_rejected_access_token_is_refreshed_and_the_usage_asked_again(app: Application) {
    let http = client::fake()
        .with(
            TOKEN,
            client::sequence()
                .push(signed_in("access-1", "refresh-2"))
                .push(signed_in("access-2", "refresh-3")),
        )
        .with(USAGE, |request: &Request| {
            if request.has_header("authorization", "Bearer access-2") {
                client::response().json(usage())
            } else {
                client::response().status(401)
            }
        });

    app.get("/")
        .await
        .assert_inertia()
        .equals("agents.0.meters.0.usedPercent", 62)
        .equals("agents.0.problem", json!(null));

    let refreshes: Vec<String> = http.sent().iter().filter_map(sent_refresh_token).collect();
    assert_eq!(refreshes, ["seed-refresh", "refresh-2"]);
}

#[laravel::test(app = with_claude)]
async fn a_refused_sign_in_says_to_set_a_new_refresh_token(app: Application) {
    let _http = client::fake()
        .with(
            TOKEN,
            client::response().status(400).json(json!({ "error": "invalid_grant" })),
        )
        .with(USAGE, usage());

    app.get("/").await.assert_inertia().scope("agents.0", |claude| {
        claude
            .equals("problem", "Sign-in expired: set a new CLAUDE_OAUTH_REFRESH_TOKEN")
            .equals("stale", false)
            .equals("checkedAt", json!(null))
            .has_count("meters", 0)
            .etc()
    });
}

#[laravel::test(app = with_claude)]
async fn an_outage_shows_the_last_usage_marked_stale(app: Application) {
    let http = client::fake()
        .with(TOKEN, signed_in("access-1", "refresh-2"))
        .with(USAGE, client::sequence().push(usage()).when_empty(503));

    app.get("/").await.assert_ok();
    app.travel(10.minutes());

    app.get("/").await.assert_inertia().scope("agents.0", |claude| {
        claude
            .equals("stale", true)
            .equals("problem", "Couldn't reach Claude")
            .equals("checkedAt", "2026-06-10T19:18:00Z")
            .equals("meters.0.usedPercent", 62)
            .etc()
    });

    // A failed check is kept as long as a good one, so it isn't retried on every poll...
    app.travel(1.minute());
    app.get("/").await.assert_ok();
    http.assert_sent_count(3);
}

#[laravel::test(app = with_claude)]
async fn a_new_refresh_token_starts_over_from_it(app: Application) {
    let http = client::fake()
        .with(TOKEN, signed_in("access-1", "refresh-2"))
        .with(USAGE, usage());
    cache::put(
        "agents:claude:tokens",
        json!({
            "seed": "old-seed",
            "refreshToken": "old-refresh",
            "accessToken": "old-access",
            "expiresAt": "2026-06-11T00:00:00Z",
        }),
        1.day(),
    )
    .await
    .unwrap();

    app.get("/")
        .await
        .assert_inertia()
        .equals("agents.0.problem", json!(null));

    let refreshes: Vec<String> = http.sent().iter().filter_map(sent_refresh_token).collect();
    assert_eq!(refreshes, ["seed-refresh"]);
    http.assert_sent(|request| request.url().contains(USAGE) && request.has_header("authorization", "Bearer access-1"));
}

fn with_muse() -> Application {
    app::testing::configure().with_env("MUSE_PLAN", "Power").create()
}

#[laravel::test(app = with_muse)]
async fn muse_gets_a_card_that_says_where_its_usage_is(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .has_count("agents", 2)
        .scope("agents.1", |muse| {
            muse.equals("id", "muse")
                .equals("name", "Muse")
                .equals("plan", "Power")
                .has_count("meters", 0)
                .equals("checkedAt", json!(null))
                .equals(
                    "note",
                    "Meta shows Muse usage only in the Muse app, under Settings → Usage.",
                )
                .etc()
        });
}
