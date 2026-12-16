// The props the server sends to the Dashboard page (src/http/handlers/dashboard.rs). Instants arrive as
// RFC 3339 strings and dates as YYYY-MM-DD.

export type PersonId = string;

export type Person = {
    id: PersonId;
    name: string;
    color: string;
    rgb: string;
    ink: string;
    age: number | null;
    home: boolean;
    status: string;
    etaMinutes: number | null;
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
    demoExtras: CalendarEvent[];
};

export type Routine = {
    id: string;
    name: string;
    range: string;
    fromHour: number;
    toHour: number;
};

export type Chore = {
    id: number;
    routine: string;
    /** A person's id, or 'any' for a chore anyone can do. */
    assignee: PersonId;
    title: string;
    emoji: string;
    stars: number;
    done: boolean;
    doneBy: PersonId | null;
    overdue: boolean;
};

export type ChoreBoard = {
    routines: Routine[];
    items: Chore[];
    stars: Record<PersonId, number>;
    week: Record<PersonId, boolean[]>;
};

export type GroceryItem = {
    id: number;
    name: string;
    category: string;
    quantity: number;
    store: string;
    done: boolean;
    note: string | null;
};

export type GroceryList = {
    stores: { id: string; name: string }[];
    categoryOrder: { store: string; categories: string[] }[];
    items: GroceryItem[];
    catalog: { name: string; category: string }[];
    usuals: string[];
};

export type GarageDoor = 'closed' | 'open' | 'opening' | 'closing';

export type Device = {
    id: string;
    room: string;
    name: string;
    flaky: boolean;
} & (
    | { kind: 'light'; on: boolean; level: number }
    | { kind: 'blind'; position: number }
    | { kind: 'lock'; locked: boolean }
    | { kind: 'garage'; door: GarageDoor }
);

export type ClimateMode = 'heat' | 'cool' | 'auto' | 'off';

export type HomeControl = {
    rooms: { id: string; name: string }[];
    devices: Device[];
    climate: { current: number; setpoint: number; mode: ClimateMode; humidity: number; outside: number };
    media: { room: string; title: string; artist: string; playing: boolean; volume: number; artUrl: string };
    cameras: { id: string; name: string; snapshotUrl: string }[];
    scenes: { id: string; name: string; icon: string; settings: { device: string; value: number }[] }[];
};

export type Camera = HomeControl['cameras'][number];
export type Scene = HomeControl['scenes'][number];

export type Condition = 'sun' | 'moon' | 'partly' | 'cloud' | 'rain' | 'snow';

export type Forecast = {
    high: number;
    low: number;
    feelsLike: number;
    humidity: number;
    windMph: number;
    hourly: { hour: number; temperature: number; condition: Condition; precipitationChance: number }[];
};

export type Photo = {
    id: string;
    url: string;
    thumbnailUrl: string;
    orientation: 'landscape' | 'portrait';
    takenOn: string;
    place: string;
    sharedBy: PersonId;
    album: string;
};

export type Agent = {
    id: string;
    name: string;
    plan: string;
    color: string;
    rgb: string;
    status: 'ok' | 'degraded';
    incident: string | null;
    meters: { label: string; windowMinutes: number; usedPercent: number; resetsAt: string; detail: string | null }[];
    tokensToday: number;
    costToday: number;
    week: number[];
};

export type DashboardProps = {
    people: Household;
    calendar: Schedule;
    chores: ChoreBoard;
    groceries: GroceryList;
    homeControl: HomeControl;
    weather: Forecast;
    photos: Photo[];
    agents: Agent[];
};
