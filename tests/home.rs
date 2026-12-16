use laravel::testing::prelude::*;
use serde_json::Value;

fn device<'a>(devices: &'a [Value], id: &str) -> &'a Value {
    devices
        .iter()
        .find(|device| device["id"] == id)
        .expect("sample device exists")
}

#[laravel::test]
async fn the_dashboard_shows_the_sample_home(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .has_count("homeControl.rooms", 5)
        .has_count("homeControl.devices", 19)
        .has_count("homeControl.cameras", 3)
        .has_count("homeControl.scenes", 5)
        .equals(
            "homeControl.devices.0",
            json!({ "id": "k-pend", "room": "kitchen", "name": "Pendants", "flaky": false, "kind": "light", "on": true, "level": 80 }),
        )
        .equals(
            "homeControl.devices.10",
            json!({ "id": "g-door", "room": "entry", "name": "Garage", "flaky": false, "kind": "garage", "door": "closed" }),
        )
        .equals(
            "homeControl.devices.6",
            json!({ "id": "l-blinds", "room": "living", "name": "Blinds", "flaky": false, "kind": "blind", "position": 60 }),
        )
        .equals(
            "homeControl.devices.8",
            json!({ "id": "e-door", "room": "entry", "name": "Front Door", "flaky": false, "kind": "lock", "locked": true }),
        )
        .equals("homeControl.devices.16.flaky", true)
        .equals(
            "homeControl.climate",
            json!({ "current": 20.5, "setpoint": 21.5, "mode": "heat", "humidity": 42, "outside": 14 }),
        )
        .equals(
            "homeControl.media",
            json!({
                "room": "Kitchen", "title": "Harvest Moon", "artist": "Neil Young", "playing": true,
                "volume": 35, "artUrl": "/images/media/harvest-vinyl.jpg",
            }),
        )
        .equals(
            "homeControl.cameras.0",
            json!({ "id": "c-front", "name": "Front Porch", "snapshotUrl": "/images/cameras/porch-steps.jpg" }),
        )
        .scope("homeControl.scenes.0", |scene| {
            scene.equals("id", "morning").equals("icon", "sunrise").has_count("settings", 5).etc()
        });
}

#[laravel::test]
async fn a_light_can_be_switched_and_dimmed(app: Application) {
    app.patch("/devices/k-island")
        .json(json!({ "on": true, "level": 40 }))
        .await
        .assert_redirect();

    app.get("/").await.assert_inertia().equals(
        "homeControl.devices.2",
        json!({ "id": "k-island", "room": "kitchen", "name": "Island", "flaky": false, "kind": "light", "on": true, "level": 40 }),
    );
}

#[laravel::test]
async fn changes_that_dont_fit_the_device_are_ignored(app: Application) {
    app.patch("/devices/k-speaker")
        .json(json!({ "on": true, "position": 20 }))
        .await
        .assert_redirect();

    app.get("/").await.assert_inertia().equals(
        "homeControl.devices.3",
        json!({ "id": "k-speaker", "room": "kitchen", "name": "Window Shade", "flaky": false, "kind": "blind", "position": 20 }),
    );
}

#[laravel::test]
async fn locks_and_the_garage_door_can_be_changed(app: Application) {
    app.patch("/devices/e-door")
        .json(json!({ "locked": false }))
        .await
        .assert_redirect();
    app.patch("/devices/g-door")
        .json(json!({ "door": "opening" }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.devices.8.locked", false)
        .equals("homeControl.devices.10.door", "opening");
}

#[laravel::test]
async fn a_device_update_must_be_in_range(app: Application) {
    app.patch("/devices/k-pend")
        .json(json!({ "level": 101 }))
        .await
        .assert_invalid(&["level"]);
    app.patch("/devices/g-door")
        .json(json!({ "door": "ajar" }))
        .await
        .assert_invalid(&["door"]);
}

#[laravel::test]
async fn updating_a_missing_device_is_not_found(app: Application) {
    app.patch("/devices/nope")
        .json(json!({ "on": true }))
        .await
        .assert_not_found();
}

#[laravel::test]
async fn a_flaky_device_reports_it_couldnt_be_reached(app: Application) {
    app.patch("/devices/y-string")
        .json(json!({ "on": true }))
        .await
        .assert_invalid(&["device"]);

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.devices.16.on", false);
}

#[laravel::test]
async fn several_devices_can_change_at_once(app: Application) {
    app.patch("/device-states")
        .json(json!({ "devices": [
            { "id": "k-pend", "on": false },
            { "id": "l-lamp", "on": false },
            { "id": "e-door", "locked": false },
            { "id": "y-string", "on": true },
            { "id": "nope", "on": true },
        ] }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("homeControl.devices", |devices: Vec<Value>| {
            device(&devices, "k-pend")["on"] == false
                && device(&devices, "l-lamp")["on"] == false
                && device(&devices, "e-door")["locked"] == false
                && device(&devices, "y-string")["on"] == false
        });
}

#[laravel::test]
async fn batch_changes_need_a_device_id(app: Application) {
    app.patch("/device-states")
        .json(json!({ "devices": [{ "on": true }] }))
        .await
        .assert_invalid(&["devices.0.id"]);
}

#[laravel::test]
async fn the_movie_scene_dims_lights_and_closes_the_blinds(app: Application) {
    app.post("/scenes/movie/activation").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("homeControl.devices", |devices: Vec<Value>| {
            device(&devices, "k-pend")["on"] == false
                && device(&devices, "k-under")["on"] == true
                && device(&devices, "k-under")["level"] == 15
                && device(&devices, "l-fire")["level"] == 30
                && device(&devices, "l-blinds")["position"] == 0
        });
}

#[laravel::test]
async fn the_away_scene_also_locks_every_lock(app: Application) {
    app.patch("/devices/e-door")
        .json(json!({ "locked": false }))
        .await
        .assert_redirect();
    app.patch("/devices/y-back")
        .json(json!({ "locked": false }))
        .await
        .assert_redirect();

    app.post("/scenes/away/activation").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("homeControl.devices", |devices: Vec<Value>| {
            ["e-door", "g-side", "y-back"]
                .iter()
                .all(|id| device(&devices, id)["locked"] == true)
                && device(&devices, "e-porch")["on"] == true
                && device(&devices, "u-maya")["on"] == false
        });
}

#[laravel::test]
async fn the_dinner_scene_leaves_locks_alone(app: Application) {
    app.patch("/devices/e-door")
        .json(json!({ "locked": false }))
        .await
        .assert_redirect();
    app.post("/scenes/dinner/activation").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.devices.8.locked", false);
}

#[laravel::test]
async fn activating_a_missing_scene_is_not_found(app: Application) {
    app.post("/scenes/nope/activation").await.assert_not_found();
}

#[laravel::test]
async fn the_thermostat_setpoint_and_mode_can_change(app: Application) {
    app.patch("/climate")
        .json(json!({ "setpoint": 23.0 }))
        .await
        .assert_redirect();
    app.patch("/climate")
        .json(json!({ "mode": "cool" }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.climate.setpoint", 23.0)
        .equals("homeControl.climate.mode", "cool");
}

#[laravel::test]
async fn raising_the_setpoint_turns_a_thermostat_that_is_off_back_to_heat(app: Application) {
    app.patch("/climate")
        .json(json!({ "mode": "off" }))
        .await
        .assert_redirect();
    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.climate.mode", "off");

    app.patch("/climate")
        .json(json!({ "setpoint": 22.0 }))
        .await
        .assert_redirect();
    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.climate.mode", "heat");
}

#[laravel::test]
async fn the_setpoint_stays_between_15_and_28(app: Application) {
    app.patch("/climate")
        .json(json!({ "setpoint": 30.0 }))
        .await
        .assert_invalid(&["setpoint"]);
    app.patch("/climate")
        .json(json!({ "mode": "turbo" }))
        .await
        .assert_invalid(&["mode"]);
}

#[laravel::test]
async fn the_media_player_can_pause_and_change_volume(app: Application) {
    app.patch("/media")
        .json(json!({ "playing": false, "volume": 50 }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("homeControl.media.playing", false)
        .equals("homeControl.media.volume", 50);
}

#[laravel::test]
async fn the_volume_cannot_pass_100(app: Application) {
    app.patch("/media")
        .json(json!({ "volume": 101 }))
        .await
        .assert_invalid(&["volume"]);
}
