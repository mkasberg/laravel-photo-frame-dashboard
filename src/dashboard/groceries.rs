//! The shared shopping list.
//!
//! Sample data lives in memory and resets when the server restarts. To keep the list in the database,
//! replace `Groceries`' fields and method bodies with model queries; the signatures can stay.

use std::sync::Mutex;

use laravel::container::singleton;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroceryList {
    pub stores: Vec<Store>,
    /// Aisle order per store id, plus `all` for the combined list.
    pub category_order: Vec<CategoryOrder>,
    pub items: Vec<GroceryItem>,
    pub catalog: Vec<CatalogEntry>,
    pub usuals: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Store {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryOrder {
    pub store: String,
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CatalogEntry {
    pub name: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GroceryItem {
    pub id: u64,
    pub name: String,
    pub category: String,
    pub quantity: u32,
    pub store: String,
    pub done: bool,
    pub note: Option<String>,
}

/// What a change to one item may set.
#[derive(Debug, Default)]
pub struct ItemChanges {
    pub quantity: Option<u32>,
    pub done: Option<bool>,
}

pub struct Groceries {
    items: Mutex<Vec<GroceryItem>>,
}

#[singleton]
async fn groceries() -> laravel::Result<Groceries> {
    Ok(Groceries {
        items: Mutex::new(sample_items()),
    })
}

impl Groceries {
    pub async fn list(&self) -> laravel::Result<GroceryList> {
        Ok(GroceryList {
            stores: vec![store("grocer", "FreshCo"), store("costco", "Costco")],
            category_order: category_order(),
            items: self.items.lock().unwrap().clone(),
            catalog: catalog(),
            usuals: USUALS.iter().map(|name| name.to_string()).collect(),
        })
    }

    /// Adds `name` to the list. An item already on the list gets one more; a checked-off one comes back.
    pub async fn add(&self, name: &str, store: &str) -> laravel::Result<GroceryItem> {
        let mut items = self.items.lock().unwrap();

        if let Some(item) = items
            .iter_mut()
            .find(|item| !item.done && item.name.eq_ignore_ascii_case(name))
        {
            item.quantity += 1;
            return Ok(item.clone());
        }

        if let Some(item) = items
            .iter_mut()
            .find(|item| item.done && item.name.eq_ignore_ascii_case(name))
        {
            item.done = false;
            item.quantity = 1;
            return Ok(item.clone());
        }

        let item = GroceryItem {
            id: items.iter().map(|item| item.id).max().unwrap_or(0) + 1,
            name: display_name(name),
            category: categorize(name),
            quantity: 1,
            store: store.to_owned(),
            done: false,
            note: None,
        };
        items.push(item.clone());

        Ok(item)
    }

    /// Applies `changes` to the item, or returns `None` when there's no such item.
    pub async fn update(&self, id: u64, changes: ItemChanges) -> laravel::Result<Option<GroceryItem>> {
        let mut items = self.items.lock().unwrap();
        let Some(item) = items.iter_mut().find(|item| item.id == id) else {
            return Ok(None);
        };

        if let Some(quantity) = changes.quantity {
            item.quantity = quantity.max(1);
        }
        if let Some(done) = changes.done {
            item.done = done;
        }

        Ok(Some(item.clone()))
    }

    /// Removes every checked-off item and returns how many there were.
    pub async fn clear_checked(&self) -> laravel::Result<usize> {
        let mut items = self.items.lock().unwrap();
        let before = items.len();
        items.retain(|item| !item.done);

        Ok(before - items.len())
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

fn store(id: &str, name: &str) -> Store {
    Store {
        id: id.to_owned(),
        name: name.to_owned(),
    }
}

fn category_order() -> Vec<CategoryOrder> {
    let aisles = |order: &[&str]| order.iter().map(|category| category.to_string()).collect();
    let grocer = [
        "Produce",
        "Bakery",
        "Meat & Fish",
        "Dairy & Eggs",
        "Pantry",
        "Frozen",
        "Snacks",
        "Household",
    ];
    let costco = [
        "Household",
        "Pantry",
        "Snacks",
        "Dairy & Eggs",
        "Meat & Fish",
        "Frozen",
        "Produce",
        "Bakery",
    ];

    vec![
        CategoryOrder {
            store: "all".to_owned(),
            categories: aisles(&grocer),
        },
        CategoryOrder {
            store: "grocer".to_owned(),
            categories: aisles(&grocer),
        },
        CategoryOrder {
            store: "costco".to_owned(),
            categories: aisles(&costco),
        },
    ]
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

fn sample_items() -> Vec<GroceryItem> {
    let items = [
        ("Bananas", "Produce", 1, "grocer", false, Some("Bunch, not too ripe")),
        ("Baby spinach", "Produce", 1, "grocer", false, None),
        ("Avocados", "Produce", 3, "grocer", false, None),
        ("Honeycrisp apples", "Produce", 6, "grocer", false, None),
        ("Sourdough loaf", "Bakery", 1, "grocer", false, None),
        ("Bagels", "Bakery", 2, "costco", false, Some("Everything")),
        ("Chicken thighs", "Meat & Fish", 1, "grocer", false, Some("Boneless")),
        ("Salmon fillets", "Meat & Fish", 2, "grocer", false, None),
        ("Milk 2%", "Dairy & Eggs", 2, "costco", false, None),
        ("Eggs", "Dairy & Eggs", 1, "costco", false, Some("2 dozen")),
        ("Greek yogurt", "Dairy & Eggs", 1, "grocer", false, None),
        ("Aged cheddar", "Dairy & Eggs", 1, "grocer", false, None),
        ("Rigatoni", "Pantry", 2, "grocer", false, None),
        ("Olive oil", "Pantry", 1, "costco", false, None),
        ("Coffee beans", "Pantry", 1, "grocer", false, Some("Dark roast")),
        ("Frozen peas", "Frozen", 1, "grocer", false, None),
        ("Waffles", "Frozen", 1, "grocer", false, None),
        ("Goldfish crackers", "Snacks", 1, "costco", false, None),
        ("Granola bars", "Snacks", 1, "grocer", false, None),
        ("Paper towels", "Household", 1, "costco", false, None),
        ("Dish soap", "Household", 1, "grocer", false, None),
        ("Lemons", "Produce", 2, "grocer", true, None),
        ("Butter", "Dairy & Eggs", 1, "grocer", true, None),
        ("Tortillas", "Bakery", 1, "grocer", true, None),
    ];

    items
        .into_iter()
        .zip(1..)
        .map(|((name, category, quantity, store, done, note), id)| GroceryItem {
            id,
            name: name.to_owned(),
            category: category.to_owned(),
            quantity,
            store: store.to_owned(),
            done,
            note: note.map(str::to_owned),
        })
        .collect()
}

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
