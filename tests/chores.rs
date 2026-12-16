use laravel::testing::prelude::*;

#[laravel::test]
async fn the_dashboard_shows_the_sample_chores(app: Application) {
    app.get("/")
        .await
        .assert_inertia()
        .has_count("chores.routines", 3)
        .has_count("chores.items", 33)
        .equals("chores.stars", json!({ "buzzsaw": 42, "skidmark": 57 }))
        .has_count("chores.week.buzzsaw", 7)
        .equals(
            "chores.week.skidmark",
            json!([true, false, true, true, true, true, false]),
        )
        .first("chores.routines", |routine| {
            routine
                .equals("id", "morning")
                .equals("range", "6 – 11 AM")
                .equals("fromHour", 0)
                .equals("toHour", 11)
                .etc()
        })
        .scope("chores.items.5", |chore| {
            chore
                .equals("id", 6)
                .equals("assignee", "skidmark")
                .equals("title", "Get dressed")
                .equals("done", false)
                .equals("doneBy", json!(null))
                .equals("overdue", false)
                .etc()
        })
        .equals("chores.items.16.overdue", true);
}

#[laravel::test]
async fn completing_a_kids_chore_gives_them_its_stars(app: Application) {
    app.post("/chores/6/completion").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("chores.stars.skidmark", 58)
        .equals("chores.stars.buzzsaw", 42)
        .equals("chores.items.5.done", true);
}

#[laravel::test]
async fn an_any_chore_gives_its_stars_to_whoever_did_it(app: Application) {
    app.post("/chores/21/completion")
        .json(json!({ "by": "buzzsaw" }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("chores.stars.buzzsaw", 43)
        .scope("chores.items.20", |chore| {
            chore.equals("done", true).equals("doneBy", "buzzsaw").etc()
        });
}

#[laravel::test]
async fn a_parent_finishing_an_any_chore_earns_no_stars(app: Application) {
    app.post("/chores/21/completion")
        .json(json!({ "by": "wes" }))
        .await
        .assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("chores.stars", json!({ "buzzsaw": 42, "skidmark": 57 }))
        .equals("chores.items.20.done", true);
}

#[laravel::test]
async fn completing_a_chore_twice_pays_once(app: Application) {
    app.post("/chores/6/completion").await.assert_redirect();
    app.post("/chores/6/completion").await.assert_redirect();

    app.get("/").await.assert_inertia().equals("chores.stars.skidmark", 58);
}

#[laravel::test]
async fn undoing_a_chore_takes_the_stars_back(app: Application) {
    app.post("/chores/21/completion")
        .json(json!({ "by": "skidmark" }))
        .await
        .assert_redirect();
    app.delete("/chores/21/completion").await.assert_redirect();
    app.delete("/chores/12/completion").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("chores.stars", json!({ "buzzsaw": 42, "skidmark": 57 }))
        .scope("chores.items.20", |chore| {
            chore.equals("done", false).equals("doneBy", json!(null)).etc()
        });
}

#[laravel::test]
async fn undoing_a_sample_chore_takes_back_its_assignees_stars(app: Application) {
    app.delete("/chores/1/completion").await.assert_redirect();

    app.get("/")
        .await
        .assert_inertia()
        .equals("chores.stars.buzzsaw", 41)
        .equals("chores.items.0.done", false);
}

#[laravel::test]
async fn only_household_members_can_be_credited(app: Application) {
    app.post("/chores/21/completion")
        .json(json!({ "by": "stranger" }))
        .await
        .assert_invalid(&["by"]);
}

#[laravel::test]
async fn a_missing_chore_is_not_found(app: Application) {
    app.post("/chores/999/completion").await.assert_not_found();
    app.delete("/chores/999/completion").await.assert_not_found();
}
