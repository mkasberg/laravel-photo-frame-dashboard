//! The family photo library shown on the frame.
//!
//! Sample data only; the images live in `public/images/photos`. To use a real library, list it from your
//! photo service or a model in `library`, keeping `url` and `thumbnail_url` pointing at servable images.

use laravel::time::civil::Date;
use serde::Serialize;

use super::Today;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    pub id: String,
    pub url: String,
    pub thumbnail_url: String,
    pub orientation: Orientation,
    pub taken_on: Date,
    pub place: String,
    /// The id of the household member who shared it.
    pub shared_by: String,
    pub album: String,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Orientation {
    Landscape,
    Portrait,
}

use Orientation::{Landscape, Portrait};

pub async fn library(today: &Today) -> laravel::Result<Vec<Photo>> {
    let on = |year, month, day| Date::new(year, month, day).expect("sample dates exist");
    let on_this_day = |year| Date::new(year, today.date.month(), today.date.day()).unwrap_or_else(|_| on(year, 2, 28));

    let photos = [
        (
            "tofino-surf",
            Landscape,
            on_this_day(2021),
            "Tofino, BC",
            "claudia",
            "tofino",
        ),
        (
            "cottage-dock",
            Landscape,
            on(2023, 8, 12),
            "Lake of Bays",
            "wes",
            "cottage",
        ),
        (
            "maya-kite",
            Portrait,
            on(2024, 5, 19),
            "Humber Bay Park",
            "claudia",
            "spring24",
        ),
        (
            "otto-kite",
            Portrait,
            on(2024, 5, 19),
            "Humber Bay Park",
            "wes",
            "spring24",
        ),
        ("autumn-walk", Landscape, on(2022, 10, 9), "High Park", "wes", "fall22"),
        ("birthday-cake", Portrait, on(2025, 10, 12), "Home", "claudia", "bday25"),
        ("candles-lit", Portrait, on(2025, 10, 12), "Home", "wes", "bday25"),
        (
            "mountain-lake",
            Landscape,
            on_this_day(2019),
            "Banff, AB",
            "wes",
            "banff",
        ),
        (
            "snow-day",
            Landscape,
            on(2024, 1, 21),
            "Riverdale Hill",
            "claudia",
            "winter24",
        ),
        (
            "beach-dunes",
            Landscape,
            on(2023, 7, 2),
            "Sandbanks",
            "buzzsaw",
            "sandbanks",
        ),
        (
            "city-night",
            Landscape,
            on(2022, 12, 18),
            "Nathan Phillips Sq.",
            "claudia",
            "xmas22",
        ),
        (
            "garden-bloom",
            Portrait,
            on(2025, 6, 8),
            "Backyard",
            "skidmark",
            "garden",
        ),
        ("tomato-haul", Portrait, on(2025, 6, 8), "Backyard", "buzzsaw", "garden"),
        ("road-trip", Landscape, on(2024, 8, 4), "Cabot Trail, NS", "wes", "ns"),
        ("campfire", Landscape, on(2024, 8, 6), "Cape Breton", "claudia", "ns"),
        (
            "forest-path",
            Landscape,
            on(2020, 9, 26),
            "Algonquin",
            "wes",
            "algonquin",
        ),
        ("pancakes", Portrait, on(2026, 3, 14), "Home", "buzzsaw", "pancakes"),
        (
            "sugar-shack",
            Portrait,
            on(2026, 3, 14),
            "Sugar Shack",
            "claudia",
            "pancakes",
        ),
        (
            "harbour-sail",
            Landscape,
            on(2025, 7, 19),
            "Toronto Harbour",
            "skidmark",
            "sail",
        ),
        (
            "pumpkins",
            Landscape,
            on(2025, 10, 25),
            "Chudleigh's",
            "buzzsaw",
            "fall25",
        ),
    ];

    Ok(photos
        .into_iter()
        .map(|(seed, orientation, taken_on, place, shared_by, album)| Photo {
            id: seed.to_owned(),
            url: format!("/images/photos/{seed}.jpg"),
            thumbnail_url: format!("/images/photos/{seed}-sm.jpg"),
            orientation,
            taken_on,
            place: place.to_owned(),
            shared_by: shared_by.to_owned(),
            album: album.to_owned(),
        })
        .collect())
}
