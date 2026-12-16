use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

#[laravel::test]
async fn the_household_has_four_members_and_a_family_entry(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .component("Dashboard")
        .has_count("people.members", 4)
        .first("people.members", |wes| {
            wes.equals("id", "wes")
                .equals("name", "Wes")
                .equals("color", "#2D5BFF")
                .equals("rgb", "45 91 255")
                .equals("ink", "#FFFFFF")
                .equals("age", json!(null))
                .equals("home", false)
                .equals("status", "Driving home")
                .equals("etaMinutes", 12)
        })
        .scope("people.members.3", |skidmark| {
            skidmark
                .equals("id", "skidmark")
                .equals("age", 6)
                .equals("ink", "#111111")
                .equals("etaMinutes", json!(null))
                .etc()
        })
        .equals(
            "people.family",
            json!({
                "id": "family", "name": "Family", "color": "#111111", "rgb": "17 17 17", "ink": "#FFFFFF",
                "age": null, "home": true, "status": "", "etaMinutes": null,
            }),
        );
}

#[laravel::test]
async fn the_forecast_has_an_entry_for_each_hour(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .equals("weather.high", 63)
        .equals("weather.low", 46)
        .equals("weather.feelsLike", 28)
        .equals("weather.humidity", 71)
        .equals("weather.windMph", 11)
        .has_count("weather.hourly", 24)
        .equals(
            "weather.hourly.0",
            json!({ "hour": 0, "temperature": 48, "condition": "moon", "precipitationChance": 0 }),
        )
        .equals(
            "weather.hourly.17",
            json!({ "hour": 17, "temperature": 55, "condition": "rain", "precipitationChance": 90 }),
        );
}

#[laravel::test]
async fn the_photo_library_has_sample_photos(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .has_count("photos", 20)
        .scope("photos.2", |photo| {
            photo
                .equals("id", "maya-kite")
                .equals("url", "/images/photos/maya-kite.jpg")
                .equals("thumbnailUrl", "/images/photos/maya-kite-sm.jpg")
                .equals("orientation", "portrait")
                .equals("takenOn", "2024-05-19")
                .equals("place", "Humber Bay Park")
                .equals("sharedBy", "claudia")
                .equals("album", "spring24")
        });
}

#[laravel::test]
async fn on_this_day_photos_use_todays_date_in_the_browsers_time_zone(app: Application) {
    // 03:00 UTC on March 5 is still March 4 in Los Angeles.
    app.travel_to("2026-03-05T03:00:00Z".parse::<Timestamp>().unwrap());

    app.get("/")
        .cookie("tz", "America/Los_Angeles")
        .await
        .assert_inertia()
        .equals("photos.0.takenOn", "2021-03-04")
        .equals("photos.7.takenOn", "2019-03-04");
}

#[laravel::test]
async fn on_this_day_photos_fall_back_to_february_28_on_a_leap_day(app: Application) {
    app.travel_to("2028-02-29T17:00:00Z".parse::<Timestamp>().unwrap());

    app.get("/")
        .await
        .assert_inertia()
        .equals("photos.0.takenOn", "2021-02-28")
        .equals("photos.7.takenOn", "2019-02-28");
}

#[laravel::test]
async fn agent_usage_resets_relative_to_now(app: Application) {
    app.travel_to("2026-06-10T18:00:00Z".parse::<Timestamp>().unwrap());

    app.get("/")
        .await
        .assert_inertia()
        .has_count("agents", 5)
        .scope("agents.0", |claude| {
            claude
                .equals("id", "claude")
                .equals("plan", "Max 20×")
                .equals("status", "ok")
                .equals("incident", json!(null))
                .equals("tokensToday", 3.1)
                .equals("costToday", 21.4)
                .has_count("week", 7)
                .scope("meters.0", |meter| {
                    meter
                        .equals("label", "Session")
                        .equals("windowMinutes", 300)
                        .equals("usedPercent", 62)
                        .equals("resetsAt", "2026-06-10T20:14:00Z")
                        .equals("detail", json!(null))
                })
                .etc()
        })
        .scope("agents.4", |copilot| {
            copilot
                .equals("status", "degraded")
                .equals("incident", "Elevated errors on coding agent")
                .equals("meters.0.detail", "1,124 of 1,500")
                .etc()
        });
}

#[laravel::test]
async fn partial_reloads_only_compute_the_props_they_ask_for(app: Application) {
    let page = app.get("/").await.assert_inertia();

    page.reload_only(&["weather"])
        .await
        .has("weather")
        .missing("people")
        .missing("calendar")
        .missing("groceries");
    page.reload_only(&["photos"])
        .await
        .satisfies("photos", |photos: Vec<Value>| photos.len() == 20);
}

fn pinned_to_june_tenth() -> Application {
    app::testing::configure()
        .with_env("DASHBOARD_NOW", "2026-06-10T19:18:00Z")
        .create()
}

#[laravel::test(app = pinned_to_june_tenth)]
async fn dashboard_now_pins_the_day_the_data_is_laid_out_on(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .satisfies("calendar.events", |events: Vec<Value>| {
            events
                .iter()
                .any(|event| event["title"] == "Dentist" && event["start"] == "2026-06-10T16:00:00Z")
        });
}
