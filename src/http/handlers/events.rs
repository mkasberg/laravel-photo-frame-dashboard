use laravel::prelude::*;
use laravel::time::Timestamp;

use laravel::validation::invalid;

use crate::dashboard::calendar::Calendar;
use crate::dashboard::people;

#[laravel::input]
#[validate(anyone)]
pub struct NewEvent {
    #[validate(required, max_length(120))]
    pub title: String,
    #[validate(required, min_items(1))]
    pub people: Vec<String>,
    #[validate(required)]
    pub start: Timestamp,
    #[validate(required, after(start))]
    pub end: Timestamp,
}

pub async fn store(calendar: Inject<Calendar>, Valid(input): Valid<NewEvent>) -> laravel::Result<Redirect> {
    let household = people::household().await?;
    if let Some(index) = input
        .people
        .iter()
        .position(|id| !household.members.iter().any(|person| &person.id == id))
    {
        invalid!(format!("people.{index}") => "Pick someone from the household.");
    }

    calendar.add(&input.title, input.people, input.start, input.end).await?;

    Ok(Redirect::back())
}

pub async fn destroy(Params(id): Params<String>, calendar: Inject<Calendar>) -> laravel::Result<Redirect> {
    calendar.remove(&id).await?.then_some(()).or_abort(404)?;

    Ok(Redirect::back())
}
