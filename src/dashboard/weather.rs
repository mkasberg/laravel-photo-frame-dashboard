//! The forecast for the household's location, from Open-Meteo (free, no key), in °F and mph.
//!
//! Without `WEATHER_LATITUDE` and `WEATHER_LONGITUDE` (the demo and the tests), it is sample data.

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use super::Today;
use crate::config::services::Weather;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Forecast {
    pub high: i32,
    pub low: i32,
    pub feels_like: i32,
    pub humidity: u8,
    pub wind_mph: u32,
    /// One entry per hour of the local day, midnight first.
    pub hourly: Vec<Hour>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hour {
    pub hour: u8,
    pub temperature: i32,
    /// One of `sun`, `moon`, `partly`, `cloud`, `rain`, `snow`.
    pub condition: String,
    pub precipitation_chance: u8,
}

const OPEN_METEO: &str = "https://api.open-meteo.com/v1/forecast";

/// Kept for two days, so a provider outage shows the last forecast rather than an error.
const LAST_GOOD: &str = "weather:last-good";

pub async fn forecast(today: &Today) -> laravel::Result<Forecast> {
    let Some((latitude, longitude)) = location() else {
        return Ok(sample());
    };
    let timezone = today.timezone.iana_name().unwrap_or("UTC").to_owned();
    let date = today.date.to_string();
    let key = format!("weather:{latitude},{longitude}:{timezone}:{date}");

    // Open-Meteo allows 10,000 calls a day; fresh for 15 minutes is under 100...
    let fetched = cache::flexible(&key, 15.minutes(), 3.hours(), async move || {
        let forecast = fetch(&latitude, &longitude, &timezone, &date).await?;
        cache::put(LAST_GOOD, &forecast, 2.days()).await?;
        Ok(forecast)
    })
    .await;

    match fetched {
        Ok(forecast) => Ok(forecast),
        Err(error) => {
            tracing::warn!(%error, "couldn't fetch the forecast");
            cache::get(LAST_GOOD).await?.ok_or(error)
        }
    }
}

fn location() -> Option<(String, String)> {
    let config = laravel::config();
    let weather = config.section::<Weather>();
    let set = |value: &Option<String>| value.clone().filter(|value| !value.trim().is_empty());

    Some((set(&weather.latitude)?, set(&weather.longitude)?))
}

async fn fetch(latitude: &str, longitude: &str, timezone: &str, date: &str) -> laravel::Result<Forecast> {
    let response: OpenMeteo = client::get(OPEN_METEO)
        .query([
            ("latitude", latitude),
            ("longitude", longitude),
            ("timezone", timezone),
            ("start_date", date),
            ("end_date", date),
            ("current", "apparent_temperature,relative_humidity_2m,wind_speed_10m"),
            ("hourly", "temperature_2m,precipitation_probability,weather_code,is_day"),
            ("daily", "temperature_2m_max,temperature_2m_min"),
            ("temperature_unit", "fahrenheit"),
            ("wind_speed_unit", "mph"),
        ])
        .timeout(10.seconds())
        .ensure_successful()
        .await?
        .json()?;

    response
        .into_forecast()
        .ok_or_else(|| laravel::Error::msg("Open-Meteo returned no hourly forecast"))
}

#[derive(Debug, Deserialize)]
struct OpenMeteo {
    current: Current,
    hourly: Hourly,
    daily: Daily,
}

#[derive(Debug, Deserialize)]
struct Current {
    apparent_temperature: f64,
    relative_humidity_2m: f64,
    wind_speed_10m: f64,
}

#[derive(Debug, Deserialize)]
struct Hourly {
    /// Local times, like `2026-12-16T05:00`.
    time: Vec<String>,
    temperature_2m: Vec<Option<f64>>,
    precipitation_probability: Vec<Option<f64>>,
    weather_code: Vec<Option<u8>>,
    is_day: Vec<Option<u8>>,
}

#[derive(Debug, Deserialize)]
struct Daily {
    temperature_2m_max: Vec<Option<f64>>,
    temperature_2m_min: Vec<Option<f64>>,
}

impl OpenMeteo {
    fn into_forecast(self) -> Option<Forecast> {
        let hours: Vec<(u8, Hour)> = self
            .hourly
            .time
            .iter()
            .enumerate()
            .filter_map(|(index, time)| {
                let hour = time.get(11..13)?.parse().ok()?;
                let temperature = self.hourly.temperature_2m.get(index).copied().flatten()?;
                let code = self.hourly.weather_code.get(index).copied().flatten().unwrap_or(3);
                let is_day = self.hourly.is_day.get(index).copied().flatten() == Some(1);
                let chance = self.hourly.precipitation_probability.get(index).copied().flatten();

                Some((
                    hour,
                    Hour {
                        hour,
                        temperature: temperature.round() as i32,
                        condition: condition(code, is_day).to_owned(),
                        precipitation_chance: chance.unwrap_or(0.0).round() as u8,
                    },
                ))
            })
            .collect();

        let temperatures = || hours.iter().map(|(_, hour)| hour.temperature);
        let high = self.daily.temperature_2m_max.first().copied().flatten();
        let low = self.daily.temperature_2m_min.first().copied().flatten();

        Some(Forecast {
            high: high.map_or_else(|| temperatures().max().unwrap_or(0), |high| high.round() as i32),
            low: low.map_or_else(|| temperatures().min().unwrap_or(0), |low| low.round() as i32),
            feels_like: self.current.apparent_temperature.round() as i32,
            humidity: self.current.relative_humidity_2m.round() as u8,
            wind_mph: self.current.wind_speed_10m.round() as u32,
            hourly: one_per_hour(hours)?,
        })
    }
}

/// The page reads the forecast by hour of the day, so a day that springs forward or falls back
/// still needs exactly 24 entries...
fn one_per_hour(hours: Vec<(u8, Hour)>) -> Option<Vec<Hour>> {
    let mut slots: Vec<Option<Hour>> = vec![None; 24];
    for (hour, entry) in hours {
        if let Some(slot @ None) = slots.get_mut(usize::from(hour)) {
            *slot = Some(entry);
        }
    }

    let mut last = slots.iter().flatten().next()?.clone();
    let hourly = (0..24u8)
        .map(|hour| {
            if let Some(entry) = slots[usize::from(hour)].take() {
                last = entry;
            }
            Hour { hour, ..last.clone() }
        })
        .collect();

    Some(hourly)
}

/// Maps a WMO weather code onto the page's icons.
fn condition(code: u8, is_day: bool) -> &'static str {
    match code {
        0 | 1 if is_day => "sun",
        0 | 1 => "moon",
        2 => "partly",
        71..=77 | 85 | 86 => "snow",
        51..=67 | 80..=82 | 95..=99 => "rain",
        _ => "cloud",
    }
}

const TEMPERATURES: [i32; 24] = [
    48, 48, 46, 46, 46, 46, 48, 50, 52, 54, 55, 59, 61, 63, 61, 59, 57, 55, 54, 54, 52, 50, 50, 48,
];
const PRECIPITATION: [u8; 24] = [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 10, 20, 25, 40, 80, 90, 70, 55, 20, 10, 0, 0,
];
const CONDITIONS: [&str; 24] = [
    "moon", "moon", "moon", "moon", "moon", "moon", "partly", "partly", "sun", "sun", "sun", "partly", "partly",
    "cloud", "cloud", "cloud", "rain", "rain", "rain", "rain", "cloud", "cloud", "moon", "moon",
];

fn sample() -> Forecast {
    let hourly = (0..24)
        .map(|hour| Hour {
            hour: hour as u8,
            temperature: TEMPERATURES[hour],
            condition: CONDITIONS[hour].to_owned(),
            precipitation_chance: PRECIPITATION[hour],
        })
        .collect();

    Forecast {
        high: 63,
        low: 46,
        feels_like: 28,
        humidity: 71,
        wind_mph: 11,
        hourly,
    }
}
