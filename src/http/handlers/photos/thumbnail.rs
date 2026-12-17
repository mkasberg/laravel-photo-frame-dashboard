use laravel::prelude::*;

use crate::dashboard::photos::Size;

pub async fn show(Params(photo): Params<String>, request: Request) -> laravel::Result<Response> {
    super::image(&request, &photo, Size::Thumbnail).await
}
