use laravel::prelude::*;
use laravel::validation::invalid;

use crate::dashboard::home::{DeviceChanges, GarageDoor, Home};

#[laravel::input]
#[validate(anyone)]
pub struct DeviceUpdate {
    pub on: Option<bool>,
    #[validate(max_value(100))]
    pub level: Option<u8>,
    #[validate(max_value(100))]
    pub position: Option<u8>,
    pub locked: Option<bool>,
    pub door: Option<GarageDoor>,
}

impl From<DeviceUpdate> for DeviceChanges {
    fn from(update: DeviceUpdate) -> Self {
        Self {
            on: update.on,
            level: update.level,
            position: update.position,
            locked: update.locked,
            door: update.door,
        }
    }
}

pub async fn update(
    Params(id): Params<String>,
    home: Inject<Home>,
    Valid(input): Valid<DeviceUpdate>,
) -> laravel::Result<Redirect> {
    let outcome = home.update_device(&id, input.into()).await?.or_abort(404)?;

    if let Err(unreachable) = outcome {
        invalid!(device => format!("Couldn't reach {} · it may be offline", unreachable.name));
    }

    Ok(Redirect::back())
}
