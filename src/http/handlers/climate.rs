use laravel::prelude::*;

use crate::dashboard::home::{ClimateMode, Home};

#[laravel::input]
#[validate(anyone)]
pub struct ClimateUpdate {
    #[validate(min_value(15), max_value(28))]
    pub setpoint: Option<f32>,
    pub mode: Option<ClimateMode>,
}

pub async fn update(home: Inject<Home>, Valid(input): Valid<ClimateUpdate>) -> laravel::Result<Redirect> {
    home.update_climate(input.setpoint, input.mode).await?;

    Ok(Redirect::back())
}
