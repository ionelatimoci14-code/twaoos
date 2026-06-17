const express = require("express");
const router = express.Router();
const passport = require("passport");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { OAuth2Client } = require('google-auth-library');
const nodemailer = require('nodemailer');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const crypto = require('crypto');

const verifyToken = (req) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return null;
    const token = authHeader.split(' ')[1];
    try {
        return jwt.verify(token, process.env.JWT_SECRET || 'secret_key_change_this');
    } catch (error) {
        return null;
    }
};

let emailTransporter = null;
if (process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    emailTransporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST,
        port: Number(process.env.EMAIL_PORT || 587),
        secure: process.env.EMAIL_SECURE === 'true',
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        }
    });
}

const sendLinkEmail = async (to, link) => {
    if (!emailTransporter) {
        throw new Error('Email sender is not configured');
    }

    const fromAddress = process.env.EMAIL_FROM || process.env.EMAIL_USER;
    await emailTransporter.sendMail({
        from: fromAddress,
        to,
        subject: 'Link pentru legare cont Google',
        text: `Folosește acest link pentru a-ți conecta contul Google: ${link}`,
        html: `<p>Folosește acest link pentru a-ți conecta contul Google:</p><p><a href="${link}">${link}</a></p><p>Link-ul expiră în 1 oră.</p>`
    });
};

// exemplu route
router.get("/", async (req, res) => {
    const users = await User.find();
    res.json(users);
});

// Start Google OAuth flow
router.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

// Google OAuth callback
router.get('/auth/google/callback', passport.authenticate('google', { failureRedirect: '/login' }), (req, res) => {
    // Issue JWT for the authenticated user and redirect to client with token in fragment
    const token = jwt.sign({ userId: req.user._id }, process.env.JWT_SECRET || 'secret_key_change_this', { expiresIn: '7d' });
    const clientRedirect = process.env.CLIENT_SUCCESS_URL || '/';
    // Use hash fragment to avoid token being sent to server logs
    res.redirect(`${clientRedirect}#token=${token}&userId=${req.user._id}`);
});

// Link Google account to existing authenticated user
router.post('/link/google', async (req, res) => {
    try {
        const { credential } = req.body;
        if (!credential) return res.status(400).json({ message: 'Google credential is required' });

        // verify google id token
        const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        const payload = ticket.getPayload();
        const googleId = payload.sub;

        // get current user from Authorization header
        const authHeader = req.headers.authorization;
        if (!authHeader) return res.status(401).json({ message: 'Authorization header required' });
        const token = authHeader.split(' ')[1];
        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret_key_change_this');
        } catch (err) {
            return res.status(401).json({ message: 'Invalid token' });
        }

        const user = await User.findById(decoded.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        const existing = await User.findOne({ googleId });
        if (existing && existing._id.toString() !== user._id.toString()) {
            return res.status(409).json({ message: 'This Google account is already linked to another user' });
        }

        user.googleId = googleId;
        await user.save();

        res.json({ success: true, message: 'Google account linked', userId: user._id });
    } catch (error) {
        console.error('Link google error:', error);
        res.status(500).json({ message: 'Error linking Google account', error: error.message });
    }
});

// Request a one-time email link to link Google account to an existing user
router.post('/link/google/request', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ message: 'Email is required' });
        const normalized = String(email).trim().toLowerCase();
        const user = await User.findOne({ email: normalized });
        if (!user) return res.status(404).json({ message: 'User not found' });

        const token = crypto.randomBytes(24).toString('hex');
        const expires = new Date(Date.now() + 1000 * 60 * 60); // 1 hour
        user.linkToken = token;
        user.linkTokenExpires = expires;
        await user.save();

        const link = `${process.env.CLIENT_SUCCESS_URL || 'http://localhost:3000'}/link/google/complete?token=${token}`;
        console.log(`One-time Google link for ${user.email}: ${link}`);

        if (emailTransporter) {
            await sendLinkEmail(normalized, link);
            return res.json({ success: true, message: 'One-time link sent by email' });
        }

        res.json({ success: true, message: 'One-time link generated (no email configured)', link });
    } catch (error) {
        console.error('Link request error:', error);
        res.status(500).json({ message: 'Error creating link', error: error.message });
    }
});

// Complete linking using one-time token and Google credential
router.post('/link/google/complete', async (req, res) => {
    try {
        const { token, credential } = req.body;
        if (!token || !credential) return res.status(400).json({ message: 'Token and credential are required' });

        const user = await User.findOne({ linkToken: token, linkTokenExpires: { $gt: new Date() } });
        if (!user) return res.status(400).json({ message: 'Invalid or expired token' });

        // verify google id token
        const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        const payload = ticket.getPayload();
        const googleId = payload.sub;

        const existing = await User.findOne({ googleId });
        if (existing && existing._id.toString() !== user._id.toString()) {
            return res.status(409).json({ message: 'This Google account is already linked to another user' });
        }

        user.googleId = googleId;
        user.linkToken = undefined;
        user.linkTokenExpires = undefined;
        await user.save();

        res.json({ success: true, message: 'Google account linked', userId: user._id });
    } catch (error) {
        console.error('Complete link error:', error);
        res.status(500).json({ message: 'Error completing link', error: error.message });
    }
});


// FOARTE IMPORTANT
router.post('/unlink/google', async (req, res) => {
    try {
        const decoded = verifyToken(req);
        if (!decoded || !decoded.userId) return res.status(401).json({ message: 'Invalid authorization token' });

        const user = await User.findById(decoded.userId);
        if (!user) return res.status(404).json({ message: 'User not found' });

        if (!user.googleId) {
            return res.status(400).json({ message: 'No Google account is linked to this user' });
        }

        user.googleId = undefined;
        await user.save();

        res.json({ success: true, message: 'Google account disconnected' });
    } catch (error) {
        console.error('Unlink google error:', error);
        res.status(500).json({ message: 'Error unlinking Google account', error: error.message });
    }
});

module.exports = router;