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
