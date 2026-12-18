use laravel::prelude::*;
use laravel::validation::invalid;

use crate::dashboard::groceries;

pub async fn destroy() -> laravel::Result<Redirect> {
    if let Err(refusal) = groceries::clear_checked().await? {
        invalid!(refusal.field() => refusal.to_string());
    }

    Ok(Redirect::back())
}
