//! The household members, read from the household file (`household.toml`, or `HOUSEHOLD_FILE`).
//!
//! The file is git-ignored, since it holds your family's names and secret calendar addresses. Copy
//! `household.example.toml` to start. It is read on every request, so edits show on the next refresh.

use std::io::ErrorKind;

use serde::{Deserialize, Serialize};

use crate::config::Dashboard;

#[derive(Debug, Clone, Serialize)]
pub struct Household {
    pub members: Vec<Person>,
    /// Stands in for "everyone" wherever the page shows a person; its calendar's events are everyone's.
    pub family: Person,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: String,
    pub name: String,
    pub color: String,
    pub rgb: String,
    pub ink: String,
    /// The secret iCal address of the person's calendar. Never sent to the page.
    #[serde(skip)]
    pub calendar: Option<String>,
}

impl Household {
    /// Each calendar with the ids of the people its events belong to.
    pub fn calendars(&self) -> Vec<(&Person, Vec<String>)> {
        let everyone = self.members.iter().map(|person| person.id.clone()).collect();
        let members = self.members.iter().map(|person| (person, vec![person.id.clone()]));

        members
            .chain([(&self.family, everyone)])
            .filter(|(person, _)| person.calendar.is_some())
            .collect()
    }
}

pub async fn household() -> laravel::Result<Household> {
    let path = laravel::config().section::<Dashboard>().household_file.clone();
    if path.trim().is_empty() {
        return Ok(nobody());
    }

    match tokio::fs::read_to_string(&path).await {
        Ok(text) => parse(&text).map_err(|error| laravel::Error::msg(format!("{path}: {error}"))),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            tracing::warn!(
                path,
                "no household file; copy household.example.toml to set up your household"
            );
            Ok(nobody())
        }
        Err(error) => Err(laravel::Error::msg(format!("{path}: {error}"))),
    }
}

fn nobody() -> Household {
    parse("").expect("an empty household file is valid")
}

pub fn parse(text: &str) -> Result<Household, String> {
    toml::from_str::<HouseholdFile>(text)
        .map_err(|error| error.to_string())?
        .into_household()
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct HouseholdFile {
    #[serde(default)]
    family: FamilyEntry,
    #[serde(default)]
    people: Vec<PersonEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct FamilyEntry {
    #[serde(default = "family_name")]
    name: String,
    #[serde(default = "family_color")]
    color: String,
    calendar: Option<String>,
}

impl Default for FamilyEntry {
    fn default() -> Self {
        Self {
            name: family_name(),
            color: family_color(),
            calendar: None,
        }
    }
}

fn family_name() -> String {
    "Family".to_owned()
}

fn family_color() -> String {
    "#111111".to_owned()
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct PersonEntry {
    name: String,
    color: String,
    calendar: Option<String>,
}

impl HouseholdFile {
    fn into_household(self) -> Result<Household, String> {
        let mut members: Vec<Person> = Vec::new();
        for entry in self.people {
            let id = slug(&entry.name);
            if id.is_empty() || id == "family" || members.iter().any(|person| person.id == id) {
                return Err(format!(
                    "each person needs a distinct name, and \"{}\" isn't one",
                    entry.name
                ));
            }
            members.push(person(id, entry.name, &entry.color, entry.calendar)?);
        }
        let family = self.family;

        Ok(Household {
            members,
            family: person("family".to_owned(), family.name, &family.color, family.calendar)?,
        })
    }
}

fn person(id: String, name: String, color: &str, calendar: Option<String>) -> Result<Person, String> {
    let [red, green, blue] = hex(color).ok_or_else(|| format!("{name}'s color must look like #2D5BFF, not {color}"))?;

    Ok(Person {
        id,
        name,
        color: format!("#{red:02X}{green:02X}{blue:02X}"),
        rgb: format!("{red} {green} {blue}"),
        ink: ink([red, green, blue]).to_owned(),
        calendar: calendar.filter(|url| !url.trim().is_empty()),
    })
}

fn slug(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn hex(color: &str) -> Option<[u8; 3]> {
    let digits = color.strip_prefix('#').filter(|digits| digits.len() == 6)?;
    let channel = |at: usize| u8::from_str_radix(digits.get(at..at + 2)?, 16).ok();

    Some([channel(0)?, channel(2)?, channel(4)?])
}

/// Dark text on light colours and white on the rest, by relative luminance.
fn ink(rgb: [u8; 3]) -> &'static str {
    let linear = |channel: u8| {
        let value = f64::from(channel) / 255.0;
        if value <= 0.04045 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    let luminance = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);

    if luminance > 0.4 { "#111111" } else { "#FFFFFF" }
}
