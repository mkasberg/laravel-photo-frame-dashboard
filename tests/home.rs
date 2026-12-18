use laravel::http::Method;
use laravel::http::client::{self, Request};
use laravel::testing::prelude::*;
use serde_json::Value;

const STATES: &str = "ha.test:8123/api/states/*";
const SERVICES: &str = "ha.test:8123/api/services/*";

fn with_home_assistant() -> Application {
    app::testing::configure()
        .with_env("HOME_ASSISTANT_URL", "http://ha.test:8123/")
        .with_env("HOME_ASSISTANT_TOKEN", "test-token")
        .with_env("HOME_ASSISTANT_THERMOSTAT", "climate.main_floor")
        .with_env(
            "HOME_ASSISTANT_SENSORS",
            "binary_sensor.garage_door=Garage, sensor.buzzsaws_room_temperature",
        )
        .create()
}

/// The demo house's entities, as Home Assistant's REST API returns them.
fn states() -> Vec<Value> {
    serde_json::from_str(include_str!("fixtures/home-assistant/states.json")).unwrap()
}

/// Answers `GET /api/states/{id}` from `states`, with a 404 for any other entity.
fn serve(states: Vec<Value>) -> impl Fn(&Request) -> client::FakeResponse {
    move |request: &Request| {
        let id = request.url().rsplit('/').next().unwrap_or_default().to_owned();
        match states.iter().find(|state| state["entity_id"] == id.as_str()) {
            Some(state) => client::response().json(state.clone()),
            None => client::response()
                .status(404)
                .json(json!({ "message": "Entity not found." })),
        }
    }
}

fn with_state(id: &str, change: impl FnOnce(&mut Value)) -> Vec<Value> {
    let mut states = states();
    change(states.iter_mut().find(|state| state["entity_id"] == id).unwrap());
    states
}

fn service_call(service: &'static str, data: Value) -> impl Fn(&Request) -> bool {
    move |request: &Request| {
        request.method() == Method::POST
            && request.url() == format!("http://ha.test:8123/api/services/climate/{service}")
            && request.has_header("authorization", "Bearer test-token")
            && request.data() == data
    }
}

#[laravel::test]
async fn without_home_assistant_the_screen_says_it_isnt_set_up(app: Application) {
    let http = client::fake();

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl", json!({ "status": "unconfigured" }));

    http.assert_nothing_sent();
}

#[laravel::test(app = with_home_assistant)]
async fn the_thermostat_and_sensors_come_from_home_assistant(app: Application) {
    let http = client::fake().with(STATES, serve(states())).prevent_stray_requests();

    app.get("/")
        .await
        .assert_dont_see("test-token")
        .assert_inertia()
        .equals("homeControl.status", "online")
        .equals(
            "homeControl.thermostat",
            json!({
                "name": "Main Floor", "available": true, "mode": "heat",
                "modes": ["off", "heat", "cool", "heat_cool"], "action": "heating",
                "current": 71.0, "setpoint": 72.0, "low": null, "high": null, "humidity": 26.0,
                "min": 45.0, "max": 92.0,
            }),
        )
        .equals(
            "homeControl.sensors",
            json!([
                {
                    "id": "binary_sensor.garage_door", "name": "Garage", "kind": "garage", "value": "Closed",
                    "alert": false, "since": "2026-06-10T17:52:45.944025+00:00",
                },
                {
                    "id": "sensor.buzzsaws_room_temperature", "name": "Buzzsaw's Room", "kind": "temperature",
                    "value": "74°", "alert": false, "since": "2026-06-10T19:16:38.548772+00:00",
                },
            ]),
        )
        .equals("homeControl.dark", false);

    http.assert_sent(|request| {
        request.url() == "http://ha.test:8123/api/states/climate.main_floor"
            && request.has_header("authorization", "Bearer test-token")
    });
}

#[laravel::test(app = with_home_assistant)]
async fn an_open_garage_door_is_worth_a_look(app: Application) {
    let states = with_state("binary_sensor.garage_door", |garage| garage["state"] = json!("on"));
    let _http = client::fake().with(STATES, serve(states));

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.sensors.0.value", "Open")
        .equals("homeControl.sensors.0.alert", true);
}

#[laravel::test(app = with_home_assistant)]
async fn it_is_dark_once_the_sun_is_below_the_horizon(app: Application) {
    let states = with_state("sun.sun", |sun| sun["state"] = json!("below_horizon"));
    let _http = client::fake().with(STATES, serve(states));

    app.get("/").await.assert_inertia().equals("homeControl.dark", true);
}

#[laravel::test(app = with_home_assistant)]
async fn without_the_sun_entity_it_is_never_dark(app: Application) {
    let mut states = with_state("binary_sensor.garage_door", |garage| garage["state"] = json!("on"));
    states.retain(|state| state["entity_id"] != "sun.sun");
    let _http = client::fake().with(STATES, serve(states));

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.status", "online")
        .equals("homeControl.dark", false)
        .equals("homeControl.sensors.0.alert", true);
}

fn with_locks() -> Application {
    app::testing::configure()
        .with_env("HOME_ASSISTANT_URL", "http://ha.test:8123/")
        .with_env("HOME_ASSISTANT_TOKEN", "test-token")
        .with_env("HOME_ASSISTANT_SENSORS", "lock.front_door=Front door,lock.back_door")
        .create()
}

#[laravel::test(app = with_locks)]
async fn an_unlocked_lock_is_worth_a_look(app: Application) {
    let mut states = states();
    states.push(json!({
        "entity_id": "lock.front_door", "state": "unlocked",
        "attributes": { "friendly_name": "Front Door Lock" },
        "last_changed": "2026-06-10T18:30:00+00:00",
    }));
    states.push(json!({
        "entity_id": "lock.back_door", "state": "locked",
        "attributes": { "friendly_name": "Back Door" },
        "last_changed": "2026-06-10T12:00:00+00:00",
    }));
    let _http = client::fake().with(STATES, serve(states));

    app.get("/").await.assert_inertia().equals(
        "homeControl.sensors",
        json!([
            {
                "id": "lock.front_door", "name": "Front door", "kind": "lock", "value": "Unlocked",
                "alert": true, "since": "2026-06-10T18:30:00+00:00",
            },
            {
                "id": "lock.back_door", "name": "Back Door", "kind": "lock", "value": "Locked",
                "alert": false, "since": "2026-06-10T12:00:00+00:00",
            },
        ]),
    );
}

#[laravel::test(app = with_home_assistant)]
async fn entities_that_are_unavailable_or_missing_say_so(app: Application) {
    let mut states = with_state("sensor.buzzsaws_room_temperature", |room| {
        room["state"] = json!("unavailable")
    });
    states.retain(|state| state["entity_id"] != "binary_sensor.garage_door");
    let _http = client::fake().with(STATES, serve(states));

    app.get("/")
        .await
        .assert_inertia()
        .equals(
            "homeControl.sensors.0",
            json!({
                "id": "binary_sensor.garage_door", "name": "Garage", "kind": "other", "value": "Unavailable",
                "alert": false, "since": null,
            }),
        )
        .equals("homeControl.sensors.1.value", "Unavailable");
}

#[laravel::test(app = with_home_assistant)]
async fn states_are_fetched_at_most_every_five_seconds(app: Application) {
    let http = client::fake().with(STATES, serve(states()));

    let home_reads = || {
        http.sent()
            .iter()
            .filter(|request| !request.url().contains("todo"))
            .count()
    };

    app.get("/").await.assert_ok();
    app.get("/").await.assert_ok();
    assert_eq!(home_reads(), 4);

    app.travel(6.seconds());
    app.get("/").await.assert_ok();
    assert_eq!(home_reads(), 8);
}

#[laravel::test(app = with_home_assistant)]
async fn an_unreachable_home_assistant_says_so(app: Application) {
    let _http = client::fake().with(STATES, client::failed_connection());

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl", json!({ "status": "unreachable" }));
}

#[laravel::test(app = with_home_assistant)]
async fn a_rejected_token_counts_as_unreachable(app: Application) {
    let _http = client::fake().with(STATES, 401);

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.status", "unreachable");
}

#[laravel::test(app = with_home_assistant)]
async fn the_setpoint_changes_through_home_assistant(app: Application) {
    let http = client::fake()
        .with(STATES, serve(states()))
        .with(SERVICES, json!([]))
        .prevent_stray_requests();

    app.patch("/climate")
        .json(json!({ "setpoint": 70.0 }))
        .await
        .assert_redirect();

    http.assert_sent(service_call(
        "set_temperature",
        json!({ "entity_id": "climate.main_floor", "temperature": 70.0 }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn heat_cool_keeps_a_range(app: Application) {
    let http = client::fake().with(STATES, serve(states())).with(SERVICES, json!([]));

    app.patch("/climate")
        .json(json!({ "low": 66.0, "high": 76.0 }))
        .await
        .assert_redirect();

    http.assert_sent(service_call(
        "set_temperature",
        json!({ "entity_id": "climate.main_floor", "target_temp_low": 66.0, "target_temp_high": 76.0 }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn the_setpoint_stays_in_the_thermostats_range(app: Application) {
    let http = client::fake().with(STATES, serve(states())).with(SERVICES, json!([]));

    app.patch("/climate")
        .json(json!({ "setpoint": 93.0 }))
        .await
        .assert_invalid_messages(&[("setpoint", "between 45° and 92°")]);
    app.patch("/climate")
        .json(json!({ "low": 76.0, "high": 66.0 }))
        .await
        .assert_invalid(&["setpoint"]);

    http.assert_not_sent(|request| request.method() == Method::POST);
}

#[laravel::test(app = with_home_assistant)]
async fn the_mode_changes_to_one_the_thermostat_offers(app: Application) {
    let http = client::fake().with(STATES, serve(states())).with(SERVICES, json!([]));

    app.patch("/climate")
        .json(json!({ "mode": "cool" }))
        .await
        .assert_redirect();
    app.patch("/climate")
        .json(json!({ "mode": "dry" }))
        .await
        .assert_invalid(&["mode"]);

    http.assert_sent(service_call(
        "set_hvac_mode",
        json!({ "entity_id": "climate.main_floor", "hvac_mode": "cool" }),
    ));
    http.assert_not_sent(|request| request.method() == Method::POST && request.data()["hvac_mode"] == "dry");
}

#[laravel::test(app = with_home_assistant)]
async fn a_change_is_seen_on_the_next_load(app: Application) {
    let http = client::fake().with(STATES, serve(states())).with(SERVICES, json!([]));

    app.get("/").await.assert_ok();
    app.patch("/climate")
        .json(json!({ "mode": "cool" }))
        .await
        .assert_redirect();
    app.get("/").await.assert_ok();

    let reads = http
        .sent()
        .iter()
        .filter(|request| request.url().ends_with("/api/states/binary_sensor.garage_door"))
        .count();
    assert_eq!(reads, 2);
}

#[laravel::test(app = with_home_assistant)]
async fn a_change_home_assistant_refuses_says_so(app: Application) {
    let _http = client::fake().with(STATES, serve(states())).with(SERVICES, 500);

    app.patch("/climate")
        .json(json!({ "setpoint": 70.0 }))
        .await
        .assert_invalid_messages(&[("climate", "Couldn't reach the thermostat")]);
}

#[laravel::test]
async fn without_home_assistant_the_thermostat_cant_change(app: Application) {
    let http = client::fake();

    app.patch("/climate")
        .json(json!({ "mode": "heat" }))
        .await
        .assert_invalid(&["climate"]);
    app.patch("/climate")
        .json(json!({}))
        .await
        .assert_invalid(&["setpoint"]);

    http.assert_nothing_sent();
}
