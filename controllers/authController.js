
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const crypto = require('crypto');
const { rejectMissing, sendError, isStrongPassword } = require('../utils/validate');
const { isEmailReady, sendEmail } = require('../utils/sendEmail');
const { frontendUrl } = require('../utils/clientUrl');

const RESET_MINUTES = 30;

// We store only a hash of the reset token. If the database leaks,
// the hashes can't be used as reset links.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Generate login token for the user
const generateToken = (id, role) => {
    return jwt.sign(
        { id, role },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
};


// Register a new user
// Route: POST /api/auth/register
exports.registerUser = async (req, res) => {
    try {

        const {
            name,
            email,
            password,
            role,
            interests,
            companyName,
            companyCategory,
            consent
        } = req.body;

        if (rejectMissing(res, req.body, ['name', 'email', 'password'])) return;

        // Must be plain text, not objects like { "$ne": null } (NoSQL injection)
        if ([name, email, password].some((value) => typeof value !== 'string')) {
            return res.status(400).json({
                message: 'Name, email and password must be text'
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                message: 'Please enter a valid email'
            });
        }

        // Only attendee or exhibitor can sign up. Admins are made by the seed script.
        const allowedRoles = ['attendee', 'exhibitor'];
        if (role !== undefined && !allowedRoles.includes(role)) {
            return res.status(400).json({
                message: 'Role must be attendee or exhibitor'
            });
        }

        // Privacy consent (GDPR): must be exactly true, not "yes" or 1
        if (consent !== true) {
            return res.status(400).json({
                message: 'You must accept the Privacy Policy'
            });
        }

        // Check if email is already registered
        const existingUser = await User.findOne({ email: email.trim().toLowerCase() });

        if (existingUser) {
            return res.status(400).json({
                message: 'User already exists with this email'
            });
        }

        // Exhibitors need admin approval
        const isApproved = role === 'exhibitor' ? false : true;

        // Save new user in database
        const user = await User.create({
            name,
            email,
            password,
            role: role || 'attendee',
            interests: interests || [],
            companyName: companyName || '',
            companyCategory: companyCategory || '',
            isApproved,
            consentAt: new Date() // server time, not sent by the client
        });

        // Send user details and login token
        res.status(201).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            digitalPassId: user.digitalPassId,
            interests: user.interests,
            isApproved: user.isApproved,
            token: generateToken(user._id, user.role)
        });

    } catch (error) {
        sendError(res, error);
    }
};


// Login user with email and password
// Route: POST /api/auth/login
exports.loginUser = async (req, res) => {
    try {

        const { email, password } = req.body;

        if (rejectMissing(res, req.body, ['email', 'password'])) return;

        // Must be plain text, not objects like { "$ne": null } (NoSQL injection)
        if (typeof email !== 'string' || typeof password !== 'string') {
            return res.status(400).json({
                message: 'Email and password must be text'
            });
        }

        // Find user by email
        const user = await User.findOne({ email: email.trim().toLowerCase() });

        // Check email and password
        if (user && await user.matchPassword(password)) {

            // Check if account is active
            if (!user.isActive) {
                return res.status(403).json({
                    message: 'Your account has been suspended by Admin.'
                });
            }

            // Return user information with token
            res.json({
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                digitalPassId: user.digitalPassId,
                interests: user.interests,
                isApproved: user.isApproved,
                token: generateToken(user._id, user.role)
            });

        } else {
            res.status(401).json({
                message: 'Invalid email or password'
            });
        }

    } catch (error) {
        sendError(res, error);
    }
};


// Get details of the logged-in user
// Route: GET /api/auth/me
exports.getMe = async (req, res) => {

    res.json(req.user);

};


// Send a password reset link by email
// Route: POST /api/auth/forgot-password
// The reply is the same whether or not the email exists, so nobody can use
// this form to find out who has an account.
exports.forgotPassword = async (req, res) => {
    try {

        const { email } = req.body;

        if (rejectMissing(res, req.body, ['email'])) return;

        if (typeof email !== 'string') {
            return res.status(400).json({ message: 'Email must be text' });
        }

        if (!isEmailReady()) {
            console.error('SMTP_USER / SMTP_PASS are missing in .env');
            return res.status(500).json({ message: 'Email is not set up on the server' });
        }

        const reply = { message: 'If an account exists for this email, we sent a reset link.' };

        const user = await User.findOne({ email: email.trim().toLowerCase(), isActive: true });

        if (!user) return res.json(reply);

        // 32 random bytes = 64 hex characters: impossible to guess
        const token = crypto.randomBytes(32).toString('hex');
        user.resetTokenHash = hashToken(token);
        user.resetTokenExpires = new Date(Date.now() + RESET_MINUTES * 60 * 1000);
        await user.save();

        const link = `${frontendUrl(req)}/reset-password/${token}`;

        try {
            await sendEmail({
                to: user.email,
                subject: 'Reset your EventSphere password',
                text: `Open this link to choose a new password (valid for ${RESET_MINUTES} minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
                html: `<p>Click the link below to choose a new password. It is valid for ${RESET_MINUTES} minutes.</p><p><a href="${link}">Reset my password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
            });
        } catch (error) {
            // Still send the same reply, so a failure doesn't reveal that the account exists
            console.error('Reset email failed:', error.message);
        }

        res.json(reply);

    } catch (error) {
        sendError(res, error);
    }
};


// Set a new password with the token from the email
// Route: POST /api/auth/reset-password/:token
exports.resetPassword = async (req, res) => {
    try {

        const { password } = req.body;

        if (!isStrongPassword(password)) {
            return res.status(400).json({
                message: 'Password needs 8+ characters, 1 uppercase letter and 1 number'
            });
        }

        const user = await User.findOne({
            resetTokenHash: hashToken(req.params.token),
            resetTokenExpires: { $gt: new Date() }
        });

        if (!user) {
            return res.status(400).json({ message: 'This reset link is invalid or has expired' });
        }

        // The pre-save hook hashes the new password. Clearing the token makes the link one-use only.
        user.password = password;
        user.resetTokenHash = undefined;
        user.resetTokenExpires = undefined;
        await user.save();

        res.json({ message: 'Password changed. You can sign in now.' });

    } catch (error) {
        sendError(res, error);
    }
};
