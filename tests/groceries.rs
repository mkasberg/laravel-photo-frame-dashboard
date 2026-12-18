use app::dashboard::groceries::Summary;
use laravel::http::Method;
use laravel::http::client::{self, Request};
use laravel::testing::prelude::*;
use serde_json::Value;

const STATES: &str = "ha.test:8123/api/states/*";
const SERVICES: &str = "ha.test:8123/api/services/*";
const LIST: &str = "todo.shopping_list";

fn with_home_assistant() -> Application {
    home_assistant().create()
}

fn with_two_lists() -> Application {
    home_assistant()
        .with_env(
            "HOME_ASSISTANT_SHOPPING_LISTS",
            "todo.shopping_list=Groceries, todo.costco",
        )
        .create()
}

fn home_assistant() -> laravel::foundation::ApplicationBuilder {
    app::testing::configure()
        .with_env("HOME_ASSISTANT_URL", "http://ha.test:8123")
        .with_env("HOME_ASSISTANT_TOKEN", "test-token")
}

/// The demo house's to-do lists, keyed by entity, as `todo.get_items` lists their items.
fn todo() -> Value {
    serde_json::from_str(include_str!("fixtures/home-assistant/todo.json")).unwrap()
}

fn states() -> Vec<Value> {
    serde_json::from_str(include_str!("fixtures/home-assistant/states.json")).unwrap()
}

fn serve_states(request: &Request) -> client::FakeResponse {
    let id = request.url().rsplit('/').next().unwrap_or_default().to_owned();
    match states().into_iter().find(|state| state["entity_id"] == id.as_str()) {
        Some(state) => client::response().json(state),
        None => client::response()
            .status(404)
            .json(json!({ "message": "Entity not found." })),
    }
}

/// Answers `todo.get_items` from the fixture, and every other service with no changed states.
fn serve_services(request: &Request) -> client::FakeResponse {
    if !request.url().contains("/todo/get_items") {
        return client::response().json(json!([]));
    }
    let list = request.data()["entity_id"].as_str().unwrap_or_default().to_owned();
    let items = todo()[&list].clone();

    client::response().json(json!({
        "changed_states": [],
        "service_response": { list: { "items": items } },
    }))
}

fn fake() -> client::HttpFake {
    client::fake().with(STATES, serve_states).with(SERVICES, serve_services)
}

fn todo_call(service: &'static str, data: Value) -> impl Fn(&Request) -> bool {
    move |request: &Request| {
        request.method() == Method::POST
            && request.url() == format!("http://ha.test:8123/api/services/todo/{service}")
            && request.has_header("authorization", "Bearer test-token")
            && request.data() == data
    }
}

fn is_write(request: &Request) -> bool {
    request.method() == Method::POST && !request.url().contains("/todo/get_items")
}

#[laravel::test]
fn quantities_are_written_into_the_name_and_read_back() {
    let read = |summary: &str| {
        let Summary { name, quantity } = Summary::read(summary);
        (name, quantity)
    };

    assert_eq!(Summary::write("Eggs", 1), "Eggs");
    assert_eq!(Summary::write("Eggs", 2), "Eggs ×2");
    assert_eq!(read("Eggs ×2"), ("Eggs".into(), 2));
    assert_eq!(read("Eggs x12"), ("Eggs".into(), 12));
    assert_eq!(read("Eggs X3"), ("Eggs".into(), 3));
    assert_eq!(read(" Eggs × 2 "), ("Eggs".into(), 2));
    assert_eq!(read("Eggs x 2"), ("Eggs".into(), 2));
    assert_eq!(read("Eggs"), ("Eggs".into(), 1));

    for whole in [
        "2% milk",
        "Milk 2%",
        "7up",
        "Size X",
        "x2",
        "Box x2b",
        "Tape x100",
        "Eggs ×0",
        "2x4 boards",
    ] {
        assert_eq!(read(whole), (whole.into(), 1), "{whole}");
    }
}

#[laravel::test]
async fn without_home_assistant_the_screen_says_it_isnt_set_up(app: Application) {
    let http = client::fake();

    app.get("/")
        .await
        .assert_inertia()
        .equals("groceries", json!({ "status": "unconfigured" }));

    http.assert_nothing_sent();
}

#[laravel::test(app = with_home_assistant)]
async fn the_list_comes_from_home_assistants_shopping_list(app: Application) {
    let http = fake().prevent_stray_requests();

    app.get("/")
        .await
        .assert_dont_see("test-token")
        .assert_inertia()
        .equals("groceries.status", "online")
        .equals("groceries.stores", json!([{ "id": LIST, "name": "Shopping list" }]))
        .has_count("groceries.items", 24)
        .equals(
            "groceries.items.2",
            json!({
                "id": "5e1f0c2a-0000-4000-8000-000000000003", "name": "Avocados", "category": "Produce",
                "quantity": 3, "store": LIST, "done": false,
            }),
        )
        .equals("groceries.items.12.name", "Rigatoni")
        .equals("groceries.items.12.quantity", 2)
        .equals("groceries.items.21.done", true)
        .has("groceries.catalog")
        .has("groceries.usuals")
        .equals("groceries.aisles.0", "Produce");

    http.assert_sent(|request| {
        request.method() == Method::POST
            && request.url() == "http://ha.test:8123/api/services/todo/get_items?return_response=true"
            && request.has_header("authorization", "Bearer test-token")
            && request.data() == json!({ "entity_id": LIST, "status": ["needs_action", "completed"] })
    });
}

#[laravel::test(app = with_two_lists)]
async fn each_list_is_a_store_named_in_the_config_or_by_home_assistant(app: Application) {
    let _http = fake().prevent_stray_requests();

    app.get("/")
        .await
        .assert_inertia()
        .equals(
            "groceries.stores",
            json!([{ "id": LIST, "name": "Groceries" }, { "id": "todo.costco", "name": "Costco" }]),
        )
        .has_count("groceries.items", 27)
        .equals("groceries.items.26.name", "Frozen berries")
        .equals("groceries.items.26.store", "todo.costco");
}

#[laravel::test(app = with_home_assistant)]
async fn the_list_is_fetched_at_most_every_five_seconds(app: Application) {
    let http = fake();

    app.get("/").await.assert_ok();
    app.get("/").await.assert_ok();
    let fetches = || {
        http.sent()
            .iter()
            .filter(|request| request.url().contains("/todo/get_items"))
            .count()
    };
    assert_eq!(fetches(), 1);

    app.travel(6.seconds());
    app.get("/").await.assert_ok();
    assert_eq!(fetches(), 2);
}

#[laravel::test(app = with_home_assistant)]
async fn an_unreachable_home_assistant_says_so(app: Application) {
    let _http = client::fake()
        .with(STATES, client::failed_connection())
        .with(SERVICES, client::failed_connection());

    app.get("/")
        .await
        .assert_inertia()
        .equals("groceries", json!({ "status": "unreachable" }));
}

#[laravel::test(app = with_home_assistant)]
async fn a_rejected_token_counts_as_unreachable(app: Application) {
    let _http = client::fake().with(STATES, 401).with(SERVICES, 401);

    app.get("/")
        .await
        .assert_inertia()
        .equals("groceries.status", "unreachable");
}

#[laravel::test(app = with_home_assistant)]
async fn an_answer_without_the_list_counts_as_unreachable(app: Application) {
    let _http = client::fake().with(STATES, serve_states).with(SERVICES, json!([]));

    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .equals("groceries.status", "unreachable");
}

#[laravel::test(app = with_home_assistant)]
async fn adding_a_new_item_adds_it_to_the_list(app: Application) {
    let http = fake();

    app.post("/groceries")
        .form([("name", "blueberries"), ("store", LIST)])
        .await
        .assert_redirect();

    http.assert_sent(todo_call(
        "add_item",
        json!({ "entity_id": LIST, "item": "Blueberries" }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn adding_an_item_already_on_the_list_adds_one_more(app: Application) {
    let http = fake();

    app.post("/groceries")
        .form([("name", "avocados"), ("store", LIST)])
        .await
        .assert_redirect();

    http.assert_sent(todo_call(
        "update_item",
        json!({ "entity_id": LIST, "item": "5e1f0c2a-0000-4000-8000-000000000003", "rename": "Avocados ×4" }),
    ));
    http.assert_not_sent(|request| request.url().ends_with("/add_item"));
}

#[laravel::test(app = with_home_assistant)]
async fn adding_a_checked_off_item_puts_it_back(app: Application) {
    let http = fake();

    app.post("/groceries")
        .form([("name", "Lemons"), ("store", LIST)])
        .await
        .assert_redirect();

    http.assert_sent(todo_call(
        "update_item",
        json!({
            "entity_id": LIST, "item": "5e1f0c2a-0000-4000-8000-000000000022",
            "rename": "Lemons", "status": "needs_action",
        }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn an_item_goes_on_a_configured_list(app: Application) {
    let http = fake();

    app.post("/groceries")
        .form([("name", "Lemons"), ("store", "todo.costco")])
        .await
        .assert_invalid(&["store"]);

    http.assert_not_sent(is_write);
}

#[laravel::test(app = with_home_assistant)]
async fn an_item_needs_a_name(app: Application) {
    let _http = fake();

    app.post("/groceries")
        .form([("name", ""), ("store", LIST)])
        .await
        .assert_invalid(&["name"]);
}

#[laravel::test(app = with_home_assistant)]
async fn items_can_be_checked_off_and_their_quantity_changed(app: Application) {
    let http = fake();

    app.patch("/groceries/5e1f0c2a-0000-4000-8000-000000000001")
        .json(json!({ "done": true, "quantity": 3 }))
        .await
        .assert_redirect();
    app.patch("/groceries/5e1f0c2a-0000-4000-8000-000000000003")
        .json(json!({ "quantity": 1 }))
        .await
        .assert_redirect();

    http.assert_sent(todo_call(
        "update_item",
        json!({
            "entity_id": LIST, "item": "5e1f0c2a-0000-4000-8000-000000000001",
            "rename": "Bananas ×3", "status": "completed",
        }),
    ));
    http.assert_sent(todo_call(
        "update_item",
        json!({ "entity_id": LIST, "item": "5e1f0c2a-0000-4000-8000-000000000003", "rename": "Avocados" }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn updating_a_missing_item_is_not_found(app: Application) {
    let http = fake();

    app.patch("/groceries/no-such-item")
        .json(json!({ "done": true }))
        .await
        .assert_not_found();

    http.assert_not_sent(is_write);
}

#[laravel::test(app = with_two_lists)]
async fn clearing_checked_items_clears_every_list(app: Application) {
    let http = fake();

    app.delete("/checked-groceries").await.assert_redirect();

    http.assert_sent(todo_call(
        "remove_completed_items",
        json!({ "entity_id": [LIST, "todo.costco"] }),
    ));
}

#[laravel::test(app = with_home_assistant)]
async fn a_change_is_seen_on_the_next_load(app: Application) {
    let http = fake();

    app.get("/").await.assert_ok();
    app.patch("/groceries/5e1f0c2a-0000-4000-8000-000000000001")
        .json(json!({ "done": true }))
        .await
        .assert_redirect();
    let before = http.sent().len();
    app.get("/").await.assert_ok();

    assert!(
        http.sent()[before..]
            .iter()
            .any(|request| request.url().contains("/todo/get_items"))
    );
}

#[laravel::test(app = with_home_assistant)]
async fn a_change_home_assistant_refuses_says_so(app: Application) {
    let _http = client::fake()
        .with(STATES, serve_states)
        .with(SERVICES, |request: &Request| {
            if request.url().contains("/todo/get_items") {
                serve_services(request)
            } else {
                client::response()
                    .status(500)
                    .json(json!({ "message": "Service failed" }))
            }
        });

    app.post("/groceries")
        .form([("name", "blueberries"), ("store", LIST)])
        .await
        .assert_invalid_messages(&[("groceries", "Couldn't reach the shopping list")]);
    app.delete("/checked-groceries").await.assert_invalid(&["groceries"]);
}

#[laravel::test]
async fn without_home_assistant_the_list_cant_change(app: Application) {
    let http = client::fake();

    app.post("/groceries")
        .form([("name", "blueberries"), ("store", LIST)])
        .await
        .assert_invalid(&["groceries"]);
    app.patch("/groceries/anything")
        .json(json!({ "done": true }))
        .await
        .assert_invalid(&["groceries"]);

    http.assert_nothing_sent();
}
