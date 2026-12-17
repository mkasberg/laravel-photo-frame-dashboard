//! The household calendar: each person's iCal feed, and the family's, from the household file.
//!
//! An event in several people's calendars (an invitation, say) shows once, for all of them. Events in
//! the family calendar belong to everyone. Feeds are fetched at most every five minutes.

mod ical;

use std::collections::HashMap;

use laravel::cache;
use laravel::http::client;
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::Serialize;

use super::Today;
use super::people::{self, Person};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub events: Vec<Event>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    pub title: String,
    pub people: Vec<String>,
    pub start: Timestamp,
    pub end: Timestamp,
    pub all_day: bool,
    pub location: Option<String>,
    /// From Apple Calendar's travel time, when an event has one.
    pub travel_minutes: Option<u32>,
    pub notes: Option<String>,
}

/// How far back and ahead of today the page can look.
const DAYS_BEFORE: i64 = 62;
const DAYS_AFTER: i64 = 185;

pub async fn schedule(today: &Today) -> laravel::Result<Schedule> {
    let household = people::household().await?;
    let (from, until) = (today.midnight(-DAYS_BEFORE), today.midnight(DAYS_AFTER));

    let mut events: Vec<Event> = Vec::new();
    let mut seen: HashMap<(String, Timestamp), usize> = HashMap::new();
    for (calendar, owners) in household.calendars() {
        let Some(feed) = feed(calendar).await else {
            continue;
        };
        let occurrences = match ical::occurrences(&feed, &today.timezone, from, until) {
            Ok(occurrences) => occurrences,
            Err(error) => {
                tracing::warn!(calendar = calendar.id, %error, "couldn't read the calendar");
                continue;
            }
        };

        for occurrence in occurrences {
            match seen.get(&(occurrence.uid.clone(), occurrence.start)) {
                Some(&index) if !occurrence.uid.is_empty() => events[index].people.extend(owners.iter().cloned()),
                _ => {
                    seen.insert((occurrence.uid.clone(), occurrence.start), events.len());
                    events.push(Event {
                        id: format!("{}/{}", occurrence.uid, occurrence.start.as_second()),
                        title: occurrence.title,
                        people: owners.clone(),
                        start: occurrence.start,
                        end: occurrence.end,
                        all_day: occurrence.all_day,
                        location: occurrence.location,
                        travel_minutes: occurrence.travel_minutes,
                        notes: occurrence.notes,
                    });
                }
            }
        }
    }

    let order: Vec<&str> = household.members.iter().map(|person| person.id.as_str()).collect();
    for event in &mut events {
        event
            .people
            .sort_by_key(|id| order.iter().position(|member| member == id));
        event.people.dedup();
    }
    events.sort_by(|a, b| (a.start, b.end, &a.title).cmp(&(b.start, a.end, &b.title)));

    Ok(Schedule { events })
}

/// A calendar's feed, fresh for five minutes; while its server is down, the last one fetched.
async fn feed(calendar: &Person) -> Option<String> {
    let url = calendar.calendar.clone()?;
    let key = format!("calendar:{}", calendar.id);
    let last_good = format!("calendar:{}:last-good", calendar.id);

    let fetched = cache::flexible(&key, 5.minutes(), 1.hour(), {
        let last_good = last_good.clone();
        async move || {
            let feed = fetch(&url).await?;
            cache::put(&last_good, &feed, 2.days()).await?;
            Ok(feed)
        }
    })
    .await;

    match fetched {
        Ok(feed) => Some(feed),
        Err(error) => {
            tracing::warn!(calendar = calendar.id, %error, "couldn't fetch the calendar");
            cache::get(&last_good).await.ok().flatten()
        }
    }
}

async fn fetch(url: &str) -> laravel::Result<String> {
    let response = client::get(url).timeout(15.seconds()).ensure_successful().await?;

    Ok(response.text().into_owned())
}
