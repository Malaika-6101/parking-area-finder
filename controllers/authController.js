const { db } = require("../config/Firebase");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const User = require("../models/user");


// For simplicity, store OTP in Firestore instead of memory
const OTP_COLLECTION = "otps";
const USER_COLLECTION = "users";







// 1 Send OTP via email
exports.sendOtp = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email)
       return res.status(400).json({ message: "Email required" });

    const docRef = db.collection(OTP_COLLECTION).doc(email);
    const doc = await docRef.get();

    //  NEW: Initialize request count and last sent time
    let requestCount = 0;
    let lastSent = 0;

    if (doc.exists) {
      const data = doc.data();
      requestCount = data.requestCount || 0;
      lastSent = data.lastSent || 0;

      //  NEW: Max 5 requests per expiry window
      const otpExpiryMs = parseInt(process.env.OTP_EXPIRY || 5) * 60 * 1000;
      if (Date.now() - lastSent < otpExpiryMs && requestCount >= 5) {
        return res.status(429).json({
          message: `Too many OTP requests. Try again after ${Math.ceil((otpExpiryMs - (Date.now() - lastSent))/1000)} seconds.`
        });
      }

      //  NEW: Cooldown between requests (e.g., 1 min)
      const cooldown = 60 * 1000; // 1 minute
      if (Date.now() - lastSent < cooldown) {
        return res.status(429).json({
          message: `Please wait ${Math.ceil((cooldown - (Date.now() - lastSent))/1000)} seconds before requesting a new OTP.`
        });
      }
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000);
    const expiry = Date.now() + parseInt(process.env.OTP_EXPIRY || 5) * 60 * 1000; // in ms

    //  NEW: Update request count and lastSent
    requestCount = (Date.now() - lastSent > parseInt(process.env.OTP_EXPIRY || 5) * 60 * 1000) ? 1 : requestCount + 1;
    lastSent = Date.now();

    // Store OTP in Firestore with new fields
    await docRef.set({ otp, expiry, requestCount, lastSent });

    // Configure Nodemailer
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      tls: { rejectUnauthorized: false },
      family: 4,
    });

    // Email content
    const mailOptions = {
      from: `"SpotFinder Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Your OTP Code",
      text: `Hello!\n\nYour OTP for SpotFinder is: ${otp}\nIt will expire in ${process.env.OTP_EXPIRY || 5} minutes.\n\nIf you did not request this, please ignore.`,
    };

    await transporter.sendMail(mailOptions);

    res.json({ message: "OTP sent to your email" });
  } catch (error) {
    console.error("Error sending OTP:", error);
    res.status(500).json({ message: "Failed to send OTP" });
  }
};




// 2 Verify OTP
exports.verifyOtp = async (req, res) => {
  const { email, otp } = req.body;

  const docRef = db.collection(OTP_COLLECTION).doc(email);
  const doc = await docRef.get();
  if (!doc.exists)
     return res.status(400).json({ message: "No OTP found" });

  const data = doc.data();

  //  Delete expired OTP automatically
  if (Date.now() > data.expiry) {
    await docRef.delete(); //  delete expired OTP
    return res.status(400).json({ message: "OTP expired" });
  }

  if (parseInt(otp) !== data.otp) 
    return res.status(400).json({ message: "Invalid OTP" });

  res.json({ message: "OTP verified" });
};




// 3 Complete Registration
// --------------------
exports.completeRegistration = async (req, res) => {
  try {
    const { email, username, password, phone } = req.body;
    if (!email || !username || !password) {
      return res.status(400).json({ message: "All fields required" });
    }

    // Check if email already exists
    const existingUser = await db.collection(USER_COLLECTION).doc(email).get();
    if (existingUser.exists) {
      return res.status(400).json({ message: "Email already registered" });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 🔹 Firestore transaction for sequential userId
    const counterRef = db.collection("counters").doc("users");

    const userId = await db.runTransaction(async (t) => {
      const doc = await t.get(counterRef);

      let lastId = 0;
      if (doc.exists) {
        lastId = doc.data().lastUserId || 0;
      }

      const newId = lastId + 1;

      // Update the counter (creates doc if it doesn't exist)
      t.set(counterRef, { lastUserId: newId }, { merge: true });

      return `USR-2026-${String(newId).padStart(4, "0")}`;
    });

    // console.log("Generated userId:", userId); // 🔹 debug

    // Create new user
    const newUser = new User(email, username, hashedPassword, phone, userId);

    // Store in Firestore
    await db.collection(USER_COLLECTION).doc(email).set({ ...newUser });

    // Generate JWT tokens
    const accessToken = jwt.sign(
      { email: newUser.email,
         username: newUser.username,
          userId: newUser.userId,
          role: "user",             
        parkingIds: [] },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const refreshToken = jwt.sign(
      { email: newUser.email, username: newUser.username, userId: newUser.userId },
      process.env.JWT_SECRET,
      { expiresIn: "30d" }
    );

    // Store refresh token
    await db.collection(USER_COLLECTION).doc(email).update({ refreshToken });

    // Delete OTP if exists
    await db.collection(OTP_COLLECTION).doc(email).delete().catch(() => {});

    // Respond
    res.json({
      message: "User registered and signed in",
      user: {
        userId: newUser.userId,
        email: newUser.email,
        username: newUser.username,
        phone: newUser.phone,
        status: newUser.status,
      },
      accessToken,
      refreshToken,
    });
  } catch (err) {
    console.error("Registration error:", err); // 🔹 detailed error
    res.status(500).json({ message: "Registration failed" });
  }
};



// 4 Login
// --------------------
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ message: "Email and password required" });

    const userDoc = await db.collection(USER_COLLECTION).doc(email).get();
    if (!userDoc.exists)
      return res.status(401).json({ message: "Invalid email or password" });

    const user = userDoc.data();

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch)
      return res.status(401).json({ message: "Invalid email or password" });

    // 🔹 DYNAMIC DATA FETCHING: 
    // Pull the role and the parkingIds array directly from the Firestore document
    const userRole = user.role || "user"; 
    const parkingIds = user.parkingIds || []; // <--- This fixes the Malaika issue

    // Generate tokens including all necessary dashboard context
    const accessToken = jwt.sign(
      { 
        uid: user.userId, // Using userId as the unique identifier
        email: user.email, 
        username: user.username, 
        role: userRole,
        parkingIds: parkingIds // 🔹 Critical: This allows the dashboard to filter areas
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' } // Increased to 7d for smoother testing during your FYP
    );

    const refreshToken = jwt.sign(
      { 
        email: user.email, 
        role: userRole 
      },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    await db.collection(USER_COLLECTION).doc(email).update({ refreshToken });

    res.json({
      message: "Logged in successfully",
      user: {
        userId: user.userId,
        email: user.email,
        username: user.username,
        phone: user.phone,
        status: user.status,
        role: userRole,
        parkingIds: parkingIds // Return to frontend for local storage use
      },
      accessToken,
      refreshToken
    });

  } catch (err) {
    console.error("Login Error:", err);
    res.status(500).json({ message: "Login failed" });
  }
};

// --------------------
// 5 Profile (protected)
// --------------------
exports.profile = async (req, res) => {
  try {
    const email = req.user.email;
    const doc = await db.collection(USER_COLLECTION).doc(email).get();

    if (!doc.exists) return res.status(404).json({ message: "User not found" });

    const userData = doc.data();
    delete userData.password; // don’t expose password
    res.json(userData);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
};







// 6 Forgot Password (send OTP)
// --------------------
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const doc = await db.collection(USER_COLLECTION).doc(email).get();
    if (!doc.exists) return res.status(404).json({ message: "User not found" });

    const otp = Math.floor(100000 + Math.random() * 900000);
    const expiry = Date.now() + parseInt(process.env.OTP_EXPIRY || 5) * 60 * 1000;

    await db.collection(OTP_COLLECTION).doc(email).set({ otp, expiry });

    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
      tls: { rejectUnauthorized: false },
      family: 4,
    });

    const mailOptions = {
      from: `"SpotFinder Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Your Password Reset OTP",
      text: `Hello!\n\nYour OTP to reset your SpotFinder password is: ${otp}\nIt will expire in ${process.env.OTP_EXPIRY || 5} minutes.\n\nIf you did not request this, please ignore.`,
    };

    await transporter.sendMail(mailOptions);
    res.json({ message: "OTP sent for password reset" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to send OTP" });
  }
};



// 7 Verify OTP for Password Reset
exports.verifyResetOtp = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp)
      return res.status(400).json({ message: "Email and OTP required" });

    const doc = await db.collection(OTP_COLLECTION).doc(email).get();
    if (!doc.exists) return res.status(400).json({ message: "No OTP found" });

    const data = doc.data();

    if (Date.now() > data.expiry)
      return res.status(400).json({ message: "OTP expired" });

    if (parseInt(otp) !== data.otp)
      return res.status(400).json({ message: "Invalid OTP" });

    // Mark as verified (temporary flag)
    await db.collection(OTP_COLLECTION).doc(email).update({
      verified: true,
    });

    res.json({ message: "OTP verified. You can now reset password." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "OTP verification failed" });
  }
};






// 8 Reset Password (AFTER OTP verified)
exports.resetPassword = async (req, res) => {
  try {
    const { email, newPassword } = req.body;

    if (!email || !newPassword)
      return res.status(400).json({ message: "Email and new password required" });

    const doc = await db.collection(OTP_COLLECTION).doc(email).get();
    if (!doc.exists)
      return res.status(400).json({ message: "OTP verification required" });

    const data = doc.data();

    if (!data.verified)
      return res.status(400).json({ message: "OTP not verified" });

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await db.collection(USER_COLLECTION).doc(email).update({
      password: hashedPassword,
    });

    //  Delete OTP record after reset
    await db.collection(OTP_COLLECTION).doc(email).delete();

    res.json({ message: "Password reset successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to reset password" });
  }
};







// 9 Refresh Access Token
exports.refreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken)
      return res.status(400).json({ message: "Refresh token required" });

    // Verify refresh token
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    const email = decoded.email;

    // Check if refresh token matches the one stored in Firestore
    const userDoc = await db.collection(USER_COLLECTION).doc(email).get();
    if (!userDoc.exists)
      return res.status(401).json({ message: "User not found" });

    const user = userDoc.data();
    if (user.refreshToken !== refreshToken)
      return res.status(401).json({ message: "Refresh token revoked" });

    //  Issue new access token
    const newAccessToken = jwt.sign(
      { email: user.email, username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.json({
      accessToken: newAccessToken,
      message: "Access token refreshed"
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Failed to refresh token" });
  }
};




// --------------------
// 10 Logout
// --------------------
exports.logout = async (req, res) => {
  try {
    const email = req.user.email; // from verified access token

    // Remove refresh token from Firestore
    await db.collection(USER_COLLECTION).doc(email).update({
      refreshToken: null,
    });

    res.json({ message: "Logged out successfully" });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Logout failed" });
  }
};





