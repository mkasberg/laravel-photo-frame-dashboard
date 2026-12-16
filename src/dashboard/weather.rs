//! The forecast for the household's location.
//!
//! Sample data only. A real provider would be called here with the household's location (keys live in
//! `src/config/services.rs`) and the result cached.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Forecast {
    pub high: i32,
    pub low: i32,
    pub feels_like: i32,
    pub humidity: u8,
    pub wind_kph: u32,
    /// One entry per hour of the local day, midnight first.
    pub hourly: Vec<Hour>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hour {
    pub hour: u8,
    pub temperature: i32,
    /// One of `sun`, `moon`, `partly`, `cloud`, `rain`.
    pub condition: String,
    pub precipitation_chance: u8,
}

const TEMPERATURES: [i32; 24] = [
    9, 9, 8, 8, 8, 8, 9, 10, 11, 12, 13, 15, 16, 17, 16, 15, 14, 13, 12, 12, 11, 10, 10, 9,
];
const PRECIPITATION: [u8; 24] = [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 10, 20, 25, 40, 80, 90, 70, 55, 20, 10, 0, 0,
];
const CONDITIONS: [&str; 24] = [
    "moon", "moon", "moon", "moon", "moon", "moon", "partly", "partly", "sun", "sun", "sun", "partly", "partly",
    "cloud", "cloud", "cloud", "rain", "rain", "rain", "rain", "cloud", "cloud", "moon", "moon",
];

pub async fn forecast() -> laravel::Result<Forecast> {
    let hourly = (0..24)
        .map(|hour| Hour {
            hour: hour as u8,
            temperature: TEMPERATURES[hour],
            condition: CONDITIONS[hour].to_owned(),
            precipitation_chance: PRECIPITATION[hour],
        })
        .collect();

    Ok(Forecast {
        high: 17,
        low: 8,
        feels_like: -2,
        humidity: 71,
        wind_kph: 18,
        hourly,
    })
}
