pub mod thumbnail;

use laravel::prelude::*;

use crate::dashboard::photos::{self, Size};

pub async fn show(Params(photo): Params<String>) -> laravel::Result<Response> {
    image(&photo, Size::Preview).await
}

/// One of the frame's photos, kept by its browser for a month: a photo's image never changes.
pub(super) async fn image(photo: &str, size: Size) -> laravel::Result<Response> {
    let path = photos::image(photo, size).await?.or_abort(404)?;

    Ok(laravel::storage::response(&path)?
        .with_header("cache-control", "public, max-age=2592000, immutable")
        .into_response())
}
