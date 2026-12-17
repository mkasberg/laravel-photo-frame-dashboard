//! The family photos shown on the frame: the favourites in Immich, or sample photos without it.
//!
//! The frame never talks to Immich. The list is kept for a day, and each image is fetched once, kept
//! on the local disk and served from there, so the frame needs no key and the NAS can sleep.

use laravel::cache;
use laravel::http::client::{self, PendingRequest};
use laravel::prelude::*;
use laravel::storage;
use laravel::time::civil::Date;
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::Today;
use crate::config::services::Immich;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Photo {
    pub id: String,
    pub url: String,
    pub thumbnail_url: String,
    pub orientation: Orientation,
    pub taken_on: Date,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Orientation {
    Landscape,
    Portrait,
}

use Orientation::{Landscape, Portrait};

/// The sizes Immich keeps of every photo: `Preview` fills the screen, `Thumbnail` backs the blurred fill.
#[derive(Debug, Clone, Copy)]
pub enum Size {
    Preview,
    Thumbnail,
}

const LIBRARY: &str = "photos:library";

/// Kept for a month, so an Immich outage shows the last favourites rather than an error.
const LAST_GOOD: &str = "photos:last-good";

pub async fn library(today: &Today) -> laravel::Result<Vec<Photo>> {
    let Some(immich) = immich() else {
        return Ok(sample(today));
    };

    // Fresh for a day; after that the frame's next poll refreshes it in the background...
    let fetched = cache::flexible(LIBRARY, 24.hours(), 48.hours(), async move || {
        let photos = favorites(&immich).await?;
        cache::put(LAST_GOOD, &photos, 30.days()).await?;
        Ok(photos)
    })
    .await;

    match fetched {
        Ok(photos) => Ok(photos),
        Err(error) => {
            tracing::warn!(%error, "couldn't fetch the favourites from Immich");
            cache::get(LAST_GOOD).await?.ok_or(error)
        }
    }
}

/// Where `id`'s image is kept on the local disk, fetching it from Immich the first time. `None` for a
/// photo the frame doesn't show, so this never hands out the rest of the library.
pub async fn image(today: &Today, id: &str, size: Size) -> laravel::Result<Option<String>> {
    let Some(immich) = immich() else {
        return Ok(None);
    };
    if !library(today).await?.iter().any(|photo| photo.id == id) {
        return Ok(None);
    }

    let name = size.name();
    for extension in EXTENSIONS.iter().map(|(_, extension)| extension) {
        let path = format!("photos/{id}/{name}.{extension}");
        if storage::exists(&path).await? {
            return Ok(Some(path));
        }
    }

    let response = immich
        .get("/api/assets/{id}/thumbnail")
        .url_parameters([("id", id)])
        .query([("size", name)])
        .timeout(30.seconds())
        .await?;
    let content_type = response.header("content-type").unwrap_or_default();
    let (_, extension) = EXTENSIONS
        .iter()
        .find(|(mime, _)| content_type.starts_with(mime))
        .ok_or_else(|| laravel::Error::msg(format!("Immich sent a {content_type} image")))?;

    let path = format!("photos/{id}/{name}.{extension}");
    storage::put(&path, response.bytes()).await?;

    Ok(Some(path))
}

/// The image types Immich makes its previews and thumbnails in, depending on its settings.
const EXTENSIONS: [(&str, &str); 2] = [("image/jpeg", "jpg"), ("image/webp", "webp")];

impl Size {
    fn name(self) -> &'static str {
        match self {
            Size::Preview => "preview",
            Size::Thumbnail => "thumbnail",
        }
    }
}

fn immich() -> Option<PendingRequest> {
    let config = laravel::config();
    let immich = config.section::<Immich>();
    let set = |value: &Option<String>| value.clone().filter(|value| !value.trim().is_empty());
    let (url, key) = (set(&immich.url)?, set(&immich.api_key)?);

    Some(
        client::base_url(url.trim_end_matches('/'))
            .header("x-api-key", key)
            .accept_json()
            .ensure_successful(),
    )
}

async fn favorites(immich: &PendingRequest) -> laravel::Result<Vec<Photo>> {
    let mut photos = Vec::new();
    let mut page = Some(1);

    while let Some(number) = page {
        let search: Search = immich
            .post("/api/search/metadata")
            .json(json!({ "isFavorite": true, "type": "IMAGE", "size": 1000, "page": number }))
            .await?
            .json()?;
        photos.extend(search.assets.items.into_iter().filter_map(Asset::into_photo));
        page = search.assets.next_page.and_then(|next| next.parse::<u32>().ok());
    }

    Ok(photos)
}

#[derive(Debug, Deserialize)]
struct Search {
    assets: Assets,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Assets {
    items: Vec<Asset>,
    next_page: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Asset {
    id: String,
    /// The wall-clock time where it was taken, written as if it were UTC, like `2026-12-09T13:41:42.000Z`.
    local_date_time: String,
    /// Already turned upright, unlike the EXIF size.
    width: Option<u32>,
    height: Option<u32>,
}

impl Asset {
    fn into_photo(self) -> Option<Photo> {
        let taken_on = self.local_date_time.get(..10)?.parse().ok()?;
        let orientation = match (self.width, self.height) {
            (Some(width), Some(height)) if width < height => Portrait,
            _ => Landscape,
        };

        Some(Photo {
            url: format!("/photos/{}", self.id),
            thumbnail_url: format!("/photos/{}/thumbnail", self.id),
            id: self.id,
            orientation,
            taken_on,
        })
    }
}

/// The demo's photos, in `public/images/photos`.
fn sample(today: &Today) -> Vec<Photo> {
    let on = |year, month, day| Date::new(year, month, day).expect("sample dates exist");
    let on_this_day = |year| Date::new(year, today.date.month(), today.date.day()).unwrap_or_else(|_| on(year, 2, 28));

    let photos = [
        ("tofino-surf", Landscape, on_this_day(2021)),
        ("cottage-dock", Landscape, on(2023, 8, 12)),
        ("maya-kite", Portrait, on(2024, 5, 19)),
        ("otto-kite", Portrait, on(2024, 5, 19)),
        ("autumn-walk", Landscape, on(2022, 10, 9)),
        ("birthday-cake", Portrait, on(2025, 10, 12)),
        ("candles-lit", Portrait, on(2025, 10, 12)),
        ("mountain-lake", Landscape, on_this_day(2019)),
        ("snow-day", Landscape, on(2024, 1, 21)),
        ("beach-dunes", Landscape, on(2023, 7, 2)),
        ("city-night", Landscape, on(2022, 12, 18)),
        ("garden-bloom", Portrait, on(2025, 6, 8)),
        ("tomato-haul", Portrait, on(2025, 6, 8)),
        ("road-trip", Landscape, on(2024, 8, 4)),
        ("campfire", Landscape, on(2024, 8, 6)),
        ("forest-path", Landscape, on(2020, 9, 26)),
        ("pancakes", Portrait, on(2026, 3, 14)),
        ("sugar-shack", Portrait, on(2026, 3, 14)),
        ("harbour-sail", Landscape, on(2025, 7, 19)),
        ("pumpkins", Landscape, on(2025, 10, 25)),
    ];

    photos
        .into_iter()
        .map(|(seed, orientation, taken_on)| Photo {
            id: seed.to_owned(),
            url: format!("/images/photos/{seed}.jpg"),
            thumbnail_url: format!("/images/photos/{seed}-sm.jpg"),
            orientation,
            taken_on,
        })
        .collect()
}
