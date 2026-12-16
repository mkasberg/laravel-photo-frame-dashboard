use laravel::inertia::{self, Page, props};
use laravel::prelude::*;

use crate::dashboard::calendar::Calendar;
use crate::dashboard::chores::Chores;
use crate::dashboard::groceries::Groceries;
use crate::dashboard::home::Home;
use crate::dashboard::{Today, agents, people, photos, weather};

pub async fn show(request: Request) -> laravel::Result<Page> {
    let today = Today::for_request(&request);
    let (calendar_today, weather_today, photos_today) = (today.clone(), today.clone(), today);

    Ok(inertia::render(
        "Dashboard",
        props! {
            people => inertia::lazy(async || people::household().await),
            calendar => inertia::lazy(async move || laravel::resolve::<Calendar>().await?.events(&calendar_today).await),
            chores => inertia::lazy(async || laravel::resolve::<Chores>().await?.board().await),
            groceries => inertia::lazy(async || laravel::resolve::<Groceries>().await?.list().await),
            homeControl => inertia::lazy(async || laravel::resolve::<Home>().await?.snapshot().await),
            weather => inertia::lazy(async move || weather::forecast(&weather_today).await),
            photos => inertia::lazy(async move || photos::library(&photos_today).await),
            agents => inertia::lazy(async || agents::usage().await),
        },
    ))
}
