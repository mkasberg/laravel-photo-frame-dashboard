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
