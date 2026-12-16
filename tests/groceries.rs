use laravel::testing::prelude::*;
use serde_json::Value;

#[laravel::test]
async fn the_dashboard_shows_the_sample_shopping_list(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .component("Dashboard")
        .has_count("groceries.items", 24)
        .has_count("groceries.stores", 2)
        .first("groceries.items", |item| {
            item.equals("name", "Bananas")
                .equals("quantity", 1)
                .equals("note", "Bunch, not too ripe")
                .etc()
        });
}

#[laravel::test]
async fn adding_a_new_item_files_it_in_its_aisle(app: Application) {
    app.post("/groceries")
        .form([("name", "blueberries"), ("store", "grocer")])
        .await
        .assert_redirect();

    app.get("/").await.assert_inertia().contains(
        "groceries.items",
        json!({
            "id": 25, "name": "Blueberries", "category": "Produce", "quantity": 1,
            "store": "grocer", "done": false, "note": null,
        }),
    );
}

#[laravel::test]
async fn adding_an_item_already_on_the_list_adds_one_more(app: Application) {
    app.post("/groceries")
        .form([("name", "avocados"), ("store", "grocer")])
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .has_count("groceries.items", 24)
        .satisfies("groceries.items.2.quantity", |quantity: u32| quantity == 4);
}

#[laravel::test]
async fn adding_a_checked_off_item_puts_it_back(app: Application) {
    app.post("/groceries")
        .form([("name", "Lemons"), ("store", "grocer")])
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .satisfies("groceries.items.21", |item: Value| {
            item["done"] == json!(false) && item["quantity"] == json!(1)
        });
}

#[laravel::test]
async fn an_item_needs_a_name(app: Application) {
    app.post("/groceries")
        .form([("name", ""), ("store", "grocer")])
        .await
        .assert_invalid(&["name"]);
}

#[laravel::test]
async fn items_can_be_checked_off_and_their_quantity_changed(app: Application) {
    app.patch("/groceries/1")
        .json(json!({ "done": true, "quantity": 3 }))
        .await
        .assert_redirect();

    app.get("/").await.assert_inertia().first("groceries.items", |item| {
        item.equals("done", true).equals("quantity", 3).etc()
    });
}

#[laravel::test]
async fn updating_a_missing_item_is_not_found(app: Application) {
    app.patch("/groceries/999")
        .json(json!({ "done": true }))
        .await
        .assert_not_found();
}

#[laravel::test]
async fn clearing_checked_items_removes_only_those(app: Application) {
    app.delete("/checked-groceries").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .has_count("groceries.items", 21)
        .each("groceries.items", |item| item.equals("done", false).etc());
}
