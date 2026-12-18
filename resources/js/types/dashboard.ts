// The props the server sends to the Dashboard page (src/http/handlers/dashboard.rs). Instants arrive as
// RFC 3339 strings and dates as YYYY-MM-DD.

export type PersonId = string;

export type Person = {
    id: PersonId;
    name: string;
    color: string;
    rgb: string;
    ink: string;
};

export type Household = {
    members: Person[];
    family: Person;
};

export type CalendarEvent = {
    id: string;
    title: string;
    people: PersonId[];
    start: string;
    end: string;
    allDay: boolean;
    location: string | null;
    travelMinutes: number | null;
    notes: string | null;
};

export type Schedule = {
    events: CalendarEvent[];
};

export type GroceryItem = {
    /** Home Assistant's `uid` for the to-do item. */
    id: string;
    name: string;
    category: string;
    quantity: number;
    /** The `todo` list it's on. */
    store: string;
    done: boolean;
};

/** The shopping list, kept in Home Assistant's to-do lists: one per store. */
export type ShoppingList = {
    stores: { id: string; name: string }[];
    /** The order to walk the aisles in. */
    aisles: string[];
    items: GroceryItem[];
    catalog: { name: string; category: string }[];
    usuals: string[];
};

export type GroceryList =
    | { status: 'unconfigured' }
    | { status: 'unreachable' }
    | ({ status: 'online' } & ShoppingList);

/** A `climate` entity from Home Assistant, in its units (°F). */
export type Thermostat = {
    name: string;
    available: boolean;
    /** Home Assistant's HVAC mode, like `heat`, `cool`, `heat_cool` or `off`. */
    mode: string;
    modes: string[];
    /** What it's doing now, like `heating` or `idle`. */
    action: string | null;
    current: number | null;
    /** The target in `heat` or `cool`; null in `off` and `heat_cool`. */
    setpoint: number | null;
    /** The range kept in `heat_cool`. */
    low: number | null;
    high: number | null;
    humidity: number | null;
    min: number;
    max: number;
};

export type Sensor = {
    id: string;
    name: string;
    kind: 'garage' | 'door' | 'lock' | 'temperature' | 'humidity' | 'other';
    /** The state as the screen shows it, like `Closed`, `Unlocked` or `74°`. */
    value: string;
    /** Worth a look, like a door left open. */
    alert: boolean;
    /** When the state last changed (RFC 3339), like when a door was opened. */
    since: string | null;
};

export type HomeControl =
    | { status: 'unconfigured' }
    | { status: 'unreachable' }
    | {
          status: 'online';
          thermostat: Thermostat | null;
          sensors: Sensor[];
          /** The sun is down, by Home Assistant's `sun.sun`. */
          dark: boolean;
      };

export type Condition = 'sun' | 'moon' | 'partly' | 'cloud' | 'rain' | 'snow';

export type ForecastHour = {
    hour: number;
    temperature: number;
    condition: Condition;
    precipitationChance: number;
    daylight: boolean;
};

export type ForecastDay = {
    /** YYYY-MM-DD. */
    date: string;
    /** The day's worst weather. */
    condition: Condition;
    high: number;
    low: number;
    precipitationChance: number;
    precipitationInches: number;
    uvIndex: number;
    windMph: number;
    gustMph: number;
    /** The compass point the wind mostly blows from, like `NE`. */
    windFrom: string;
    /** Local HH:MM; null near the poles. */
    sunrise: string | null;
    sunset: string | null;
};

export type Forecast = {
    feelsLike: number;
    humidity: number;
    windMph: number;
    /** Today and then tomorrow, one per hour from midnight: 48 in all. */
    hourly: ForecastHour[];
    /** The next seven days, today first. */
    daily: ForecastDay[];
};

export type Weather = { status: 'unconfigured' } | { status: 'unreachable' } | ({ status: 'online' } & Forecast);

export type Photo = {
    id: string;
    url: string;
    thumbnailUrl: string;
    orientation: 'landscape' | 'portrait';
    takenOn: string;
};

/** The favourites in Immich. */
export type PhotoLibrary =
    | { status: 'unconfigured' }
    | { status: 'unreachable' }
    | { status: 'online'; photos: Photo[] };

export type DashboardProps = {
    people: Household;
    calendar: Schedule;
    groceries: GroceryList;
    homeControl: HomeControl;
    weather: Weather;
    photos: PhotoLibrary;
};
