//! A small client for Home Assistant's REST API: read entities' states and call services.
//!
//! The frame never talks to Home Assistant, so the token stays on the server. The HTTP client keeps
//! the `Authorization` header out of its logs and error messages.

use laravel::http::client::{self, PendingRequest};
use laravel::prelude::*;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::config::services;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct State {
    pub entity_id: String,
    /// The state as text, like `heat`, `off` or `71.5`; `unavailable` or `unknown` when there is none.
    pub state: String,
    #[serde(default)]
    pub attributes: Map<String, Value>,
    /// When the state itself last changed (RFC 3339); attribute changes leave it alone.
    #[serde(default)]
    pub last_changed: Option<String>,
}

impl State {
    pub fn attribute<T: DeserializeOwned>(&self, name: &str) -> Option<T> {
        serde_json::from_value(self.attributes.get(name)?.clone()).ok()
    }

    pub fn is_available(&self) -> bool {
        !matches!(self.state.as_str(), "unavailable" | "unknown")
    }

    pub fn friendly_name(&self) -> String {
        self.attribute("friendly_name")
            .unwrap_or_else(|| self.entity_id.clone())
    }
}

pub struct HomeAssistant {
    api: PendingRequest,
}

impl HomeAssistant {
    /// The configured Home Assistant, or `None` without both `HOME_ASSISTANT_URL` and `HOME_ASSISTANT_TOKEN`.
    pub fn configured() -> Option<Self> {
        let config = laravel::config();
        let settings = config.section::<services::HomeAssistant>();
        let set = |value: &Option<String>| value.clone().filter(|value| !value.trim().is_empty());
        let (url, token) = (set(&settings.url)?, set(&settings.token)?);

        Some(Self {
            api: client::base_url(url.trim().trim_end_matches('/'))
                .token(token.trim())
                .accept_json()
                .timeout(5.seconds()),
        })
    }

    /// One entity's state, or `None` when Home Assistant has no such entity.
    pub async fn state(&self, entity_id: &str) -> laravel::Result<Option<State>> {
        let response = self
            .api
            .get("/api/states/{entity_id}")
            .url_parameters([("entity_id", entity_id)])
            .await?;
        if response.status() == 404 {
            return Ok(None);
        }

        Ok(Some(response.ensure_successful()?.json()?))
    }

    /// Every entity's state.
    pub async fn states(&self) -> laravel::Result<Vec<State>> {
        Ok(self.api.get("/api/states").ensure_successful().await?.json()?)
    }

    /// Calls a service, like `climate.set_temperature`, and returns the states it changed.
    pub async fn call_service(&self, domain: &str, service: &str, data: Value) -> laravel::Result<Vec<State>> {
        Ok(self.service(domain, service).json(data).await?.json()?)
    }

    /// Calls a service that answers, like `todo.get_items`, and returns its answer.
    pub async fn call_service_with_response(&self, domain: &str, service: &str, data: Value) -> laravel::Result<Value> {
        let mut reply: Value = self
            .service(domain, service)
            .query([("return_response", "true")])
            .json(data)
            .await?
            .json()?;

        reply
            .get_mut("service_response")
            .map(Value::take)
            .ok_or_else(|| laravel::Error::msg(format!("{domain}.{service} sent no response")))
    }

    fn service(&self, domain: &str, service: &str) -> PendingRequest {
        self.api
            .post("/api/services/{domain}/{service}")
            .url_parameters([("domain", domain), ("service", service)])
            .ensure_successful()
    }
}
