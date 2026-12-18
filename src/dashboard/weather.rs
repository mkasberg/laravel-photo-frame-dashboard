//! The forecast for the household's location, from Open-Meteo (free, no key), in °F and mph.
//!
//! Today and tomorrow by the hour, and the week ahead by the day.
//!
//! Without `WEATHER_LATITUDE` and `WEATHER_LONGITUDE`, or while Open-Meteo can't be reached and there's
//! no recent forecast to fall back on, the screen says so rather than showing anything made up.

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

use super::Today;
use crate::config::services;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum Weather {
    /// `WEATHER_LATITUDE` or `WEATHER_LONGITUDE` isn't set.
    Unconfigured,
    Unreachable,
    Online(Forecast),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Forecast {
    pub feels_like: i32,
    pub humidity: u8,
    pub wind_mph: u32,
    /// One entry per hour of today and then tomorrow, midnight first: 48 in all.
    pub hourly: Vec<Hour>,
    /// The next seven days, today first.
    pub daily: Vec<Day>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hour {
    pub hour: u8,
    pub temperature: i32,
    /// One of `sun`, `moon`, `partly`, `cloud`, `rain`, `snow`.
    pub condition: String,
    pub precipitation_chance: u8,
    pub daylight: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Day {
    /// `YYYY-MM-DD`.
    pub date: String,
    /// The day's worst weather, as a daytime icon.
    pub condition: String,
    pub high: i32,
    pub low: i32,
    pub precipitation_chance: u8,
    pub precipitation_inches: f64,
    pub uv_index: u8,
    pub wind_mph: u32,
    pub gust_mph: u32,
    /// The compass point the wind mostly blows from, like `NE`.
    pub wind_from: String,
    /// Local `HH:MM`; none near the poles, where the sun may not rise or set.
    pub sunrise: Option<String>,
    pub sunset: Option<String>,
}

/// Kept for two days, so a provider outage shows the last forecast rather than an error. The keys carry
/// `v2` because forecasts cached before the week ahead was added no longer deserialize.
const LAST_GOOD: &str = "weather:v2:last-good";

pub async fn forecast(today: &Today) -> laravel::Result<Weather> {
    let Some((latitude, longitude)) = location() else {
        return Ok(Weather::Unconfigured);
    };
    let timezone = today.timezone.iana_name().unwrap_or("UTC").to_owned();
    let dates = [today.day(0), today.day(1), today.day(6)].map(|date| date.to_string());
    let key = format!("weather:v2:{latitude},{longitude}:{timezone}:{}", dates[0]);

    // Open-Meteo allows 10,000 calls a day; fresh for 15 minutes is under 100...
    let fetched = cache::flexible(&key, 15.minutes(), 3.hours(), async move || {
        let forecast = fetch(&latitude, &longitude, &timezone, &dates).await?;
        cache::put(LAST_GOOD, &forecast, 2.days()).await?;
        Ok(forecast)
    })
    .await;

    match fetched {
        Ok(forecast) => Ok(Weather::Online(forecast)),
        Err(error) => {
            tracing::warn!(%error, "couldn't fetch the forecast");
            let last_good: Option<Forecast> = cache::get(LAST_GOOD).await?;
            Ok(last_good.map_or(Weather::Unreachable, Weather::Online))
        }
    }
}

fn location() -> Option<(String, String)> {
    let config = laravel::config();
    let weather = config.section::<services::Weather>();
    let set = |value: &Option<String>| value.clone().filter(|value| !value.trim().is_empty());

    Some((set(&weather.latitude)?, set(&weather.longitude)?))
}

/// `dates` are today, tomorrow and the last day of the week ahead.
async fn fetch(latitude: &str, longitude: &str, timezone: &str, dates: &[String; 3]) -> laravel::Result<Forecast> {
    let [today, tomorrow, last] = dates;
    let url = laravel::config().section::<services::Weather>().url.clone();
    let response: OpenMeteo = client::get(url)
        .query([
            ("latitude", latitude),
            ("longitude", longitude),
            ("timezone", timezone),
            ("start_date", today),
            ("end_date", last),
            ("start_hour", &format!("{today}T00:00")),
            ("end_hour", &format!("{tomorrow}T23:00")),
            ("current", "apparent_temperature,relative_humidity_2m,wind_speed_10m"),
            ("hourly", "temperature_2m,precipitation_probability,weather_code,is_day"),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,\
                 uv_index_max,sunrise,sunset,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
            ),
            ("temperature_unit", "fahrenheit"),
            ("wind_speed_unit", "mph"),
            ("precipitation_unit", "inch"),
        ])
        .timeout(10.seconds())
        .ensure_successful()
        .await?
        .json()?;

    response
        .into_forecast()
        .ok_or_else(|| laravel::Error::msg("Open-Meteo returned no forecast for today and tomorrow"))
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
    /// Local dates, like `2026-12-16`.
    time: Vec<String>,
    weather_code: Vec<Option<u8>>,
    temperature_2m_max: Vec<Option<f64>>,
    temperature_2m_min: Vec<Option<f64>>,
    precipitation_probability_max: Vec<Option<f64>>,
    precipitation_sum: Vec<Option<f64>>,
    uv_index_max: Vec<Option<f64>>,
    /// Local times, like `2026-12-16T07:14`.
    sunrise: Vec<Option<String>>,
    sunset: Vec<Option<String>>,
    wind_speed_10m_max: Vec<Option<f64>>,
    wind_gusts_10m_max: Vec<Option<f64>>,
    wind_direction_10m_dominant: Vec<Option<f64>>,
}

impl OpenMeteo {
    fn into_forecast(self) -> Option<Forecast> {
        let daily = self.days();
        let [today, tomorrow, ..] = daily.as_slice() else {
            return None;
        };

        let mut hourly = one_per_hour(self.hours_on(&today.date))?;
        hourly.extend(one_per_hour(self.hours_on(&tomorrow.date))?);

        Some(Forecast {
            feels_like: self.current.apparent_temperature.round() as i32,
            humidity: self.current.relative_humidity_2m.round() as u8,
            wind_mph: self.current.wind_speed_10m.round() as u32,
            hourly,
            daily,
        })
    }

    fn hours_on(&self, date: &str) -> Vec<(u8, Hour)> {
        let hourly = &self.hourly;
        hourly
            .time
            .iter()
            .enumerate()
            .filter(|(_, time)| time.starts_with(date))
            .filter_map(|(index, time)| {
                let hour = time.get(11..13)?.parse().ok()?;
                let temperature = hourly.temperature_2m.get(index).copied().flatten()?;
                let code = hourly.weather_code.get(index).copied().flatten().unwrap_or(3);
                let daylight = hourly.is_day.get(index).copied().flatten() == Some(1);
                let chance = hourly.precipitation_probability.get(index).copied().flatten();

                Some((
                    hour,
                    Hour {
                        hour,
                        temperature: temperature.round() as i32,
                        condition: condition(code, daylight).to_owned(),
                        precipitation_chance: chance.unwrap_or(0.0).round() as u8,
                        daylight,
                    },
                ))
            })
            .collect()
    }

    fn days(&self) -> Vec<Day> {
        let daily = &self.daily;
        let number = |series: &[Option<f64>], index: usize| series.get(index).copied().flatten().unwrap_or(0.0);
        let clock =
            |series: &[Option<String>], index: usize| series.get(index)?.as_deref()?.get(11..16).map(str::to_owned);

        daily
            .time
            .iter()
            .enumerate()
            .filter_map(|(index, date)| {
                let high = daily.temperature_2m_max.get(index).copied().flatten()?;
                let low = daily.temperature_2m_min.get(index).copied().flatten()?;
                let code = daily.weather_code.get(index).copied().flatten().unwrap_or(3);

                Some(Day {
                    date: date.clone(),
                    condition: condition(code, true).to_owned(),
                    high: high.round() as i32,
                    low: low.round() as i32,
                    precipitation_chance: number(&daily.precipitation_probability_max, index).round() as u8,
                    precipitation_inches: (number(&daily.precipitation_sum, index) * 100.0).round() / 100.0,
                    uv_index: number(&daily.uv_index_max, index).round() as u8,
                    wind_mph: number(&daily.wind_speed_10m_max, index).round() as u32,
                    gust_mph: number(&daily.wind_gusts_10m_max, index).round() as u32,
                    wind_from: compass(number(&daily.wind_direction_10m_dominant, index)).to_owned(),
                    sunrise: clock(&daily.sunrise, index),
                    sunset: clock(&daily.sunset, index),
                })
            })
            .collect()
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

fn compass(degrees: f64) -> &'static str {
    const POINTS: [&str; 8] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    POINTS[((degrees.rem_euclid(360.0) + 22.5) / 45.0) as usize % 8]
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
