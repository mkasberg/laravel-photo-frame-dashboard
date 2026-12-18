use laravel::http::client;
use laravel::testing::prelude::*;
use serde_json::Value;

#[laravel::test]
async fn partial_reloads_only_compute_the_props_they_ask_for(app: Application) {
    let page = app.get("/").await.assert_inertia();

    page.reload_only(&["weather"])
        .await
        .has("weather")
        .missing("people")
        .missing("calendar")
        .missing("groceries");
    page.reload_only(&["photos"]).await.has("photos").missing("weather");
}

fn pinned_to_june_tenth() -> Application {
    app::testing::configure()
        .with_env("DASHBOARD_NOW", "2026-06-10T19:18:00Z")
        .with_env("HOUSEHOLD_FILE", "tests/fixtures/calendars/household.toml")
        .create()
}

#[laravel::test(app = pinned_to_june_tenth)]
async fn dashboard_now_pins_the_day_the_data_is_laid_out_on(app: Application) {
    let _http = client::fake().with(
        "calendars.test/skidmark.ics",
        include_str!("fixtures/calendars/skidmark.ics"),
    );

    // Months before December 2026, but within the calendar's reach of June 10.
    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            events
                .iter()
                .any(|event| event["title"] == "Piano lesson" && event["start"] == "2026-05-04T19:45:00Z")
        });
}
