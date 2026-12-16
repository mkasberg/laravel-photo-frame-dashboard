use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

fn noon_utc_on_june_10() -> Timestamp {
    "2026-06-10T18:00:00Z".parse().unwrap()
}

#[laravel::test]
async fn sample_events_are_placed_in_the_browsers_time_zone(app: Application) {
    app.travel_to(noon_utc_on_june_10());

    app.get("/")
        .cookie("tz", "America/Los_Angeles")
        .await
        .assert_inertia()
        .has_count("calendar.demoExtras", 8)
        .first("calendar.events", |event| {
            event
                .equals("id", "s1")
                .equals("title", "Pajama Day at school")
                .equals("allDay", true)
                .equals("start", "2026-06-10T07:00:00Z")
                .equals("end", "2026-06-11T07:00:00Z")
                .equals("people", json!(["skidmark"]))
                .etc()
        })
        .scope("calendar.events.2", |gym| {
            gym.equals("title", "Gym")
                .equals("start", "2026-06-10T14:00:00Z")
                .equals("end", "2026-06-10T14:45:00Z")
                .equals("allDay", false)
                .equals("location", "Iron Works")
                .equals("travelMinutes", Value::Null)
                .equals("notes", Value::Null)
                .etc()
        });
}

#[laravel::test]
async fn an_unknown_time_zone_falls_back_to_new_york(app: Application) {
    app.travel_to(noon_utc_on_june_10());

    app.get("/")
        .cookie("tz", "Mars/Olympus")
        .await
        .assert_inertia()
        .equals("calendar.events.2.start", "2026-06-10T11:00:00Z");
}

#[laravel::test]
async fn recurring_events_fill_the_weeks_around_the_first_week(app: Application) {
    app.travel_to(noon_utc_on_june_10());

    // June 10, 2026 is a Wednesday, so Monday the 15th is the first recurring piano lesson.
    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            events
                .iter()
                .any(|event| event["title"] == "Piano lesson" && event["start"] == "2026-06-15T19:45:00Z")
        });
}

#[laravel::test]
async fn adding_an_event_puts_it_after_the_sample_events(app: Application) {
    app.post("/events")
        .json(json!({
            "title": "Soccer pickup",
            "people": ["claudia", "buzzsaw"],
            "start": "2026-06-10T22:00:00Z",
            "end": "2026-06-10T23:00:00Z",
        }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            events.last().is_some_and(|event| {
                event["id"] == "a1"
                    && event["title"] == "Soccer pickup"
                    && event["people"] == json!(["claudia", "buzzsaw"])
                    && event["allDay"] == json!(false)
            })
        });
}

#[laravel::test]
async fn an_event_needs_a_title_known_people_and_an_end_after_its_start(app: Application) {
    let valid = json!({
        "title": "Soccer pickup",
        "people": ["claudia"],
        "start": "2026-06-10T22:00:00Z",
        "end": "2026-06-10T23:00:00Z",
    });
    let with = |field: &str, value: Value| {
        let mut event = valid.clone();
        event[field] = value;
        event
    };

    app.post("/events")
        .json(with("title", json!("")))
        .await
        .assert_invalid(&["title"]);
    app.post("/events")
        .json(with("people", json!([])))
        .await
        .assert_invalid(&["people"]);
    app.post("/events")
        .json(with("people", json!(["nobody"])))
        .await
        .assert_invalid(&["people.0"]);
    app.post("/events")
        .json(with("end", json!("2026-06-10T21:00:00Z")))
        .await
        .assert_invalid(&["end"]);
}

#[laravel::test]
async fn an_added_event_can_be_removed(app: Application) {
    app.post("/events")
        .json(json!({
            "title": "Soccer pickup",
            "people": ["claudia"],
            "start": "2026-06-10T22:00:00Z",
            "end": "2026-06-10T23:00:00Z",
        }))
        .await
        .assert_redirect();

    app.delete("/events/a1").await.assert_redirect();
    app.delete("/events/a1").await.assert_not_found();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            events.iter().all(|event| event["id"] != "a1")
        });
}

#[laravel::test]
async fn sample_events_cannot_be_removed(app: Application) {
    app.delete("/events/s1").await.assert_not_found();
}
