use laravel::prelude::*;

use crate::dashboard::groceries::{Groceries, ItemChanges};

#[laravel::input]
#[validate(anyone)]
pub struct NewItem {
    #[validate(required, max_length(80))]
    pub name: String,
    #[validate(required, max_length(40))]
    pub store: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct ItemUpdate {
    #[validate(min_value(1), max_value(99))]
    pub quantity: Option<u32>,
    pub done: Option<bool>,
}

pub async fn store(groceries: Inject<Groceries>, Valid(input): Valid<NewItem>) -> laravel::Result<Redirect> {
    groceries.add(&input.name, &input.store).await?;

    Ok(Redirect::back())
}

pub async fn update(
    Params(id): Params<u64>,
    groceries: Inject<Groceries>,
    Valid(input): Valid<ItemUpdate>,
) -> laravel::Result<Redirect> {
    let changes = ItemChanges {
        quantity: input.quantity,
        done: input.done,
    };
    groceries.update(id, changes).await?.or_abort(404)?;

    Ok(Redirect::back())
}
