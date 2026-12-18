use laravel::prelude::*;
use laravel::validation::invalid;

use crate::dashboard::home::{self, Target};

/// One change at a time: a mode, a setpoint, or a `low`–`high` range.
#[laravel::input]
#[validate(anyone)]
pub struct ClimateUpdate {
    pub mode: Option<String>,
    pub setpoint: Option<f64>,
    pub low: Option<f64>,
    pub high: Option<f64>,
}

pub async fn update(Valid(input): Valid<ClimateUpdate>) -> laravel::Result<Redirect> {
    let outcome = match input {
        ClimateUpdate { mode: Some(mode), .. } => home::set_mode(&mode).await?,
        ClimateUpdate {
            setpoint: Some(degrees),
            ..
        } => home::set_temperature(Target::Single(degrees)).await?,
        ClimateUpdate {
            low: Some(low),
            high: Some(high),
            ..
        } => home::set_temperature(Target::Range { low, high }).await?,
        _ => invalid!(setpoint => "Choose a temperature or a mode"),
    };

    if let Err(refusal) = outcome {
        invalid!(refusal.field() => refusal.to_string());
    }

    Ok(Redirect::back())
}
