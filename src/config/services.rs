use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

/// Where to forecast the weather for. Without a location, the dashboard shows sample weather.
#[derive(Debug, Clone, Section)]
pub struct Weather {
    #[env("WEATHER_LATITUDE")]
    pub latitude: Option<String>,

    #[env("WEATHER_LONGITUDE")]
    pub longitude: Option<String>,
}

/// The Immich server whose favourites the frame shows. Without both, the dashboard shows sample photos.
#[derive(Debug, Clone, Section)]
pub struct Immich {
    #[env("IMMICH_URL")]
    pub url: Option<String>,

    #[env("IMMICH_API_KEY")]
    pub api_key: Option<String>,
}

/// The Home Assistant the Home screen shows and controls, and whose to-do lists the Shopping screen keeps.
/// Without a URL and token, both say so.
#[derive(Debug, Clone, Section)]
pub struct HomeAssistant {
    #[env("HOME_ASSISTANT_URL")]
    pub url: Option<String>,

    /// A long-lived access token, from the profile page's Security tab.
    #[env("HOME_ASSISTANT_TOKEN")]
    pub token: Option<String>,

    /// The `climate` entity to show and control, optionally named: `climate.hallway=Main floor`.
    #[env("HOME_ASSISTANT_THERMOSTAT")]
    pub thermostat: Option<String>,

    /// The entities to show the state of, each optionally named, like
    /// `binary_sensor.garage_door=Garage,sensor.bedroom_temperature`.
    #[env("HOME_ASSISTANT_SENSORS", separator = ",")]
    pub sensors: Vec<String>,

    /// The `todo` entities to keep the shopping list in, one per store, each optionally named, like
    /// `todo.shopping_list=Groceries,todo.costco`. Defaults to HA's built-in `todo.shopping_list`.
    #[env("HOME_ASSISTANT_SHOPPING_LISTS", separator = ",")]
    pub shopping_lists: Vec<String>,
}
