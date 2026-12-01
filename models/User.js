
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// User schema defines the information stored for each user
const userSchema = new mongoose.Schema({

    name: {
        type: String,
        required: true,
        trim: true
    },

    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true
    },

    password: {
        type: String,
        required: true,
        minlength: 6
    },

    role: {
        type: String,
        enum: ['admin', 'exhibitor', 'attendee'],
        default: 'attendee'
    },

    // Create a unique digital pass for every user
    digitalPassId: {
        type: String,
        unique: true
    },

    // Store user interests for smart matchmaking
    interests: [{
        type: String
    }],

    // Save exhibitor company information
    companyName: {
        type: String,
        default: '',
        trim: true,
        maxlength: [100, 'Company name can be at most 100 characters']
    },

    companyCategory: {
        type: String,
        default: '',
        trim: true,
        maxlength: [100, 'Category can be at most 100 characters']
    },

    // Exhibitor profile (shown on the public exhibitor page)
    description: {
        type: String,
        default: '',
        trim: true,
        maxlength: [2000, 'Description can be at most 2000 characters']
    },

    phone: {
        type: String,
        default: '',
        trim: true,
        match: [/^[0-9+\-() ]{0,20}$/, 'Please enter a valid phone number']
    },

    // Only http(s) links, so a "javascript:" link can't run code when clicked
    website: {
        type: String,
        default: '',
        trim: true,
        match: [/^(https?:\/\/\S+)?$/, 'Website must start with http:// or https://']
    },

    // Cloudinary links from POST /api/upload
    logoUrl: {
        type: String,
        default: '',
        match: [/^(https:\/\/\S+)?$/, 'Logo link must start with https://']
    },

    documents: [{
        _id: false,
        name: { type: String, required: [true, 'Document name is required'], trim: true },
        url: {
            type: String,
            required: [true, 'Document link is required'],
            match: [/^https:\/\/\S+$/, 'Document link must start with https://']
        }
    }],

    // Product names only (shown in the exhibitor directory)
    products: {
        type: [{
            type: String,
            trim: true,
            maxlength: [100, 'A product name can be at most 100 characters']
        }],
        validate: [(list) => list.length <= 30, 'You can add up to 30 products']
    },

    // Forgot password: only the HASH of the emailed token is saved, like a password.
    // select: false = never loaded (or sent back) unless we ask for it.
    resetTokenHash: {
        type: String,
        select: false
    },

    resetTokenExpires: {
        type: Date,
        select: false
    },

    // Admin can approve or reject exhibitors
    isApproved: {
        type: Boolean,
        default: true
    },

    // Check whether the user account is active
    isActive: {
        type: Boolean,
        default: true
    },

    // When the user accepted the Privacy Policy (set by the server on register)
    consentAt: {
        type: Date
    }

}, { timestamps: true });


// Generate digital pass and encrypt password before saving
userSchema.pre('save', async function () {

    if (!this.digitalPassId) {
        const randomNum = Math.floor(100000 + Math.random() * 900000);
        this.digitalPassId = `ESP-${randomNum}`;
    }

    // Only hash password when it is changed
    if (!this.isModified('password')) return;

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);

});


// Check the entered password during login
userSchema.methods.matchPassword = async function (enteredPassword) {

    return await bcrypt.compare(enteredPassword, this.password);

};


// Export User model so it can be used in other files
module.exports = mongoose.model('User', userSchema);
