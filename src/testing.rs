use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests, reading `.env.testing` or `.env` with the overrides below.
pub fn create() -> Application {
    configure().create()
}

pub fn configure() -> ApplicationBuilder {
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing"),
            ("APP_DEBUG", "true"),
            ("BCRYPT_ROUNDS", "4"),
            ("BROADCAST_CONNECTION", "discard"),
            ("CACHE_STORE", "memory"),
            ("DB_CONNECTION", "sqlite"),
            ("FEATURE_STORE", "memory"),
            ("INERTIA_SSR", "false"),
            ("MAIL_MAILER", "log"),
            ("OTEL_SDK_DISABLED", "true"),
            ("QUEUE_CONNECTION", "sync"),
            ("SEARCH_ENGINE", "database"),
            ("SESSION_DRIVER", "memory"),
            ("SMS_SENDER", "log"),
            ("HOUSEHOLD_FILE", "tests/fixtures/household.toml"),
            ("HOME_ASSISTANT_URL", ""),
            ("HOME_ASSISTANT_TOKEN", ""),
            ("HOME_ASSISTANT_THERMOSTAT", ""),
            ("HOME_ASSISTANT_SENSORS", ""),
            ("HOME_ASSISTANT_SHOPPING_LISTS", ""),
            ("IMMICH_URL", ""),
            ("IMMICH_API_KEY", ""),
            ("WEATHER_LATITUDE", ""),
            ("WEATHER_LONGITUDE", ""),
            ("CLAUDE_OAUTH_REFRESH_TOKEN", ""),
            ("CLAUDE_PLAN", "Pro"),
            ("MUSE_PLAN", ""),
            ("WORKFLOW_STORE", "memory"),
        ])
        .refresh_database()
}
