require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const session = require("express-session");
const passport = require("passport");
require("./config/passport")(passport);

const app = express();

app.use(cors());
const path = require("path");

app.use(express.json());
app.use(express.static(__dirname, { fallthrough: true }));

// Sessions + Passport
app.use(session({
    secret: process.env.SESSION_SECRET || 'change_this_session_secret',
    resave: false,
    saveUninitialized: false
}));
app.use(passport.initialize());
app.use(passport.session());

// Mount user routes (includes Google OAuth routes)
app.use('/api/users', require('./routes/userRoutes'));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index-new.html'));
});

const FALLBACK_GOOGLE_CLIENT_ID = "340828751134-kkb1872ljgvuoo12fbbpeqkhj3tbo7b6.apps.googleusercontent.com";
const activeGoogleClientId = process.env.GOOGLE_CLIENT_ID || FALLBACK_GOOGLE_CLIENT_ID;

const googleClient = new OAuth2Client(activeGoogleClientId);

const STUDENT_DOMAIN = "@student.usv.ro";
const PROFESSOR_DOMAIN = "@usm.ro";
const ADMIN_EMAIL = "admin@usv.ro";
const STUDENT_DEMO_PASSWORD = "StudentUSV";
const STAFF_DEMO_PASSWORD = "usv";

const getRoleForEmail = (email) => {
    if (email.endsWith(STUDENT_DOMAIN)) return "student";
    if (email.endsWith(PROFESSOR_DOMAIN)) return "professor";
    if (email === ADMIN_EMAIL) return "admin";
    if (email.endsWith("@usv.ro")) return "organizer";
    return null;
};

const validateEmailForRole = (email, role) => {
    if (role === "student") return email.endsWith(STUDENT_DOMAIN);
    if (role === "professor") return email.endsWith(PROFESSOR_DOMAIN);
    if (role === "organizer") return email.endsWith("@usv.ro");
    if (role === "admin") return email === ADMIN_EMAIL;
    return false;
};

const canCreateEvents = (role) => role && role !== "student";

const getUniversityFromEmail = (email) => {
    if (email.endsWith(PROFESSOR_DOMAIN)) return "USM";
    return "USV Suceava";
}

const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

// MongoDB Connection
const mongoURI = process.env.MONGODB_URI || "mongodb://localhost:27017/university-events";

// Import Models
const User = require("./models/User");
const Event = require("./models/Event");
const EventRegistration = require("./models/EventRegistration");
const Feedback = require("./models/Feedback");

const ensureDemoUser = async ({ name, email, password, role, university }) => {
    const normalizedEmail = normalizeEmail(email);
    const existingUser = await User.findOne({ email: normalizedEmail });
    const hashedPassword = await bcrypt.hash(password, 10);

    if (existingUser) {
        existingUser.name = name;
        existingUser.password = hashedPassword;
        existingUser.role = role;
        existingUser.university = university;
        await existingUser.save();
        console.log(`Demo user updated: ${normalizedEmail} / ${password}`);
        return existingUser;
    }

    const user = new User({
        name,
        email: normalizedEmail,
        password: hashedPassword,
        role,
        university
    });
    await user.save();
    console.log(`Demo user created: ${normalizedEmail} / ${password}`);
    return user;
};

const ensureDemoEvent = async (eventData) => {
    const existingEvent = await Event.findOne({ title: eventData.title });
    if (existingEvent) {
        Object.assign(existingEvent, eventData);
        existingEvent.updatedAt = new Date();
        await existingEvent.save();
        console.log(`Demo event updated: ${eventData.title}`);
        return existingEvent;
    }

    const event = await Event.create(eventData);
    console.log(`Demo event created: ${eventData.title}`);
    return event;
};

const seedDatabase = async () => {

    // Seed default users and events
    try {
            // Create admin user
            const existingAdmin = await User.findOne({ email: "admin@usv.ro" });
            if (!existingAdmin) {
                const hashedPassword = await bcrypt.hash(STAFF_DEMO_PASSWORD, 10);
                const adminUser = new User({
                    name: "Administrator",
                    email: "admin@usv.ro",
                    password: hashedPassword,
                    role: "admin",
                    university: "USV Suceava"
                });
                await adminUser.save();
                console.log(`Admin created: admin@usv.ro / ${STAFF_DEMO_PASSWORD}`);
            }

            // Create test student
            const existingStudent = await User.findOne({ email: "student@student.usv.ro" });
            if (!existingStudent) {
                const hashedPassword = await bcrypt.hash(STUDENT_DEMO_PASSWORD, 10);
                const studentUser = new User({
                    name: "Ion Student",
                    email: "student@student.usv.ro",
                    password: hashedPassword,
                    role: "student",
                    university: "USV Suceava"
                });
                await studentUser.save();
                console.log(`Student created: student@student.usv.ro / ${STUDENT_DEMO_PASSWORD}`);
            }

            // Create sample student account matching screenshot
            const existingSampleStudent = await User.findOne({ email: "ionela.timoci@student.usv.ro" });
            if (!existingSampleStudent) {
                const hashedPassword = await bcrypt.hash(STUDENT_DEMO_PASSWORD, 10);
                const sampleStudent = new User({
                    name: "Ionela Timoci",
                    email: "ionela.timoci@student.usv.ro",
                    password: hashedPassword,
                    role: "student",
                    university: "USV Suceava"
                });
                await sampleStudent.save();
                console.log(`Student created: ionela.timoci@student.usv.ro / ${STUDENT_DEMO_PASSWORD}`);
            }

            // Create test professor
            const existingProf = await User.findOne({ email: "profesor@usm.ro" });
            if (!existingProf) {
                const hashedPassword = await bcrypt.hash(STAFF_DEMO_PASSWORD, 10);
                const profUser = new User({
                    name: "Dr. Profesor",
                    email: "profesor@usm.ro",
                    password: hashedPassword,
                    role: "professor",
                    university: "USM"
                });
                await profUser.save();
                console.log(`Professor created: profesor@usm.ro / ${STAFF_DEMO_PASSWORD}`);
            }

            await ensureDemoUser({
                name: "Ionela Timoci",
                email: "ionela.timoci@usv.ro",
                password: STAFF_DEMO_PASSWORD,
                role: "organizer",
                university: "USV Suceava"
            });

            await ensureDemoUser({
                name: "Administrator",
                email: "admin@usv.ro",
                password: STAFF_DEMO_PASSWORD,
                role: "admin",
                university: "USV Suceava"
            });

            await ensureDemoUser({
                name: "Ion Student",
                email: "student@student.usv.ro",
                password: STUDENT_DEMO_PASSWORD,
                role: "student",
                university: "USV Suceava"
            });

            await ensureDemoUser({
                name: "Ionela Timoci",
                email: "ionela.timoci@student.usv.ro",
                password: STUDENT_DEMO_PASSWORD,
                role: "student",
                university: "USV Suceava"
            });

            await ensureDemoUser({
                name: "Dr. Profesor",
                email: "profesor@usm.ro",
                password: STAFF_DEMO_PASSWORD,
                role: "professor",
                university: "USM"
            });

            // Create default events
            const admin = await User.findOne({ email: "admin@usv.ro" });
            const eventCount = await Event.countDocuments();
            if (admin) {
                const now = new Date();
                const demoEvents = [
                    {
                        title: "Free Public: Tur ghidat al campusului USV",
                        description: "Eveniment gratuit, vizibil pentru toata lumea. Participantii pot descoperi principalele spatii din campus, biblioteca, salile de curs si zonele studentesti.",
                        category: "social",
                        startDate: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
                        location: "Campus USV, intrarea principala",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 100,
                        status: "approved",
                        isFree: true,
                        isLoggedInOnly: false,
                        image: "https://usv.ro/wp-content/uploads/2020/05/panorama_Corp-A_USV-background.jpg"
                    },
                    {
                        title: "Free Public: Seara comunitatii USV",
                        description: "Eveniment gratuit deschis publicului, cu prezentari ale cluburilor studentesti, activitati interactive si oportunitati de networking.",
                        category: "social",
                        startDate: new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
                        location: "Esplanada USV",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 250,
                        status: "approved",
                        isFree: true,
                        isLoggedInOnly: false,
                        image: "https://usv.ro/wp-content/uploads/2020/05/panorama_Corp-A_USV-background.jpg"
                    },
                    {
                        title: "Free Login Only: Workshop CV si LinkedIn",
                        description: "Eveniment gratuit disponibil doar dupa autentificare. Studentii invata sa construiasca un CV clar si un profil LinkedIn potrivit pentru internshipuri.",
                        category: "workshop",
                        startDate: new Date(now.getTime() + 11 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 11 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
                        location: "Centrul de Consiliere USV",
                        organizer: admin._id,
                        participationMode: "hybrid",
                        maxParticipants: 60,
                        status: "approved",
                        isFree: true,
                        isLoggedInOnly: true,
                        image: "https://usv.ro/wp-content/uploads/2020/03/FIESC-1.jpg"
                    },
                    {
                        title: "Free Login Only: Meet the Alumni",
                        description: "Eveniment gratuit pentru utilizatorii autentificati. Alumni USV discuta despre cariera, internshipuri si trasee profesionale dupa absolvire.",
                        category: "conference",
                        startDate: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
                        location: "Auditorium Joseph Schmidt",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 140,
                        status: "approved",
                        isFree: true,
                        isLoggedInOnly: true,
                        image: "https://usv.ro/wp-content/uploads/2019/12/foto_usv_3.jpg"
                    }
                ];

                for (const eventData of demoEvents) {
                    await ensureDemoEvent(eventData);
                }
            }

            if (eventCount === 0 && admin) {
                const now = new Date();
                const defaultEvents = [
                    {
                        title: "Workshop: Web Development",
                        description: "Sesiune de formare practică privind dezvoltarea aplicațiilor web moderne folosind tehnologiile React și Node.js, destinată studenților pasionați de programare.",
                        category: "workshop",
                        startDate: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
                        location: "Sala A1, USV Campus",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 50,
                        status: "approved"
                    },
                    {
                        title: "Online Seminar: Cybersecurity",
                        description: "Seminar online axat pe securitatea cibernetică și cele mai bune practici pentru protejarea datelor sensibile în mediul academic și corporativ.",
                        category: "seminar",
                        startDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
                        location: "Platforma Teams",
                        organizer: admin._id,
                        participationMode: "online",
                        maxParticipants: null,
                        status: "approved"
                    },
                    {
                        title: "Hybrid Conference: AI & Future",
                        description: "Conferință hibridă ce explorează impactul Inteligenței Artificiale asupra viitorului tehnologiei, cu participarea unor experți și vorbitori internaționali de renume.",
                        category: "conference",
                        startDate: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
                        location: "Amfiteatru Universitar + Online",
                        organizer: admin._id,
                        participationMode: "hybrid",
                        maxParticipants: 200,
                        status: "approved"
                    },
                    {
                        title: "Sports Tournament: Football",
                        description: "Turneu de fotbal inter-facultăți organizat pentru studenții USV, promovând spiritul de echipă, fair-play-ul și un stil de viață sănătos.",
                        category: "sports",
                        startDate: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000),
                        location: "Stadion USV Suceava",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 150,
                        status: "approved"
                    },
                    {
                        title: "🎓 Exclusive: Networking Dinner for Students",
                        description: "O cină specială organizată pentru studenți în care vei întâlni alumni de succes și te vei conecta cu colegi din universitate. Exclusiv pentru utilizatorii autentificați.",
                        category: "social",
                        startDate: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000 + 3 * 60 * 60 * 1000),
                        location: "Salonul VIP, USV Campus",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 80,
                        status: "approved",
                        isLoggedInOnly: true,
                        isFree: false
                    },
                    {
                        title: "🔒 Members Only: Career Development Workshop",
                        description: "O sesiune de dezvoltare personală și a carierei, disponibilă doar pentru membrii comunității USV. Vei afla cum să-ți construiești un CV impactant și cum să te pregătești pentru interviuri.",
                        category: "workshop",
                        startDate: new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000 + 2.5 * 60 * 60 * 1000),
                        location: "Sala de Conferințe B5, USV",
                        organizer: admin._id,
                        participationMode: "hybrid",
                        maxParticipants: 120,
                        status: "approved",
                        isLoggedInOnly: true,
                        isFree: true
                    },
                    {
                        title: "🌟 Premium: Advanced AI Research Seminar",
                        description: "Un seminar dedicat studenților și masteranzi interesați în cercetarea avansată în AI. Vor prezenta cercetători și cadre didactice din departamentul de informatică.",
                        category: "seminar",
                        startDate: new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 12 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
                        location: "Lab A2, Departamentul de Informatică",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 50,
                        status: "approved",
                        isLoggedInOnly: true,
                        isFree: true
                    },
                    {
                        title: "💼 Private: Company Recruitment Days",
                        description: "Zi specială de recrutare unde companii mari vor prezenta oportunități de stagiu și angajare. Disponibil numai pentru utilizatorii înregistrați.",
                        category: "conference",
                        startDate: new Date(now.getTime() + 18 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 18 * 24 * 60 * 60 * 1000 + 5 * 60 * 60 * 1000),
                        location: "Amfiteatru Principal, USV",
                        organizer: admin._id,
                        participationMode: "in-person",
                        maxParticipants: 200,
                        status: "approved",
                        isLoggedInOnly: true,
                        isFree: true
                    },
                    {
                        title: "🎯 Exclusive: Scholarship Opportunities Talk",
                        description: "Sesiune informatică despre bursele disponibile pentru studenți, inclusiv burse interne și Erasmus+. Doar pentru membrele comunității.",
                        category: "lecture",
                        startDate: new Date(now.getTime() + 9 * 24 * 60 * 60 * 1000),
                        endDate: new Date(now.getTime() + 9 * 24 * 60 * 60 * 1000 + 1.5 * 60 * 60 * 1000),
                        location: "Sala Online, Microsoft Teams",
                        organizer: admin._id,
                        participationMode: "online",
                        maxParticipants: null,
                        status: "approved",
                        isLoggedInOnly: true,
                        isFree: true
                    }
                ];

                for (const eventData of defaultEvents) {
                    await Event.create(eventData);
                }
                console.log("✅ Default events created");
            }
        } catch (seedError) {
            console.error("❌ Seed error:", seedError);
        }
};

const connectToDatabase = async () => {
    await mongoose.connect(mongoURI);
    console.log("Connected to MongoDB");
    await seedDatabase();
};

// Middleware for authentication
const authMiddleware = (req, res, next) => {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) {
        return res.status(401).json({ message: "No token provided" });
    }

    try {
        const decoded = jwt.verify(token, "secret_key_change_this");
        req.userId = decoded.userId;
        next();
    } catch (error) {
        return res.status(401).json({ message: "Invalid token" });
    }
};

// Middleware for admin/organizer check
const roleMiddleware = (allowedRoles) => (req, res, next) => {
    authMiddleware(req, res, async () => {
        try {
            const user = await User.findById(req.userId);
            if (!user || !allowedRoles.includes(user.role)) {
                return res.status(403).json({ message: "Access denied" });
            }
            req.user = user;
            next();
        } catch (error) {
            res.status(500).json({ message: "Error checking role" });
        }
    });
};

const getUserFromToken = async (req) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return null;

    try {
        const decoded = jwt.verify(token, "secret_key_change_this");
        return await User.findById(decoded.userId);
    } catch {
        return null;
    }
};

// ============ AUTH ROUTES ============

// Register
app.post("/api/auth/register", async (req, res) => {
    try {
        const { name, password, role } = req.body;
        const email = normalizeEmail(req.body.email);
        const normalizedRole = role || "student";

        if (!name || !email || !password || password.length < 6) {
            return res.status(400).json({ message: "Name, email and a password of at least 6 characters are required" });
        }

        if (await User.findOne({ email })) {
            return res.status(400).json({ message: "User already exists" });
        }

        if (!validateEmailForRole(email, normalizedRole)) {
            return res.status(400).json({
                message: "Invalid email domain for selected role. Students must use @student.usv.ro, professors must use @usm.ro, and organizers must use @usv.ro."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({
            name,
            email,
            password: hashedPassword,
            role: normalizedRole,
            university: getUniversityFromEmail(email)
        });

        await user.save();
        res.json({ success: true, message: "User registered successfully", userId: user._id });
    } catch (error) {
        res.status(500).json({ message: "Registration error", error: error.message });
    }
});

// Login
app.post("/api/auth/login", async (req, res) => {
    try {
        const { password } = req.body;
        const email = normalizeEmail(req.body.email);
        const user = await User.findOne({ email });

        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        const token = jwt.sign({ userId: user._id }, "secret_key_change_this", { expiresIn: "7d" });
        res.json({
            success: true,
            token,
            userId: user._id,
            role: user.role,
            name: user.name
        });
    } catch (error) {
        res.status(500).json({ message: "Login error", error: error.message });
    }
});

// Google login client ID
app.get("/api/auth/google/client-id", (req, res) => {
    res.json({ clientId: activeGoogleClientId });
});

// Google login
app.post("/api/auth/google", async (req, res) => {
    try {
        const { credential } = req.body;
        if (!credential) {
            return res.status(400).json({ message: "Google credential is required" });
        }

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: activeGoogleClientId
        });

        const payload = ticket.getPayload();
        const email = payload.email;
        const name = payload.name || payload.email.split("@")[0];
        const role = getRoleForEmail(email);

        if (!role) {
            return res.status(403).json({
                message: "Google login requires a @student.usv.ro or @usm.ro account."
            });
        }

        let user = await User.findOne({ email });
        if (!user) {
            const hashedPassword = await bcrypt.hash(Math.random().toString(36) + Date.now(), 10);
            user = new User({
                name,
                email,
                password: hashedPassword,
                role,
                university: getUniversityFromEmail(email),
                googleId: payload.sub
            });
            await user.save();
        } else {
            let shouldSave = false;
            // Link Google account id if not already linked
            if (!user.googleId && payload.sub) {
                user.googleId = payload.sub;
                shouldSave = true;
            }
            // Update name from Google if it differs
            if (name && user.name !== name) {
                user.name = name;
                shouldSave = true;
            }
            if (shouldSave) {
                await user.save();
            }
        }

        const token = jwt.sign({ userId: user._id }, "secret_key_change_this", { expiresIn: "7d" });
        res.json({
            success: true,
            token,
            userId: user._id,
            role: user.role,
            name: user.name
        });
    } catch (error) {
        console.error("Google login error:", error);
        res.status(500).json({ message: "Google login failed", error: error.message });
    }
});

// Get current user
app.get("/api/auth/me", authMiddleware, async (req, res) => {
    try {
        const user = await User.findById(req.userId)
            .select("-password")
            .populate({
                path: "registeredEvents",
                populate: [
                    { path: "organizer", select: "name email" },
                    { path: "registrations" }
                ]
            })
            .populate({
                path: "organizedEvents",
                populate: [
                    { path: "organizer", select: "name email" },
                    { path: "registrations" }
                ]
            });
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: "Error fetching user" });
    }
});

// ============ EVENT ROUTES ============

// Get all events with filters
app.get("/api/events", async (req, res) => {
    try {
        const { category, date, location, search, status, free } = req.query;
        const authUser = await getUserFromToken(req);
        let query = {};

        if (category) query.category = category;
        if (location) query.location = new RegExp(location, "i");
        if (search) query.$or = [
            { title: new RegExp(search, "i") },
            { description: new RegExp(search, "i") }
        ];
        query.status = status && authUser?.role === "admin" ? status : "approved";

        if (free === "true") {
            query.isFree = true;
        }

        if (date) {
            const parsedDate = new Date(date);
            if (!isNaN(parsedDate.getTime())) {
                const startOfDay = new Date(parsedDate);
                const endOfDay = new Date(parsedDate);
                endOfDay.setDate(endOfDay.getDate() + 1);
                query.startDate = { $gte: startOfDay, $lt: endOfDay };
            }
        }

        if (!authUser) {
            query.isLoggedInOnly = { $ne: true };
        }

        const events = await Event.find(query)
            .populate("organizer", "name email")
            .populate("registrations")
            .sort({ startDate: 1 });

        res.json(events);
    } catch (error) {
        res.status(500).json({ message: "Error fetching events", error: error.message });
    }
});

// Get logged-in only events (for authenticated users)
app.get("/api/events/logged-in-only", authMiddleware, async (req, res) => {
    try {
        const { category, date, location, search } = req.query;
        let query = { isLoggedInOnly: true, status: "approved" };

        if (category) query.category = category;
        if (location) query.location = new RegExp(location, "i");
        if (search) query.$or = [
            { title: new RegExp(search, "i") },
            { description: new RegExp(search, "i") }
        ];

        if (date) {
            const parsedDate = new Date(date);
            if (!isNaN(parsedDate.getTime())) {
                const startOfDay = new Date(parsedDate);
                const endOfDay = new Date(parsedDate);
                endOfDay.setDate(endOfDay.getDate() + 1);
                query.startDate = { $gte: startOfDay, $lt: endOfDay };
            }
        }

        const events = await Event.find(query)
            .populate("organizer", "name email")
            .populate("registrations")
            .sort({ startDate: 1 });

        res.json(events);
    } catch (error) {
        res.status(500).json({ message: "Error fetching logged-in only events", error: error.message });
    }
});

// Get event details
app.get("/api/events/:eventId", async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId)
            .populate("organizer", "name email")
            .populate({
                path: "registrations",
                populate: { path: "user", select: "name email" }
            })
            .populate({
                path: "feedback",
                populate: { path: "user", select: "name" }
            });

        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }
        const authUser = await getUserFromToken(req);
        if (event.isLoggedInOnly && !authUser) {
            return res.status(401).json({ message: "Login is required to view this event" });
        }
        const isOwner = authUser && event.organizer?._id?.toString() === authUser._id.toString();
        if (event.status !== "approved" && authUser?.role !== "admin" && !isOwner) {
            return res.status(404).json({ message: "Event not found" });
        }
        res.json(event);
    } catch (error) {
        res.status(500).json({ message: "Error fetching event", error: error.message });
    }
});

// Create event (organizer/admin/professor only)
app.post("/api/events", authMiddleware, async (req, res) => {
    try {
        const user = await User.findById(req.userId);
        if (!canCreateEvents(user.role)) {
            return res.status(403).json({ message: "Students cannot create events" });
        }

        const { title, description, category, startDate, endDate, location, participationMode, maxParticipants, isFree, isLoggedInOnly, qrCode, sponsors, image, registrationDeadline, registrationLink } = req.body;
        const parsedStartDate = new Date(startDate);
        const parsedEndDate = new Date(endDate);
        const parsedDeadline = registrationDeadline ? new Date(registrationDeadline) : null;

        if (!title || !description || !category || !location || !participationMode
            || Number.isNaN(parsedStartDate.getTime()) || Number.isNaN(parsedEndDate.getTime())) {
            return res.status(400).json({ message: "Please provide valid required event fields and dates" });
        }
        if (parsedEndDate <= parsedStartDate) {
            return res.status(400).json({ message: "End date must be after start date" });
        }
        if (parsedDeadline && (Number.isNaN(parsedDeadline.getTime()) || parsedDeadline > parsedStartDate)) {
            return res.status(400).json({ message: "Registration deadline must be before the event starts" });
        }
        if (maxParticipants !== null && maxParticipants !== undefined && maxParticipants !== "" && Number(maxParticipants) < 1) {
            return res.status(400).json({ message: "Maximum participants must be greater than zero" });
        }

        const event = new Event({
            title,
            description,
            category,
            startDate: parsedStartDate,
            endDate: parsedEndDate,
            location,
            participationMode,
            maxParticipants,
            isFree: isFree !== undefined ? isFree : true,
            isLoggedInOnly: isLoggedInOnly || false,
            qrCode,
            sponsors,
            image,
            registrationDeadline: parsedDeadline,
            registrationLink,
            organizer: req.userId,
            status: user.role === "admin" ? "approved" : "pending"
        });

        await event.save();
        user.organizedEvents.push(event._id);
        await user.save();

        res.json({ success: true, event });
    } catch (error) {
        res.status(500).json({ message: "Error creating event", error: error.message });
    }
});

// Update event (organizer/admin only)
app.put("/api/events/:eventId", authMiddleware, async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId);
        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }

        const user = await User.findById(req.userId);
        if (event.organizer.toString() !== req.userId && user.role !== "admin") {
            return res.status(403).json({ message: "You can only edit your own events" });
        }

        const updates = { ...req.body };
        const parsedStartDate = updates.startDate ? new Date(updates.startDate) : event.startDate;
        const parsedEndDate = updates.endDate ? new Date(updates.endDate) : event.endDate;
        const parsedDeadline = updates.registrationDeadline ? new Date(updates.registrationDeadline) : null;

        if (Number.isNaN(parsedStartDate.getTime()) || Number.isNaN(parsedEndDate.getTime()) || parsedEndDate <= parsedStartDate) {
            return res.status(400).json({ message: "End date must be after start date" });
        }
        if (parsedDeadline && (Number.isNaN(parsedDeadline.getTime()) || parsedDeadline > parsedStartDate)) {
            return res.status(400).json({ message: "Registration deadline must be before the event starts" });
        }
        if (updates.maxParticipants !== null && updates.maxParticipants !== undefined && updates.maxParticipants !== "" && Number(updates.maxParticipants) < 1) {
            return res.status(400).json({ message: "Maximum participants must be greater than zero" });
        }

        updates.startDate = parsedStartDate;
        updates.endDate = parsedEndDate;
        updates.registrationDeadline = parsedDeadline;
        Object.assign(event, updates);
        event.updatedAt = new Date();
        await event.save();

        res.json({ success: true, event });
    } catch (error) {
        res.status(500).json({ message: "Error updating event", error: error.message });
    }
});

// Delete event (organizer/admin only)
app.delete("/api/events/:eventId", authMiddleware, async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId);
        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }

        const user = await User.findById(req.userId);
        if (event.organizer.toString() !== req.userId && user.role !== "admin") {
            return res.status(403).json({ message: "You can only delete your own events" });
        }

        await Promise.all([
            EventRegistration.deleteMany({ event: req.params.eventId }),
            Feedback.deleteMany({ event: req.params.eventId }),
            User.updateMany({}, {
                $pull: {
                    registeredEvents: req.params.eventId,
                    organizedEvents: req.params.eventId
                }
            })
        ]);
        await Event.deleteOne({ _id: req.params.eventId });
        res.json({ success: true, message: "Event deleted" });
    } catch (error) {
        res.status(500).json({ message: "Error deleting event", error: error.message });
    }
});

// Approve event (admin only)
app.post("/api/events/:eventId/approve", roleMiddleware(["admin"]), async (req, res) => {
    try {
        const event = await Event.findByIdAndUpdate(
            req.params.eventId,
            { status: "approved" },
            { new: true }
        );
        res.json({ success: true, event });
    } catch (error) {
        res.status(500).json({ message: "Error approving event", error: error.message });
    }
});

// Reject event (admin only)
app.post("/api/events/:eventId/reject", roleMiddleware(["admin"]), async (req, res) => {
    try {
        const event = await Event.findByIdAndUpdate(
            req.params.eventId,
            { status: "rejected" },
            { new: true }
        );
        res.json({ success: true, event });
    } catch (error) {
        res.status(500).json({ message: "Error rejecting event", error: error.message });
    }
});

// ============ REGISTRATION ROUTES ============

// Register for event
app.post("/api/events/:eventId/register", authMiddleware, async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId);
        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }
        if (event.status !== "approved") {
            return res.status(400).json({ message: "Registration is available only for approved events" });
        }
        if (event.registrationDeadline && new Date(event.registrationDeadline) < new Date()) {
            return res.status(400).json({ message: "Registration deadline has passed" });
        }

        // Check if already registered
        const existing = await EventRegistration.findOne({
            event: req.params.eventId,
            user: req.userId
        });

        if (existing) {
            return res.status(400).json({ message: "Already registered for this event" });
        }

        // Check capacity & waitlist
        if (event.maxParticipants) {
            const count = await EventRegistration.countDocuments({ event: req.params.eventId });
            if (count >= event.maxParticipants) {
                if (!event.waitlist.some(userId => userId.toString() === req.userId)) {
                    event.waitlist.push(req.userId);
                    await event.save();
                    return res.json({ success: true, message: "Added to waitlist", isWaitlisted: true });
                } else {
                    return res.status(400).json({ message: "Already on the waitlist" });
                }
            }
        }

        const registration = new EventRegistration({
            event: req.params.eventId,
            user: req.userId
        });

        await registration.save();
        event.registrations.push(registration._id);
        await event.save();

        const user = await User.findById(req.userId);
        user.registeredEvents.push(event._id);
        await user.save();

        res.json({ success: true, message: "Registered successfully", registration });
    } catch (error) {
        res.status(500).json({ message: "Error registering", error: error.message });
    }
});

// Check-in participant (Organizer scanning QR)
app.put("/api/events/:eventId/checkin", authMiddleware, async (req, res) => {
    try {
        const { userId } = req.body;
        if (!userId) return res.status(400).json({ message: "User ID is required for check-in" });

        const event = await Event.findById(req.params.eventId);
        if (!event) return res.status(404).json({ message: "Event not found" });

        const currentUser = await User.findById(req.userId);
        if (event.organizer.toString() !== req.userId && currentUser.role !== "admin") {
            return res.status(403).json({ message: "Only organizer can check-in participants" });
        }

        const registration = await EventRegistration.findOne({ event: req.params.eventId, user: userId });
        if (!registration) {
            return res.status(404).json({ message: "Registration not found for this user" });
        }
        if (registration.attendance === true || registration.status === "attended") {
            return res.json({ message: "Participant was already checked in", registration, alreadyCheckedIn: true });
        }

        registration.status = "attended";
        registration.attendance = true;
        await registration.save();

        const attendedUser = await User.findById(userId);
        if (attendedUser) {
            attendedUser.points = (attendedUser.points || 0) + 10;
            await attendedUser.save();
        }

        res.json({ message: "Participant checked in successfully", registration });
    } catch (error) {
        res.status(500).json({ message: "Check-in failed", error: error.message });
    }
});

// Unregister from event
app.post("/api/events/:eventId/unregister", authMiddleware, async (req, res) => {
    try {
        const registration = await EventRegistration.findOneAndDelete({
            event: req.params.eventId,
            user: req.userId
        });

        if (!registration) {
            return res.status(404).json({ message: "Registration not found" });
        }

        const event = await Event.findById(req.params.eventId);
        event.registrations = event.registrations.filter(r => r.toString() !== registration._id.toString());
        await event.save();

        const user = await User.findById(req.userId);
        user.registeredEvents = user.registeredEvents.filter(e => e.toString() !== req.params.eventId);
        await user.save();

        res.json({ success: true, message: "Unregistered successfully" });

        // Auto-register first user from waitlist
        if (event.waitlist && event.waitlist.length > 0) {
            const nextUserId = event.waitlist.shift(); // Remove first user
            await event.save();

            const nextRegistration = new EventRegistration({
                event: event._id,
                user: nextUserId
            });
            await nextRegistration.save();

            event.registrations.push(nextRegistration._id);
            await event.save();

            const nextUser = await User.findById(nextUserId);
            if (nextUser) {
                nextUser.registeredEvents.push(event._id);
                await nextUser.save();
            }
        }
    } catch (error) {
        res.status(500).json({ message: "Error unregistering", error: error.message });
    }
});

// Get my registrations
app.get("/api/my-registrations", authMiddleware, async (req, res) => {
    try {
        const user = await User.findById(req.userId)
            .populate({
                path: "registeredEvents",
                populate: [
                    { path: "organizer", select: "name email" },
                    { path: "registrations" }
                ]
            });
        res.json(user.registeredEvents);
    } catch (error) {
        res.status(500).json({ message: "Error fetching registrations", error: error.message });
    }
});

// Get event participants (for organizer)
app.get("/api/events/:eventId/participants", authMiddleware, async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId)
            .populate({
                path: "registrations",
                populate: { path: "user", select: "name email role" }
            });

        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }

        // Check if user is the organizer or admin
        const user = await User.findById(req.userId);
        if (event.organizer.toString() !== req.userId && user.role !== "admin") {
            return res.status(403).json({ message: "Only organizer and admin can view participants" });
        }

        const participants = event.registrations.map(reg => ({
            registrationId: reg._id,
            userId: reg.user?._id,
            userName: reg.user?.name,
            userEmail: reg.user?.email,
            userRole: reg.user?.role,
            status: reg.status,
            registrationDate: reg.registeredAt || reg.createdAt
        }));

        const totalStudents = await User.countDocuments({ role: "student" });

        res.json({
            participants,
            totalStudents,
            event: {
                maxParticipants: event.maxParticipants,
                registeredCount: participants.length,
                occupancyPercent: event.maxParticipants
                    ? Math.min(100, Math.round((participants.length / event.maxParticipants) * 100))
                    : null
            }
        });
    } catch (error) {
        res.status(500).json({ message: "Error fetching participants", error: error.message });
    }
});

// ============ FEEDBACK ROUTES ============

// Add feedback
app.post("/api/events/:eventId/feedback", authMiddleware, async (req, res) => {
    try {
        const { rating, comment } = req.body;
        const event = await Event.findById(req.params.eventId);

        if (!event) {
            return res.status(404).json({ message: "Event not found" });
        }
        if (!Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) {
            return res.status(400).json({ message: "Rating must be between 1 and 5" });
        }
        const registration = await EventRegistration.findOne({
            event: req.params.eventId,
            user: req.userId,
            status: "attended"
        });
        if (!registration) {
            return res.status(403).json({ message: "Feedback is available after event check-in" });
        }
        const existingFeedback = await Feedback.findOne({ event: req.params.eventId, user: req.userId });
        if (existingFeedback) {
            return res.status(400).json({ message: "Feedback was already submitted for this event" });
        }

        const feedback = new Feedback({
            event: req.params.eventId,
            user: req.userId,
            rating: Number(rating),
            comment
        });

        await feedback.save();
        event.feedback.push(feedback._id);
        await event.save();

        res.json({ success: true, feedback });
    } catch (error) {
        res.status(500).json({ message: "Error adding feedback", error: error.message });
    }
});

// Get event feedback
app.get("/api/events/:eventId/feedback", async (req, res) => {
    try {
        const feedback = await Feedback.find({ event: req.params.eventId })
            .populate("user", "name");
        res.json(feedback);
    } catch (error) {
        res.status(500).json({ message: "Error fetching feedback", error: error.message });
    }
});

// ============ USER ROUTES ============

// Get user profile
app.get("/api/users/:userId", async (req, res) => {
    try {
        const user = await User.findById(req.params.userId)
            .select("-password")
            .populate({
                path: "registeredEvents",
                populate: [
                    { path: "organizer", select: "name email" },
                    { path: "registrations" }
                ]
            })
            .populate({
                path: "organizedEvents",
                populate: [
                    { path: "organizer", select: "name email" },
                    { path: "registrations" }
                ]
            });
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: "Error fetching user", error: error.message });
    }
});

// Update user profile
app.put("/api/users/profile", authMiddleware, async (req, res) => {
    try {
        const user = await User.findByIdAndUpdate(
            req.userId,
            req.body,
            { new: true }
        ).select("-password");
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: "Error updating profile", error: error.message });
    }
});

// Get pending events (admin only)
app.get("/api/admin/pending-events", roleMiddleware(["admin"]), async (req, res) => {
    try {
        const events = await Event.find({ status: "pending" })
            .populate("organizer", "name email");
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: "Error fetching pending events", error: error.message });
    }
});

// Reset student password (admin/organizer)
app.put("/api/users/reset-password", roleMiddleware(["admin", "organizer"]), async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password || password.length < 6) {
            return res.status(400).json({ message: "Emailul și o parolă validă sunt necesare." });
        }

        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) {
            return res.status(404).json({ message: "Utilizatorul nu a fost găsit." });
        }
        if (user.role !== "student") {
            return res.status(403).json({ message: "Poți reseta parola doar pentru studenți." });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        user.password = hashedPassword;
        await user.save();

        res.json({ success: true, message: "Parola studentului a fost resetată cu succes." });
    } catch (error) {
        res.status(500).json({ message: "Eroare la resetarea parolei", error: error.message });
    }
});

// Monthly participation report (admin/organizer)
app.get("/api/admin/participation-report", roleMiddleware(["admin", "organizer"]), async (req, res) => {
    try {
        const month = parseInt(req.query.month, 10);
        const year = parseInt(req.query.year, 10);
        if (!month || !year || month < 1 || month > 12 || year < 2000) {
            return res.status(400).json({ message: "Luna și anul sunt invalide." });
        }

        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 1);
        const criteria = {
            registrationDate: { $gte: startDate, $lt: endDate },
            status: { $ne: "cancelled" }
        };

        if (req.user && req.user.role === "organizer") {
            const organizerEvents = await Event.find({ organizer: req.userId }, "_id");
            const eventIds = organizerEvents.map(e => e._id);
            criteria.event = { $in: eventIds };
        }

        const totalParticipations = await EventRegistration.countDocuments(criteria);

        const byEvent = await EventRegistration.aggregate([
            { $match: criteria },
            { $group: { _id: "$event", participationCount: { $sum: 1 } } },
            {
                $lookup: {
                    from: "events",
                    localField: "_id",
                    foreignField: "_id",
                    as: "eventInfo"
                }
            },
            { $unwind: { path: "$eventInfo", preserveNullAndEmptyArrays: true } },
            {
                $project: {
                    eventId: "$_id",
                    title: "$eventInfo.title",
                    participationCount: 1
                }
            },
            { $sort: { participationCount: -1 } }
        ]);

        const byDate = await EventRegistration.aggregate([
            { $match: criteria },
            {
                $group: {
                    _id: {
                        year: { $year: "$registrationDate" },
                        month: { $month: "$registrationDate" },
                        day: { $dayOfMonth: "$registrationDate" }
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $project: {
                    _id: 0,
                    date: {
                        $dateToString: { format: "%d.%m.%Y", date: {
                            $dateFromParts: {
                                year: "$_id.year",
                                month: "$_id.month",
                                day: "$_id.day"
                            }
                        } }
                    },
                    count: 1
                }
            },
            { $sort: { date: 1 } }
        ]);

        res.json({
            totalParticipations,
            eventCount: byEvent.length,
            byEvent,
            byDate
        });
    } catch (error) {
        res.status(500).json({ message: "Eroare la generarea raportului", error: error.message });
    }
});

// ============ Q&A ROUTES ============
app.post("/api/events/:eventId/questions", authMiddleware, async (req, res) => {
    try {
        const { text } = req.body;
        const event = await Event.findById(req.params.eventId);
        if (!event) return res.status(404).json({ message: "Event not found" });

        event.questions.push({
            user: req.userId,
            text
        });
        await event.save();
        res.json({ success: true, message: "Question added" });
    } catch (error) {
        res.status(500).json({ message: "Error adding question", error: error.message });
    }
});

app.post("/api/events/:eventId/questions/:questionId/upvote", authMiddleware, async (req, res) => {
    try {
        const event = await Event.findById(req.params.eventId);
        if (!event) return res.status(404).json({ message: "Event not found" });

        const question = event.questions.id(req.params.questionId);
        if (!question) return res.status(404).json({ message: "Question not found" });

        if (!question.upvotedBy.includes(req.userId)) {
            question.upvotedBy.push(req.userId);
            question.upvotes += 1;
            await event.save();
            res.json({ success: true, message: "Upvoted" });
        } else {
            res.status(400).json({ message: "Already upvoted" });
        }
    } catch (error) {
        res.status(500).json({ message: "Error upvoting", error: error.message });
    }
});

// ============ LEADERBOARD ROUTES ============
app.get("/api/leaderboard", async (req, res) => {
    try {
        const topStudents = await User.find({ role: "student" })
            .sort({ points: -1 })
            .limit(10)
            .select("name points badges university");
        res.json(topStudents);
    } catch (error) {
        res.status(500).json({ message: "Error fetching leaderboard", error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
    connectToDatabase()
        .then(() => {
            app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
        })
        .catch((err) => {
            console.error("MongoDB connection error:", err);
            process.exit(1);
        });
}
module.exports = app;

