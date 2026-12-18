use laravel::http::client;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

/// A real Open-Meteo reply for downtown Denver on December 16, 2026, and the week after.
fn open_meteo() -> Value {
    serde_json::from_str(include_str!("fixtures/open-meteo.json")).unwrap()
}

fn in_denver() -> Application {
    let app = app::testing::configure()
        .with_env("WEATHER_LATITUDE", "39.74")
        .with_env("WEATHER_LONGITUDE", "-104.99")
        .create();
    app.travel_to("2026-12-16T21:45:00Z".parse::<Timestamp>().unwrap());
    app
}

#[laravel::test(app = in_denver)]
async fn the_forecast_comes_from_open_meteo_in_fahrenheit_and_mph(app: Application) {
    let http = client::fake()
        .with("api.open-meteo.com/*", open_meteo())
        .prevent_stray_requests();

    app.get("/")
        .cookie("tz", "America/Denver")
        .await
        .assert_inertia()
        .equals("weather.status", "online")
        .equals("weather.feelsLike", 33)
        .equals("weather.humidity", 19)
        .equals("weather.windMph", 3)
        .has_count("weather.hourly", 48)
        .equals(
            "weather.hourly.0",
            json!({ "hour": 0, "temperature": 34, "condition": "cloud", "precipitationChance": 2, "daylight": false }),
        )
        .equals("weather.hourly.4.condition", "partly")
        .equals("weather.hourly.5.condition", "moon")
        .equals("weather.hourly.13.condition", "sun")
        .equals("weather.hourly.13.daylight", true)
        .equals("weather.hourly.36.hour", 12)
        .equals("weather.hourly.36.temperature", 54);

    http.assert_sent(|request| {
        let url = request.url();
        url.contains("latitude=39.74")
            && url.contains("longitude=-104.99")
            && url.contains("timezone=America%2FDenver")
            && url.contains("start_date=2026-12-16")
            && url.contains("end_date=2026-12-22")
            && url.contains("start_hour=2026-12-16T00%3A00")
            && url.contains("end_hour=2026-12-17T23%3A00")
            && url.contains("temperature_unit=fahrenheit")
            && url.contains("wind_speed_unit=mph")
            && url.contains("precipitation_unit=inch")
    });
}

#[laravel::test(app = in_denver)]
async fn the_week_ahead_comes_by_the_day(app: Application) {
    let _http = client::fake().with("api.open-meteo.com/*", open_meteo());

    app.get("/")
        .await
        .assert_inertia()
        .has_count("weather.daily", 7)
        .equals(
            "weather.daily.0",
            json!({
                "date": "2026-12-16",
                "condition": "cloud",
                "high": 42,
                "low": 22,
                "precipitationChance": 2,
                "precipitationInches": 0.0,
                "uvIndex": 3,
                "windMph": 14,
                "gustMph": 35,
                "windFrom": "NW",
                "sunrise": "07:14",
                "sunset": "16:36",
            }),
        )
        .equals("weather.daily.6.condition", "snow")
        .equals("weather.daily.6.precipitationChance", 79)
        .equals("weather.daily.6.precipitationInches", 0.02);
}

#[laravel::test(app = in_denver)]
async fn snow_rain_and_fog_get_their_own_icons(app: Application) {
    let mut reply = open_meteo();
    reply["hourly"]["weather_code"][13] = json!(73);
    reply["hourly"]["weather_code"][14] = json!(63);
    reply["hourly"]["weather_code"][15] = json!(45);
    let _http = client::fake().with("api.open-meteo.com/*", reply);

    app.get("/")
        .await
        .assert_inertia()
        .equals("weather.hourly.13.condition", "snow")
        .equals("weather.hourly.14.condition", "rain")
        .equals("weather.hourly.15.condition", "cloud");
}

#[laravel::test(app = in_denver)]
async fn the_forecast_is_fetched_at_most_every_fifteen_minutes(app: Application) {
    let http = client::fake().with("api.open-meteo.com/*", open_meteo());

    app.get("/").await.assert_ok();
    app.get("/").await.assert_ok();
    app.travel(10.minutes());
    app.get("/").await.assert_ok();

    http.assert_sent_count(1);
}

#[laravel::test(app = in_denver)]
async fn an_outage_shows_the_last_forecast(app: Application) {
    let _http = client::fake().with(
        "api.open-meteo.com/*",
        client::sequence().push(open_meteo()).when_empty(503),
    );

    app.get("/").await.assert_ok();
    app.travel(1.day());

    app.get("/")
        .await
        .assert_inertia()
        .equals("weather.daily.0.high", 42)
        .has_count("weather.hourly", 48);
}

#[laravel::test(app = in_denver)]
async fn a_day_missing_an_hour_still_has_twenty_four_hours(app: Application) {
    let mut reply = open_meteo();
    for series in [
        "time",
        "temperature_2m",
        "precipitation_probability",
        "weather_code",
        "is_day",
    ] {
        reply["hourly"][series].as_array_mut().unwrap().remove(2);
    }
    let _http = client::fake().with("api.open-meteo.com/*", reply);

    app.get("/")
        .await
        .assert_inertia()
        .has_count("weather.hourly", 48)
        .equals(
            "weather.hourly.2",
            json!({ "hour": 2, "temperature": 35, "condition": "cloud", "precipitationChance": 1, "daylight": false }),
        );
}

#[laravel::test(app = in_denver)]
async fn an_outage_with_nothing_to_fall_back_on_says_so(app: Application) {
    let _http = client::fake().with("api.open-meteo.com/*", 503);

    app.get("/")
        .await
        .assert_inertia()
        .equals("weather", json!({ "status": "unreachable" }));
}

#[laravel::test]
async fn without_a_location_the_dashboard_says_the_weather_isnt_set_up(app: Application) {
    let http = client::fake();

    app.get("/")
        .await
        .assert_inertia()
        .equals("weather", json!({ "status": "unconfigured" }));

    http.assert_nothing_sent();
}
