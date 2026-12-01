// Seed script: fills the database with demo data.
// Run with: npm run seed
// It only deletes and re-creates its OWN demo data (emails ending in @eventsphere.test),
// so real users and expos are never touched.

const dotenv = require('dotenv');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Expo = require('./models/Expo');
const Booth = require('./models/Booth');
const Session = require('./models/Session');
const Feedback = require('./models/Feedback');
const Message = require('./models/Message');

dotenv.config();

const DEMO_DOMAIN = '@eventsphere.test';

// Date string (YYYY-MM-DD) that is `days` days from today, in LOCAL time
// (toISOString() is UTC, which is still "yesterday" after midnight in Pakistan)
const daysFromNow = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// A time `hours` hours ago (for message and feedback dates)
const hoursAgo = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000);

// ---------- Demo data ----------

const EXHIBITORS = [
  {
    key: 'greentech', email: 'exhibitor1', name: 'Sara Khan', isApproved: true,
    companyName: 'GreenTech Solutions', companyCategory: 'Technology',
    description: 'Solar chargers, smart meters and home energy apps that cut electricity bills for Pakistani homes and offices.',
    phone: '+92 21 3456 7810', website: 'https://greentech.example',
    products: ['SunCharge Power Bank', 'SmartMeter Lite', 'EnergyWatch App'],
  },
  {
    key: 'codecraft', email: 'codecraft', name: 'Hamza Siddiqui', isApproved: true,
    companyName: 'CodeCraft Labs', companyCategory: 'Software',
    description: 'A Karachi software house building web and mobile apps, chatbots and AI tools for small businesses.',
    phone: '+92 21 3567 2290', website: 'https://codecraft.example',
    products: ['ShopEase POS', 'ChatDesk AI Bot', 'Custom Web Apps'],
  },
  {
    key: 'chaiwala', email: 'chaiwala', name: 'Fatima Noor', isApproved: true,
    companyName: 'Chai Wala Co.', companyCategory: 'Food & Beverage',
    description: 'Fresh doodh patti, kashmiri chai and karak tea mixes, made in Lahore and served at events all over Pakistan.',
    phone: '+92 42 3577 1144', website: 'https://chaiwala.example',
    products: ['Doodh Patti Mix', 'Kashmiri Chai', 'Karak Tea Bags'],
  },
  {
    key: 'edustar', email: 'edustar', name: 'Usman Ghani', isApproved: true,
    companyName: 'EduStar Academy', companyCategory: 'Education',
    description: 'Online and campus courses in coding, graphic design and English, with career counselling for students.',
    phone: '+92 51 2611 3300', website: 'https://edustar.example',
    products: ['Web Development Bootcamp', 'Graphic Design Course', 'IELTS Prep'],
  },
  // Not approved yet, so the admin can show the approval flow
  {
    key: 'freshbite', email: 'exhibitor2', name: 'Ali Raza', isApproved: false,
    companyName: 'FreshBite Foods', companyCategory: 'Food & Beverage',
    description: 'Frozen parathas, samosas and ready-to-cook snacks for busy families.',
    phone: '+92 42 3588 6621', website: 'https://freshbite.example',
    products: ['Frozen Parathas', 'Chicken Samosas'],
  },
  {
    key: 'pixelprint', email: 'pixelprint', name: 'Zainab Akhtar', isApproved: false,
    companyName: 'PixelPrint Studio', companyCategory: 'Design & Printing',
    description: 'Banners, standees, business cards and booth branding, printed in 48 hours.',
    phone: '+92 51 2844 7012', website: 'https://pixelprint.example',
    products: ['Roll-up Standees', 'Event Banners'],
  },
];

const ATTENDEES = [
  { key: 'ayesha', email: 'attendee', name: 'Ayesha Malik', interests: ['Technology', 'AI'] },
  { key: 'bilal', email: 'bilal', name: 'Bilal Ahmed', interests: ['Software', 'AI'] },
  { key: 'hira', email: 'hira', name: 'Hira Shah', interests: ['Food & Beverage'] },
  { key: 'omar', email: 'omar', name: 'Omar Farooq', interests: ['Education', 'Careers'] },
  { key: 'mahnoor', email: 'mahnoor', name: 'Mahnoor Iqbal', interests: ['Technology', 'Careers'] },
];

const seed = async () => {
  // Demo password comes from .env, so it is never stored in the code on GitHub
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 8) {
    console.error('❌ Set SEED_PASSWORD (at least 8 characters) in backend/.env first.');
    process.exit(1);
  }

  await connectDB();

  // 1. Remove old demo data (only things made by this script), children first
  const oldUsers = await User.find({ email: { $regex: `${DEMO_DOMAIN.replace('.', '\\.')}$` } });
  const oldUserIds = oldUsers.map((u) => u._id);
  const oldExpos = await Expo.find({ createdBy: { $in: oldUserIds } });
  const oldExpoIds = oldExpos.map((e) => e._id);
  await Booth.deleteMany({ expo: { $in: oldExpoIds } });
  await Session.deleteMany({ expo: { $in: oldExpoIds } });
  await Feedback.deleteMany({ $or: [{ expo: { $in: oldExpoIds } }, { user: { $in: oldUserIds } }] });
  await Message.deleteMany({ $or: [{ from: { $in: oldUserIds } }, { to: { $in: oldUserIds } }] });
  await Expo.deleteMany({ _id: { $in: oldExpoIds } });
  await User.deleteMany({ _id: { $in: oldUserIds } });

  // 2. Users, one by one (User.create runs the pre-save hook: password hash + pass ID)
  const admin = await User.create({
    name: 'Demo Admin', email: `admin${DEMO_DOMAIN}`, password, consentAt: new Date(), role: 'admin',
  });

  const ex = {};
  for (const { key, email, ...fields } of EXHIBITORS) {
    ex[key] = await User.create({
      ...fields, email: `${email}${DEMO_DOMAIN}`, password, consentAt: new Date(), role: 'exhibitor',
    });
  }

  const at = {};
  for (const { key, email, ...fields } of ATTENDEES) {
    at[key] = await User.create({
      ...fields, email: `${email}${DEMO_DOMAIN}`, password, consentAt: new Date(), role: 'attendee',
    });
  }

  // 3. Expos: tomorrow, in 2 weeks, in about a month (dates move with today, so they never go old)
  const tech = await Expo.create({
    title: 'Karachi Tech Expo 2026',
    description: 'Pakistan\'s friendliest tech show: startups, AI tools, solar gadgets and software houses under one roof. Free entry with a digital pass.',
    theme: 'Technology',
    location: 'Expo Centre, Karachi',
    startDate: daysFromNow(1),
    endDate: daysFromNow(3),
    createdBy: admin._id,
    registeredAttendees: [at.ayesha._id, at.bilal._id, at.mahnoor._id, at.omar._id],
  });

  const food = await Expo.create({
    title: 'Lahore Food Festival',
    description: 'Three days of local food brands, live cooking shows and tasting stalls for the whole family.',
    theme: 'Food & Beverage',
    location: 'Expo Centre, Lahore',
    startDate: daysFromNow(14),
    endDate: daysFromNow(16),
    createdBy: admin._id,
    registeredAttendees: [at.hira._id, at.ayesha._id],
  });

  const edu = await Expo.create({
    title: 'Islamabad Education & Careers Fair',
    description: 'Meet academies, universities and employers. Free CV checks, career talks and course discounts for students.',
    theme: 'Education',
    location: 'Pak-China Friendship Centre, Islamabad',
    startDate: daysFromNow(30),
    endDate: daysFromNow(31),
    createdBy: admin._id,
    registeredAttendees: [at.omar._id, at.mahnoor._id],
  });

  // 4. Booths: booked (with products + staff), requested, and free
  await Booth.insertMany([
    // Karachi Tech Expo
    { expo: tech._id, boothNumber: 'A1', floorSection: 'Hall A', size: '20x10 ft', status: 'booked', exhibitor: ex.greentech._id, views: 42,
      productsShowcase: 'SunCharge power banks, SmartMeter Lite live demo',
      staff: [{ name: 'Sara Khan', role: 'Founder' }, { name: 'Danish Ali', role: 'Sales' }] },
    { expo: tech._id, boothNumber: 'A2', floorSection: 'Hall A', status: 'booked', exhibitor: ex.codecraft._id, views: 35,
      productsShowcase: 'ShopEase POS and ChatDesk AI bot demos',
      staff: [{ name: 'Hamza Siddiqui', role: 'CEO' }, { name: 'Areeba Khan', role: 'Developer' }] },
    { expo: tech._id, boothNumber: 'A3', floorSection: 'Hall A', status: 'pending', exhibitor: ex.edustar._id },
    { expo: tech._id, boothNumber: 'A4', floorSection: 'Hall A' },
    { expo: tech._id, boothNumber: 'B1', floorSection: 'Hall B', size: '20x10 ft' },
    { expo: tech._id, boothNumber: 'B2', floorSection: 'Hall B' },
    // Lahore Food Festival
    { expo: food._id, boothNumber: 'F1', floorSection: 'Food Court', status: 'booked', exhibitor: ex.chaiwala._id, views: 28,
      productsShowcase: 'Free chai tasting, tea mixes for sale',
      staff: [{ name: 'Fatima Noor', role: 'Owner' }] },
    { expo: food._id, boothNumber: 'F2', floorSection: 'Food Court' },
    { expo: food._id, boothNumber: 'F3', floorSection: 'Food Court' },
    { expo: food._id, boothNumber: 'S1', floorSection: 'Street Stalls', size: '8x8 ft' },
    // Islamabad Education & Careers Fair
    { expo: edu._id, boothNumber: 'E1', floorSection: 'Main Hall', status: 'booked', exhibitor: ex.edustar._id, views: 19,
      productsShowcase: 'Course guide, free career counselling',
      staff: [{ name: 'Usman Ghani', role: 'Director' }, { name: 'Sana Javed', role: 'Counsellor' }] },
    { expo: edu._id, boothNumber: 'E2', floorSection: 'Main Hall', status: 'pending', exhibitor: ex.codecraft._id },
    { expo: edu._id, boothNumber: 'E3', floorSection: 'Main Hall' },
    { expo: edu._id, boothNumber: 'E4', floorSection: 'Main Hall' },
    { expo: edu._id, boothNumber: 'C1', floorSection: 'Career Corner', size: '15x10 ft' },
  ]);

  // 5. Sessions (registeredAttendees = attendees who bookmarked it)
  await Session.insertMany([
    { expo: tech._id, title: 'AI for Small Businesses', description: 'Simple AI tools you can use today to answer customers and save time.', speakerName: 'Dr. Usman Tariq', topic: 'AI', hallLocation: 'Hall A Stage', date: daysFromNow(1), startTime: '10:00', endTime: '11:00', registeredAttendees: [at.ayesha._id, at.bilal._id, at.mahnoor._id] },
    { expo: tech._id, title: 'Green Energy at Home', description: 'Solar panels, batteries and smart meters explained in plain words.', speakerName: 'Sara Khan', topic: 'Technology', hallLocation: 'Hall B Stage', date: daysFromNow(1), startTime: '14:00', endTime: '15:00', registeredAttendees: [at.ayesha._id] },
    { expo: tech._id, title: 'Build Your First App with React', description: 'A hands-on workshop: from an empty folder to a working web app.', speakerName: 'Hamza Siddiqui', topic: 'Software', hallLocation: 'Workshop Room 1', date: daysFromNow(2), startTime: '11:00', endTime: '12:30', registeredAttendees: [at.bilal._id, at.mahnoor._id] },
    { expo: tech._id, title: 'Freelancing in Tech: Getting Started', description: 'How to find your first clients on Upwork and Fiverr and set a fair price.', speakerName: 'Maryam Aziz', topic: 'Careers', hallLocation: 'Hall A Stage', date: daysFromNow(3), startTime: '15:00', endTime: '16:00', registeredAttendees: [at.mahnoor._id] },
    { expo: food._id, title: 'Street Food Goes Global', description: 'How local food brands grow from one stall to many cities.', speakerName: 'Chef Bilal Hussain', topic: 'Food & Beverage', hallLocation: 'Main Stage', date: daysFromNow(14), startTime: '12:00', endTime: '13:00', registeredAttendees: [at.hira._id] },
    { expo: food._id, title: 'Live Cooking: Perfect Biryani', description: 'Watch, taste and learn the secrets of Karachi-style biryani.', speakerName: 'Chef Rida Aftab', topic: 'Cooking', hallLocation: 'Cooking Arena', date: daysFromNow(15), startTime: '18:00', endTime: '19:00', registeredAttendees: [at.hira._id, at.ayesha._id] },
    { expo: food._id, title: 'Packaging That Sells', description: 'Cheap packaging ideas that make small food brands look premium.', speakerName: 'Fatima Noor', topic: 'Business', hallLocation: 'Main Stage', date: daysFromNow(16), startTime: '16:00', endTime: '17:00' },
    { expo: edu._id, title: 'Choosing the Right IT Career', description: 'Web, data, design or networking? Hear from people working in each field.', speakerName: 'Usman Ghani', topic: 'Careers', hallLocation: 'Main Hall Stage', date: daysFromNow(30), startTime: '11:00', endTime: '12:00', registeredAttendees: [at.omar._id, at.mahnoor._id] },
    { expo: edu._id, title: 'CV and Interview Clinic', description: 'Bring your CV and get live tips for your next job interview.', speakerName: 'Nadia Hassan', topic: 'Careers', hallLocation: 'Career Corner', date: daysFromNow(31), startTime: '14:00', endTime: '15:30', registeredAttendees: [at.omar._id] },
  ]);

  // 6. Feedback (half answered by the admin)
  await Feedback.insertMany([
    { user: at.ayesha._id, expo: tech._id, type: 'suggestion', rating: 5, comment: 'Getting the pass was so easy! Please add more AI sessions on day 2.', adminReply: 'Thank you Ayesha! We are adding one more AI talk on day 2.', createdAt: hoursAgo(50) },
    { user: at.bilal._id, expo: tech._id, type: 'suggestion', rating: 4, comment: 'Great line-up. A printed hall map at the gate would help too.', createdAt: hoursAgo(30) },
    { user: at.hira._id, expo: food._id, type: 'issue', rating: 3, comment: 'Can I bring my kids? I could not find the age rules on the expo page.', adminReply: 'Yes, children are welcome and entry is free for under 12s.', createdAt: hoursAgo(26) },
    { user: at.omar._id, expo: edu._id, type: 'suggestion', rating: 5, comment: 'The career talks are exactly what students need. Thank you!', createdAt: hoursAgo(12) },
    { user: ex.greentech._id, expo: tech._id, type: 'issue', rating: 4, comment: 'Is there a power socket at booth A1 for our live demo?', adminReply: 'Yes, every booth in Hall A has 2 power sockets.', createdAt: hoursAgo(8) },
    { user: at.mahnoor._id, expo: null, type: 'suggestion', rating: 4, comment: 'Nice website! A dark mode would be great for night use.', createdAt: hoursAgo(3) },
  ]);

  // 7. Messages (attendees and the admin talk to exhibitors), oldest first
  const msgs = [
    [at.ayesha, ex.greentech, 'Hi! Will you have the SunCharge power bank for sale at the expo?', 20, true],
    [ex.greentech, at.ayesha, 'Hi Ayesha, yes! We will have 50 units at booth A1, with a 15% expo discount.', 19, true],
    [at.ayesha, ex.greentech, 'Great, see you on day 1!', 18, false],
    [at.bilal, ex.codecraft, 'Do you offer internships for students who know React?', 10, true],
    [ex.codecraft, at.bilal, 'Yes, we do. Come to booth A2 with your CV and GitHub link.', 9, false],
    [admin, ex.edustar, 'Hi Usman, your request for booth A3 at the Tech Expo is under review. We will reply today.', 6, true],
    [ex.edustar, admin, 'Thank you! We would also like a booth near the stage if possible.', 5, false],
    [at.hira, ex.chaiwala, 'Do you also sell sugar-free chai mix?', 2, false],
  ];
  await Message.insertMany(msgs.map(([from, to, text, h, read]) => ({
    from: from._id, to: to._id, text, read, createdAt: hoursAgo(h), updatedAt: hoursAgo(h),
  })));

  console.log('\n✅ Seed done. Demo logins (password = SEED_PASSWORD from .env):');
  console.table([
    { role: 'admin', email: admin.email },
    { role: 'exhibitor (approved)', email: ex.greentech.email },
    { role: 'exhibitor (pending)', email: ex.freshbite.email },
    { role: 'attendee', email: at.ayesha.email },
  ]);
  console.log(`Also made: ${EXHIBITORS.length} exhibitors and ${ATTENDEES.length} attendees in total (same password).`);
};

seed()
  .catch((err) => {
    console.error('❌ Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
