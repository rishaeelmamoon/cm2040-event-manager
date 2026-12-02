PRAGMA foreign_keys=ON;

BEGIN TRANSACTION;

CREATE TABLE IF NOT EXISTS site_settings (
    settings_id INTEGER PRIMARY KEY CHECK (settings_id = 1),
    site_name TEXT NOT NULL,
    site_description TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    event_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    published_at TEXT
);

CREATE TABLE IF NOT EXISTS ticket_types (
    ticket_type_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    ticket_name TEXT NOT NULL,
    quantity_total INTEGER NOT NULL CHECK (quantity_total >= 0),
    price_pence INTEGER NOT NULL CHECK (price_pence >= 0),
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
    booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    attendee_name TEXT NOT NULL,
    booked_at TEXT NOT NULL DEFAULT (datetime('now')),
    total_pence INTEGER NOT NULL CHECK (total_pence >= 0),
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS booking_items (
    booking_item_id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER NOT NULL,
    ticket_type_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_pence INTEGER NOT NULL CHECK (unit_price_pence >= 0),
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
    FOREIGN KEY (ticket_type_id) REFERENCES ticket_types(ticket_type_id) ON DELETE CASCADE
);

INSERT INTO site_settings (settings_id, site_name, site_description, updated_at)
VALUES (
    1,
    'Lumen Arts Events',
    'Small gallery talks, evening workshops, and creative meetups designed for curious local audiences.',
    datetime('now')
);

INSERT INTO events (event_id, title, description, event_date, status, created_at, updated_at, published_at)
VALUES
    (
        1,
        'Curator Evening: Light and Texture',
        'A guided evening viewing with the curator, followed by questions and relaxed discussion in the studio.',
        '2026-08-14T18:30',
        'published',
        datetime('now', '-14 days'),
        datetime('now', '-8 days'),
        datetime('now', '-8 days')
    ),
    (
        2,
        'Watercolour Saturday Workshop',
        'A practical beginner-friendly session covering washes, layering, and expressive detail work.',
        '2026-08-23T10:00',
        'published',
        datetime('now', '-10 days'),
        datetime('now', '-6 days'),
        datetime('now', '-6 days')
    ),
    (
        3,
        'Draft: Printmaking Taster',
        'A short linocut introduction planned for autumn. Details can be refined before publication.',
        '2026-09-12T14:00',
        'draft',
        datetime('now', '-2 days'),
        datetime('now', '-2 days'),
        NULL
    );

INSERT INTO ticket_types (event_id, ticket_name, quantity_total, price_pence)
VALUES
    (1, 'Full price', 30, 1800),
    (1, 'Concession', 12, 1000),
    (2, 'Full price', 18, 2800),
    (2, 'Concession', 8, 1800),
    (3, 'Full price', 20, 1600),
    (3, 'Concession', 10, 900);

INSERT INTO bookings (booking_id, event_id, attendee_name, booked_at, total_pence)
VALUES
    (1, 1, 'Amara Singh', datetime('now', '-4 days'), 2800),
    (2, 2, 'Leo Martin', datetime('now', '-2 days'), 5600);

INSERT INTO booking_items (booking_id, ticket_type_id, quantity, unit_price_pence)
VALUES
    (1, 1, 1, 1800),
    (1, 2, 1, 1000),
    (2, 3, 2, 2800);

COMMIT;
