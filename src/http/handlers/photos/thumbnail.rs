use laravel::prelude::*;

use crate::dashboard::photos::Size;

pub async fn show(Params(photo): Params<String>) -> laravel::Result<Response> {
    super::image(&photo, Size::Thumbnail).await
}
