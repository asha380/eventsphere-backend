const nodemailer = require('nodemailer');

const isEmailReady = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

// Send one email through Gmail (SMTP_PASS is a Gmail "app password").
// Kept in its own file so tests can replace it with a fake.
const sendEmail = ({ to, subject, text, html }) => {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });

  return transporter.sendMail({
    from: `EventSphere <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
};

module.exports = { isEmailReady, sendEmail };
