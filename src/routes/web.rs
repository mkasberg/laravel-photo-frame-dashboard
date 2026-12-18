use laravel::prelude::*;
use laravel::routing::resource;

use crate::http::handlers::{checked_groceries, climate, dashboard, groceries, photos};

pub fn routes(route: &mut Router) {
    route.get("/", dashboard::show);

    resource!(groceries::{store, update});
    resource!(checked_groceries).single();

    resource!(climate).single();

    resource!(photos::{show});
    resource!(photos::thumbnail).single();

    route.fallback(async || laravel::abort(404));
}
