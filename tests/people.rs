use app::dashboard::people;
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_household_comes_from_the_household_file(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .component("Dashboard")
        .has_count("people.members", 4)
        .equals(
            "people.members.0",
            json!({ "id": "wes", "name": "Wes", "color": "#2D5BFF", "rgb": "45 91 255", "ink": "#FFFFFF" }),
        )
        .equals("people.members.3.id", "skidmark")
        .equals("people.members.3.ink", "#111111")
        .equals(
            "people.family",
            json!({ "id": "family", "name": "Family", "color": "#111111", "rgb": "17 17 17", "ink": "#FFFFFF" }),
        );
}

fn without_a_household_file() -> Application {
    app::testing::configure()
        .with_env("HOUSEHOLD_FILE", "tests/fixtures/missing.toml")
        .create()
}

#[laravel::test(app = without_a_household_file)]
async fn without_a_household_file_the_household_is_empty(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .has_count("people.members", 0)
        .equals("people.family.name", "Family")
        .has_count("calendar.events", 0);
}

#[test]
fn ids_come_from_names_and_colours_are_normalized() {
    let household = people::parse(
        r##"
        [family]
        name = "The Parkers"
        color = "#ffffff"

        [[people]]
        name = "Mary Jane"
        color = "#e4007c"
        calendar = "https://calendar.example/mj.ics"
        "##,
    )
    .unwrap();

    let mary = &household.members[0];
    assert_eq!((mary.id.as_str(), mary.color.as_str()), ("maryjane", "#E4007C"));
    assert_eq!(mary.calendar.as_deref(), Some("https://calendar.example/mj.ics"));
    assert_eq!(
        (household.family.name.as_str(), household.family.ink.as_str()),
        ("The Parkers", "#111111")
    );
    assert_eq!(household.calendars().len(), 1);
}

#[test]
fn a_household_file_with_mistakes_says_what_is_wrong() {
    let error = |text: &str| people::parse(text).unwrap_err();

    assert!(error("[[people]]\nname = \"Wes\"\ncolor = \"blue\"").contains("Wes's color must look like #2D5BFF"));
    assert!(
        error("[[people]]\nname = \"Wes\"\ncolor = \"#2D5BFF\"\n[[people]]\nname = \"wes\"\ncolor = \"#2D5BFF\"")
            .contains("distinct name")
    );
    assert!(error("[[people]]\nname = \"Family\"\ncolor = \"#2D5BFF\"").contains("distinct name"));
    assert!(error("[[people]]\nname = \"Wes\"\ncolour = \"#2D5BFF\"").contains("colour"));
}
