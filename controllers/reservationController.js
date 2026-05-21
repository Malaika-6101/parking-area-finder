

const { db } = require("../config/Firebase");
const admin = require("firebase-admin");
const { formatReceipt } = require("../utils/receiptHelper");
const { logActivity } = require("../utils/notificationHelper");

const { createTransactionRecord } = require("../utils/transactionHelper");


exports.reserveSlot = async (req, res) => {
    try {
        const { 
            parkingId, 
            amount, 
            paymentMethod, 
            isPaid, 
            vehicleNumber, 
            userName: editedName,
            accountNumber 
        } = req.body;

        // 1. VALIDATION
        if (!parkingId) throw new Error("parkingId is required");
        if (!vehicleNumber) throw new Error("vehicleNumber is required");

        const vNo = vehicleNumber.toUpperCase().trim();
        const user = req.userData || req.user;
        const userId = user?.userId || user?.id || user?.uid; 
        if (!userId) throw new Error("User identification failed.");

        // 2. DUPLICATE CHECKS
        const activeSession = await db.collection("liveSessions").where("vehicleNumber", "==", vNo).where("status", "==", "active").get();
        if (!activeSession.empty) throw new Error(`Vehicle ${vNo} is already parked.`);

        const pendingCheck = await db.collection("reservations").where("vehicleNumber", "==", vNo).where("status", "==", "pending").get();
        if (!pendingCheck.empty) throw new Error(`Vehicle ${vNo} already has a pending reservation.`);

        // 3. RESOLVE USERNAME
        const userDoc = await db.collection("users").doc(userId).get();
        const registrationName = userDoc.exists ? (userDoc.data().username || userDoc.data().name) : "Guest";
        const finalUserName = editedName || registrationName;

        const expiryTime = Date.now() + 15 * 60 * 1000; 
        const customResId = `RES-${userId.toString().slice(-4)}-${parkingId.toString().slice(-4)}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

        const parkingRef = db.collection("parkingAreas").doc(parkingId);
        const reservationRef = db.collection("reservations").doc(customResId);

        // 4. ATOMIC TRANSACTION




// 4. ATOMIC TRANSACTION
        await db.runTransaction(async (transaction) => {
            const pDoc = await transaction.get(parkingRef);
            if (!pDoc.exists) throw new Error(`Parking area ${parkingId} not found in database.`);
            if (pDoc.data().availableSlots <= 0) throw new Error("No slots available.");

            const reservationData = {
                reservationId: customResId,
                userId, 
                userName: finalUserName,
                vehicleNumber: vNo,
                parkingId, 
                status: "pending",
                paymentStatus: isPaid ? "paid" : "unpaid",
                paymentMethod: isPaid ? "Online" : "Cash", 
               paymentGateway: isPaid ? (req.body.paymentGateway || "Online") : null,
                accountUsed: isPaid ? (accountNumber || "N/A") : "N/A",
                amount: Number(amount) || 0, 
                expiresAt: isPaid ? null : admin.firestore.Timestamp.fromMillis(expiryTime), 
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                bookingType: "online",
                remindersSent: 0,
                isFlagged: false
            };

            // SET RESERVATION
            transaction.set(reservationRef, reservationData);
            
            // UPDATE SLOTS
            transaction.update(parkingRef, { availableSlots: admin.firestore.FieldValue.increment(-1) });

            // --- REVENUE LOGIC (MOVED INSIDE TRANSACTION) ---
            if (isPaid) {
                const now = new Date();
                const year = now.getFullYear();
                const month = String(now.getMonth() + 1).padStart(2, '0');
                const day = String(now.getDate()).padStart(2, '0');
                
                const todayId = `${year}-${month}-${day}`; 
                const monthId = `${year}-${month}`; 

                const dailyDocId = `daily_${parkingId}_${todayId}`;
                const monthlyDocId = `monthly_${parkingId}_${monthId}`;

                const dailyRef = db.collection("revenueAnalytics").doc(dailyDocId);
                const monthlyRef = db.collection("revenueAnalytics").doc(monthlyDocId);

                transaction.set(dailyRef, {
                    parkingId: parkingId,
                    totalRevenue: admin.firestore.FieldValue.increment(Number(amount)),
                    transactionCount: admin.firestore.FieldValue.increment(1),
                    date: todayId,
                    lastUpdated: admin.firestore.FieldValue.serverTimestamp()
                }, { merge: true });

                transaction.set(monthlyRef, {
                    parkingId: parkingId,
                    totalRevenue: admin.firestore.FieldValue.increment(Number(amount)),
                    date: monthId,
                    lastUpdated: admin.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            }
        });

        // 5. TRANSACTION RECORD (AFTER SUCCESSFUL TRANSACTION)
        if (isPaid) {
            await createTransactionRecord(db, {
                reservationId: customResId,
                parkingId,
                userId,
                userName: finalUserName,
                vehicleNumber: vNo,
                amount,
                paymentGateway: paymentMethod,
                accountUsed: accountNumber, 
                type: "prepaid_online"
            });
        }






//         await db.runTransaction(async (transaction) => {
//             const pDoc = await transaction.get(parkingRef);
//             if (!pDoc.exists) throw new Error(`Parking area ${parkingId} not found in database.`);
//             if (pDoc.data().availableSlots <= 0) throw new Error("No slots available.");

//             const reservationData = {
//                 reservationId: customResId,
//                 userId, 
//                 userName: finalUserName,
//                 vehicleNumber: vNo,
//                 parkingId, // CRITICAL: This must match your frontend filter
//                 status: "pending",
//                 paymentStatus: isPaid ? "paid" : "unpaid",
//                 paymentMethod: isPaid ? "Online" : "Cash", 
//                 paymentGateway: isPaid ? (paymentMethod || "Online") : null,
//                 accountUsed: isPaid ? (accountNumber || "N/A") : "N/A",
//                 amount: Number(amount) || 0, 
//                 expiresAt: isPaid ? null : admin.firestore.Timestamp.fromMillis(expiryTime), 
//                 createdAt: admin.firestore.FieldValue.serverTimestamp(),
//                 updatedAt: admin.firestore.FieldValue.serverTimestamp(),
//                 bookingType: "online",
//                 remindersSent: 0,
//                 isFlagged: false
//             };

//             transaction.set(reservationRef, reservationData);
//             transaction.update(parkingRef, { availableSlots: admin.firestore.FieldValue.increment(-1) });
//         });

//         // 5. TRANSACTION RECORD
//         if (isPaid) {
//             await createTransactionRecord(db, {
//                 reservationId: customResId,
//                 parkingId,
//                 userId,
//                 userName: finalUserName,
//                 vehicleNumber: vNo,
//                 amount,
//                 paymentGateway: paymentMethod,
//                 accountUsed: accountNumber, 
//                 type: "prepaid_online"
//             });
//         }




// // ... inside reserveSlot, after the transaction succeeds ...
// // --- Inside the transaction block ---
// if (isPaid) {
//     // 1. Get the current date in YYYY-MM-DD format based on local time
//     const now = new Date();
//     const year = now.getFullYear();
//     const month = String(now.getMonth() + 1).padStart(2, '0');
//     const day = String(now.getDate()).padStart(2, '0');
    
//     const todayId = `${year}-${month}-${day}`; // Format: 2026-04-20
//     const monthId = `${year}-${month}`;       // Format: 2026-04

//     // 2. Build the Document IDs to match your screenshot
//     // Screenshot format: daily_PARKINGID_YYYY-MM-DD
//     const dailyDocId = `daily_${parkingId}_${todayId}`;
//     const monthlyDocId = `monthly_${parkingId}_${monthId}`;

//     const dailyRef = db.collection("revenueAnalytics").doc(dailyDocId);
//     const monthlyRef = db.collection("revenueAnalytics").doc(monthlyDocId);

//     // 3. Use transaction.set to ensure it creates if it doesn't exist
//     transaction.set(dailyRef, {
//         parkingId: parkingId,
//         totalRevenue: admin.firestore.FieldValue.increment(Number(amount)),
//         transactionCount: admin.firestore.FieldValue.increment(1),
//         date: todayId,
//         lastUpdated: admin.firestore.FieldValue.serverTimestamp()
//     }, { merge: true });

//     transaction.set(monthlyRef, {
//         parkingId: parkingId,
//         totalRevenue: admin.firestore.FieldValue.increment(Number(amount)),
//         date: monthId,
//         lastUpdated: admin.firestore.FieldValue.serverTimestamp()
//     }, { merge: true });
// }






        // 6. RECEIPT & NOTIFICATION
        const receipt = formatReceipt(customResId, finalUserName, isPaid ? amount : "Pay at Gate", isPaid ? paymentMethod : "Cash", vNo, isPaid ? accountNumber : null);

        await logActivity(
            parkingId, 
            isPaid ? `New Paid Booking: ${vNo}` : `New Reservation (Unpaid): ${vNo}`, 
            'reservation-paid', 
            vNo,
            isPaid ? "Booking Confirmed" : "Spot Held"
        );

        // 7. SUCCESS RESPONSE
        return res.status(201).json({ 
            success: true, 
            message: isPaid ? "Booking confirmed." : "Spot held! 15 mins to arrive.",
            data: { reservationId: customResId, receipt } 
        });

    } catch (err) {
        console.error("Booking Error:", err.message);
        return res.status(400).json({ success: false, message: err.message });
    }
};

exports.updateReservationStatus = async (req, res) => {
  try {
    const { reservationId } = req.params;
    const { newStatus, newPaymentStatus, correctedVehicleNumber } = req.body; 
    const tokenData = req.user; 
    const resRef = db.collection("reservations").doc(reservationId);

    await db.runTransaction(async (t) => {
      const resDoc = await t.get(resRef);
      if (!resDoc.exists) throw new Error("Reservation not found");
      const reservationData = resDoc.data();

      // Manager Permission Check (existing logic)
      const userDoc = await t.get(db.collection("users").doc(tokenData.email));
      if (!userDoc.exists) throw new Error("User record not found.");
      const userData = userDoc.data();
      if ((userData.role || "user") === "manager" && !(userData.parkingIds || []).includes(reservationData.parkingId)) {
        throw new Error("Access Denied: You don't manage this area.");
      }

      let updates = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };

      if (newStatus) {
        updates.status = newStatus;
        
        if (newStatus === "checked-in") {
          updates.checkInTime = admin.firestore.FieldValue.serverTimestamp();
          
          // --- NEW: FETCH CURRENT PRICE MODE FROM PARKING AREA ---
          const parkingRef = db.collection("parkingAreas").doc(reservationData.parkingId);
          const parkingDoc = await t.get(parkingRef);
          const settings = parkingDoc.data() || {};

          // --- NEW: CASH PAYMENT HANDOVER ---
          if (reservationData.paymentStatus === "unpaid") {
            // updates.paymentStatus = "paid";
            updates.paymentMethod = "Cash";
            updates.paymentGateway = null;
          }

          const liveRef = db.collection("liveSessions").doc(reservationId);
          const liveData = { 
            ...reservationData, 
            ...updates, 
            status: "checked-in",
            // 🔹 This fix ensures current price logic is applied to the live session
            priceMode: settings.priceMode || "hourly",
            pricePerHour: settings.pricePerHour || 0,
            pricePerDay: settings.pricePerDay || 0
          };
          t.set(liveRef, liveData);
        }


        const notificationRef = db.collection("notifications").doc();
          t.set(notificationRef, {
            parkingId: reservationData.parkingId,
            type: "check-in", // This goes to the Live Feed
            title: "New Check-In",
            message: `Vehicle ${correctedVehicleNumber || reservationData.vehicleNumber} has checked in.`,
            vehicleNumber: correctedVehicleNumber || reservationData.vehicleNumber,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
          });



        
        if (newStatus === "completed") {
          updates.checkOutTime = admin.firestore.FieldValue.serverTimestamp();
        }
      }

      if (newPaymentStatus) updates.paymentStatus = newPaymentStatus.toLowerCase().trim();
      if (correctedVehicleNumber) updates.vehicleNumber = correctedVehicleNumber.toUpperCase().trim();

      // Slot Recovery Logic (keeping your existing logic)
      const releaseStatuses = ["completed", "cancelled", "expired", "refunded", "no-show"];
      if (releaseStatuses.includes(newStatus) && !releaseStatuses.includes(reservationData.status)) {
        const parkingRef = db.collection("parkingAreas").doc(reservationData.parkingId);
        t.update(parkingRef, { availableSlots: admin.firestore.FieldValue.increment(1) });
      }

      t.update(resRef, updates);
    });

    return res.status(200).json({ success: true, message: "Updated successfully." });
  } catch (err) {
    const statusCode = err.message.includes("Access Denied") ? 403 : 400;
    return res.status(statusCode).json({ success: false, message: err.message });
  }
};





// --- 3. SEARCH BY PLATE ---
exports.managerSearchByPlate = async (req, res) => {
  try {
    const { plate } = req.query;
    const tokenData = req.user;

    if (!plate) return res.status(400).json({ success: false, message: "Plate number is required." });

    const userDoc = await db.collection("users").doc(tokenData.email).get();
    if (!userDoc.exists) return res.status(404).json({ message: "Manager profile not found" });
    
    const userData = userDoc.data();
    const userRole = userData.role || "user";
    const managedLots = userData.parkingIds || [];

    let query = db.collection("reservations")
      .where("vehicleNumber", "==", plate.toUpperCase().trim())
      .where("status", "in", ["pending", "checked-in"]);

    if (userRole === "manager") {
      if (managedLots.length === 0) return res.status(403).json({ message: "No areas assigned." });
      query = query.where("parkingId", "in", managedLots);
    } 

    const snapshot = await query.orderBy("createdAt", "desc").limit(1).get();

    if (snapshot.empty) {
      return res.status(404).json({ success: false, message: "No active booking found." });
    }

    return res.status(200).json({ success: true, data: snapshot.docs[0].data() });

  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};





exports.getPendingArrivals = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const now = new Date();

    // UPDATED QUERY: Fetch both pending AND no-show
    const snapshot = await db.collection("reservations")
      .where("parkingId", "==", parkingId)
      .where("status", "in", ["pending", "no-show"]) // <--- Logic changed here
      .orderBy("createdAt", "desc")
      .get();

    const arrivals = snapshot.docs
      .map(doc => {
        const data = doc.data();
        const expiresAtDate = data.expiresAt ? data.expiresAt.toDate() : null;

        return { 
          id: doc.id, 
          ...data,
          minutesRemaining: expiresAtDate 
            ? Math.round((expiresAtDate - now) / 60000) 
            : "Prepaid" 
        };
      })
      .filter(reservation => {
        // Keep no-shows regardless of time
        if (reservation.status === "no-show") return true;

        // If it's paid, keep it
        if (reservation.paymentStatus === "paid") return true;

        // --- THE FIX ---
        // If there is no expiry date, it's a permanent booking, keep it.
        if (!reservation.expiresAt) return true;

   ;     // For unpaid online, show it even if it's slightly expired (grace period)
        // This ensures it doesn't vanish from the manager's screen the second the timer hits 0.
        const expiryTime = reservation.expiresAt.toDate().getTime();
        return expiryTime > (now.getTime() - 300000); // 5 minute grace period
      });

    return res.status(200).json({ success: true, data: arrivals });
  } catch (err) {
    console.error("Error fetching arrivals:", err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
};


exports.checkOutAndPay = async (req, res) => {
  try {
    const { reservationId } = req.params;
    const { parkingId } = req.body; 

    if (!parkingId) throw new Error("Parking area ID is required.");

    const resRef = db.collection("reservations").doc(reservationId);
    const areaRef = db.collection("parkingAreas").doc(parkingId);
    
    let finalReceipt = {};
    let logData = {}; 
    let billForLog = 0;

    await db.runTransaction(async (t) => {
      const doc = await t.get(resRef);
      const areaDoc = await t.get(areaRef);

      if (!areaDoc.exists) throw new Error("Parking area not found.");
      
      let data;
      let actualResRef = resRef; 

      // --- 1. Identify Data Source (Keep your existing logic) ---
      if (!doc.exists) {
        const manualRef = db.collection("liveSessions").doc(reservationId);
        const manualDoc = await t.get(manualRef);

        if (!manualDoc.exists) {
          throw new Error("Active session not found.");
        }

        data = manualDoc.data();
        actualResRef = manualRef; 
      } else {
        data = doc.data();
      }

      if (!data.checkInTime) throw new Error("Vehicle has not checked in.");

      // --- 2. Calculate Pricing (MINOR FIX FOR PREPAID) ---
      // logData = data;
      // let finalAmount;
      // let durationText;
      // const checkInTime = data.checkInTime.toDate();
      // const checkOutTime = new Date();
      // const diffInMs = checkOutTime - checkInTime;

      // if (data.paymentStatus === "paid") {
      //   // If already paid online, the gate bill is 0
      //   finalAmount = 0;
      //   durationText = "Prepaid Online";
      // } else {
      //   // Your existing calculation logic
      //   const hourlyRate = data.rate || data.amount || 10;
      //   const dailyRate = data.rate || data.amount || 200;

      //   if (data.pricingType === "day") {
      //     const days = Math.ceil(diffInMs / (1000 * 60 * 60 * 24)) || 1;
      //     finalAmount = days * dailyRate;
      //     durationText = `${days}d`;
      //   } else {
      //     const hours = Math.ceil(diffInMs / (1000 * 60 * 60)) || 1;
      //     finalAmount = hours * hourlyRate;
      //     durationText = `${hours}h`;
      //   }
      // }


// --- 2. Calculate Pricing (FIXED TO MATCH YOUR DATA KEYS) ---
      logData = data;
      let finalAmount;
      let durationText;
      const checkInTime = data.checkInTime.toDate();
      const checkOutTime = new Date();
      const diffInMs = checkOutTime - checkInTime;

      if (data.paymentStatus === "paid") {
        finalAmount = 0;
        durationText = "Prepaid Online";
      } else {
        // Use the exact keys you saved in updateReservationStatus
        const hourlyRate = data.pricePerHour || 10; 
        const dailyRate = data.pricePerDay || 200;
        const mode = data.priceMode || "hourly"; 

        if (mode === "day") {
          const days = Math.ceil(diffInMs / (1000 * 60 * 60 * 24)) || 1;
          finalAmount = days * dailyRate;
          durationText = `${days}d`;
        } else {
          const hours = Math.ceil(diffInMs / (1000 * 60 * 60)) || 1;
          finalAmount = hours * hourlyRate;
          durationText = `${hours}h`;
        }
      }



      billForLog = finalAmount;

      // --- 3. Record Transaction (Stays the same) ---
      const transRef = db.collection("transactions").doc();
      t.set(transRef, {
        ...data,
        status: "completed",
        checkOutTime: admin.firestore.Timestamp.fromDate(checkOutTime),
        finalBill: finalAmount,
        totalDuration: durationText,
        completedAt: admin.firestore.FieldValue.serverTimestamp(),
        parkingId: parkingId 
      });

      // --- 4. Revenue Analytics (Stays the same) ---
    // --- 4. Revenue Analytics (Inside Transaction) ---
if (data.paymentStatus !== "paid") {
    const dayId = checkOutTime.toISOString().split('T')[0];
    const monthId = dayId.slice(0, 7);

    // Daily Update
    const dailyRef = db.collection("revenueAnalytics").doc(`daily_${parkingId}_${dayId}`);
    t.set(dailyRef, { 
        parkingId,
        totalRevenue: admin.firestore.FieldValue.increment(finalAmount),
        transactionCount: admin.firestore.FieldValue.increment(1),
        date: dayId,
        lastUpdated: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    // Monthly Update (IMPORTANT: Add this here too)
    const monthlyRef = db.collection("revenueAnalytics").doc(`monthly_${parkingId}_${monthId}`);
    t.set(monthlyRef, { 
        parkingId,
        totalRevenue: admin.firestore.FieldValue.increment(finalAmount),
        date: monthId,
        lastUpdated: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
}

      // --- 5. Update Slots & Remove Session ---
      t.update(areaRef, { 
        availableSlots: admin.firestore.FieldValue.increment(1) 
      });

      // CLEANUP: Delete from whichever collection it was found in
      t.delete(actualResRef);
      
      // ALSO CLEANUP: If it was a standard booking, remove the mirror in liveSessions too
      if (actualResRef.path.includes("reservations")) {
        const mirrorRef = db.collection("liveSessions").doc(reservationId);
        t.delete(mirrorRef);
      }

      finalReceipt = {
        transactionId: transRef.id,
        vehicleNumber: data.plate || data.vehicleNumber,
        totalPaid: finalAmount,
        duration: durationText,
        parkingId: parkingId
      };
    });


  const vNo = logData.vehicleNumber || logData.plate;
    await logActivity(parkingId, `Vehicle ${vNo} checked out. Bill: PKR ${billForLog}`, 'check-out', vNo);
    

    return res.status(200).json({ success: true, receipt: finalReceipt });


  } catch (err) {
    console.error("Checkout Logic Error:", err.message);
    return res.status(400).json({ success: false, message: err.message });
  }
}








exports.getActiveSessions = async (req, res) => {
  try {
    const { parkingId } = req.query;
    
    // 1. KEEPING YOUR AUTH/PERMISSION LOGIC
    const user = req.userData || req.user;
    const userId = user?.uid || user?.userId || user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "User not authenticated" });
    }

    // 2. SWITCHING SOURCE TO liveSessions
    let query = db.collection("liveSessions");

    // 3. KEEPING YOUR FILTER LOGIC (Specific lot vs. All managed lots)
    if (parkingId && parkingId !== "all") {
      query = query.where("parkingId", "==", parkingId);
    } else if (user.role === "manager") {
      // Get manager's assigned lots from their profile so they only see THEIR cars
      const userDoc = await db.collection("users").doc(user.email).get();
      const managedLots = userDoc.data()?.parkingIds || [];
      if (managedLots.length > 0) {
        query = query.where("parkingId", "in", managedLots);
      } else {
        return res.status(200).json({ success: true, count: 0, data: [] });
      }
    }

    const snapshot = await query.get();
    
    // 4. FORMATTING (Original Logic + New Price Fields)
    const sessions = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        plate: data.vehicleNumber,
        type: data.vehicleType || "Car",
        // Keeping your date conversion logic
        entryFull: data.checkInTime ? data.checkInTime.toDate() : new Date(),
        status: data.paymentStatus === "paid" ? "PAID" : "UNPAID",
        
        // 🔹 ADDING THE FIELDS FOR FRONTEND CALCULATION
        priceMode: data.priceMode || 'hourly', 
        pricePerHour: Number(data.pricePerHour || 0),
        pricePerDay: Number(data.pricePerDay || 0),

        flagged: data.isFlagged || false, 
        parkingId: data.parkingId
      };
    });

    // 5. FINAL RESPONSE (Only one response per request)
    return res.status(200).json({ 
      success: true, 
      count: sessions.length, 
      data: sessions 
    });

  } catch (err) {
    console.error("Active Sessions Error:", err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
};






exports.getHistory = async (req, res) => {
    try {
        const { parkingId } = req.params;
        const userEmail = req.user.email;

        // 1. Build Query
        let query = db.collection("reservations")
            .where("bookingType", "==", "online")
            .where("paymentStatus", "==", "paid");

        // Handle "all" parking areas logic if needed
        // if (parkingId !== 'all') {
        //     query = query.where("parkingId", "==", parkingId);
        // }

if (parkingId !== 'all') {
            // CASE: Specific Parking Area
            query = query.where("parkingId", "==", parkingId);
        } else {
            // CASE: "All" Parking Areas
            // We must fetch the manager's authorized IDs so they don't see other people's data
            const userDoc = await db.collection("users").doc(userEmail).get();
            const myLots = userDoc.data()?.parkingIds || [];

            if (myLots.length > 0) {
                // Use the 'in' operator to get data for all assigned lots at once
                query = query.where("parkingId", "in", myLots);
            } else {
                // If manager has no lots, return empty array immediately
                return res.status(200).json({ success: true, data: [] });
            }
        }



        query = query.orderBy("createdAt", "desc").limit(100);

        const snapshot = await query.get();

        // 2. Map and Sanitize Data
        const history = snapshot.docs.map(doc => {
            const data = doc.data();
            let displayDate = "N/A";

            // --- DATE HANDLING ---
            if (data.createdAt) {
                try {
                    const dateObj = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                    if (dateObj instanceof Date && !isNaN(dateObj.getTime())) {
                        displayDate = dateObj.toLocaleString('en-PK', { 
                            day: '2-digit', month: 'short', year: 'numeric',
                            hour: '2-digit', minute: '2-digit', hour12: true
                        });
                    }
                } catch (e) {
                    console.error("Date error:", e);
                }
            }

            // --- SECURITY MASKING (The Safety Net) ---
            let secureAccount = data.accountUsed || "N/A";
            if (secureAccount !== "N/A" && !secureAccount.includes('*')) {
                const lastFour = String(secureAccount).slice(-4);
                // Mask everything except the last 4
                secureAccount = "*".repeat(Math.max(0, String(secureAccount).length - 4)) + lastFour; 
            }

            return {
                ...data,
                id: doc.id,
                reservationId: doc.id, 
                date: displayDate, // Now displayDate is defined!
                accountUsed: secureAccount 
            };
        });

        return res.status(200).json({ success: true, data: history });

    } catch (err) {
        console.error("History Fetch Error:", err.message);
        return res.status(500).json({ success: false, message: err.message });
    }
};




exports.manualCheckIn = async (req, res) => {
  try {
    const user = req.user || req.userData;
    
    if (!user || (user.role !== "manager" && user.role !== "admin")) {
      return res.status(403).json({ 
        success: false, 
        message: "Access Denied: Only Managers or Admins can perform manual check-ins." 
      });
    }

    const { 
      parkingId, 
      vehicleNumber, 
      vehicleType, 
      customerName 
    } = req.body; 

    if (!parkingId || !vehicleNumber) {
      throw new Error("Parking ID and Vehicle Number are required.");
    }

    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const manualId = `MANUAL-${parkingId.slice(-4)}-${randomSuffix}`;

    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    const resRef = db.collection("reservations").doc(manualId);
    const liveRef = db.collection("liveSessions").doc(manualId);

    await db.runTransaction(async (t) => {
      const pDoc = await t.get(parkingRef);
      if (!pDoc.exists) throw new Error("Parking area not found");
      
      const parkingData = pDoc.data();
      const pMode = parkingData.priceMode || 'hourly';
      const pPerHour = Number(parkingData.pricePerHour || 0);
      const pPerDay = Number(parkingData.pricePerDay || 0);

      // 🔹 PRE-PAID LOGIC: Initial amount is 1 full hour or 1 full day immediately
      const initialAmount = pMode === 'daily' ? pPerDay : pPerHour;

      const userDoc = await t.get(db.collection("users").doc(user.email));
      const managedLots = userDoc.data()?.parkingIds || [];
      
      if (user.role === "manager" && !managedLots.includes(parkingId)) {
        throw new Error("You do not have permission to manage this specific lot.");
      }

      if (parkingData.availableSlots <= 0) {
        throw new Error("No slots available for manual entry.");
      }

      const sessionData = {
        reservationId: manualId,
        parkingId,
        vehicleNumber: vehicleNumber.toUpperCase().trim(),
        vehicleType: vehicleType || "Car",
        userName: customerName || "Walk-in Customer",
        status: "checked-in",
        paymentStatus: "unpaid",
        paymentMethod: "Cash/Manual",
        amount: initialAmount, 
        isFlagged: false,
        userId: "MANUAL_ENTRY", 
        managerEmail: user.email, 

        // 🔹 CRITICAL: Save these so the Frontend can do the Math.ceil() math
        priceMode: pMode,
        pricePerHour: pPerHour,
        pricePerDay: pPerDay,

        checkInTime: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      };

      t.set(resRef, sessionData);
      t.set(liveRef, sessionData);
      t.update(parkingRef, { availableSlots: admin.firestore.FieldValue.increment(-1) });
    });

    await logActivity(
        parkingId, 
        `Manual Entry: ${vehicleNumber.toUpperCase()} (${vehicleType || 'Car'})`, 
        'check-in', 
        vehicleNumber
    );

    return res.status(201).json({ 
      success: true, 
      message: "Manual check-in successful.", 
      reservationId: manualId 
    });

  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};


// --- 9. CANCEL RESERVATION (USER APP) ---
exports.cancelReservation = async (req, res) => {
  try {
    const { reservationId } = req.params;
    const user = req.userData || req.user;
    const userId = user.userId || user.id;

    const resRef = db.collection("reservations").doc(reservationId);

    // We define this outside the transaction to use it in logActivity later
    let isManager = false; 
    let reservationData = null;

    await db.runTransaction(async (t) => {
      const doc = await t.get(resRef);
      if (!doc.exists) throw new Error("Reservation not found.");
      
      const data = doc.data();
      reservationData = data; // Store for the logActivity call
      
      // --- MANAGER BYPASS LOGIC ---
      isManager = user.role === "manager" || user.role === "admin";

      if (!isManager) {
        // Standard User Rules: Must be owner & within 15 mins
        if (data.userId !== userId) throw new Error("Unauthorized.");
        
        const createdAt = data.createdAt.toDate();
        const diffInMinutes = (new Date() - createdAt) / (1000 * 60);
        if (diffInMinutes > 15) throw new Error("Cancellation window (15 mins) expired.");
      }

      // Both can't cancel if already checked-in
      if (data.status === "checked-in" || data.status === "completed") {
        throw new Error("Cannot cancel an active or completed session.");
      }

      // Recovery and Status Update
      const parkingRef = db.collection("parkingAreas").doc(data.parkingId);
      t.update(parkingRef, { availableSlots: admin.firestore.FieldValue.increment(1) });
      t.update(resRef, { 
        status: "cancelled", 
        updatedAt: admin.firestore.FieldValue.serverTimestamp() 
      });
    });

    // --- DYNAMIC LOG MESSAGE ADDED HERE ---
    const logMessage = isManager 
        ? `Booking ${reservationId.slice(-4)} cancelled by Manager` 
        : `User cancelled their booking ${reservationId.slice(-4)}`;

    await logActivity(
        reservationData.parkingId, 
        logMessage, 
        'warning', 
        reservationData.vehicleNumber || ""
    );

    return res.status(200).json({ success: true, message: "Cancelled successfully." });
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
};


