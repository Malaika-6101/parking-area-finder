const nodemailer = require('nodemailer');
require('dotenv').config();

// Create the transporter using your .env credentials
const transporter = nodemailer.createTransport({
    service: 'gmail',
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // Use SSL
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    },
    // This fixes the 'self-signed certificate' error you received
    tls: {
        rejectUnauthorized: false
    }
});

/**
 * Universal email sender
 * @param {string} to - Recipient email
 * @param {string} subject - Email subject
 * @param {string} text - Email body content
 */
exports.sendEmail = async (to, subject, text) => {
    try {
        // Simplified mailOptions for better Gmail compatibility
        const mailOptions = {
            from: process.env.EMAIL_USER, 
            to: to,
            subject: subject,
            text: text
        };

        // Use await to ensure the email is fully handed off to Gmail
        const info = await transporter.sendMail(mailOptions);
        console.log(`✅ Email successfully delivered to Gmail: ${info.messageId}`);
        return info;
    } catch (error) {
        console.error("❌ Email Service Error:", error);
        // Returning null so the controller knows it failed if it needs to
        return null;
    }
};