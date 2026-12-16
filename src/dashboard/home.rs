//! Home control: lights, blinds, locks, the garage, climate, media, cameras and scenes.
//!
//! Sample devices live in memory and reset when the server restarts. To drive real hardware, replace
//! `Home`' fields and method bodies with calls to your hub's API (or model queries); the signatures can
//! stay.

use std::sync::Mutex;
use std::time::Duration;

use laravel::container::singleton;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeControl {
    pub rooms: Vec<Room>,
    pub devices: Vec<Device>,
    pub climate: Climate,
    pub media: Media,
    pub cameras: Vec<Camera>,
    pub scenes: Vec<Scene>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Room {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Device {
    pub id: String,
    pub room: String,
    pub name: String,
    /// Whether the device sometimes fails to respond, which the demo uses to show a connection error.
    pub flaky: bool,
    #[serde(flatten)]
    pub state: DeviceState,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DeviceState {
    Light { on: bool, level: u8 },
    Blind { position: u8 },
    Lock { locked: bool },
    Garage { door: GarageDoor },
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "lowercase")]
pub enum GarageDoor {
    Closed,
    Open,
    Opening,
    Closing,
}

#[derive(Debug, Clone, Serialize)]
pub struct Climate {
    pub current: f32,
    pub setpoint: f32,
    pub mode: ClimateMode,
    pub humidity: u8,
    pub outside: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "lowercase")]
pub enum ClimateMode {
    Heat,
    Cool,
    Auto,
    Off,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    pub room: String,
    pub title: String,
    pub artist: String,
    pub playing: bool,
    pub volume: u8,
    pub art_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Camera {
    pub id: String,
    pub name: String,
    pub snapshot_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Scene {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub settings: Vec<SceneSetting>,
}

/// What a scene does to one device: a light's brightness (0 is off) or a blind's position.
#[derive(Debug, Clone, Serialize)]
pub struct SceneSetting {
    pub device: String,
    pub value: u8,
}

/// The fields a request may change on a device. Fields that don't fit the device's kind are ignored.
#[derive(Debug, Default, Clone)]
pub struct DeviceChanges {
    pub on: Option<bool>,
    pub level: Option<u8>,
    pub position: Option<u8>,
    pub locked: Option<bool>,
    pub door: Option<GarageDoor>,
}

/// A device that didn't answer in time.
#[derive(Debug)]
pub struct Unreachable {
    pub name: String,
}

pub struct Home {
    devices: Mutex<Vec<Device>>,
    climate: Mutex<Climate>,
    media: Mutex<Media>,
}

#[singleton]
async fn home() -> laravel::Result<Home> {
    Ok(Home {
        devices: Mutex::new(sample_devices()),
        climate: Mutex::new(Climate {
            current: 20.5,
            setpoint: 21.5,
            mode: ClimateMode::Heat,
            humidity: 42,
            outside: 14,
        }),
        media: Mutex::new(Media {
            room: "Kitchen".to_owned(),
            title: "Harvest Moon".to_owned(),
            artist: "Neil Young".to_owned(),
            playing: true,
            volume: 35,
            art_url: "/images/media/harvest-vinyl.jpg".to_owned(),
        }),
    })
}

impl Home {
    pub async fn snapshot(&self) -> laravel::Result<HomeControl> {
        Ok(HomeControl {
            rooms: rooms(),
            devices: self.devices.lock().unwrap().clone(),
            climate: self.climate.lock().unwrap().clone(),
            media: self.media.lock().unwrap().clone(),
            cameras: cameras(),
            scenes: scenes(),
        })
    }

    /// Applies `changes` to one device. `None` means no such device; a flaky one makes the caller wait,
    /// then reports it unreachable and changes nothing.
    pub async fn update_device(
        &self,
        id: &str,
        changes: DeviceChanges,
    ) -> laravel::Result<Option<Result<Device, Unreachable>>> {
        let flaky = {
            let mut devices = self.devices.lock().unwrap();
            let Some(device) = devices.iter_mut().find(|device| device.id == id) else {
                return Ok(None);
            };

            if !device.flaky {
                device.state.apply(&changes);
                return Ok(Some(Ok(device.clone())));
            }
            device.clone()
        };

        tokio::time::sleep(Duration::from_millis(2600)).await;

        Ok(Some(Err(Unreachable { name: flaky.name })))
    }

    /// Applies each device's changes at once, as for "all lights off". Unknown and flaky devices are skipped.
    pub async fn update_devices(&self, changes: Vec<(String, DeviceChanges)>) -> laravel::Result<()> {
        let mut devices = self.devices.lock().unwrap();

        for (id, changes) in changes {
            if let Some(device) = devices.iter_mut().find(|device| device.id == id && !device.flaky) {
                device.state.apply(&changes);
            }
        }

        Ok(())
    }

    /// Sets every device the scene mentions. Leaving the house or going to bed also locks every lock.
    pub async fn activate_scene(&self, id: &str) -> laravel::Result<Option<Scene>> {
        let Some(scene) = scenes().into_iter().find(|scene| scene.id == id) else {
            return Ok(None);
        };
        let locks_up = matches!(id, "away" | "night");
        let mut devices = self.devices.lock().unwrap();

        for device in devices.iter_mut() {
            match (
                &mut device.state,
                scene.settings.iter().find(|setting| setting.device == device.id),
            ) {
                (DeviceState::Blind { position }, Some(setting)) => *position = setting.value,
                (DeviceState::Light { on, level }, Some(setting)) => {
                    *on = setting.value > 0;
                    if setting.value > 0 {
                        *level = setting.value;
                    }
                }
                (DeviceState::Lock { locked }, _) if locks_up => *locked = true,
                _ => {}
            }
        }

        Ok(Some(scene))
    }

    /// Sets the thermostat. Raising the setpoint while it's off turns the heat on.
    pub async fn update_climate(&self, setpoint: Option<f32>, mode: Option<ClimateMode>) -> laravel::Result<Climate> {
        let mut climate = self.climate.lock().unwrap();

        if let Some(setpoint) = setpoint {
            climate.setpoint = setpoint.clamp(15.0, 28.0);
            if climate.mode == ClimateMode::Off {
                climate.mode = ClimateMode::Heat;
            }
        }
        if let Some(mode) = mode {
            climate.mode = mode;
        }

        Ok(climate.clone())
    }

    pub async fn update_media(&self, playing: Option<bool>, volume: Option<u8>) -> laravel::Result<Media> {
        let mut media = self.media.lock().unwrap();

        if let Some(playing) = playing {
            media.playing = playing;
        }
        if let Some(volume) = volume {
            media.volume = volume.min(100);
        }

        Ok(media.clone())
    }
}

impl DeviceState {
    fn apply(&mut self, changes: &DeviceChanges) {
        match self {
            Self::Light { on, level } => {
                *on = changes.on.unwrap_or(*on);
                *level = changes.level.unwrap_or(*level);
            }
            Self::Blind { position } => *position = changes.position.unwrap_or(*position),
            Self::Lock { locked } => *locked = changes.locked.unwrap_or(*locked),
            Self::Garage { door } => *door = changes.door.unwrap_or(*door),
        }
    }
}

fn rooms() -> Vec<Room> {
    [
        ("kitchen", "Kitchen"),
        ("living", "Living Room"),
        ("entry", "Entry + Garage"),
        ("upstairs", "Upstairs"),
        ("yard", "Backyard"),
    ]
    .into_iter()
    .map(|(id, name)| Room {
        id: id.to_owned(),
        name: name.to_owned(),
    })
    .collect()
}

fn cameras() -> Vec<Camera> {
    [
        ("c-front", "Front Porch", "porch-steps"),
        ("c-drive", "Driveway", "driveway-maple"),
        ("c-yard", "Backyard", "garden-yard"),
    ]
    .into_iter()
    .map(|(id, name, seed)| Camera {
        id: id.to_owned(),
        name: name.to_owned(),
        snapshot_url: format!("/images/cameras/{seed}.jpg"),
    })
    .collect()
}

/// A scene as the sample lists it: id, name, icon, and each device's value.
type SceneRow = (&'static str, &'static str, &'static str, &'static [(&'static str, u8)]);

fn scenes() -> Vec<Scene> {
    let scenes: [SceneRow; 5] = [
        (
            "morning",
            "Morning",
            "sunrise",
            &[
                ("k-pend", 100),
                ("k-under", 80),
                ("l-blinds", 100),
                ("l-lamp", 0),
                ("u-hall", 60),
            ],
        ),
        (
            "dinner",
            "Dinner",
            "utensils",
            &[
                ("k-pend", 55),
                ("k-under", 30),
                ("k-island", 70),
                ("l-lamp", 40),
                ("l-ceil", 0),
            ],
        ),
        (
            "movie",
            "Movie",
            "film",
            &[
                ("k-pend", 0),
                ("k-under", 15),
                ("k-island", 0),
                ("l-lamp", 15),
                ("l-ceil", 0),
                ("l-blinds", 0),
                ("l-fire", 30),
            ],
        ),
        (
            "away",
            "Away",
            "away",
            &[
                ("k-pend", 0),
                ("k-under", 0),
                ("k-island", 0),
                ("l-lamp", 0),
                ("l-ceil", 0),
                ("l-fire", 0),
                ("u-maya", 0),
                ("u-hall", 0),
                ("e-porch", 100),
            ],
        ),
        (
            "night",
            "Goodnight",
            "moon",
            &[
                ("k-pend", 0),
                ("k-under", 10),
                ("k-island", 0),
                ("l-lamp", 0),
                ("l-ceil", 0),
                ("l-fire", 0),
                ("u-hall", 10),
                ("u-otto", 15),
                ("e-porch", 0),
            ],
        ),
    ];

    scenes
        .into_iter()
        .map(|(id, name, icon, settings)| Scene {
            id: id.to_owned(),
            name: name.to_owned(),
            icon: icon.to_owned(),
            settings: settings
                .iter()
                .map(|(device, value)| SceneSetting {
                    device: device.to_string(),
                    value: *value,
                })
                .collect(),
        })
        .collect()
}

fn sample_devices() -> Vec<Device> {
    let light = |on, level| DeviceState::Light { on, level };
    let lock = DeviceState::Lock { locked: true };

    let devices = [
        ("k-pend", "kitchen", "Pendants", light(true, 80)),
        ("k-under", "kitchen", "Under Cabinet", light(true, 55)),
        ("k-island", "kitchen", "Island", light(false, 100)),
        (
            "k-speaker",
            "kitchen",
            "Window Shade",
            DeviceState::Blind { position: 100 },
        ),
        ("l-lamp", "living", "Floor Lamp", light(true, 45)),
        ("l-ceil", "living", "Ceiling", light(false, 100)),
        ("l-blinds", "living", "Blinds", DeviceState::Blind { position: 60 }),
        ("l-fire", "living", "Mantel", light(false, 70)),
        ("e-door", "entry", "Front Door", lock.clone()),
        ("e-porch", "entry", "Porch", light(true, 100)),
        (
            "g-door",
            "entry",
            "Garage",
            DeviceState::Garage {
                door: GarageDoor::Closed,
            },
        ),
        ("g-side", "entry", "Side Door", lock.clone()),
        ("u-maya", "upstairs", "Buzzsaw's Lamp", light(true, 30)),
        ("u-otto", "upstairs", "Skidmark's Nightlight", light(false, 15)),
        ("u-hall", "upstairs", "Hallway", light(false, 60)),
        ("u-bath", "upstairs", "Bathroom", light(false, 100)),
        ("y-string", "yard", "String Lights", light(false, 100)),
        ("y-back", "yard", "Back Door", lock),
        ("y-flood", "yard", "Floodlight", light(false, 100)),
    ];

    devices
        .into_iter()
        .map(|(id, room, name, state)| Device {
            id: id.to_owned(),
            room: room.to_owned(),
            name: name.to_owned(),
            flaky: id == "y-string",
            state,
        })
        .collect()
}
