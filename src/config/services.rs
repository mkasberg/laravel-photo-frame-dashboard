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

/// The Claude subscription whose usage limits the Agents screen shows. Without a refresh token, the
/// dashboard shows sample usage. The URLs are settings only so the end-to-end tests can serve their own.
#[derive(Debug, Clone, Section)]
pub struct Claude {
    /// The refresh token of a sign-in made just for the dashboard (see `.env.example`). The server
    /// rotates it and keeps the current one in its cache, so this only seeds the first refresh.
    #[env("CLAUDE_OAUTH_REFRESH_TOKEN")]
    pub refresh_token: Option<String>,

    #[env("CLAUDE_PLAN", default = "Pro")]
    pub plan: String,

    #[env("CLAUDE_API_URL", default = "https://api.anthropic.com")]
    pub api_url: String,

    #[env("CLAUDE_OAUTH_TOKEN_URL", default = "https://platform.claude.com/v1/oauth/token")]
    pub token_url: String,
}

/// Meta's Muse, which shares no usage outside its own app. With a plan, the Agents screen shows a card
/// for it that says where to look.
#[derive(Debug, Clone, Section)]
pub struct Muse {
    #[env("MUSE_PLAN")]
    pub plan: Option<String>,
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
