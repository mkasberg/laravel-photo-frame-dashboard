//! Daily routines, the chores in them, and the kids' star tallies.
//!
//! Sample data lives in memory and resets when the server restarts. To keep chores in the database,
//! replace `Chores`' fields and method bodies with model queries; the signatures can stay.

use std::collections::BTreeMap;
use std::sync::Mutex;

use laravel::container::singleton;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChoreBoard {
    pub routines: Vec<Routine>,
    pub items: Vec<Chore>,
    /// Stars earned so far, by the id of each person who earns them.
    pub stars: BTreeMap<String, u32>,
    /// Whether each person finished all their chores, Monday through Sunday.
    pub week: BTreeMap<String, Vec<bool>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: String,
    pub name: String,
    pub range: String,
    pub from_hour: u8,
    pub to_hour: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chore {
    pub id: u64,
    pub routine: String,
    /// A person id, or `any` for a chore anyone may do.
    pub assignee: String,
    pub title: String,
    pub emoji: String,
    pub stars: u32,
    pub done: bool,
    pub done_by: Option<String>,
    pub overdue: bool,
}

pub struct Chores {
    items: Mutex<Vec<Chore>>,
    stars: Mutex<BTreeMap<String, u32>>,
}

#[singleton]
async fn chores() -> laravel::Result<Chores> {
    let stars = BTreeMap::from([("buzzsaw".to_owned(), 42), ("skidmark".to_owned(), 57)]);

    Ok(Chores {
        items: Mutex::new(sample_items()),
        stars: Mutex::new(stars),
    })
}

impl Chores {
    pub async fn board(&self) -> laravel::Result<ChoreBoard> {
        Ok(ChoreBoard {
            routines: routines(),
            items: self.items.lock().unwrap().clone(),
            stars: self.stars.lock().unwrap().clone(),
            week: week(),
        })
    }

    /// Marks the chore done by `by` and pays out its stars. A chore already done is left as it is.
    /// Returns `None` when there's no such chore.
    pub async fn complete(&self, id: u64, by: Option<String>) -> laravel::Result<Option<Chore>> {
        let mut items = self.items.lock().unwrap();
        let Some(chore) = items.iter_mut().find(|chore| chore.id == id) else {
            return Ok(None);
        };

        if !chore.done {
            let mut stars = self.stars.lock().unwrap();
            chore.done = true;
            chore.done_by = by;

            if let Some(earner) = earner(chore, &stars) {
                *stars.entry(earner).or_default() += chore.stars;
            }
        }

        Ok(Some(chore.clone()))
    }

    /// Marks the chore not done and takes back the stars it paid. Returns `None` when there's no such chore.
    pub async fn undo(&self, id: u64) -> laravel::Result<Option<Chore>> {
        let mut items = self.items.lock().unwrap();
        let Some(chore) = items.iter_mut().find(|chore| chore.id == id) else {
            return Ok(None);
        };

        if chore.done {
            let mut stars = self.stars.lock().unwrap();

            if let Some(earner) = earner(chore, &stars) {
                let tally = stars.entry(earner).or_default();
                *tally = tally.saturating_sub(chore.stars);
            }
            chore.done = false;
            chore.done_by = None;
        }

        Ok(Some(chore.clone()))
    }
}

/// Who gets the chore's stars: its assignee, or whoever did it when anyone could. Only people who
/// keep a star tally earn any.
fn earner(chore: &Chore, stars: &BTreeMap<String, u32>) -> Option<String> {
    [Some(&chore.assignee), chore.done_by.as_ref()]
        .into_iter()
        .flatten()
        .find(|person| stars.contains_key(*person))
        .cloned()
}

fn routines() -> Vec<Routine> {
    [
        ("morning", "Morning", "6 – 11 AM", 0, 11),
        ("after", "After school", "11 AM – 5 PM", 11, 17),
        ("evening", "Evening", "5 – 10 PM", 17, 24),
    ]
    .into_iter()
    .map(|(id, name, range, from_hour, to_hour)| Routine {
        id: id.to_owned(),
        name: name.to_owned(),
        range: range.to_owned(),
        from_hour,
        to_hour,
    })
    .collect()
}

fn week() -> BTreeMap<String, Vec<bool>> {
    let days = |days: [u8; 7]| days.iter().map(|day| *day == 1).collect();

    BTreeMap::from([
        ("buzzsaw".to_owned(), days([1, 1, 0, 1, 1, 0, 1])),
        ("skidmark".to_owned(), days([1, 0, 1, 1, 1, 1, 0])),
    ])
}

/// A chore as the sample lists it: assignee, title, emoji, stars, done.
type Row = (&'static str, &'static str, &'static str, u32, bool);

fn sample_items() -> Vec<Chore> {
    let morning: (&str, &[Row]) = (
        "morning",
        &[
            ("buzzsaw", "Make bed", "🛏️", 1, true),
            ("buzzsaw", "Brush teeth", "🪥", 1, true),
            ("buzzsaw", "Pack backpack", "🎒", 1, true),
            ("skidmark", "Make bed", "🛏️", 1, true),
            ("skidmark", "Brush teeth", "🪥", 1, true),
            ("skidmark", "Get dressed", "👕", 1, false),
            ("wes", "School drop-off", "🚗", 0, true),
            ("claudia", "Pack lunches", "🥪", 0, true),
            ("any", "Feed Biscuit", "🐶", 1, true),
        ],
    );
    let after: (&str, &[Row]) = (
        "after",
        &[
            ("buzzsaw", "Unpack lunchbox", "🥪", 1, true),
            ("buzzsaw", "Homework", "📚", 2, false),
            ("buzzsaw", "Pack soccer bag", "⚽", 1, false),
            ("skidmark", "Unpack lunchbox", "🥪", 1, true),
            ("skidmark", "Read for 20 min", "📖", 2, false),
            ("skidmark", "Practice piano", "🎹", 2, false),
            ("skidmark", "Tidy the Lego", "🧱", 1, false),
            ("wes", "Take out recycling", "♻️", 0, false),
            ("wes", "Call the plumber", "☎️", 0, true),
            ("claudia", "Fold laundry", "🧺", 0, false),
            ("claudia", "Order Zoe’s gift", "🎁", 0, true),
            ("any", "Water the plants", "🪴", 1, false),
            ("any", "Empty dishwasher", "🍽️", 2, false),
            ("any", "Walk Biscuit", "🐕", 2, true),
        ],
    );
    let evening: (&str, &[Row]) = (
        "evening",
        &[
            ("buzzsaw", "Set the table", "🍴", 1, false),
            ("buzzsaw", "Lay out clothes", "👕", 1, false),
            ("buzzsaw", "Shower", "🚿", 1, false),
            ("skidmark", "Clear plates", "🍽️", 1, false),
            ("skidmark", "Bath", "🛁", 1, false),
            ("skidmark", "Lay out clothes", "👕", 1, false),
            ("wes", "Lock up", "🔐", 0, false),
            ("claudia", "Run dishwasher", "🫧", 0, false),
            ("any", "Wipe counters", "🧽", 1, false),
            ("any", "Garbage to curb", "🗑️", 2, false),
        ],
    );

    let mut items: Vec<Chore> = Vec::new();

    for (routine, rows) in [morning, after, evening] {
        for (assignee, title, emoji, stars, done) in rows {
            items.push(Chore {
                id: items.len() as u64 + 1,
                routine: routine.to_owned(),
                assignee: assignee.to_string(),
                title: title.to_string(),
                emoji: emoji.to_string(),
                stars: *stars,
                done: *done,
                done_by: None,
                overdue: *title == "Take out recycling",
            });
        }
    }

    items
}
