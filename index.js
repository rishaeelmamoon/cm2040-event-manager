/**
 * index.js
 * Main Express application entry point for the CM2040 Event Manager.
 */

const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const app = express();
const port = 3000;

app.use(express.urlencoded({ extended: true }));
app.set("view engine", "ejs");
app.use(express.static(__dirname + "/public"));

global.db = new sqlite3.Database("./database.db", function (err) {
    if (err) {
        console.error(err);
        process.exit(1);
    }

    console.log("Database connected");
    global.db.run("PRAGMA foreign_keys=ON");
});

const eventRoutes = require("./routes/events");
app.use("/", eventRoutes);

app.use(function (req, res) {
    res.status(404).render("error", {
        pageTitle: "Page not found",
        message: "That page does not exist.",
        backLink: "/"
    });
});

app.use(function (err, req, res, next) {
    console.error(err);
    res.status(500).render("error", {
        pageTitle: "Something went wrong",
        message: "The request could not be completed. Please check the form and try again.",
        backLink: req.headers.referer || "/"
    });
});

app.listen(port, function () {
    console.log("Event Manager listening on port " + port);
});
