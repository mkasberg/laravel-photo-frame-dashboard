//! The Home screen: a thermostat and the state of a few sensors, from Home Assistant.
//!
//! Which entities it shows comes from `HOME_ASSISTANT_THERMOSTAT` and `HOME_ASSISTANT_SENSORS`. A door,
//! garage door or lock among the sensors that's open or unlocked raises an alert across the dashboard,
//! louder while `sun.sun` says it's dark out. Without
//! Home Assistant, or while it can't be reached, the screen says so rather than showing anything made up.

use laravel::cache;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::home_assistant::{HomeAssistant, State};
use crate::config::services;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum HomeControl {
    /// `HOME_ASSISTANT_URL` or `HOME_ASSISTANT_TOKEN` isn't set.
    Unconfigured,
    Unreachable,
    Online {
        thermostat: Option<Box<Thermostat>>,
        sensors: Vec<Sensor>,
        /// The sun is down, by Home Assistant's `sun.sun`; never without it.
        dark: bool,
    },
}

/// A `climate` entity, in Home Assistant's units (°F here).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Thermostat {
    pub name: String,
    pub available: bool,
    /// The HVAC mode, like `heat`, `cool`, `heat_cool` or `off`.
    pub mode: String,
    /// The modes the thermostat offers.
    pub modes: Vec<String>,
    /// What it's doing now, like `heating` or `idle`.
    pub action: Option<String>,
    pub current: Option<f64>,
    /// The target in `heat` or `cool`; `None` in `off` and `heat_cool`.
    pub setpoint: Option<f64>,
    /// The range kept in `heat_cool`.
    pub low: Option<f64>,
    pub high: Option<f64>,
    pub humidity: Option<f64>,
    pub min: f64,
    pub max: f64,
}

/// Any other entity, shown as its state: a garage door's `Closed`, a room's `74°`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Sensor {
    pub id: String,
    pub name: String,
    pub kind: SensorKind,
    pub value: String,
    /// Worth a look, like a door left open.
    pub alert: bool,
    /// When the state last changed (RFC 3339), like when a door was opened.
    pub since: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SensorKind {
    Garage,
    Door,
    Lock,
    Temperature,
    Humidity,
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Target {
    Single(f64),
    Range { low: f64, high: f64 },
}

/// Why the thermostat wasn't changed.
#[derive(Debug, thiserror::Error)]
pub enum Refusal {
    #[error("Couldn't reach the thermostat · try again")]
    Unreachable,
    #[error("The thermostat can't switch to {0}")]
    Mode(String),
    #[error("Keep it between {min}° and {max}°")]
    OutOfRange { min: f64, max: f64 },
}

impl Refusal {
    /// The request field the refusal is about.
    pub fn field(&self) -> &'static str {
        match self {
            Self::Unreachable => "climate",
            Self::Mode(_) => "mode",
            Self::OutOfRange { .. } => "setpoint",
        }
    }
}

/// The page polls every 90 seconds; this only spares Home Assistant a burst of reloads...
const CACHE: &str = "home:control";

/// Home Assistant's built-in sun, `above_horizon` or `below_horizon`.
const SUN: &str = "sun.sun";

pub async fn control() -> laravel::Result<HomeControl> {
    let Some(home_assistant) = HomeAssistant::configured() else {
        return Ok(HomeControl::Unconfigured);
    };

    let fetched = cache::remember(CACHE, 5.seconds(), async move || fetch(&home_assistant).await).await;

    match fetched {
        Ok(control) => Ok(control),
        Err(error) => {
            tracing::warn!(%error, "couldn't reach Home Assistant");
            Ok(HomeControl::Unreachable)
        }
    }
}

pub async fn set_temperature(target: Target) -> laravel::Result<Result<(), Refusal>> {
    let (home_assistant, id, thermostat) = match thermostat().await {
        Ok(found) => found,
        Err(refusal) => return Ok(Err(refusal)),
    };
    let within = |degrees: f64| (thermostat.min..=thermostat.max).contains(&degrees);

    let data = match target {
        Target::Single(degrees) if within(degrees) => json!({ "entity_id": id, "temperature": degrees }),
        Target::Range { low, high } if within(low) && within(high) && low < high => {
            json!({ "entity_id": id, "target_temp_low": low, "target_temp_high": high })
        }
        _ => {
            return Ok(Err(Refusal::OutOfRange {
                min: thermostat.min,
                max: thermostat.max,
            }));
        }
    };

    call(&home_assistant, "set_temperature", data).await
}

pub async fn set_mode(mode: &str) -> laravel::Result<Result<(), Refusal>> {
    let (home_assistant, id, thermostat) = match thermostat().await {
        Ok(found) => found,
        Err(refusal) => return Ok(Err(refusal)),
    };
    if !thermostat.modes.iter().any(|offered| offered == mode) {
        return Ok(Err(Refusal::Mode(mode.to_owned())));
    }

    call(
        &home_assistant,
        "set_hvac_mode",
        json!({ "entity_id": id, "hvac_mode": mode }),
    )
    .await
}

/// The thermostat as it is right now, skipping the cache so a change is checked against its real modes and range.
async fn thermostat() -> Result<(HomeAssistant, String, Thermostat), Refusal> {
    let home_assistant = HomeAssistant::configured().ok_or(Refusal::Unreachable)?;
    let entity = Settings::load().thermostat.ok_or(Refusal::Unreachable)?;

    match home_assistant.state(&entity.id).await {
        Ok(Some(state)) if state.is_available() => {
            let thermostat = Thermostat::new(&entity, &state);
            Ok((home_assistant, entity.id, thermostat))
        }
        Ok(_) => Err(Refusal::Unreachable),
        Err(error) => {
            tracing::warn!(%error, "couldn't reach Home Assistant");
            Err(Refusal::Unreachable)
        }
    }
}

async fn call(home_assistant: &HomeAssistant, service: &str, data: Value) -> laravel::Result<Result<(), Refusal>> {
    if let Err(error) = home_assistant.call_service("climate", service, data).await {
        tracing::warn!(%error, service, "Home Assistant refused a thermostat change");
        return Ok(Err(Refusal::Unreachable));
    }
    cache::forget(CACHE).await?;

    Ok(Ok(()))
}

async fn fetch(home_assistant: &HomeAssistant) -> laravel::Result<HomeControl> {
    let settings = Settings::load();

    let thermostat = match &settings.thermostat {
        Some(entity) => match home_assistant.state(&entity.id).await? {
            Some(state) => Some(Box::new(Thermostat::new(entity, &state))),
            None => {
                tracing::warn!(entity = entity.id, "Home Assistant has no such thermostat");
                None
            }
        },
        None => None,
    };

    let mut sensors = Vec::new();
    for entity in &settings.sensors {
        let state = home_assistant.state(&entity.id).await?;
        if state.is_none() {
            tracing::warn!(entity = entity.id, "Home Assistant has no such entity");
        }
        sensors.push(Sensor::new(entity, state.as_ref()));
    }

    let dark = home_assistant
        .state(SUN)
        .await?
        .is_some_and(|sun| sun.state == "below_horizon");

    Ok(HomeControl::Online {
        thermostat,
        sensors,
        dark,
    })
}

/// An entity from the config: its ID, and the name to show instead of Home Assistant's.
#[derive(Debug, Clone)]
struct Entity {
    id: String,
    name: Option<String>,
}

struct Settings {
    thermostat: Option<Entity>,
    sensors: Vec<Entity>,
}

impl Settings {
    fn load() -> Self {
        let config = laravel::config();
        let settings = config.section::<services::HomeAssistant>();

        Self {
            thermostat: settings.thermostat.as_deref().and_then(Entity::parse),
            sensors: settings
                .sensors
                .iter()
                .filter_map(|setting| Entity::parse(setting))
                .collect(),
        }
    }
}

impl Entity {
    /// Reads `binary_sensor.garage_door=Garage`, or just `binary_sensor.garage_door`.
    fn parse(setting: &str) -> Option<Self> {
        let (id, name) = match setting.split_once('=') {
            Some((id, name)) => (id.trim(), Some(name.trim()).filter(|name| !name.is_empty())),
            None => (setting.trim(), None),
        };
        if id.is_empty() {
            return None;
        }

        Some(Self {
            id: id.to_owned(),
            name: name.map(str::to_owned),
        })
    }

    fn name(&self, state: Option<&State>) -> String {
        self.name
            .clone()
            .or_else(|| state.map(State::friendly_name))
            .unwrap_or_else(|| self.id.clone())
    }
}

impl Thermostat {
    fn new(entity: &Entity, state: &State) -> Self {
        Self {
            name: entity.name(Some(state)),
            available: state.is_available(),
            mode: state.state.clone(),
            modes: state.attribute("hvac_modes").unwrap_or_default(),
            action: state.attribute("hvac_action"),
            current: state.attribute("current_temperature"),
            setpoint: state.attribute("temperature"),
            low: state.attribute("target_temp_low"),
            high: state.attribute("target_temp_high"),
            humidity: state.attribute("current_humidity"),
            min: state.attribute("min_temp").unwrap_or(50.0),
            max: state.attribute("max_temp").unwrap_or(90.0),
        }
    }
}

impl Sensor {
    fn new(entity: &Entity, state: Option<&State>) -> Self {
        let device_class: Option<String> = state.and_then(|state| state.attribute("device_class"));
        let kind = match device_class.as_deref() {
            _ if entity.id.starts_with("lock.") => SensorKind::Lock,
            Some("garage_door" | "garage") => SensorKind::Garage,
            Some("door" | "window" | "opening") => SensorKind::Door,
            Some("temperature") => SensorKind::Temperature,
            Some("humidity" | "moisture") if !entity.id.starts_with("binary_sensor.") => SensorKind::Humidity,
            _ => SensorKind::Other,
        };
        let (value, alert) = match state {
            Some(state) if state.is_available() => describe(state, kind),
            _ => ("Unavailable".to_owned(), false),
        };

        Self {
            id: entity.id.clone(),
            name: entity.name(state),
            kind,
            value,
            alert,
            since: state.and_then(|state| state.last_changed.clone()),
        }
    }
}

/// The state as the screen shows it, and whether it's worth a look.
fn describe(state: &State, kind: SensorKind) -> (String, bool) {
    if kind == SensorKind::Lock {
        let secure = matches!(state.state.as_str(), "locked" | "locking");
        return (capitalize(&state.state), !secure);
    }

    let on = state.state == "on";
    if state.entity_id.starts_with("binary_sensor.") {
        return match kind {
            SensorKind::Garage | SensorKind::Door => (if on { "Open" } else { "Closed" }.to_owned(), on),
            _ => (if on { "On" } else { "Off" }.to_owned(), false),
        };
    }

    let unit: Option<String> = state.attribute("unit_of_measurement");
    let value = match (state.state.parse::<f64>(), unit.as_deref()) {
        (Ok(number), Some("°F" | "°C")) => format!("{}°", number.round()),
        (Ok(number), Some("%")) => format!("{}%", number.round()),
        (Ok(number), Some(unit)) => format!("{} {unit}", (number * 10.0).round() / 10.0),
        (Ok(number), None) => format!("{}", (number * 10.0).round() / 10.0),
        (Err(_), _) => capitalize(&state.state),
    };

    (value, false)
}

fn capitalize(text: &str) -> String {
    let mut characters = text.chars();
    match characters.next() {
        Some(first) => first
            .to_uppercase()
            .chain(characters)
            .collect::<String>()
            .replace('_', " "),
        None => String::new(),
    }
}
