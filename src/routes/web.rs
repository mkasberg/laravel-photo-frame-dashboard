use laravel::prelude::*;
use laravel::routing::resource;

use crate::http::handlers::{
    checked_groceries, chores, climate, dashboard, device_states, devices, events, groceries, media, photos, scenes,
};

pub fn routes(route: &mut Router) {
    route.get("/", dashboard::show);

    resource!(groceries::{store, update});
    resource!(checked_groceries).single();

    resource!(events::{store, destroy});
    resource!(chores::completion).single();

    resource!(devices::{update});
    resource!(device_states).single();
    resource!(scenes::activation).single();
    resource!(climate).single();
    resource!(media).single();

    resource!(photos::{show});
    resource!(photos::thumbnail).single();

    route.fallback(async || laravel::abort(404));
}
