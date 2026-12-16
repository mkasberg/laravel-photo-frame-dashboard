use laravel::prelude::*;

use crate::dashboard::home::{DeviceChanges, GarageDoor, Home};

#[laravel::input]
#[validate(anyone)]
pub struct DeviceStates {
    #[validate(required)]
    pub devices: Vec<DeviceState>,
}

#[laravel::input]
pub struct DeviceState {
    #[validate(required)]
    pub id: String,
    pub on: Option<bool>,
    #[validate(max_value(100))]
    pub level: Option<u8>,
    #[validate(max_value(100))]
    pub position: Option<u8>,
    pub locked: Option<bool>,
    pub door: Option<GarageDoor>,
}

pub async fn update(home: Inject<Home>, Valid(input): Valid<DeviceStates>) -> laravel::Result<Redirect> {
    let changes = input
        .devices
        .into_iter()
        .map(|device| {
            let changes = DeviceChanges {
                on: device.on,
                level: device.level,
                position: device.position,
                locked: device.locked,
                door: device.door,
            };

            (device.id, changes)
        })
        .collect();
    home.update_devices(changes).await?;

    Ok(Redirect::back())
}
