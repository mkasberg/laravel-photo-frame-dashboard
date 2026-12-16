//! Usage meters for the household's AI coding assistants.
//!
//! Sample data only. To show real usage, query each provider's usage API (or your own billing tables)
//! in `usage` and map the result onto `Agent`.

use laravel::time::{Timestamp, ToSpan};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub plan: String,
    pub color: String,
    pub rgb: String,
    pub status: AgentStatus,
    pub incident: Option<String>,
    pub meters: Vec<Meter>,
    /// Millions of tokens used today.
    pub tokens_today: f64,
    pub cost_today: f64,
    /// Millions of tokens per day for the last seven days, today last.
    pub week: Vec<f64>,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentStatus {
    Ok,
    Degraded,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Meter {
    pub label: String,
    pub window_minutes: u32,
    pub used_percent: u8,
    pub resets_at: Timestamp,
    pub detail: Option<String>,
}

const SESSION: u32 = 300;
const DAY: u32 = 1440;
const WEEK: u32 = 10080;
const MONTH: u32 = 43200;

pub async fn usage() -> laravel::Result<Vec<Agent>> {
    let now = laravel::now().timestamp();
    let meter = |label: &str, window_minutes: u32, used_percent: u8, minutes_left: i64, detail: Option<&str>| Meter {
        label: label.to_owned(),
        window_minutes,
        used_percent,
        resets_at: now
            .checked_add(minutes_left.minutes())
            .expect("reset times stay within range"),
        detail: detail.map(str::to_owned),
    };

    Ok(vec![
        agent(
            ("claude", "Claude", "Max 20×", "#D97757", "217 119 87"),
            None,
            vec![
                meter("Session", SESSION, 62, 134, None),
                meter("Weekly · all models", WEEK, 41, 4680, None),
            ],
            (3.1, 21.4, [2.2, 3.8, 2.9, 4.4, 1.6, 0.8, 3.1]),
        ),
        agent(
            ("codex", "Codex", "ChatGPT Pro", "#10A37F", "16 163 127"),
            None,
            vec![
                meter("Session", SESSION, 88, 38, None),
                meter("Weekly", WEEK, 57, 7320, None),
            ],
            (4.6, 17.9, [3.1, 2.4, 5.2, 4.0, 2.2, 1.1, 4.6]),
        ),
        agent(
            ("cursor", "Cursor", "Pro+", "#111111", "17 17 17"),
            None,
            vec![
                meter("Included usage", MONTH, 76, 17280, Some("$45.60 of $60")),
                meter("On-demand", MONTH, 16, 17280, Some("$8.20 of $50 cap")),
            ],
            (1.8, 6.3, [1.2, 1.9, 0.7, 2.3, 1.5, 0.4, 1.8]),
        ),
        agent(
            ("gemini", "Gemini", "AI Ultra", "#3F6FE4", "63 111 228"),
            None,
            vec![
                meter("Requests · daily", DAY, 16, 522, Some("320 of 2,000")),
                meter("Pro model · daily", DAY, 52, 522, Some("104 of 200")),
            ],
            (0.9, 0.0, [0.4, 1.1, 0.6, 0.2, 0.9, 1.3, 0.9]),
        ),
        agent(
            ("copilot", "Copilot", "Pro+", "#8957E5", "137 87 229"),
            Some("Elevated errors on coding agent"),
            vec![
                meter("Premium requests", MONTH, 75, 17280, Some("1,124 of 1,500")),
                meter("Coding agent", MONTH, 38, 17280, Some("19 of 50 sessions")),
            ],
            (1.2, 0.0, [0.9, 1.4, 1.1, 0.8, 1.6, 0.3, 1.2]),
        ),
    ])
}

fn agent(
    (id, name, plan, color, rgb): (&str, &str, &str, &str, &str),
    incident: Option<&str>,
    meters: Vec<Meter>,
    (tokens_today, cost_today, week): (f64, f64, [f64; 7]),
) -> Agent {
    Agent {
        id: id.to_owned(),
        name: name.to_owned(),
        plan: plan.to_owned(),
        color: color.to_owned(),
        rgb: rgb.to_owned(),
        status: if incident.is_some() {
            AgentStatus::Degraded
        } else {
            AgentStatus::Ok
        },
        incident: incident.map(str::to_owned),
        meters,
        tokens_today,
        cost_today,
        week: week.to_vec(),
    }
}
