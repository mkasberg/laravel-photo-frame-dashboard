//! The shared shopping list, kept in Home Assistant's to-do lists so it's the same list as in its app.
//!
//! Each list in `HOME_ASSISTANT_SHOPPING_LISTS` is one store. A to-do item is only a name and whether
//! it's done, so the aisle is worked out from the name, and the quantity is written into it (see
//! [`Summary`]). Without Home Assistant, or while it can't be reached, the screen says so rather than
//! showing anything made up.

use laravel::cache;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::home_assistant::HomeAssistant;
use crate::config::services;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum GroceryList {
    /// `HOME_ASSISTANT_URL` or `HOME_ASSISTANT_TOKEN` isn't set.
    Unconfigured,
    Unreachable,
    Online(ShoppingList),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShoppingList {
    pub stores: Vec<Store>,
    /// The order to walk the aisles in.
    pub aisles: Vec<String>,
    pub items: Vec<GroceryItem>,
    pub catalog: Vec<CatalogEntry>,
    pub usuals: Vec<String>,
}

/// One of Home Assistant's to-do lists.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Store {
    /// The `todo` entity, like `todo.shopping_list`.
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogEntry {
    pub name: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroceryItem {
    /// Home Assistant's `uid` for the to-do item.
    pub id: String,
    pub name: String,
    pub category: String,
    pub quantity: u32,
    /// The list it's on.
    pub store: String,
    pub done: bool,
}

/// What a change to one item may set.
#[derive(Debug, Default)]
pub struct ItemChanges {
    pub quantity: Option<u32>,
    pub done: Option<bool>,
}

/// Why the list wasn't changed.
#[derive(Debug, thiserror::Error)]
pub enum Refusal {
    #[error("Couldn't reach the shopping list · try again")]
    Unreachable,
    #[error("There's no such list")]
    UnknownStore,
}

impl Refusal {
    /// The request field the refusal is about.
    pub fn field(&self) -> &'static str {
        match self {
            Self::Unreachable => "groceries",
            Self::UnknownStore => "store",
        }
    }
}

/// HA's built-in Shopping List integration, used when `HOME_ASSISTANT_SHOPPING_LISTS` isn't set.
const DEFAULT_LIST: &str = "todo.shopping_list";

/// The page polls every 90 seconds; this only spares Home Assistant a burst of reloads, and every
/// change forgets it.
const CACHE: &str = "groceries:list";

pub async fn list() -> laravel::Result<GroceryList> {
    let Some(home_assistant) = HomeAssistant::configured() else {
        return Ok(GroceryList::Unconfigured);
    };

    let fetched = cache::remember(CACHE, 5.seconds(), async move || fetch(&home_assistant).await).await;

    match fetched {
        Ok(list) => Ok(GroceryList::Online(list)),
        Err(error) => {
            tracing::warn!(%error, "couldn't reach Home Assistant's shopping list");
            Ok(GroceryList::Unreachable)
        }
    }
}

/// Adds `name` to the `store` list. An item already on it gets one more; a checked-off one comes back.
pub async fn add(name: &str, store: &str) -> laravel::Result<Result<(), Refusal>> {
    let Some(home_assistant) = HomeAssistant::configured() else {
        return Ok(Err(Refusal::Unreachable));
    };
    if !lists().iter().any(|list| list.id == store) {
        return Ok(Err(Refusal::UnknownStore));
    }
    let items = match items(&home_assistant, store).await {
        Ok(items) => items,
        Err(error) => return unreachable(error),
    };

    let named = |done: bool| {
        items
            .iter()
            .find(|item| item.done == done && item.name.eq_ignore_ascii_case(name.trim()))
    };
    let (service, data) = if let Some(item) = named(false) {
        let summary = Summary::write(&item.name, item.quantity + 1);
        (
            "update_item",
            json!({ "entity_id": store, "item": item.id, "rename": summary }),
        )
    } else if let Some(item) = named(true) {
        let data = json!({ "entity_id": store, "item": item.id, "rename": item.name, "status": "needs_action" });
        ("update_item", data)
    } else {
        ("add_item", json!({ "entity_id": store, "item": display_name(name) }))
    };

    call(&home_assistant, service, data).await
}

/// Applies `changes` to the item, or returns `None` when no list has such an item.
pub async fn update(id: &str, changes: ItemChanges) -> laravel::Result<Option<Result<(), Refusal>>> {
    let Some(home_assistant) = HomeAssistant::configured() else {
        return Ok(Some(Err(Refusal::Unreachable)));
    };

    let mut found = None;
    for list in lists() {
        match items(&home_assistant, &list.id).await {
            Ok(items) => found = found.or_else(|| items.into_iter().find(|item| item.id == id)),
            Err(error) => return unreachable(error).map(Some),
        }
    }
    let Some(item) = found else {
        return Ok(None);
    };

    let rename = changes
        .quantity
        .filter(|quantity| *quantity != item.quantity)
        .map(|quantity| Summary::write(&item.name, quantity));
    let status = changes.done.map(|done| if done { "completed" } else { "needs_action" });
    if rename.is_none() && status.is_none() {
        return Ok(Some(Ok(())));
    }

    let mut data = json!({ "entity_id": item.store, "item": item.id });
    if let Some(rename) = rename {
        data["rename"] = rename.into();
    }
    if let Some(status) = status {
        data["status"] = status.into();
    }

    call(&home_assistant, "update_item", data).await.map(Some)
}

/// Removes every checked-off item from every list.
pub async fn clear_checked() -> laravel::Result<Result<(), Refusal>> {
    let Some(home_assistant) = HomeAssistant::configured() else {
        return Ok(Err(Refusal::Unreachable));
    };
    let lists: Vec<String> = lists().into_iter().map(|list| list.id).collect();

    call(&home_assistant, "remove_completed_items", json!({ "entity_id": lists })).await
}

async fn call(home_assistant: &HomeAssistant, service: &str, data: Value) -> laravel::Result<Result<(), Refusal>> {
    let outcome = home_assistant.call_service("todo", service, data).await;
    cache::forget(CACHE).await?;

    match outcome {
        Ok(_) => Ok(Ok(())),
        Err(error) => {
            tracing::warn!(%error, service, "Home Assistant refused a shopping list change");
            Ok(Err(Refusal::Unreachable))
        }
    }
}

fn unreachable<T>(error: laravel::Error) -> laravel::Result<Result<T, Refusal>> {
    tracing::warn!(%error, "couldn't reach Home Assistant's shopping list");
    Ok(Err(Refusal::Unreachable))
}

async fn fetch(home_assistant: &HomeAssistant) -> laravel::Result<ShoppingList> {
    let mut stores = Vec::new();
    let mut all = Vec::new();
    for list in lists() {
        let name = match list.name {
            Some(name) => name,
            None => match home_assistant.state(&list.id).await? {
                Some(state) => state.friendly_name(),
                None => list.id.clone(),
            },
        };
        all.extend(items(home_assistant, &list.id).await?);
        stores.push(Store { id: list.id, name });
    }

    Ok(ShoppingList {
        stores,
        aisles: AISLES.iter().map(|aisle| aisle.to_string()).collect(),
        items: all,
        catalog: catalog(),
        usuals: USUALS.iter().map(|name| name.to_string()).collect(),
    })
}

/// Every item on one list, done or not, in the list's order.
async fn items(home_assistant: &HomeAssistant, list: &str) -> laravel::Result<Vec<GroceryItem>> {
    #[derive(Deserialize)]
    struct TodoItem {
        uid: String,
        summary: String,
        status: String,
    }

    let mut response = home_assistant
        .call_service_with_response(
            "todo",
            "get_items",
            json!({ "entity_id": list, "status": ["needs_action", "completed"] }),
        )
        .await?;
    let todo: Vec<TodoItem> = serde_json::from_value(response[list]["items"].take())
        .map_err(|error| laravel::Error::msg(format!("unexpected to-do items from {list}: {error}")))?;

    Ok(todo
        .into_iter()
        .map(|item| {
            let Summary { name, quantity } = Summary::read(&item.summary);
            GroceryItem {
                id: item.uid,
                category: categorize(&name),
                name,
                quantity,
                store: list.to_owned(),
                done: item.status == "completed",
            }
        })
        .collect())
}

/// A list from the config: its `todo` entity, and the name to show instead of Home Assistant's.
struct List {
    id: String,
    name: Option<String>,
}

/// The lists in `HOME_ASSISTANT_SHOPPING_LISTS`, like `todo.shopping_list=Groceries,todo.costco`.
fn lists() -> Vec<List> {
    let config = laravel::config();
    let settings = config.section::<services::HomeAssistant>();
    let lists: Vec<List> = settings
        .shopping_lists
        .iter()
        .filter_map(|setting| {
            let (id, name) = match setting.split_once('=') {
                Some((id, name)) => (id.trim(), Some(name.trim()).filter(|name| !name.is_empty())),
                None => (setting.trim(), None),
            };
            (!id.is_empty()).then(|| List {
                id: id.to_owned(),
                name: name.map(str::to_owned),
            })
        })
        .collect();

    if lists.is_empty() {
        return vec![List {
            id: DEFAULT_LIST.to_owned(),
            name: None,
        }];
    }
    lists
}

/// A to-do item's text: the name, then ` ×N` when there's more than one, like `Eggs ×2`. Reading also
/// takes `x2`, `X2` and `× 2` as typed in Home Assistant's app, but only as the last word, after a
/// space, with 1–99, so names like `7up`, `2% milk`, `Milk 2%` or `Size X` stay whole.
#[derive(Debug, PartialEq)]
pub struct Summary {
    pub name: String,
    pub quantity: u32,
}

impl Summary {
    pub fn read(summary: &str) -> Self {
        let summary = summary.trim();

        Self::split(summary).unwrap_or_else(|| Self {
            name: summary.to_owned(),
            quantity: 1,
        })
    }

    fn split(summary: &str) -> Option<Self> {
        let is_marker = |word: &str| matches!(word, "×" | "x" | "X");
        let (rest, last) = summary.rsplit_once(char::is_whitespace)?;
        let (name, count) = match last.strip_prefix(['×', 'x', 'X']) {
            Some(count) if !count.is_empty() => (rest, count),
            _ => {
                let (name, marker) = rest.trim_end().rsplit_once(char::is_whitespace)?;
                if !is_marker(marker) {
                    return None;
                }
                (name, last)
            }
        };
        if !count.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        let quantity = count.parse().ok().filter(|quantity| (1..=99).contains(quantity))?;
        let name = name.trim_end();

        (!name.is_empty()).then(|| Self {
            name: name.to_owned(),
            quantity,
        })
    }

    pub fn write(name: &str, quantity: u32) -> String {
        match quantity {
            0 | 1 => name.to_owned(),
            quantity => format!("{name} ×{quantity}"),
        }
    }
}

/// The aisle an item belongs in, matched against the catalog by name.
pub fn categorize(name: &str) -> String {
    let name = name.trim().to_lowercase();
    let catalog = CATALOG
        .iter()
        .map(|(entry, category)| (entry.to_lowercase(), *category));
    let words: Vec<&str> = name.split_whitespace().filter(|word| word.len() > 3).collect();

    let exact = catalog.clone().find(|(entry, _)| *entry == name);
    let partial = || {
        catalog
            .clone()
            .find(|(entry, _)| entry.contains(&name) || name.contains(entry.as_str()))
    };
    let by_word = || {
        catalog
            .clone()
            .find(|(entry, _)| words.iter().any(|word| entry.contains(word)))
    };

    exact
        .or_else(partial)
        .or_else(by_word)
        .map_or("Other", |(_, category)| category)
        .to_owned()
}

fn display_name(name: &str) -> String {
    let name = name.trim();

    if let Some((entry, _)) = CATALOG.iter().find(|(entry, _)| entry.eq_ignore_ascii_case(name)) {
        return entry.to_string();
    }

    let mut chars = name.chars();
    chars
        .next()
        .map_or_else(String::new, |first| first.to_uppercase().chain(chars).collect())
}

fn catalog() -> Vec<CatalogEntry> {
    CATALOG
        .iter()
        .map(|(name, category)| CatalogEntry {
            name: name.to_string(),
            category: category.to_string(),
        })
        .collect()
}

const AISLES: [&str; 8] = [
    "Produce",
    "Bakery",
    "Meat & Fish",
    "Dairy & Eggs",
    "Pantry",
    "Frozen",
    "Snacks",
    "Household",
];

const USUALS: [&str; 12] = [
    "Milk 2%",
    "Eggs",
    "Bananas",
    "Bread",
    "Apples",
    "Coffee beans",
    "Greek yogurt",
    "Cheddar",
    "Butter",
    "Baby spinach",
    "Chicken thighs",
    "Paper towels",
];

const CATALOG: [(&str, &str); 67] = [
    ("Apples", "Produce"),
    ("Avocados", "Produce"),
    ("Bananas", "Produce"),
    ("Baby spinach", "Produce"),
    ("Blueberries", "Produce"),
    ("Broccoli", "Produce"),
    ("Carrots", "Produce"),
    ("Cucumber", "Produce"),
    ("Garlic", "Produce"),
    ("Grapes", "Produce"),
    ("Lemons", "Produce"),
    ("Limes", "Produce"),
    ("Onions", "Produce"),
    ("Potatoes", "Produce"),
    ("Strawberries", "Produce"),
    ("Tomatoes", "Produce"),
    ("Bread", "Bakery"),
    ("Bagels", "Bakery"),
    ("Croissants", "Bakery"),
    ("Sourdough loaf", "Bakery"),
    ("Tortillas", "Bakery"),
    ("Hamburger buns", "Bakery"),
    ("Bacon", "Meat & Fish"),
    ("Chicken breasts", "Meat & Fish"),
    ("Chicken thighs", "Meat & Fish"),
    ("Ground beef", "Meat & Fish"),
    ("Salmon fillets", "Meat & Fish"),
    ("Shrimp", "Meat & Fish"),
    ("Butter", "Dairy & Eggs"),
    ("Cheddar", "Dairy & Eggs"),
    ("Cream cheese", "Dairy & Eggs"),
    ("Eggs", "Dairy & Eggs"),
    ("Greek yogurt", "Dairy & Eggs"),
    ("Milk 2%", "Dairy & Eggs"),
    ("Oat milk", "Dairy & Eggs"),
    ("Parmesan", "Dairy & Eggs"),
    ("Black beans", "Pantry"),
    ("Cereal", "Pantry"),
    ("Coffee beans", "Pantry"),
    ("Flour", "Pantry"),
    ("Honey", "Pantry"),
    ("Maple syrup", "Pantry"),
    ("Olive oil", "Pantry"),
    ("Pasta sauce", "Pantry"),
    ("Peanut butter", "Pantry"),
    ("Rice", "Pantry"),
    ("Rigatoni", "Pantry"),
    ("Spaghetti", "Pantry"),
    ("Sugar", "Pantry"),
    ("Tea", "Pantry"),
    ("Frozen peas", "Frozen"),
    ("Frozen berries", "Frozen"),
    ("Ice cream", "Frozen"),
    ("Pizza", "Frozen"),
    ("Waffles", "Frozen"),
    ("Chips", "Snacks"),
    ("Crackers", "Snacks"),
    ("Dark chocolate", "Snacks"),
    ("Goldfish crackers", "Snacks"),
    ("Granola bars", "Snacks"),
    ("Popcorn", "Snacks"),
    ("Dish soap", "Household"),
    ("Dishwasher pods", "Household"),
    ("Garbage bags", "Household"),
    ("Laundry detergent", "Household"),
    ("Paper towels", "Household"),
    ("Toilet paper", "Household"),
];
