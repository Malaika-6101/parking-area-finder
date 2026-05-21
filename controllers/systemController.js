


const { db } = require("../config/Firebase");
const admin = require("firebase-admin");
const PDFDocument = require('pdfkit');






/**
 * Converts 12h slot strings to 24h integers for hour comparison
 */
const convertSlotToHour = (slot) => {
    const hours = {
        '6am': 6,
        '9am': 9,
        '12pm': 12,
        '3pm': 15,
        '6pm': 18,
        '9pm': 21,
        '12am': 0
    };
    return hours[slot];
};

// --- 1. UPDATE PARKING STATUS ---
// exports.updateParkingStatus = async (req, res) => {
//     try {
//         const { parkingId } = req.params;
//         const { status } = req.body;

//         await db.collection('parkingAreas').doc(parkingId).update({ 
//             status: status,
//             updatedAt: admin.firestore.FieldValue.serverTimestamp() 
//         });

//         res.status(200).json({ success: true, message: `Status updated to ${status}` });
//     } catch (err) {
//         res.status(500).json({ success: false, message: err.message });
//     }
// };


exports.updateParkingStatus = async (req, res) => {
    try {
        const { parkingId } = req.params;
        const { status } = req.body;

        // 1. Fetch the parking area document first to inspect its current state
        const parkingRef = db.collection('parkingAreas').doc(parkingId);
        const parkingDoc = await parkingRef.get();

        if (!parkingDoc.exists) {
            return res.status(404).json({ success: false, message: "Parking area not found." });
        }

        const parkingData = parkingDoc.data();

        // 2. STRICTOR GUARDRAIL: If a deletion request is pending, block status modifications
        if (parkingData.deletionPending === true) {
            return res.status(400).json({ 
                success: false, 
                message: "Action Denied: This parking area has a pending deletion request and its status cannot be changed." 
            });
        }

        // 3. Existing logic remains completely intact if no deletion is pending
        await parkingRef.update({ 
            status: status,
            updatedAt: admin.firestore.FieldValue.serverTimestamp() 
        });

        res.status(200).json({ success: true, message: `Status updated to ${status}` });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};


// --- 2. EXPORT TRANSACTIONS TO PDF ---
exports.exportTransactionsPDF = async (req, res) => {
  try {
    const { parkingId } = req.params;
    // Standardized to 'completedAt' to match your CSV logic
    const snapshot = await db.collection("transactions")
      .where("parkingId", "==", parkingId)
      .orderBy("completedAt", "desc")
      .get();

    if (snapshot.empty) return res.status(404).json({ message: "No data found" });

    const doc = new PDFDocument({ margin: 50 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=SpotFinder_Report_${parkingId}.pdf`);
    doc.pipe(res);

    // --- HEADER & BRANDING ---
    doc.fillColor('#2d3436').fontSize(22).text('SpotFinder', { lineGap: 5 });
    doc.fontSize(10).fillColor('#636e72').text('Parking Management Solutions');
    doc.moveDown();
    doc.fontSize(12).fillColor('#2d3436').text(`Facility Report: ${parkingId}`);
    doc.text(`Generated: ${new Date().toLocaleString()}`);
    doc.moveDown(2);

    // --- TABLE HEADERS ---
    const tableTop = 180;
    const col1 = 50;  const col2 = 150; const col3 = 280; const col4 = 380; const col5 = 480;

    doc.fontSize(10).fillColor('#2d3436').font('Helvetica-Bold');
    doc.text('DATE', col1, tableTop);
    doc.text('VEHICLE', col2, tableTop);
    doc.text('TYPE', col3, tableTop);
    doc.text('DURATION', col4, tableTop);
    doc.text('AMOUNT', col5, tableTop);
    
    doc.moveTo(50, tableTop + 15).lineTo(550, tableTop + 15).strokeColor('#dfe6e9').stroke();

    // --- TABLE ROWS ---
    let currentY = tableTop + 25;
    doc.font('Helvetica').fontSize(10);

    snapshot.docs.forEach(docSnap => {
      const d = docSnap.data();
      if (currentY > 700) { doc.addPage(); currentY = 50; }

      // Standardized field access
      doc.text(d.completedAt?.toDate().toLocaleDateString() || "N/A", col1, currentY);
      doc.text(d.vehicleNumber || "N/A", col2, currentY);
      doc.text(d.vehicleType || "Car", col3, currentY);
      doc.text(d.totalDuration || "0h", col4, currentY);
      doc.text(`${d.amount || 0} PKR`, col5, currentY);

      currentY += 20;
    });

    const totalRevenue = snapshot.docs.reduce((acc, curr) => acc + (curr.data().amount || 0), 0);
    doc.moveDown(2);
    doc.fontSize(12).font('Helvetica-Bold').text(`Total Revenue: ${totalRevenue} PKR`, { align: 'right' });

    doc.end();

  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// --- 3. CLEAR OLD LOGS (6 MONTH CLEANUP) ---
exports.clearOldLogs = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const snapshot = await db.collection("transactions")
      .where("parkingId", "==", parkingId)
      .where("completedAt", "<", sixMonthsAgo)
      .get();

    if (snapshot.empty) {
      return res.status(200).json({ success: true, message: "Records are already clean." });
    }

    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();

    return res.status(200).json({ 
      success: true, 
      message: `Successfully deleted ${snapshot.size} records older than 6 months.` 
    });

  } catch (err) {
    console.error("Cleanup Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

// --- 4. GET PARKING LOGS ---
exports.getParkingLogs = async (req, res) => {
  try {
    const { parkingId } = req.query; 
    const userId = req.userData.userId;

    let query = db.collection("logs").where("managerId", "==", userId);

    if (parkingId && parkingId !== "all") {
      query = query.where("parkingId", "==", parkingId);
    } 

    const snapshot = await query.orderBy("timestamp", "desc").limit(50).get();

    const logs = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return res.status(200).json({
      success: true,
      count: logs.length,
      mode: (parkingId && parkingId !== "all") ? "individual" : "combined",
      data: logs
    });

  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};


exports.exportTransactionsCSV = async (req, res) => {
    try {
        const { parkingId } = req.params;
        const userEmail = req.user.email;

        // Minimal change: Switch to reservations to get ALL records (Paid/Unpaid/Manual)
        let query = db.collection("reservations"); 

        if (parkingId !== 'all') {
            query = query.where("parkingId", "==", parkingId);
        } else {
            // Manager logic for 'All' view
            const userDoc = await db.collection("users").doc(userEmail).get();
            const myLots = userDoc.data()?.parkingIds || [];
            if (myLots.length === 0) return res.status(404).json({ message: "No lots assigned" });
            query = query.where("parkingId", "in", myLots);
        }

        // Must use createdAt and order it for a valid CSV
        const snapshot = await query.orderBy("createdAt", "desc").get();

        if (snapshot.empty) return res.status(404).json({ message: "No records found" });

        const headers = ["Vehicle No", "Date", "Type", "Status", "Method", "Amount"];
        const rows = snapshot.docs.map(docSnap => {
            const d = docSnap.data();
            return [
                `"${d.vehicleNumber || "N/A"}"`,
                `"${d.createdAt ? d.createdAt.toDate().toLocaleString() : "N/A"}"`,
                `"${d.bookingType || "manual"}"`,
                `"${d.paymentStatus || "unpaid"}"`,
                `"${d.paymentMethod || "Cash"}"`,
                d.amount || 0
            ].join(",");
        });

        const csvString = [headers.join(","), ...rows].join("\n");
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=SpotFinder_Export.csv`);
        return res.status(200).send(csvString);
    } catch (err) {
        console.error("FULL FIREBASE ERROR:", err);
        return res.status(500).json({ success: false, message: err.message });

    }
};



// --- 6. CLEAR OLD TRANSACTIONS (REDUNDANT BUT KEPT PER REQUEST) ---
exports.clearOldTransactions = async (req, res) => {
    try {
        const { parkingId } = req.params;
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

        const snapshot = await db.collection("transactions")
            .where("parkingId", "==", parkingId)
            .where("completedAt", "<", sixMonthsAgo)
            .get();

        if (snapshot.empty) return res.status(200).json({ success: true, message: "Database is already clean." });

        const batch = db.batch();
        snapshot.docs.forEach(doc => batch.delete(doc.ref));
        await batch.commit();

        return res.status(200).json({ success: true, message: `Purged ${snapshot.size} old records.` });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};


// exports.requestDeletion = async (req, res) => {
//   try {
//     const { parkingId } = req.params;
//     const { reason } = req.body;
    
//     // 🛡️ SAFE CHECK: Ensure the middleware actually provided user data
//     // Different middlewares use .uid, .id, or .userId. Let's cover all bases.
//     const userId = req.userData?.uid || req.userData?.userId || req.userData?.id || "anonymous_manager";

//     if (!parkingId) {
//         return res.status(400).json({ success: false, message: "Parking ID is missing" });
//     }

//     // 1. Create the request document
//     // Ensure 'admin' is imported at the top of this file!
//     await db.collection("deletionRequests").add({
//       parkingId: parkingId,
//       requestedBy: userId,
//       reason: reason || "Manager requested deactivation",
//       status: "pending",
//       createdAt: admin.firestore.FieldValue.serverTimestamp()
//     });

//     // 2. Update the status on the parking area
//     const parkingRef = db.collection("parkingAreas").doc(parkingId);
    
//     // Check if the document exists before updating to avoid 500 crash
//     const doc = await parkingRef.get();
//     if (!doc.exists) {
//         return res.status(404).json({ success: false, message: "Parking area not found" });
//     }

//     await parkingRef.update({
//       deletionPending: true,
//       status: "inactive" // Automatically set to inactive on request
//     });

//     return res.status(200).json({ 
//       success: true, 
//       message: "Deletion request submitted successfully." 
//     });

//   } catch (err) {
//     // This logs the ACTUAL error to your VS Code terminal
//     console.error("CRITICAL BACKEND ERROR:", err.message); 
//     return res.status(500).json({ success: false, message: err.message });
//   }
// };


exports.requestDeletion = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const { reason } = req.body;
    
    // 🛡️ SAFE CHECK: Ensure the middleware actually provided user data
    // Different middlewares use .uid, .id, or .userId. Let's cover all bases.
    const userId = req.userData?.uid || req.userData?.userId || req.userData?.id || "anonymous_manager";

    if (!parkingId) {
        return res.status(400).json({ success: false, message: "Parking ID is missing" });
    }

    // 1. Create the request document
    // Ensure 'admin' is imported at the top of this file!
    await db.collection("deletionRequests").add({
      parkingId: parkingId,
      requestedBy: userId,
      reason: reason || "Manager requested deactivation",
      status: "pending",
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    // 2. Update the status on the parking area
    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    
    // Check if the document exists before updating to avoid 500 crash
    const doc = await parkingRef.get();
    if (!doc.exists) {
        return res.status(404).json({ success: false, message: "Parking area not found" });
    }

    // 🔹 UPDATED: Added your custom request fields while keeping the old ones working perfectly
    await parkingRef.update({
      deletionPending: true,
      deleteStatus: "pending", // Added to explicitly state the pending deletion status
      status: "inactive"       // Automatically set to inactive on request
    });

    return res.status(200).json({ 
      success: true, 
      message: "Deletion request submitted successfully." 
    });

  } catch (err) {
    // This logs the ACTUAL error to your VS Code terminal
    console.error("CRITICAL BACKEND ERROR:", err.message); 
    return res.status(500).json({ success: false, message: err.message });
  }
};



exports.getOccupancyData = async (req, res) => {
    try {
        const { parkingId } = req.params;
        const user = req.user || req.userData;

        let query = db.collection("liveSessions");

        // 🔹 Handle "all" vs specific parkingId
        if (parkingId !== 'all') {
            query = query.where("parkingId", "==", parkingId);
        } else if (user.role === "manager") {
            const userDoc = await db.collection("users").doc(user.email).get();
            const managedLots = userDoc.data()?.parkingIds || [];
            if (managedLots.length > 0) {
                query = query.where("parkingId", "in", managedLots);
            } else {
                return res.status(200).json({ success: true, data: [] });
            }
        }

        const snapshot = await query.get();
        const liveCars = snapshot.docs.map(doc => doc.data());

        const timeSlots = ["6am", "9am", "12pm", "3pm", "6pm", "9pm", "12am"];
        
        // Internal mapping to avoid "already declared" syntax errors
        const hoursMap = {
            "6am": 6, "9am": 9, "12pm": 12, 
            "3pm": 15, "6pm": 18, "9pm": 21, "12am": 0
        };

        const chartData = timeSlots.map(slot => {
            const slotHour = hoursMap[slot]; 
            
            const count = liveCars.filter(session => {
                if (!session.checkInTime) return false;
                
                // Firestore timestamp conversion
                const checkInDate = session.checkInTime.toDate();
                const checkInHour = checkInDate.getHours();

                // If check-in hour is earlier than or equal to the slot, it's occupied
                return checkInHour <= slotHour;
            }).length;

            return { time: slot, occupancy: count };
        });

        res.status(200).json({ success: true, data: chartData });
    } catch (err) {
        console.error("Occupancy Logic Error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

