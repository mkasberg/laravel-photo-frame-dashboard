use laravel::prelude::*;

use crate::dashboard::groceries::Groceries;

pub async fn destroy(groceries: Inject<Groceries>) -> laravel::Result<Redirect> {
    groceries.clear_checked().await?;

    Ok(Redirect::back())
}
