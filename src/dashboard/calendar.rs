//! The household calendar.
//!
//! Sample events are generated around today on every request; only events added through the app are
//! kept in memory. To use a real calendar, fetch events from your provider or a model in `events` and
//! store new ones in `add` and `remove`.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};

use laravel::container::singleton;
use laravel::time::Timestamp;
use serde::Serialize;

use super::Today;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub events: Vec<Event>,
    /// Extra busy-day events the page can layer on to demo an overloaded day.
    pub demo_extras: Vec<Event>,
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
    pub travel_minutes: Option<u32>,
    pub notes: Option<String>,
}

pub struct Calendar {
    added: Mutex<Vec<Event>>,
    last_id: AtomicU32,
}

#[singleton]
async fn calendar() -> laravel::Result<Calendar> {
    Ok(Calendar {
        added: Mutex::new(Vec::new()),
        last_id: AtomicU32::new(0),
    })
}

impl Calendar {
    /// The sample events laid out around `today`, followed by the ones added through the app.
    pub async fn events(&self, today: &Today) -> laravel::Result<Schedule> {
        let (mut events, demo_extras) = sample(today);
        events.extend(self.added.lock().unwrap().iter().cloned());

        Ok(Schedule { events, demo_extras })
    }

    pub async fn add(
        &self,
        title: &str,
        people: Vec<String>,
        start: Timestamp,
        end: Timestamp,
    ) -> laravel::Result<Event> {
        let event = Event {
            id: format!("a{}", self.last_id.fetch_add(1, Ordering::Relaxed) + 1),
            title: title.to_owned(),
            people,
            start,
            end,
            all_day: false,
            location: None,
            travel_minutes: None,
            notes: None,
        };
        self.added.lock().unwrap().push(event.clone());

        Ok(event)
    }

    /// Removes an added event; sample events can't be removed, so they return `false` like unknown ids.
    pub async fn remove(&self, id: &str) -> laravel::Result<bool> {
        let mut added = self.added.lock().unwrap();
        let before = added.len();
        added.retain(|event| event.id != id);

        Ok(before - added.len() > 0)
    }
}

const ALL: [&str; 4] = ["wes", "claudia", "buzzsaw", "skidmark"];

/// Hands out sample events with sequential ids, in the order the demo defines them.
struct Sampler<'a> {
    today: &'a Today,
    count: u32,
}

impl Sampler<'_> {
    fn timed(&mut self, day: i64, start: &str, end: &str, title: &str, people: &[&str]) -> Event {
        let (start, end) = (self.clock(day, start), self.clock(day, end));

        self.event(title, people, start, end, false)
    }

    fn all_day(&mut self, day: i64, days: i64, title: &str, people: &[&str]) -> Event {
        let (start, end) = (self.today.midnight(day), self.today.midnight(day + days));

        self.event(title, people, start, end, true)
    }

    fn clock(&self, day: i64, time: &str) -> Timestamp {
        let (hour, minute) = time.split_once(':').expect("sample times are HH:MM");

        self.today.at(day, hour.parse().unwrap(), minute.parse().unwrap())
    }

    fn event(&mut self, title: &str, people: &[&str], start: Timestamp, end: Timestamp, all_day: bool) -> Event {
        self.count += 1;

        Event {
            id: format!("s{}", self.count),
            title: title.to_owned(),
            people: people.iter().map(|person| person.to_string()).collect(),
            start,
            end,
            all_day,
            location: None,
            travel_minutes: None,
            notes: None,
        }
    }
}

impl Event {
    fn at(mut self, location: &str) -> Self {
        self.location = Some(location.to_owned());
        self
    }

    fn travel(mut self, minutes: u32) -> Self {
        self.travel_minutes = Some(minutes);
        self
    }

    fn notes(mut self, notes: &str) -> Self {
        self.notes = Some(notes.to_owned());
        self
    }
}

/// The week ahead by hand, recurring events for the months around it, and the busy-day extras.
fn sample(today: &Today) -> (Vec<Event>, Vec<Event>) {
    let mut s = Sampler { today, count: 0 };

    let mut events = vec![
        // Today
        s.all_day(0, 1, "Pajama Day at school", &["skidmark"]),
        s.all_day(0, 1, "Garbage + recycling night", &ALL),
        s.timed(0, "07:00", "07:45", "Gym", &["claudia"]).at("Iron Works"),
        s.timed(0, "08:15", "08:40", "School drop-off", &["wes"])
            .travel(10)
            .at("Parkdale Elementary"),
        s.timed(0, "09:30", "10:30", "Design review", &["claudia"])
            .at("Office · Room 4B"),
        s.timed(0, "12:00", "12:45", "Dentist", &["buzzsaw", "claudia"])
            .travel(15)
            .at("Bright Smiles Dental"),
        s.timed(0, "13:00", "14:00", "Lunch with Sam", &["wes"])
            .at("Café Rustica"),
        s.timed(0, "15:45", "16:30", "Piano lesson", &["skidmark"])
            .travel(12)
            .at("Ms. Park's Studio")
            .notes("Bring the blue theory book."),
        s.timed(0, "16:05", "16:30", "Drive Buzzsaw to soccer", &["claudia"]),
        s.timed(0, "16:25", "16:50", "Pick up Skidmark", &["claudia"])
            .at("Ms. Park's Studio"),
        s.timed(0, "16:30", "18:00", "Soccer practice", &["buzzsaw"])
            .travel(20)
            .at("Lakeshore Fields")
            .notes("Shin guards + water bottle. Rain likely — pack a jacket."),
        s.timed(0, "17:00", "17:30", "Parent–teacher call", &["wes", "claudia"])
            .at("Zoom"),
        s.timed(0, "18:30", "19:30", "Dinner at Nonna's", &ALL)
            .travel(20)
            .at("Nonna's")
            .notes("Bring the lemon cake."),
        s.timed(0, "20:00", "20:30", "Bath + books", &["skidmark"]),
        // Tomorrow through the next six days
        s.all_day(1, 3, "Wes in Montréal", &["wes"]).at("Hotel William Gray"),
        s.timed(1, "07:00", "07:45", "Gym", &["claudia"]).at("Iron Works"),
        s.timed(1, "08:15", "08:40", "School drop-off", &["claudia"]).travel(10),
        s.timed(1, "10:30", "11:15", "Vet — Biscuit", &["claudia"])
            .travel(10)
            .at("Riverdale Animal Clinic"),
        s.timed(1, "15:30", "16:30", "Art club", &["buzzsaw"]).at("School"),
        s.timed(1, "16:00", "18:00", "Playdate with Leo", &["skidmark"])
            .travel(8)
            .at("Leo's house"),
        s.timed(1, "19:00", "21:00", "Book club", &["claudia"])
            .travel(10)
            .at("Priya's"),
        s.timed(2, "09:00", "14:00", "Science Centre trip", &["skidmark"])
            .at("Ontario Science Centre"),
        s.timed(2, "13:00", "13:45", "Haircuts", &["buzzsaw", "skidmark"])
            .travel(10)
            .at("Snip Snip Kids"),
        s.timed(2, "16:30", "18:00", "Soccer practice", &["buzzsaw"])
            .travel(20)
            .at("Lakeshore Fields"),
        s.timed(2, "18:00", "19:30", "Pizza night", &ALL),
        s.timed(3, "10:00", "10:45", "Swim lessons", &["skidmark"])
            .travel(12)
            .at("Wellesley Pool"),
        s.timed(3, "11:00", "12:00", "Grocery run", &["claudia"]),
        s.timed(3, "13:00", "15:30", "Zoe's birthday party", &["buzzsaw"])
            .travel(15)
            .at("Pottery Place"),
        s.timed(3, "19:00", "21:00", "Movie night", &ALL),
        s.timed(4, "10:30", "12:00", "Sunday brunch", &ALL)
            .travel(15)
            .at("Lady Marmalade"),
        s.timed(4, "17:05", "18:20", "Flight home · AC 418", &["wes"])
            .at("YUL → YYZ"),
        s.timed(5, "07:00", "07:45", "Gym", &["claudia"]),
        s.timed(5, "15:45", "16:30", "Piano lesson", &["skidmark"]).travel(12),
        s.timed(5, "16:30", "18:00", "Soccer practice", &["buzzsaw"]).travel(20),
        s.timed(5, "19:00", "20:00", "Yoga", &["claudia"]),
        s.all_day(6, 2, "Grandma visits", &ALL),
        s.timed(6, "09:00", "09:45", "Dentist", &["skidmark"])
            .travel(15)
            .at("Bright Smiles Dental"),
        s.timed(6, "16:30", "18:00", "Soccer practice", &["buzzsaw"]).travel(20),
    ];

    // Background recurring events so the month view has texture
    for day in -40..=45_i64 {
        if (0..=6).contains(&day) {
            continue;
        }

        match today.day(day).weekday().to_sunday_zero_offset() {
            1 => events.push(s.timed(day, "15:45", "16:30", "Piano lesson", &["skidmark"])),
            2 | 4 => events.push(s.timed(day, "16:30", "18:00", "Soccer practice", &["buzzsaw"])),
            3 => events.push(s.timed(day, "19:00", "20:00", "Yoga", &["claudia"])),
            6 => events.push(s.timed(day, "10:00", "10:45", "Swim lessons", &["skidmark"])),
            0 => events.push(s.timed(day, "17:30", "19:30", "Dinner at Nonna's", &ALL)),
            5 if day % 2 == 0 => events.push(s.timed(day, "18:00", "19:30", "Pizza night", &ALL)),
            _ => {}
        }
        if day % 9 == 0 {
            events.push(s.timed(day, "12:00", "13:00", "Lunch meeting", &["wes"]));
        }
        if day % 11 == 0 {
            events.push(s.timed(day, "09:00", "10:00", "Doctor", &["claudia"]));
        }
    }
    events.push(s.all_day(12, 1, "Buzzsaw's birthday 🎂", &ALL));
    events.push(s.all_day(-8, 3, "Cottage weekend", &ALL));

    let extras = vec![
        s.timed(0, "10:00", "11:00", "Plumber window", &["claudia"]),
        s.timed(0, "11:00", "11:30", "Call with bank", &["wes"]),
        s.timed(0, "14:30", "15:30", "Library volunteer", &["claudia"]),
        s.timed(0, "15:30", "16:00", "Snack prep", &["buzzsaw"]),
        s.timed(0, "16:00", "16:45", "Math tutor", &["skidmark"]),
        s.timed(0, "16:15", "17:00", "Swim make-up", &["skidmark"]).travel(10),
        s.timed(0, "19:45", "20:30", "Bake sale prep", &["buzzsaw", "claudia"]),
        s.timed(0, "20:30", "21:30", "Hockey", &["wes"]).travel(15),
    ];

    (events, extras)
}
