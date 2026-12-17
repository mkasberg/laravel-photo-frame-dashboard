use laravel::http::client;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

const PEOPLE: [&str; 4] = ["wes", "claudia", "buzzsaw", "skidmark"];

/// The demo family, each with a calendar at calendars.test, on Wednesday June 10, 2026.
fn with_calendars() -> Application {
    let app = app::testing::configure()
        .with_env("HOUSEHOLD_FILE", "tests/fixtures/calendars/household.toml")
        .create();
    app.travel_to("2026-06-10T18:00:00Z".parse::<Timestamp>().unwrap());
    app
}

/// The demo family's week as each of them would publish it (see tests/fixtures/calendars).
fn fixture(name: &str) -> &'static str {
    match name {
        "wes" => include_str!("fixtures/calendars/wes.ics"),
        "claudia" => include_str!("fixtures/calendars/claudia.ics"),
        "buzzsaw" => include_str!("fixtures/calendars/buzzsaw.ics"),
        "skidmark" => include_str!("fixtures/calendars/skidmark.ics"),
        _ => include_str!("fixtures/calendars/family.ics"),
    }
}

fn the_familys_calendars() -> client::HttpFake {
    let mut fake = client::fake();
    for name in PEOPLE.into_iter().chain(["family"]) {
        fake = fake.with(&format!("calendars.test/{name}.ics"), fixture(name));
    }
    fake.prevent_stray_requests()
}

/// Only Wes's calendar has anything on it: `events`, wrapped in a feed.
fn wes_publishes(events: &str) -> client::HttpFake {
    let feed = format!("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\n{events}END:VCALENDAR\r\n");

    client::fake()
        .with("calendars.test/wes.ics", feed)
        .with(
            "calendars.test/*",
            "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nEND:VCALENDAR\r\n",
        )
        .prevent_stray_requests()
}

fn titled<'a>(events: &'a [Value], title: &str) -> Vec<&'a Value> {
    events.iter().filter(|event| event["title"] == title).collect()
}

#[laravel::test(app = with_calendars)]
async fn events_come_from_each_persons_calendar(app: Application) {
    let http = the_familys_calendars();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            let piano = titled(&events, "Piano lesson");
            let today = piano
                .iter()
                .find(|event| event["start"] == "2026-06-10T19:45:00Z")
                .unwrap();

            today["end"] == "2026-06-10T20:30:00Z"
                && today["people"] == json!(["skidmark"])
                && today["allDay"] == json!(false)
                && today["location"] == "Ms. Park's Studio"
                && today["travelMinutes"] == 12
                && today["notes"] == "Bring the blue theory book."
        });

    http.assert_sent_count(5);
}

#[laravel::test(app = with_calendars)]
async fn an_event_on_several_calendars_shows_once_for_everyone_on_it(app: Application) {
    let _http = the_familys_calendars();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            let dentist: Vec<_> = titled(&events, "Dentist")
                .into_iter()
                .filter(|event| event["start"] == "2026-06-10T16:00:00Z")
                .collect();

            dentist.len() == 1 && dentist[0]["people"] == json!(["claudia", "buzzsaw"])
        });
}

#[laravel::test(app = with_calendars)]
async fn family_calendar_events_belong_to_everyone(app: Application) {
    let _http = the_familys_calendars();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            titled(&events, "Dinner at Nonna's")
                .iter()
                .all(|dinner| dinner["people"] == json!(PEOPLE))
        });
}

#[laravel::test(app = with_calendars)]
async fn all_day_events_cover_whole_days_in_the_browsers_time_zone(app: Application) {
    let _http = the_familys_calendars();

    app.get("/")
        .cookie("tz", "America/Los_Angeles")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            let pajamas = titled(&events, "Pajama Day at school")[0];
            let montreal = titled(&events, "Wes in Montréal")[0];

            pajamas["allDay"] == json!(true)
                && pajamas["start"] == "2026-06-10T07:00:00Z"
                && pajamas["end"] == "2026-06-11T07:00:00Z"
                && montreal["start"] == "2026-06-11T07:00:00Z"
                && montreal["end"] == "2026-06-14T07:00:00Z"
        });
}

#[laravel::test(app = with_calendars)]
async fn repeating_events_fill_the_months_around_today_except_the_skipped_ones(app: Application) {
    let _http = the_familys_calendars();

    // Skidmark's piano lessons repeat every Monday from May 4 to July 20, except June 15, which has
    // its own event with a travel time.
    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            let starts: Vec<&str> = titled(&events, "Piano lesson")
                .iter()
                .map(|event| event["start"].as_str().unwrap())
                .collect();
            let june_15: Vec<_> = titled(&events, "Piano lesson")
                .into_iter()
                .filter(|event| event["start"] == "2026-06-15T19:45:00Z")
                .collect();

            starts.first() == Some(&"2026-05-04T19:45:00Z")
                && starts.last() == Some(&"2026-07-20T19:45:00Z")
                && starts.len() == 13
                && june_15.len() == 1
                && june_15[0]["travelMinutes"] == 12
        });
}

#[laravel::test(app = with_calendars)]
async fn a_moved_or_cancelled_occurrence_replaces_the_repeat(app: Application) {
    let _http = wes_publishes(concat!(
        "BEGIN:VEVENT\r\nUID:run\r\nDTSTART;TZID=America/New_York:20260601T070000\r\n",
        "DTEND;TZID=America/New_York:20260601T080000\r\nRRULE:FREQ=DAILY;COUNT=5\r\nSUMMARY:Run\r\nEND:VEVENT\r\n",
        "BEGIN:VEVENT\r\nUID:run\r\nRECURRENCE-ID;TZID=America/New_York:20260602T070000\r\n",
        "DTSTART;TZID=America/New_York:20260602T180000\r\nDTEND;TZID=America/New_York:20260602T190000\r\n",
        "SUMMARY:Evening run\r\nEND:VEVENT\r\n",
        "BEGIN:VEVENT\r\nUID:run\r\nRECURRENCE-ID;TZID=America/New_York:20260603T070000\r\n",
        "DTSTART;TZID=America/New_York:20260603T070000\r\nDTEND;TZID=America/New_York:20260603T080000\r\n",
        "STATUS:CANCELLED\r\nSUMMARY:Run\r\nEND:VEVENT\r\n",
    ));

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            let starts: Vec<(&str, &str)> = events
                .iter()
                .map(|event| (event["title"].as_str().unwrap(), event["start"].as_str().unwrap()))
                .collect();

            starts
                == [
                    ("Run", "2026-06-01T11:00:00Z"),
                    ("Evening run", "2026-06-02T22:00:00Z"),
                    ("Run", "2026-06-04T11:00:00Z"),
                    ("Run", "2026-06-05T11:00:00Z"),
                ]
        });
}

#[laravel::test(app = with_calendars)]
async fn a_weekly_event_keeps_its_local_time_when_the_clocks_change(app: Application) {
    let _http = wes_publishes(concat!(
        "BEGIN:VEVENT\r\nUID:standup\r\nDTSTART;TZID=America/New_York:20261027T090000\r\n",
        "DTEND;TZID=America/New_York:20261027T091500\r\nRRULE:FREQ=WEEKLY;COUNT=2\r\nSUMMARY:Standup\r\nEND:VEVENT\r\n",
    ));

    app.get("/")
        .await
        .assert_inertia()
        .equals("calendar.events.0.start", "2026-10-27T13:00:00Z")
        .equals("calendar.events.1.start", "2026-11-03T14:00:00Z")
        .equals("calendar.events.1.end", "2026-11-03T14:15:00Z");
}

#[laravel::test(app = with_calendars)]
async fn repeating_all_day_events_durations_and_untitled_events(app: Application) {
    let _http = wes_publishes(concat!(
        "BEGIN:VEVENT\r\nUID:birthday\r\nDTSTART;VALUE=DATE:20100612\r\nDTEND;VALUE=DATE:20100613\r\n",
        "RRULE:FREQ=YEARLY\r\nSUMMARY:Wes's birthday\r\nEND:VEVENT\r\n",
        "BEGIN:VEVENT\r\nUID:call\r\nDTSTART:20260611T150000Z\r\nDURATION:PT45M\r\nEND:VEVENT\r\n",
    ));

    app.get("/")
        .await
        .assert_inertia()
        .has_count("calendar.events", 2)
        .scope("calendar.events.0", |call| {
            call.equals("title", "Busy")
                .equals("start", "2026-06-11T15:00:00Z")
                .equals("end", "2026-06-11T15:45:00Z")
                .etc()
        })
        .scope("calendar.events.1", |birthday| {
            birthday
                .equals("title", "Wes's birthday")
                .equals("allDay", true)
                .equals("start", "2026-06-12T04:00:00Z")
                .equals("end", "2026-06-13T04:00:00Z")
                .etc()
        });
}

#[laravel::test(app = with_calendars)]
async fn calendars_are_fetched_at_most_every_five_minutes(app: Application) {
    let http = the_familys_calendars();

    app.get("/").await.assert_ok();
    app.travel(4.minutes());
    app.get("/").await.assert_ok();

    http.assert_sent_count(5);
}

#[laravel::test(app = with_calendars)]
async fn an_outage_shows_the_last_calendar_fetched(app: Application) {
    let _http = client::fake()
        .with(
            "calendars.test/skidmark.ics",
            client::sequence().push(fixture("skidmark")).when_empty(503),
        )
        .with("calendars.test/*", 404);

    app.get("/").await.assert_ok();
    app.travel(3.hours());

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            !titled(&events, "Piano lesson").is_empty()
        });
}

#[laravel::test(app = with_calendars)]
async fn a_calendar_that_cant_be_read_leaves_the_others_alone(app: Application) {
    let _http = client::fake()
        .with("calendars.test/wes.ics", "<html>Not a calendar</html>")
        .with("calendars.test/claudia.ics", 500)
        .with("calendars.test/skidmark.ics", fixture("skidmark"))
        .with("calendars.test/*", 404);

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            !events.is_empty() && events.iter().all(|event| event["people"] == json!(["skidmark"]))
        });
}

#[laravel::test(app = with_calendars)]
async fn calendar_addresses_never_reach_the_page(app: Application) {
    let _http = the_familys_calendars();

    let response = app.get("/").await;

    assert!(!response.text().contains("calendars.test"));
}

#[laravel::test(app = with_calendars)]
async fn an_all_day_repeat_can_end_on_a_date(app: Application) {
    let _http = wes_publishes(concat!(
        "BEGIN:VEVENT\r\nUID:camp\r\nDTSTART;VALUE=DATE:20260615\r\nDTEND;VALUE=DATE:20260616\r\n",
        "RRULE:FREQ=WEEKLY;UNTIL=20260629\r\nSUMMARY:Camp\r\nEND:VEVENT\r\n",
    ));

    app.get("/")
        .await
        .assert_inertia()
        .has_count("calendar.events", 3)
        .equals("calendar.events.2.start", "2026-06-29T04:00:00Z");
}
