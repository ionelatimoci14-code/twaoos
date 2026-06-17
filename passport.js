const GoogleStrategy = require('passport-google-oauth20').Strategy;
const User = require('../models/User');
const bcrypt = require('bcryptjs');

const STUDENT_DOMAIN = '@student.usv.ro';
const PROFESSOR_DOMAIN = '@usm.ro';

const getRoleForEmail = (email) => {
  if (!email) return null;
  if (email.endsWith(STUDENT_DOMAIN)) return 'student';
  if (email.endsWith(PROFESSOR_DOMAIN)) return 'professor';
  if (email === 'admin@usv.ro') return 'admin';
  if (email.endsWith('@usv.ro')) return 'organizer';
  return null;
};

const getUniversityFromEmail = (email) => {
  if (email && email.endsWith(PROFESSOR_DOMAIN)) return 'USM';
  return 'USV Suceava';
};

module.exports = (passport) => {
  passport.serializeUser((user, done) => done(null, user._id));
  passport.deserializeUser(async (id, done) => {
    try {
      const user = await User.findById(id);
      done(null, user);
    } catch (err) {
      done(err);
    }
  });

  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL || '/auth/google/callback'
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails && profile.emails[0] && profile.emails[0].value;
      const name = profile.displayName || (email && email.split('@')[0]);
      const googleId = profile.id;

      const role = getRoleForEmail(email);
      if (!role) return done(null, false, { message: 'Google account domain not allowed' });

      let user = await User.findOne({ $or: [{ googleId }, { email }] });
      if (!user) {
        const hashedPassword = await bcrypt.hash(Math.random().toString(36) + Date.now(), 10);
        user = new User({
          name,
          email,
          password: hashedPassword,
          role,
          university: getUniversityFromEmail(email),
          googleId
        });
        await user.save();
      } else {
        let shouldSave = false;
        if (!user.googleId) {
          user.googleId = googleId;
          shouldSave = true;
        }
        if (name && user.name !== name) {
          user.name = name;
          shouldSave = true;
        }
        if (shouldSave) {
          await user.save();
        }
      }

      return done(null, user);
    } catch (err) {
      return done(err);
    }
  }));
};
