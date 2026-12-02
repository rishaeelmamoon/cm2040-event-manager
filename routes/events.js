/**
 * routes/events.js
 * Route handlers for organiser and attendee event management.
 */

const express = require("express");
const router = express.Router();

function poundsFromPence(pence) {
    return (Number(pence || 0) / 100).toFixed(2);
}

function penceFromPounds(value) {
    const parsed = Number.parseFloat(value || "0");
    if (Number.isNaN(parsed) || parsed < 0) {
        return 0;
    }
    return Math.round(parsed * 100);
}

function eventFormFromBody(body) {
    return {
        title: (body.title || "").trim(),
        description: (body.description || "").trim(),
        event_date: body.event_date || "",
        full_quantity: Number.parseInt(body.full_quantity || "0", 10),
        full_price_pence: penceFromPounds(body.full_price),
        concession_quantity: Number.parseInt(body.concession_quantity || "0", 10),
        concession_price_pence: penceFromPounds(body.concession_price)
    };
}

function hasValidEventForm(data) {
    return data.title &&
        data.description &&
        data.event_date &&
        Number.isInteger(data.full_quantity) &&
        data.full_quantity >= 0 &&
        Number.isInteger(data.concession_quantity) &&
        data.concession_quantity >= 0;
}

function normaliseEvent(row) {
    return {
        ...row,
        full_price: poundsFromPence(row.full_price_pence),
        concession_price: poundsFromPence(row.concession_price_pence),
        full_available: Math.max(0, row.full_quantity - row.full_sold),
        concession_available: Math.max(0, row.concession_quantity - row.concession_sold)
    };
}

const eventSummaryQuery = `
    SELECT
        e.event_id,
        e.title,
        e.description,
        e.event_date,
        e.status,
        e.created_at,
        e.updated_at,
        e.published_at,
        full_ticket.ticket_type_id AS full_ticket_type_id,
        full_ticket.quantity_total AS full_quantity,
        full_ticket.price_pence AS full_price_pence,
        concession_ticket.ticket_type_id AS concession_ticket_type_id,
        concession_ticket.quantity_total AS concession_quantity,
        concession_ticket.price_pence AS concession_price_pence,
        COALESCE((
            SELECT SUM(bi.quantity)
            FROM booking_items bi
            JOIN ticket_types tt ON tt.ticket_type_id = bi.ticket_type_id
            WHERE tt.event_id = e.event_id AND tt.ticket_name = 'Full price'
        ), 0) AS full_sold,
        COALESCE((
            SELECT SUM(bi.quantity)
            FROM booking_items bi
            JOIN ticket_types tt ON tt.ticket_type_id = bi.ticket_type_id
            WHERE tt.event_id = e.event_id AND tt.ticket_name = 'Concession'
        ), 0) AS concession_sold,
        COALESCE((
            SELECT COUNT(*)
            FROM bookings b
            WHERE b.event_id = e.event_id
        ), 0) AS booking_count,
        COALESCE((
            SELECT SUM(b.total_pence)
            FROM bookings b
            WHERE b.event_id = e.event_id
        ), 0) AS revenue_pence
    FROM events e
    JOIN ticket_types full_ticket ON full_ticket.event_id = e.event_id AND full_ticket.ticket_name = 'Full price'
    JOIN ticket_types concession_ticket ON concession_ticket.event_id = e.event_id AND concession_ticket.ticket_name = 'Concession'
`;

function getSettings(callback) {
    // Purpose: fetch current site name and description. Inputs: none. Outputs: one settings row.
    global.db.get("SELECT * FROM site_settings WHERE settings_id = 1", callback);
}

function getEventsByStatus(status, callback) {
    // Purpose: fetch organiser event lists with ticket and booking totals. Inputs: event status. Outputs: event summary rows.
    global.db.all(
        eventSummaryQuery + " WHERE e.status = ? ORDER BY e.event_date ASC",
        [status],
        function (err, rows) {
            callback(err, rows ? rows.map(normaliseEvent) : rows);
        }
    );
}

function getEventById(eventId, callback) {
    // Purpose: fetch one event with ticket totals and current availability. Inputs: event id. Outputs: one event summary row.
    global.db.get(eventSummaryQuery + " WHERE e.event_id = ?", [eventId], function (err, row) {
        callback(err, row ? normaliseEvent(row) : null);
    });
}

/**
 * GET /
 * Purpose: show the main home page. Inputs: none. Outputs: links to organiser and attendee areas.
 */
router.get("/", function (req, res) {
    res.render("home", { pageTitle: "Event Manager" });
});

/**
 * GET /organiser
 * Purpose: show organiser dashboard. Inputs: none. Outputs: settings, draft events, and published events.
 */
router.get("/organiser", function (req, res, next) {
    getSettings(function (settingsErr, settings) {
        if (settingsErr) {
            next(settingsErr);
            return;
        }

        getEventsByStatus("published", function (publishedErr, publishedEvents) {
            if (publishedErr) {
                next(publishedErr);
                return;
            }

            getEventsByStatus("draft", function (draftErr, draftEvents) {
                if (draftErr) {
                    next(draftErr);
                    return;
                }

                res.render("organiser", {
                    pageTitle: "Organiser Home Page",
                    settings,
                    publishedEvents,
                    draftEvents
                });
            });
        });
    });
});

/**
 * POST /organiser/events/create
 * Purpose: create a new draft event and redirect to its edit page. Inputs: none. Outputs: new draft row.
 */
router.post("/organiser/events/create", function (req, res, next) {
    // Purpose: insert a new draft event with two ticket types. Inputs: default event data. Outputs: created event id.
    global.db.run(
        `INSERT INTO events (title, description, event_date, status, created_at, updated_at)
         VALUES ('Untitled Event', 'Add a clear event description for attendees.', '2026-09-01T18:00', 'draft', datetime('now'), datetime('now'))`,
        function (eventErr) {
            if (eventErr) {
                next(eventErr);
                return;
            }

            const eventId = this.lastID;
            global.db.run(
                `INSERT INTO ticket_types (event_id, ticket_name, quantity_total, price_pence)
                 VALUES (?, 'Full price', 20, 1500), (?, 'Concession', 10, 800)`,
                [eventId, eventId],
                function (ticketErr) {
                    if (ticketErr) {
                        next(ticketErr);
                        return;
                    }

                    res.redirect("/organiser/events/" + eventId + "/edit");
                }
            );
        }
    );
});

/**
 * GET /organiser/settings
 * Purpose: show the site settings form. Inputs: none. Outputs: populated settings form.
 */
router.get("/organiser/settings", function (req, res, next) {
    getSettings(function (err, settings) {
        if (err) {
            next(err);
            return;
        }

        res.render("settings", {
            pageTitle: "Site Settings Page",
            settings,
            error: null
        });
    });
});

/**
 * POST /organiser/settings
 * Purpose: update site settings. Inputs: site name and description. Outputs: updated settings row.
 */
router.post("/organiser/settings", function (req, res, next) {
    const siteName = (req.body.site_name || "").trim();
    const siteDescription = (req.body.site_description || "").trim();

    if (!siteName || !siteDescription) {
        res.status(400).render("settings", {
            pageTitle: "Site Settings Page",
            settings: { site_name: siteName, site_description: siteDescription },
            error: "Please complete both fields."
        });
        return;
    }

    // Purpose: persist organiser settings. Inputs: submitted name and description. Outputs: updated settings row.
    global.db.run(
        `UPDATE site_settings
         SET site_name = ?, site_description = ?, updated_at = datetime('now')
         WHERE settings_id = 1`,
        [siteName, siteDescription],
        function (err) {
            if (err) {
                next(err);
                return;
            }

            res.redirect("/organiser");
        }
    );
});

/**
 * GET /organiser/events/:id/edit
 * Purpose: show event editor. Inputs: event id URL parameter. Outputs: populated event form.
 */
router.get("/organiser/events/:id/edit", function (req, res, next) {
    getEventById(req.params.id, function (err, event) {
        if (err) {
            next(err);
            return;
        }

        if (!event) {
            res.status(404).render("error", {
                pageTitle: "Event not found",
                message: "That event could not be found.",
                backLink: "/organiser"
            });
            return;
        }

        res.render("edit-event", {
            pageTitle: "Organiser Edit Event Page",
            event,
            error: null
        });
    });
});

/**
 * POST /organiser/events/:id/edit
 * Purpose: save edited event details. Inputs: event fields and ticket data. Outputs: updated event and ticket rows.
 */
router.post("/organiser/events/:id/edit", function (req, res, next) {
    const eventId = req.params.id;
    const formData = eventFormFromBody(req.body);

    if (!hasValidEventForm(formData)) {
        getEventById(eventId, function (err, event) {
            if (err) {
                next(err);
                return;
            }

            res.status(400).render("edit-event", {
                pageTitle: "Organiser Edit Event Page",
                event: { ...event, ...formData, full_price: req.body.full_price, concession_price: req.body.concession_price },
                error: "Please complete all fields and use zero or positive ticket quantities."
            });
        });
        return;
    }

    // Purpose: update the selected event. Inputs: submitted event fields. Outputs: updated event row.
    global.db.run(
        `UPDATE events
         SET title = ?, description = ?, event_date = ?, updated_at = datetime('now')
         WHERE event_id = ?`,
        [formData.title, formData.description, formData.event_date, eventId],
        function (eventErr) {
            if (eventErr) {
                next(eventErr);
                return;
            }

            // Purpose: update both ticket allocations and prices. Inputs: event id and ticket form fields. Outputs: updated ticket rows.
            global.db.run(
                `UPDATE ticket_types
                 SET quantity_total = CASE ticket_name WHEN 'Full price' THEN ? ELSE ? END,
                     price_pence = CASE ticket_name WHEN 'Full price' THEN ? ELSE ? END
                 WHERE event_id = ?`,
                [
                    formData.full_quantity,
                    formData.concession_quantity,
                    formData.full_price_pence,
                    formData.concession_price_pence,
                    eventId
                ],
                function (ticketErr) {
                    if (ticketErr) {
                        next(ticketErr);
                        return;
                    }

                    res.redirect("/organiser");
                }
            );
        }
    );
});

/**
 * POST /organiser/events/:id/publish
 * Purpose: publish a draft event. Inputs: event id URL parameter. Outputs: updated event status and publication date.
 */
router.post("/organiser/events/:id/publish", function (req, res, next) {
    // Purpose: change event from draft to published. Inputs: event id. Outputs: updated status and published timestamp.
    global.db.run(
        `UPDATE events
         SET status = 'published', published_at = datetime('now'), updated_at = datetime('now')
         WHERE event_id = ? AND status = 'draft'`,
        [req.params.id],
        function (err) {
            if (err) {
                next(err);
                return;
            }

            res.redirect("/organiser");
        }
    );
});

/**
 * POST /organiser/events/:id/delete
 * Purpose: delete an event. Inputs: event id URL parameter. Outputs: removed event and cascading child rows.
 */
router.post("/organiser/events/:id/delete", function (req, res, next) {
    // Purpose: remove an event and related tickets/bookings through foreign keys. Inputs: event id. Outputs: deleted rows.
    global.db.run("DELETE FROM events WHERE event_id = ?", [req.params.id], function (err) {
        if (err) {
            next(err);
            return;
        }

        res.redirect("/organiser");
    });
});

/**
 * GET /attendee
 * Purpose: show attendee home page. Inputs: none. Outputs: published event list ordered by event date.
 */
router.get("/attendee", function (req, res, next) {
    getSettings(function (settingsErr, settings) {
        if (settingsErr) {
            next(settingsErr);
            return;
        }

        getEventsByStatus("published", function (eventsErr, events) {
            if (eventsErr) {
                next(eventsErr);
                return;
            }

            res.render("attendee", {
                pageTitle: "Attendee Home Page",
                settings,
                events
            });
        });
    });
});

/**
 * GET /attendee/events/:id
 * Purpose: show one attendee event page. Inputs: event id URL parameter. Outputs: event details and booking form.
 */
router.get("/attendee/events/:id", function (req, res, next) {
    getEventById(req.params.id, function (err, event) {
        if (err) {
            next(err);
            return;
        }

        if (!event || event.status !== "published") {
            res.status(404).render("error", {
                pageTitle: "Event not found",
                message: "This event is not available for booking.",
                backLink: "/attendee"
            });
            return;
        }

        res.render("event-detail", {
            pageTitle: "Attendee Event Page",
            event,
            error: null,
            success: req.query.booked ? "Booking confirmed. Thank you for reserving your tickets." : null
        });
    });
});

/**
 * POST /attendee/events/:id/book
 * Purpose: book tickets for a published event. Inputs: attendee name and ticket quantities. Outputs: booking and booking item rows.
 */
router.post("/attendee/events/:id/book", function (req, res, next) {
    const eventId = req.params.id;
    const attendeeName = (req.body.attendee_name || "").trim();
    const fullQuantity = Number.parseInt(req.body.full_quantity || "0", 10);
    const concessionQuantity = Number.parseInt(req.body.concession_quantity || "0", 10);

    getEventById(eventId, function (eventErr, event) {
        if (eventErr) {
            next(eventErr);
            return;
        }

        const invalidSelection = !attendeeName ||
            !event ||
            event.status !== "published" ||
            fullQuantity < 0 ||
            concessionQuantity < 0 ||
            fullQuantity + concessionQuantity < 1 ||
            fullQuantity > event.full_available ||
            concessionQuantity > event.concession_available;

        if (invalidSelection) {
            res.status(400).render("event-detail", {
                pageTitle: "Attendee Event Page",
                event,
                error: "Please enter your name and choose only tickets that are still available.",
                success: null
            });
            return;
        }

        const totalPence = (fullQuantity * event.full_price_pence) + (concessionQuantity * event.concession_price_pence);

        // Purpose: create the booking header. Inputs: attendee name, event id, total price. Outputs: booking id.
        global.db.run(
            `INSERT INTO bookings (event_id, attendee_name, booked_at, total_pence)
             VALUES (?, ?, datetime('now'), ?)`,
            [eventId, attendeeName, totalPence],
            function (bookingErr) {
                if (bookingErr) {
                    next(bookingErr);
                    return;
                }

                const bookingId = this.lastID;
                const items = [];
                if (fullQuantity > 0) {
                    items.push([bookingId, event.full_ticket_type_id, fullQuantity, event.full_price_pence]);
                }
                if (concessionQuantity > 0) {
                    items.push([bookingId, event.concession_ticket_type_id, concessionQuantity, event.concession_price_pence]);
                }

                let completed = 0;
                items.forEach(function (item) {
                    // Purpose: create one booking line per selected ticket type. Inputs: booking id and ticket quantities. Outputs: booking item rows.
                    global.db.run(
                        `INSERT INTO booking_items (booking_id, ticket_type_id, quantity, unit_price_pence)
                         VALUES (?, ?, ?, ?)`,
                        item,
                        function (itemErr) {
                            if (itemErr) {
                                next(itemErr);
                                return;
                            }

                            completed += 1;
                            if (completed === items.length) {
                                res.redirect("/attendee/events/" + eventId + "?booked=1");
                            }
                        }
                    );
                });
            }
        );
    });
});

/**
 * GET /organiser/bookings
 * Purpose: show extension dashboard with booking and revenue summaries. Inputs: none. Outputs: booking list and event statistics.
 */
router.get("/organiser/bookings", function (req, res, next) {
    // Purpose: fetch published and draft event performance figures. Inputs: none. Outputs: event summary rows.
    global.db.all(eventSummaryQuery + " ORDER BY e.event_date ASC", [], function (summaryErr, summaryRows) {
        if (summaryErr) {
            next(summaryErr);
            return;
        }

        // Purpose: fetch booking records with grouped ticket counts. Inputs: none. Outputs: booking detail rows.
        global.db.all(
            `SELECT
                b.booking_id,
                b.attendee_name,
                b.booked_at,
                b.total_pence,
                e.title,
                e.event_date,
                GROUP_CONCAT(tt.ticket_name || ' x ' || bi.quantity, ', ') AS tickets
             FROM bookings b
             JOIN events e ON e.event_id = b.event_id
             JOIN booking_items bi ON bi.booking_id = b.booking_id
             JOIN ticket_types tt ON tt.ticket_type_id = bi.ticket_type_id
             GROUP BY b.booking_id
             ORDER BY b.booked_at DESC`,
            [],
            function (bookingErr, bookings) {
                if (bookingErr) {
                    next(bookingErr);
                    return;
                }

                res.render("bookings", {
                    pageTitle: "Booking Dashboard",
                    events: summaryRows.map(normaliseEvent),
                    bookings,
                    poundsFromPence
                });
            }
        );
    });
});

module.exports = router;
