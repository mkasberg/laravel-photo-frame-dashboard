use laravel::prelude::*;
use laravel::validation::invalid;

use crate::dashboard::groceries::{self, ItemChanges};

#[laravel::input]
#[validate(anyone)]
pub struct NewItem {
    #[validate(required, max_length(80))]
    pub name: String,
    /// The `todo` list to add it to.
    #[validate(required, max_length(255))]
    pub store: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct ItemUpdate {
    #[validate(min_value(1), max_value(99))]
    pub quantity: Option<u32>,
    pub done: Option<bool>,
}

pub async fn store(Valid(input): Valid<NewItem>) -> laravel::Result<Redirect> {
    if let Err(refusal) = groceries::add(&input.name, &input.store).await? {
        invalid!(refusal.field() => refusal.to_string());
    }

    Ok(Redirect::back())
}

pub async fn update(Params(id): Params<String>, Valid(input): Valid<ItemUpdate>) -> laravel::Result<Redirect> {
    let changes = ItemChanges {
        quantity: input.quantity,
        done: input.done,
    };
    if let Err(refusal) = groceries::update(&id, changes).await?.or_abort(404)? {
        invalid!(refusal.field() => refusal.to_string());
    }

    Ok(Redirect::back())
}
