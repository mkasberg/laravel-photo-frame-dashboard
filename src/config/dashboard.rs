use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Dashboard {
    /// The household's time zone, used until the browser reports its own.
    #[env("APP_TIMEZONE", default = "America/New_York")]
    pub timezone: String,

    /// The household's people and calendars (see `household.example.toml`). Empty for nobody.
    #[env("HOUSEHOLD_FILE", default = "household.toml")]
    pub household_file: String,

    /// Pins the dashboard's clock to an RFC 3339 instant, so end-to-end tests and screenshots see
    /// the same day every run.
    #[env("DASHBOARD_NOW")]
    pub now: Option<String>,
}
