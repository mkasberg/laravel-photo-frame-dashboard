//! The data behind each area of the dashboard.
//!
//! Every module here owns one area (calendar, groceries, ...) and is the only place its data
//! comes from: the household's own services, never sample data. An area whose service isn't set up
//! or can't be reached says so, and the page shows that in its place.

pub mod calendar;
pub mod groceries;
pub mod home;
pub mod home_assistant;
pub mod people;
pub mod photos;
pub mod weather;

use laravel::prelude::*;
use laravel::time::tz::TimeZone;
use laravel::time::{Timestamp, ToSpan, civil};

use crate::config::Dashboard;

/// The cookie the page sets with the browser's IANA time zone.
pub const TIMEZONE_COOKIE: &str = "tz";

/// The current time: `laravel::now()`, unless `DASHBOARD_NOW` pins it.
pub fn now() -> Timestamp {
    laravel::config()
        .section::<Dashboard>()
        .now
        .as_deref()
        .map(|pinned| pinned.parse().expect("DASHBOARD_NOW is an RFC 3339 instant"))
        .unwrap_or_else(|| laravel::now().timestamp())
}

/// Today's date in the household's time zone, for laying out day-relative data.
#[derive(Debug, Clone)]
pub struct Today {
    pub timezone: TimeZone,
    pub date: civil::Date,
}

impl Today {
    pub fn for_request(request: &Request) -> Self {
        let configured = laravel::config().section::<Dashboard>().timezone.clone();
        let timezone = request
            .cookie(TIMEZONE_COOKIE)
            .and_then(|name| TimeZone::get(&name).ok())
            .or_else(|| TimeZone::get(&configured).ok())
            .unwrap_or(TimeZone::UTC);

        Self::in_timezone(timezone)
    }

    pub fn in_timezone(timezone: TimeZone) -> Self {
        let date = now().to_zoned_datetime(timezone.clone()).date();

        Self { timezone, date }
    }

    /// The date `days` from today.
    pub fn day(&self, days: i64) -> civil::Date {
        self.date.checked_add(days.days()).expect("dates stay within range")
    }

    /// The instant at `hour:minute` local time, `days` from today.
    pub fn at(&self, days: i64, hour: i8, minute: i8) -> Timestamp {
        self.day(days)
            .at(hour, minute, 0, 0)
            .to_zoned_datetime(self.timezone.clone())
            .expect("local times exist in the time zone")
            .timestamp()
    }

    /// The instant local midnight starts, `days` from today.
    pub fn midnight(&self, days: i64) -> Timestamp {
        self.at(days, 0, 0)
    }
}
