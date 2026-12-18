use laravel::http::client;
use laravel::storage;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;

const SURF: &str = "4a4385e6-0000-4000-8000-000000000001";
const KITE: &str = "4a4385e6-0000-4000-8000-000000000002";
const CAKE: &str = "4a4385e6-0000-4000-8000-000000000003";

fn with_immich() -> Application {
    let app = app::testing::configure()
        .with_env("IMMICH_URL", "http://immich.test:2283/")
        .with_env("IMMICH_API_KEY", "test-key")
        .create();
    app.travel_to("2026-12-16T21:45:00Z".parse::<Timestamp>().unwrap());
    app
}

/// One page of Immich's metadata search, trimmed to the fields the dashboard reads and a few it doesn't.
fn page(assets: &[(&str, &str, u32, u32)], next_page: Option<&str>) -> Value {
    let items: Vec<Value> = assets
        .iter()
        .map(|(id, local_date_time, width, height)| {
            json!({
                "id": id,
                "type": "IMAGE",
                "localDateTime": local_date_time,
                "fileCreatedAt": "2026-12-09T20:41:42.000Z",
                "isFavorite": true,
                "width": width,
                "height": height,
                "exifInfo": { "exifImageWidth": height, "exifImageHeight": width, "orientation": "6" },
            })
        })
        .collect();

    json!({
        "albums": { "total": 0, "count": 0, "items": [], "facets": [] },
        "assets": { "total": items.len(), "count": items.len(), "items": items, "facets": [], "nextPage": next_page },
    })
}

fn favourites() -> Value {
    page(
        &[
            (SURF, "2021-07-04T09:12:00.000Z", 4000, 3000),
            (KITE, "2024-05-19T23:30:00.000Z", 3024, 4032),
        ],
        None,
    )
}

#[laravel::test(app = with_immich)]
async fn the_frame_shows_the_favourites_in_immich(app: Application) {
    let http = client::fake()
        .with(
            "immich.test:2283/api/search/metadata",
            client::sequence()
                .push(page(&[(SURF, "2021-07-04T09:12:00.000Z", 4000, 3000)], Some("2")))
                .push(page(&[(KITE, "2024-05-19T23:30:00.000Z", 3024, 4032)], None)),
        )
        .prevent_stray_requests();

    app.get("/")
        .await
        .assert_inertia()
        .equals("photos.status", "online")
        .has_count("photos.photos", 2)
        .equals(
            "photos.photos.0",
            json!({
                "id": SURF,
                "url": format!("/photos/{SURF}"),
                "thumbnailUrl": format!("/photos/{SURF}/thumbnail"),
                "orientation": "landscape",
                "takenOn": "2021-07-04",
            }),
        )
        // Taken late in the evening: its own day, not the next one in UTC...
        .equals("photos.photos.1.takenOn", "2024-05-19")
        .equals("photos.photos.1.orientation", "portrait");

    http.assert_sent(|request| {
        request.url() == "http://immich.test:2283/api/search/metadata"
            && request.has_header("x-api-key", "test-key")
            && request.data()["isFavorite"] == true
            && request.data()["type"] == "IMAGE"
            && request.data()["page"] == 2
    });
}

#[laravel::test(app = with_immich)]
async fn the_favourites_are_fetched_at_most_once_a_day(app: Application) {
    let http = client::fake().with("immich.test:2283/api/search/metadata", favourites());

    app.get("/").await.assert_ok();
    app.travel(23.hours());
    app.get("/").await.assert_ok();
    http.assert_sent_count(1);

    // After a day the next poll refreshes it in the background, and after two it waits for Immich...
    app.travel(2.days());
    app.get("/").await.assert_ok();
    http.assert_sent_count(2);
}

#[laravel::test(app = with_immich)]
async fn an_immich_outage_shows_the_last_favourites(app: Application) {
    let _http = client::fake().with(
        "immich.test:2283/api/search/metadata",
        client::sequence().push(favourites()).when_empty(503),
    );

    app.get("/").await.assert_ok();
    app.travel(5.days());

    app.get("/")
        .await
        .assert_inertia()
        .has_count("photos.photos", 2)
        .equals("photos.photos.0.id", SURF);
}

#[laravel::test(app = with_immich)]
async fn an_immich_outage_with_nothing_to_fall_back_on_says_so(app: Application) {
    let _http = client::fake().with("immich.test:2283/api/search/metadata", 503);

    app.get("/")
        .await
        .assert_inertia()
        .equals("photos", json!({ "status": "unreachable" }));
}

#[laravel::test(app = with_immich)]
async fn a_photo_is_fetched_from_immich_once_and_kept(app: Application) {
    let disk = storage::fake("local").unwrap();
    let http = client::fake()
        .with("immich.test:2283/api/search/metadata", favourites())
        .with(
            "immich.test:2283/api/assets/*/thumbnail?size=preview",
            client::response()
                .header("content-type", "image/jpeg")
                .body("the preview"),
        )
        .with(
            "immich.test:2283/api/assets/*/thumbnail?size=thumbnail",
            client::response()
                .header("content-type", "image/webp")
                .body("the thumbnail"),
        )
        .prevent_stray_requests();

    for _ in 0..2 {
        app.get(format!("/photos/{KITE}"))
            .await
            .assert_ok()
            .assert_header("content-type", "image/jpeg")
            .assert_header("cache-control", "public, max-age=2592000, immutable")
            .assert_see("the preview");
        app.get(format!("/photos/{KITE}/thumbnail"))
            .await
            .assert_ok()
            .assert_header("content-type", "image/webp")
            .assert_see("the thumbnail");
    }

    disk.assert_contents(&format!("photos/{KITE}/preview.jpg"), "the preview")
        .await;
    disk.assert_contents(&format!("photos/{KITE}/thumbnail.webp"), "the thumbnail")
        .await;
    let fetched = |size: &'static str| {
        move |request: &client::Request| {
            request.url() == format!("http://immich.test:2283/api/assets/{KITE}/thumbnail?size={size}")
                && request.has_header("x-api-key", "test-key")
        }
    };
    http.assert_sent(fetched("preview"));
    http.assert_sent(fetched("thumbnail"));
    assert_eq!(
        http.sent()
            .iter()
            .filter(|request| request.url().contains("/assets/"))
            .count(),
        2
    );
}

#[laravel::test(app = with_immich)]
async fn only_favourites_can_be_fetched(app: Application) {
    let _disk = storage::fake("local").unwrap();
    let http = client::fake().with("immich.test:2283/api/search/metadata", favourites());

    app.get(format!("/photos/{CAKE}")).await.assert_not_found();
    app.get(format!("/photos/{CAKE}/thumbnail")).await.assert_not_found();

    http.assert_not_sent(|request| request.url().contains("/assets/"));
}

#[laravel::test]
async fn without_immich_the_frame_says_photos_arent_set_up(app: Application) {
    let http = client::fake();

    app.get("/")
        .await
        .assert_inertia()
        .equals("photos", json!({ "status": "unconfigured" }));
    app.get(format!("/photos/{KITE}")).await.assert_not_found();

    http.assert_nothing_sent();
}
