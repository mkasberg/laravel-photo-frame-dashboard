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
