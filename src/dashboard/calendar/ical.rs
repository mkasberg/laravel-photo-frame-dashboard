//! Reads the events of an iCalendar feed (RFC 5545), with repeating events expanded over a window.

use std::collections::{HashMap, HashSet};

use chrono::TimeZone as _;
use icalendar::{Calendar, CalendarComponent, Component, EventLike, Property};
use laravel::time::tz::TimeZone;
use laravel::time::{SignedDuration, Span, Timestamp, civil};

/// One occurrence of a feed's event.
#[derive(Debug, Clone, PartialEq)]
pub struct Occurrence {
    pub uid: String,
    pub title: String,
    pub start: Timestamp,
    pub end: Timestamp,
    pub all_day: bool,
    pub location: Option<String>,
    pub notes: Option<String>,
    pub travel_minutes: Option<u32>,
}

/// More than any family's calendar repeats in a window; guards against a runaway rule.
const MOST_PER_EVENT: u16 = 1_000;

/// The occurrences that overlap `from..until`. Dates and floating times are placed in `zone`.
pub fn occurrences(feed: &str, zone: &TimeZone, from: Timestamp, until: Timestamp) -> Result<Vec<Occurrence>, String> {
    let calendar: Calendar = feed.parse()?;
    let events: Vec<_> = calendar
        .components
        .iter()
        .filter_map(|component| match component {
            CalendarComponent::Event(event) => Some(event),
            _ => None,
        })
        .collect();

    // A moved or cancelled occurrence of a repeating event comes as its own event with a RECURRENCE-ID.
    let mut replaced: HashMap<&str, HashSet<When>> = HashMap::new();
    for event in &events {
        if let (Some(uid), Some(original)) = (event.get_uid(), event.properties().get("RECURRENCE-ID")) {
            replaced.entry(uid).or_default().extend(whens(original, zone));
        }
    }

    let mut occurrences = Vec::new();
    for event in events {
        if event.property_value("STATUS") == Some("CANCELLED") {
            continue;
        }
        let Some(start) = event
            .properties()
            .get("DTSTART")
            .and_then(|start| when(start.value(), start, zone))
        else {
            continue;
        };
        let uid = event.get_uid().unwrap_or_default();
        let length = Length::of(event, start, zone);
        let starts = match event.properties().get("RRULE") {
            Some(rule) if !event.properties().contains_key("RECURRENCE-ID") => {
                let skipped: HashSet<When> = event
                    .multi_properties()
                    .get("EXDATE")
                    .into_iter()
                    .flatten()
                    .flat_map(|exdate| whens(exdate, zone))
                    .chain(replaced.get(uid).into_iter().flatten().copied())
                    .collect();
                let extra = event.multi_properties().get("RDATE").into_iter().flatten();

                let dtstart = &event.properties()["DTSTART"];
                repeat(start, dtstart, rule.value(), zone, from - length.at_most(), until)
                    .into_iter()
                    .chain(extra.flat_map(|rdate| whens(rdate, zone)))
                    .filter(|start| !skipped.contains(start))
                    .collect()
            }
            _ => vec![start],
        };
        for start in starts {
            let (begins, ends) = length.span(start, zone);
            if begins < until && ends > from {
                occurrences.push(Occurrence {
                    uid: uid.to_owned(),
                    title: event
                        .get_summary()
                        .map(str::trim)
                        .filter(|title| !title.is_empty())
                        .unwrap_or("Busy")
                        .to_owned(),
                    start: begins,
                    end: ends,
                    all_day: matches!(start, When::Date(_)),
                    location: text(event.get_location()),
                    notes: text(event.get_description()),
                    travel_minutes: travel_minutes(event.property_value("X-APPLE-TRAVEL-DURATION")),
                });
            }
        }
    }

    Ok(occurrences)
}

/// When an event starts: a date for an all-day event, or an instant.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum When {
    Date(civil::Date),
    At(Timestamp),
}

impl When {
    fn instant(self, zone: &TimeZone) -> Timestamp {
        match self {
            When::Date(date) => date
                .to_zoned_datetime(zone.clone())
                .map(|midnight| midnight.timestamp())
                .unwrap_or_else(|_| {
                    date.to_zoned_datetime(TimeZone::UTC)
                        .expect("dates exist in UTC")
                        .timestamp()
                }),
            When::At(instant) => instant,
        }
    }
}

/// Every date or time in a property, which may list several (`EXDATE:20260101,20260108`).
fn whens(property: &Property, zone: &TimeZone) -> Vec<When> {
    property
        .value()
        .split(',')
        .filter_map(|value| when(value, property, zone))
        .collect()
}

fn when(value: &str, property: &Property, zone: &TimeZone) -> Option<When> {
    let value = value.trim();
    if value.len() == 8 {
        return civil::Date::strptime("%Y%m%d", value).ok().map(When::Date);
    }

    let (local, timezone) = match value.strip_suffix('Z') {
        Some(local) => (local, TimeZone::UTC),
        None => (value, timezone_of(property).unwrap_or_else(|| zone.clone())),
    };
    let local = civil::DateTime::strptime("%Y%m%dT%H%M%S", local).ok()?;

    local
        .to_zoned_datetime(timezone)
        .ok()
        .map(|zoned| When::At(zoned.timestamp()))
}

fn timezone_of(property: &Property) -> Option<TimeZone> {
    let name = property.params().get("TZID")?.value().trim_matches('"');

    TimeZone::get(name).ok()
}

/// How long each occurrence lasts: whole days for an all-day event, else a duration.
#[derive(Debug, Clone, Copy)]
enum Length {
    Days(i64),
    Exactly(SignedDuration),
}

impl Length {
    fn of(event: &icalendar::Event, start: When, zone: &TimeZone) -> Self {
        let end = event
            .properties()
            .get("DTEND")
            .and_then(|end| when(end.value(), end, zone));
        let duration = event
            .property_value("DURATION")
            .and_then(|duration| duration.parse::<Span>().ok());

        match (start, end, duration) {
            (When::Date(start), Some(When::Date(end)), _) => Length::Days((end - start).get_days().max(1).into()),
            (When::Date(_), _, Some(span)) => Length::Days(span.get_days().max(1).into()),
            (When::Date(_), _, None) => Length::Days(1),
            (When::At(start), Some(end), _) => Length::Exactly(end.instant(zone).duration_since(start)),
            (When::At(start), None, Some(span)) => start
                .checked_add(span)
                .map(|end| Length::Exactly(end.duration_since(start)))
                .unwrap_or(Length::Exactly(SignedDuration::ZERO)),
            (When::At(_), None, None) => Length::Exactly(SignedDuration::ZERO),
        }
    }

    fn span(self, start: When, zone: &TimeZone) -> (Timestamp, Timestamp) {
        let begins = start.instant(zone);
        let ends = match (self, start) {
            (Length::Days(days), When::Date(date)) => date
                .checked_add(Span::new().days(days))
                .map(|end| When::Date(end).instant(zone))
                .unwrap_or(begins),
            (Length::Days(days), When::At(_)) => begins + SignedDuration::from_hours(24 * days),
            (Length::Exactly(duration), _) => begins + duration,
        };

        (begins, ends.max(begins))
    }

    /// The longest an occurrence can be, so one that started before the window still counts.
    fn at_most(self) -> SignedDuration {
        match self {
            Length::Days(days) => SignedDuration::from_hours(24 * (days + 1)),
            Length::Exactly(duration) => duration.abs(),
        }
    }
}

/// The starts of a repeating event between `from` and `until`. All-day events repeat on dates, timed
/// ones in their own time zone, so a 9 AM class stays at 9 AM across daylight saving changes.
fn repeat(
    start: When,
    dtstart: &Property,
    rule: &str,
    zone: &TimeZone,
    from: Timestamp,
    until: Timestamp,
) -> Vec<When> {
    let dtstart = match start {
        When::Date(date) => format!("DTSTART:{}T000000Z", date.strftime("%Y%m%d")),
        When::At(instant) => {
            let local = dtstart.value().trim();
            let name = (!local.ends_with('Z'))
                .then(|| timezone_of(dtstart).unwrap_or_else(|| zone.clone()))
                .and_then(|timezone| timezone.iana_name().map(str::to_owned));
            match name {
                Some(name) => format!("DTSTART;TZID={name}:{local}"),
                None => format!("DTSTART:{}", instant.strftime("%Y%m%dT%H%M%SZ")),
            }
        }
    };
    let rule = until_in_utc(rule, matches!(start, When::Date(_)));
    let set = match format!("{dtstart}\nRRULE:{rule}").parse::<rrule::RRuleSet>() {
        Ok(set) => set,
        Err(error) => {
            tracing::warn!(%error, rule, "skipping the repeats of an event whose rule can't be read");
            return vec![start];
        }
    };

    // Dates repeat at midnight UTC, so widen the window by a day on each side and trim later.
    let after = rrule::Tz::UTC.timestamp_opt(from.as_second() - 86_400, 0).single();
    let before = rrule::Tz::UTC.timestamp_opt(until.as_second() + 86_400, 0).single();
    let (Some(after), Some(before)) = (after, before) else {
        return vec![start];
    };

    set.after(after.with_timezone(&rrule::Tz::UTC))
        .before(before.with_timezone(&rrule::Tz::UTC))
        .all(MOST_PER_EVENT)
        .dates
        .into_iter()
        .filter_map(|occurrence| match start {
            When::Date(_) => civil::Date::strptime("%Y%m%d", occurrence.format("%Y%m%d").to_string())
                .ok()
                .map(When::Date),
            When::At(_) => Timestamp::from_second(occurrence.timestamp()).ok().map(When::At),
        })
        .collect()
}

/// The rule with its UNTIL as a UTC time, as the repeat's start is written: Google ends all-day
/// repeats on a date (`UNTIL=20260629`), which counts as that midnight, or for a timed one, that whole day.
fn until_in_utc(rule: &str, all_day: bool) -> String {
    rule.split(';')
        .map(|part| match part.split_once('=') {
            Some(("UNTIL", until)) if until.len() == 8 && all_day => format!("UNTIL={until}T000000Z"),
            Some(("UNTIL", until)) if until.len() == 8 => format!("UNTIL={until}T235959Z"),
            Some(("UNTIL", until)) if all_day && !until.ends_with('Z') => format!("UNTIL={until}Z"),
            _ => part.to_owned(),
        })
        .collect::<Vec<_>>()
        .join(";")
}

fn text(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

/// Apple's travel time, as `PT15M`.
fn travel_minutes(value: Option<&str>) -> Option<u32> {
    let duration: SignedDuration = value?.parse().ok()?;

    u32::try_from(duration.as_mins()).ok().filter(|minutes| *minutes > 0)
}
