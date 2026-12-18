//! Usage limits for the household's AI subscriptions: Claude, from the usage endpoint behind
//! claude.ai's Settings → Usage, and Meta's Muse, which shares none outside its own app.
//!
//! Claude's usage endpoint is undocumented and takes a claude.ai sign-in, not an API key. Its access
//! tokens last hours and each refresh replaces the refresh token, so the server keeps a sign-in of its
//! own (seeded by `CLAUDE_OAUTH_REFRESH_TOKEN`) in the cache, which is the database on the storage
//! volume in production. Without a refresh token (the demo and most tests), Claude shows sample usage.

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::config::services::{Claude, Muse};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub plan: String,
    pub color: String,
    pub rgb: String,
    pub meters: Vec<Meter>,
    /// Where this week's usage went (Claude Code, chats, ...), largest first.
    pub breakdown: Vec<Share>,
    /// When the usage was read from the provider.
    pub checked_at: Option<Timestamp>,
    /// Whether the usage is the last good reading because the latest check failed.
    pub stale: bool,
    /// Why the usage is stale or missing.
    pub problem: Option<String>,
    /// Where to look instead, for a provider that shares no usage.
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Meter {
    pub label: String,
    pub window_minutes: u32,
    pub used_percent: u8,
    /// `None` while the window hasn't started, such as no session in the last five hours.
    pub resets_at: Option<Timestamp>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Share {
    pub label: String,
    pub percent: u8,
}

pub async fn usage() -> laravel::Result<Vec<Agent>> {
    let config = laravel::config();
    let mut agents = vec![claude(config.section::<Claude>()).await?];
    if let Some(plan) = config
        .section::<Muse>()
        .plan
        .clone()
        .filter(|plan| !plan.trim().is_empty())
    {
        agents.push(muse(plan));
    }

    Ok(agents)
}

const CLAUDE_COLOR: (&str, &str) = ("#D97757", "217 119 87");
const SESSION: u32 = 300;
const WEEK: u32 = 10080;

/// The latest check, kept for five minutes whether it worked or not, so a broken sign-in is retried
/// at that pace rather than on every poll...
const CHECK: &str = "agents:claude:check";

/// Kept for a week, so an outage shows the last usage, marked stale, rather than nothing.
const LAST_GOOD: &str = "agents:claude:last-good";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Check {
    Read(Reading),
    Failed(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Reading {
    meters: Vec<Meter>,
    breakdown: Vec<Share>,
    checked_at: Timestamp,
}

async fn claude(config: &Claude) -> laravel::Result<Agent> {
    let with = |reading: Reading, stale: bool, problem: Option<String>| Agent {
        meters: reading.meters,
        breakdown: reading.breakdown,
        checked_at: Some(reading.checked_at),
        stale,
        problem,
        ..card("claude", "Claude", &config.plan, CLAUDE_COLOR)
    };
    let Some(seed) = config.refresh_token.clone().filter(|token| !token.trim().is_empty()) else {
        return Ok(with(sample(), false, None));
    };

    let fetching = config.clone();
    let check = cache::remember(CHECK, 5.minutes(), async move || {
        Ok(match read(&fetching, &seed).await {
            Ok(reading) => {
                cache::put(LAST_GOOD, &reading, 7.days()).await?;
                Check::Read(reading)
            }
            Err(error) => {
                tracing::warn!(%error, "couldn't read the Claude usage");
                Check::Failed(error.to_string())
            }
        })
    })
    .await?;

    Ok(match check {
        Check::Read(reading) => with(reading, false, None),
        Check::Failed(problem) => match cache::get::<Reading>(LAST_GOOD).await? {
            Some(reading) => with(reading, true, Some(problem)),
            None => Agent {
                problem: Some(problem),
                ..card("claude", "Claude", &config.plan, CLAUDE_COLOR)
            },
        },
    })
}

fn muse(plan: String) -> Agent {
    Agent {
        note: Some("Meta shows Muse usage only in the Muse app, under Settings → Usage.".to_owned()),
        ..card("muse", "Muse", &plan, ("#0866FF", "8 102 255"))
    }
}

fn card(id: &str, name: &str, plan: &str, (color, rgb): (&str, &str)) -> Agent {
    Agent {
        id: id.to_owned(),
        name: name.to_owned(),
        plan: plan.to_owned(),
        color: color.to_owned(),
        rgb: rgb.to_owned(),
        meters: Vec::new(),
        breakdown: Vec::new(),
        checked_at: None,
        stale: false,
        problem: None,
        note: None,
    }
}

/// Why a check failed, worded for the frame.
#[derive(Debug, thiserror::Error)]
enum Problem {
    #[error("Sign-in expired: set a new CLAUDE_OAUTH_REFRESH_TOKEN")]
    SignInExpired,
    #[error("Couldn't reach Claude")]
    Unreachable,
}

async fn read(config: &Claude, seed: &str) -> Result<Reading, Problem> {
    let token = access_token(config, seed, None).await?;
    let mut response = fetch_usage(config, &token).await?;
    if response.status() == 401 {
        let token = access_token(config, seed, Some(&token)).await?;
        response = fetch_usage(config, &token).await?;
    }

    let usage: UsageResponse = response
        .ensure_successful()
        .and_then(|response| response.json())
        .map_err(|error| {
            tracing::warn!(%error, "Claude's usage endpoint failed");
            Problem::Unreachable
        })?;

    Ok(usage.into_reading())
}

async fn fetch_usage(config: &Claude, token: &str) -> Result<client::Response, Problem> {
    client::get(format!("{}/api/oauth/usage", config.api_url.trim_end_matches('/')))
        .token(token)
        .header("anthropic-beta", "oauth-2025-04-20")
        .accept_json()
        .timeout(10.seconds())
        .await
        .map_err(|error| {
            tracing::warn!(%error, "couldn't reach Claude's usage endpoint");
            Problem::Unreachable
        })
}

#[derive(Debug, Deserialize)]
struct UsageResponse {
    five_hour: Option<Window>,
    seven_day: Option<Window>,
    seven_day_opus: Option<Window>,
    seven_day_sonnet: Option<Window>,
    seven_day_breakdown: Option<Breakdown>,
}

#[derive(Debug, Deserialize)]
struct Window {
    utilization: f64,
    resets_at: Option<Timestamp>,
}

#[derive(Debug, Deserialize)]
struct Breakdown {
    rows: Vec<BreakdownRow>,
}

#[derive(Debug, Deserialize)]
struct BreakdownRow {
    display_name: String,
    percent: f64,
}

impl UsageResponse {
    fn into_reading(self) -> Reading {
        let meters = [
            ("Session", SESSION, self.five_hour),
            ("Weekly · all models", WEEK, self.seven_day),
            ("Weekly · Opus", WEEK, self.seven_day_opus),
            ("Weekly · Sonnet", WEEK, self.seven_day_sonnet),
        ]
        .into_iter()
        .filter_map(|(label, window_minutes, window)| {
            let window = window?;
            Some(Meter {
                label: label.to_owned(),
                window_minutes,
                used_percent: percent(window.utilization),
                resets_at: window.resets_at,
            })
        })
        .collect();

        let mut breakdown: Vec<Share> = self
            .seven_day_breakdown
            .map(|breakdown| breakdown.rows)
            .unwrap_or_default()
            .into_iter()
            .map(|row| Share {
                label: row.display_name,
                percent: percent(row.percent),
            })
            .filter(|share| share.percent > 0)
            .collect();
        breakdown.sort_by_key(|share| std::cmp::Reverse(share.percent));

        Reading {
            meters,
            breakdown,
            checked_at: super::now(),
        }
    }
}

fn percent(value: f64) -> u8 {
    value.round().clamp(0.0, 100.0) as u8
}

/// Claude Code's public OAuth client, which claude.ai sign-ins for the CLI are issued to.
const CLIENT_ID: &str = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";

const TOKENS: &str = "agents:claude:tokens";

/// The server's own sign-in. `seed` remembers which `CLAUDE_OAUTH_REFRESH_TOKEN` it grew from, so
/// setting a new one starts over from it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Tokens {
    seed: String,
    refresh_token: String,
    access_token: String,
    expires_at: Timestamp,
}

/// A current access token, refreshing the sign-in when it has expired, or when `rejected` is the
/// token the usage endpoint just turned away.
async fn access_token(config: &Claude, seed: &str, rejected: Option<&str>) -> Result<String, Problem> {
    let usable = |tokens: Option<Tokens>| {
        tokens
            .filter(|tokens| tokens.seed == seed && tokens.expires_at > laravel::now().timestamp())
            .map(|tokens| tokens.access_token)
            .filter(|token| Some(token.as_str()) != rejected)
    };
    if let Some(token) = usable(stored_tokens().await) {
        return Ok(token);
    }

    // Two refreshes with one refresh token would leave the second holding a spent one, so they take
    // turns, and the second uses what the first got...
    let lock = cache::lock("agents:claude:refresh", 30.seconds()).map_err(|_| Problem::Unreachable)?;
    lock.block(20.seconds())
        .get(async || {
            let stored = stored_tokens().await;
            if let Some(token) = usable(stored.clone()) {
                return Ok(Ok(token));
            }
            let refresh_token = match stored {
                Some(tokens) if tokens.seed == seed => tokens.refresh_token,
                _ => seed.to_owned(),
            };

            Ok(refresh(config, seed, &refresh_token).await)
        })
        .await
        .unwrap_or_else(|error| {
            tracing::warn!(%error, "couldn't take the Claude refresh lock");
            Err(Problem::Unreachable)
        })
}

async fn stored_tokens() -> Option<Tokens> {
    cache::get(TOKENS).await.ok().flatten()
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: i64,
}

async fn refresh(config: &Claude, seed: &str, refresh_token: &str) -> Result<String, Problem> {
    let response = client::post(&config.token_url)
        .json(serde_json::json!({
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": CLIENT_ID,
        }))
        .accept_json()
        .timeout(15.seconds())
        .await
        .map_err(|error| {
            tracing::warn!(%error, "couldn't reach Claude's token endpoint");
            Problem::Unreachable
        })?;
    if response.status() == 400 || response.status() == 401 {
        tracing::warn!(status = %response.status(), "Claude refused to refresh the sign-in");
        return Err(Problem::SignInExpired);
    }
    let token: TokenResponse = response
        .ensure_successful()
        .and_then(|response| response.json())
        .map_err(|error| {
            tracing::warn!(%error, "Claude's token endpoint failed");
            Problem::Unreachable
        })?;

    // A minute's margin, so a token never expires between this check and the usage request...
    let expires_at = laravel::now()
        .timestamp()
        .checked_add((token.expires_in - 60).max(0).seconds())
        .map_err(|_| Problem::Unreachable)?;
    let tokens = Tokens {
        seed: seed.to_owned(),
        refresh_token: token.refresh_token.unwrap_or_else(|| refresh_token.to_owned()),
        access_token: token.access_token.clone(),
        expires_at,
    };
    if let Err(error) = cache::put(TOKENS, &tokens, 365.days()).await {
        tracing::error!(%error, "couldn't keep the refreshed Claude sign-in; the next refresh will fail");
    }

    Ok(token.access_token)
}

/// Sample usage for the demo, shaped like a real reading.
fn sample() -> Reading {
    let now = super::now();
    let meter = |label: &str, window_minutes: u32, used_percent: u8, minutes_left: i64| Meter {
        label: label.to_owned(),
        window_minutes,
        used_percent,
        resets_at: Some(
            now.checked_add(minutes_left.minutes())
                .expect("reset times stay within range"),
        ),
    };
    let share = |label: &str, percent: u8| Share {
        label: label.to_owned(),
        percent,
    };

    Reading {
        meters: vec![
            meter("Session", SESSION, 62, 134),
            meter("Weekly · all models", WEEK, 41, 4680),
        ],
        breakdown: vec![share("Claude Code", 88), share("Chats", 12)],
        checked_at: now,
    }
}
