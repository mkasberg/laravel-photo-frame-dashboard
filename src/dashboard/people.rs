//! The household members and where they are right now.
//!
//! Sample data only. To show real presence, build the `Household` from your location or family-sharing
//! API in `household`; the page only needs the same shape.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct Household {
    pub members: Vec<Person>,
    /// Stands in for "everyone" wherever the page shows a person.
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
    pub age: Option<u32>,
    pub home: bool,
    pub status: String,
    pub eta_minutes: Option<u32>,
}

pub async fn household() -> laravel::Result<Household> {
    Ok(Household {
        members: vec![
            person(
                "wes",
                "Wes",
                "#2D5BFF",
                "45 91 255",
                "#FFFFFF",
                None,
                false,
                "Driving home",
                Some(12),
            ),
            person(
                "claudia",
                "Claudia",
                "#E4007C",
                "228 0 124",
                "#FFFFFF",
                None,
                false,
                "At the office",
                None,
            ),
            person(
                "buzzsaw",
                "Buzzsaw",
                "#00A36C",
                "0 163 108",
                "#FFFFFF",
                Some(10),
                true,
                "Home",
                None,
            ),
            person(
                "skidmark",
                "Skidmark",
                "#FFB000",
                "255 176 0",
                "#111111",
                Some(6),
                true,
                "Home",
                None,
            ),
        ],
        family: person(
            "family", "Family", "#111111", "17 17 17", "#FFFFFF", None, true, "", None,
        ),
    })
}

#[allow(clippy::too_many_arguments)]
fn person(
    id: &str,
    name: &str,
    color: &str,
    rgb: &str,
    ink: &str,
    age: Option<u32>,
    home: bool,
    status: &str,
    eta_minutes: Option<u32>,
) -> Person {
    Person {
        id: id.to_owned(),
        name: name.to_owned(),
        color: color.to_owned(),
        rgb: rgb.to_owned(),
        ink: ink.to_owned(),
        age,
        home,
        status: status.to_owned(),
        eta_minutes,
    }
}
