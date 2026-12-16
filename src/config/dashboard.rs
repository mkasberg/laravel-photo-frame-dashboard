use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Dashboard {
    /// The household's time zone, used until the browser reports its own.
    #[env("APP_TIMEZONE", default = "America/New_York")]
    pub timezone: String,
}
