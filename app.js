require("dotenv").config();
const express = require("express");
const cron = require("node-cron");
const cors = require("cors");

// 1. IMPORT INITIALIZED DB & ADMIN
const { db, admin } = require("./config/Firebase"); 

const authRoutes = require("./routes/authRoutes");
const partnerRoutes = require("./routes/partnerRoutes");
const parkingRoutes = require("./routes/parkingRoutes");
const adminParkingRoutes = require("./routes/adminParkingRoute");
const adminPartnerRoutes = require("./routes/adminPartnerRoute");
const adminParkingAddOrDelRoutes = require("./routes/adminParkingAddOrDelRoutes");
const discoveryRoutes = require("./routes/discoveryRoutes");
const reservationRoutes = require("./routes/reservationRoutes");
const managerRoutes = require("./routes/managerRoutes");
const adminViewOfManagerDash = require("./routes/adminViewOfManagerDash")
const notificationRoutes = require("./routes/notificationRoutes");
const systemRoutes = require("./routes/systemRoutes");
const userRoutes = require("./routes/userRoutes")

const adminDashboardRoutes = require("./routes/adminDashboardRoute");
const complaintRoutes = require("./routes/complaintRoutes")
const adminComplaintRoutes = require('./routes/adminResponseToComplaintsRoute.js');





const app = express();
app.use(cors({
  origin: "http://localhost:3000",
  credentials: true
}));


// app.use(cors({
//   origin: "*",
//   credentials: true
// }));


app.use(express.json());
app.use(express.urlencoded({ extended: true })); 


app.get("/", (req, res) => {
  res.send("Server is running!");
  
});


// Routes
// app.get("/", (req, res) => {
//   res.json({ 
//     message: "SpotFinder API is running!",
//     status: "active",
//     endpoints: [
//       "POST /api/auth/login",
//       "POST /api/auth/send-otp",
//       "GET /api/discovery/nearby",
//       "POST /api/reservations"
//     ]
//   });
// });

app.use("/api/auth", authRoutes);
app.use("/api/discovery", discoveryRoutes);
app.use("/api/partner", partnerRoutes);
app.use("/api/parking", parkingRoutes);
app.use("/api/admin/parking", adminParkingRoutes);  
app.use("/api/admin", adminPartnerRoutes);
app.use("/api/admin/parkings", adminParkingAddOrDelRoutes); 
app.use("/api/reservations", reservationRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/admin/view",adminViewOfManagerDash)
app.use("/api/notifications", notificationRoutes);
app.use("/api/system", systemRoutes);
app.use("/api/user", userRoutes);
app.use('/api/system', systemRoutes);
app.use("/api/admin", adminDashboardRoutes);
app.use("/api/complaints", complaintRoutes);
app.use('/api/admin/complaints', adminComplaintRoutes);




// ---------------------------------------------------------
// 🚀 START JANITORS FUNCTION
// ---------------------------------------------------------
const startJanitors = () => {
  console.log("🚀 Janitors Active - Waiting for work...");

  // --- AUTO-EXPIRY JANITOR ---
  // Runs every minute to free up slots for people who didn't show up.
  cron.schedule("* * * * *", async () => {
    try {
      if (!admin || !db) return;
      
      // FIX: Use a 10-second buffer to account for minor server clock drift.
      const expiryThreshold = admin.firestore.Timestamp.fromMillis(Date.now() - 10000);

      const expiredDocs = await db.collection("reservations")
        .where("status", "==", "pending")
        .where("paymentStatus", "==", "unpaid")
        .where("expiresAt", "<=", expiryThreshold)
        .get();

      if (!expiredDocs.empty) {
        console.log(`[Janitor] 🧹 Cleaning up ${expiredDocs.size} expired reservations...`);
        const batch = db.batch();

        expiredDocs.docs.forEach(doc => {
          const data = doc.data();
          
          // 1. Mark reservation as expired
          batch.update(doc.ref, { 
            status: "expired", 
            updatedAt: admin.firestore.FieldValue.serverTimestamp() 
          });

          // 2. Give the slot back to the parking area
          const parkingRef = db.collection("parkingAreas").doc(data.parkingId);
          batch.update(parkingRef, { 
            availableSlots: admin.firestore.FieldValue.increment(1) 
          });
        });

        await batch.commit();
      }
    } catch (err) {
      console.error("[Janitor Error - Expiry]:", err.message);
    }
  });

  // --- NOTIFICATION JANITOR (5-Min Interval Reminders) ---
  // Keeps your logic: Reminders at 5, 10, and 15 minute marks.
  cron.schedule("* * * * *", async () => {
    try {
      if (!admin || !db) return;

      const now = Date.now();
      const FIVE_MINS_MS = 5 * 60 * 1000;

      // Only query unpaid reservations to save database performance
      const snapshot = await db.collection("reservations")
        .where("status", "==", "pending")
        .where("paymentStatus", "==", "unpaid")
        .get();

      if (!snapshot.empty) {
        const batch = db.batch();
        let updatesCount = 0;

        for (const doc of snapshot.docs) {
          const data = doc.data();
          
          // Use the record's creation time to determine how long they've been waiting
          const createdAt = data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt || now);
          const timeElapsed = now - createdAt;
          const currentBlock = Math.floor(timeElapsed / FIVE_MINS_MS);
          const remindersAlreadySent = data.remindersSent || 0;

          // Only send if they entered a new 5-minute block and haven't hit the 3-reminder limit
          if (currentBlock > remindersAlreadySent && currentBlock <= 3) {
            const timeLeft = 15 - (currentBlock * 5);
            
            // If timeLeft is 0 or less, we let the Expiry Janitor handle it; otherwise, notify.
            if (timeLeft > 0) {
              console.log(`[Notification] 🔔 Sending ${timeLeft}m reminder for ${data.reservationId}`);

              const userDoc = await db.collection("users").doc(data.userId).get();
              const fcmToken = userDoc.exists ? userDoc.data().fcmToken : null;

              if (fcmToken) {
                const message = {
                  notification: {
                    title: "Parking Slot Expiring! 🚗",
                    body: `You have ${timeLeft} minutes left to arrive at the gate and pay.`
                  },
                  token: fcmToken
                };
                admin.messaging().send(message).catch(e => console.log("FCM Error:", e.message));
              }

              batch.update(doc.ref, { 
                remindersSent: currentBlock,
                lastReminderAt: admin.firestore.FieldValue.serverTimestamp()
              });
              updatesCount++;
            }
          }
        }
        if (updatesCount > 0) await batch.commit();
      }
    } catch (err) {
      console.error("[Janitor Error - Notification]:", err.message);
    }
  });
};


const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  setTimeout(startJanitors, 2000);
});

// app.listen(PORT, '0.0.0.0', () => {
//   console.log(`Server running on port ${PORT}`);
//   setTimeout(startJanitors, 2000);
// });


// app.listen(PORT, '0.0.0.0', () => {
//   console.log(`Server running on port ${PORT}`);
//   console.log(`Access from other devices at: http://192.168.100.66:${PORT}`);
//   setTimeout(startJanitors, 2000);
// });