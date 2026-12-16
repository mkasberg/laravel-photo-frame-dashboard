use laravel::prelude::*;

use crate::dashboard::home::Home;

#[laravel::input]
#[validate(anyone)]
pub struct MediaUpdate {
    pub playing: Option<bool>,
    #[validate(max_value(100))]
    pub volume: Option<u8>,
}

pub async fn update(home: Inject<Home>, Valid(input): Valid<MediaUpdate>) -> laravel::Result<Redirect> {
    home.update_media(input.playing, input.volume).await?;

    Ok(Redirect::back())
}
