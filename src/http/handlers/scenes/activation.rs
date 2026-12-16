use laravel::prelude::*;

use crate::dashboard::home::Home;

pub async fn store(Params(scene): Params<String>, home: Inject<Home>) -> laravel::Result<Redirect> {
    home.activate_scene(&scene).await?.or_abort(404)?;

    Ok(Redirect::back())
}
