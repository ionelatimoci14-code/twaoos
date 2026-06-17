const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true
    },
    linkToken: {
        type: String,
        sparse: true
    },
    linkTokenExpires: {
        type: Date
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ["student", "professor", "organizer", "admin", "company"],
        default: "student"
    },
    university: {
        type: String,
        default: "USV Suceava"
    },
    registeredEvents: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Event"
    }],
    organizedEvents: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Event"
    }],
    createdAt: {
        type: Date,
        default: Date.now
    },
    points: {
        type: Number,
        default: 0
    },
    badges: [{
        type: String
    }],
    tagsOfInterest: [{
        type: String
    }]
});

module.exports = mongoose.model("User", userSchema);
