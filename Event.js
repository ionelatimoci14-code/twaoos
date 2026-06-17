const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    category: {
        type: String,
        enum: ["lecture", "workshop", "seminar", "conference", "sports", "cultural", "social", "other"],
        required: true
    },
    startDate: {
        type: Date,
        required: true
    },
    endDate: {
        type: Date,
        required: true
    },
    location: {
        type: String,
        required: true
    },
    organizer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    participationMode: {
        type: String,
        enum: ["in-person", "online", "hybrid"],
        required: true
    },
    maxParticipants: {
        type: Number,
        default: null // null means unlimited
    },
    registrationDeadline: {
        type: Date,
        default: null
    },
    registrationLink: {
        type: String,
        default: null
    },
    qrCode: {
        type: String,
        default: null
    },
    sponsors: [{
        type: String,
        default: null
    }],
    status: {
        type: String,
        enum: ["pending", "approved", "rejected", "cancelled"],
        default: "pending"
    },
    image: {
        type: String,
        default: null
    },
    isFree: {
        type: Boolean,
        default: true
    },
    isLoggedInOnly: {
        type: Boolean,
        default: false
    },
    registrations: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "EventRegistration"
    }],
    feedback: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Feedback"
    }],
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    },
    waitlist: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }],
    tags: [{
        type: String
    }],
    questions: [{
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        text: String,
        upvotes: { type: Number, default: 0 },
        upvotedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
        createdAt: { type: Date, default: Date.now },
        isAnswered: { type: Boolean, default: false }
    }],
    materials: [{
        title: String,
        link: String
    }],
    gallery: [{
        type: String
    }]
});

module.exports = mongoose.model("Event", eventSchema);
