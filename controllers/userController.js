
const User = require('../models/User');
const { sendError } = require('../utils/validate');


// Fields every user may change on their own profile
const USER_FIELDS = ['name', 'interests'];

// Extra fields only exhibitors may change (company profile)
const EXHIBITOR_FIELDS = [
    'companyName', 'companyCategory', 'description', 'phone',
    'website', 'logoUrl', 'documents', 'products'
];

const LIST_FIELDS = ['interests', 'documents', 'products'];

// User object that is safe to send back (no password hash)
// Fields that must never leave the server
const SECRET_FIELDS = '-password -resetTokenHash -resetTokenExpires';

const toSafeUser = (user) => {
    const safeUser = user.toObject();
    delete safeUser.password;
    delete safeUser.resetTokenHash;
    delete safeUser.resetTokenExpires;
    return safeUser;
};


// Update the logged-in user's profile. Only the fields sent are changed.
// Route: PUT /api/users/profile
exports.updateProfile = async (req, res) => {
    try {

        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        const allowed = user.role === 'exhibitor'
            ? [...USER_FIELDS, ...EXHIBITOR_FIELDS]
            : USER_FIELDS;

        for (const field of LIST_FIELDS) {
            if (req.body[field] !== undefined && !Array.isArray(req.body[field])) {
                return res.status(400).json({ message: `${field} must be a list` });
            }
        }

        if (Array.isArray(req.body.documents) && req.body.documents.length > 10) {
            return res.status(400).json({ message: 'You can add up to 10 documents' });
        }

        // Fields not in the list (role, email, isApproved...) are ignored
        allowed.forEach((field) => {
            if (req.body[field] !== undefined) user[field] = req.body[field];
        });

        // save() runs the model's checks (bad website, phone, links → 400)
        const updatedUser = await user.save();

        res.json(toSafeUser(updatedUser));

    } catch (error) {
        sendError(res, error);
    }
};


// Get all registered users (Admin only)
// Route: GET /api/users
exports.getAllUsers = async (req, res) => {
    try {

        // Optional filter: /api/users?role=exhibitor
        const query = {};
        if (req.query.role) {
            if (!['admin', 'exhibitor', 'attendee'].includes(req.query.role)) {
                return res.status(400).json({ message: 'Unknown role' });
            }
            query.role = req.query.role;
        }

        // Get users without passwords or reset tokens
        const users = await User.find(query)
            .select(SECRET_FIELDS)
            .sort({ createdAt: -1 });

        res.json(users);

    } catch (error) {
        sendError(res, error);
    }
};


// Update exhibitor approval and account status (Admin only)
// Route: PATCH /api/users/:id/status
exports.updateUserStatus = async (req, res) => {
    try {

        // Find user by ID
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                message: 'User not found'
            });
        }

        // Admin accounts are not changed here (stops an admin locking themselves out)
        if (user.role === 'admin') {
            return res.status(400).json({ message: 'Admin accounts cannot be changed here' });
        }

        // Update approval status if provided
        if (req.body.isApproved !== undefined) {
            user.isApproved = req.body.isApproved;
        }

        // Update account status if provided
        if (req.body.isActive !== undefined) {
            user.isActive = req.body.isActive;
        }

        // Save changes in database
        await user.save();

        res.json({
            message: 'User status updated successfully',
            user: toSafeUser(user)
        });

    } catch (error) {
        sendError(res, error);
    }
};
