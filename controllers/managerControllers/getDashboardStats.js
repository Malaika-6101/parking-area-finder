

// const { db } = require("../../config/Firebase");





// exports.getDashboardStats = async (req, res) => {
//   try {
//     const { parkingId } = req.params;
//     const user = req.userData; 
//     const role = user.role;
//     const email = user.email; 
    
//     const now = new Date();
//     const todayId = now.toISOString().split('T')[0];
//     const currentMonthId = now.toISOString().slice(0, 7); 

//     let totalSlots = 0;
//     let totalRealTimeOccupied = 0; 
//     let todayRevenue = 0;
//     let monthlyRevenue = 0; 
//     let todayTransactions = 0;
//     const allAreas = []; 
//     let parkingName = "";

//     let allowedIds = [];
//     if (role === 'admin' && email !== SYSTEM_MANAGER_EMAIL) {
//       const snapshot = await db.collection("parkingAreas").get();
//       allowedIds = snapshot.docs.map(doc => doc.id);
//     } else {
//       allowedIds = user.parkingIds || [];
//     }

//     for (const id of allowedIds) {
//       const pDoc = await db.collection("parkingAreas").doc(id).get();
      
//       if (pDoc.exists) {
//         const pData = pDoc.data();
//         if (pData.status === "inactive" || pData.status === false) continue;

//         allAreas.push({ id: pDoc.id, name: pData.name || "Unnamed Area" });

//         if (!parkingId || parkingId === 'all' || parkingId === id) {
//           const areaTotalSlots = Number(pData.totalSlots || 0);
//           totalSlots += areaTotalSlots;

//           // --- LOGIC START: Unified Occupancy ---
          
//           // 1. Count cars physically in the lot (Manual + Checked-in App Users)
//           const liveSnapshot = await db.collection("liveSessions")
//             .where("parkingId", "==", id)
//             .get();
          
//           // 2. Count app bookings that are confirmed/pending but not arrived yet
//           const pendingSnapshot = await db.collection("reservations")
//             .where("parkingId", "==", id)
//             .where("status", "==", "pending")
//             .get();
          
//           // Total Occupied is the sum of both
//           totalRealTimeOccupied += (liveSnapshot.size + pendingSnapshot.size);

//           // --- LOGIC END ---

//           if (parkingId === id) parkingName = pData.name;

//           // Revenue logic
//           const rDoc = await db.collection("revenueAnalytics").doc(`daily_${id}_${todayId}`).get();
//           if (rDoc.exists) {
//             const rData = rDoc.data();
//             todayRevenue += Number(rData.totalRevenue || 0);
//             todayTransactions += Number(rData.transactionCount || 0);
//           }

//           const mDoc = await db.collection("revenueAnalytics").doc(`monthly_${id}_${currentMonthId}`).get();
//           if (mDoc.exists) {
//             monthlyRevenue += Number(mDoc.data().totalRevenue || 0);
//           } else {
//             const fallbackM = await db.collection("revenueAnalytics").doc(`monthly_${id}_2026-03`).get();
//             if (fallbackM.exists) {
//               monthlyRevenue += Number(fallbackM.data().totalRevenue || 0);
//             }
//           }
//         }
//       }
//     }

//     if (!parkingId || parkingId === 'all') {
//       if (role === 'admin' && email !== SYSTEM_MANAGER_EMAIL) {
//         parkingName = "System Overview";
//       } else if (email === SYSTEM_MANAGER_EMAIL) {
//         parkingName = "System Managed Areas";
//       } else {
//         parkingName = "My Managed Areas";
//       }
//     }

//     res.status(200).json({
//       success: true,
//       data: {
//         parkingName,
//         totalSlots,
//         occupiedSlots: totalRealTimeOccupied,
//         availableSlots: Math.max(0, totalSlots - totalRealTimeOccupied),
//         todayRevenue,
//         monthlyRevenue, 
//         todayTransactions,
//         totalParkingAreas: allAreas.length,
//         areasList: allAreas, 
//         lastUpdated: now
//       }
//     });

//   } catch (err) {
//     console.error("Dashboard Stats Error:", err.message);
//     res.status(500).json({ success: false, message: "Internal Server Error" });
//   }
// };





























const { db } = require("../../config/Firebase");
exports.getDashboardStats = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const user = req.userData; // Provided by your verifyAdminOrManager middleware
    const role = user.role;
    
    const now = new Date();
    const todayId = now.toISOString().split('T')[0];
    const currentMonthId = now.toISOString().slice(0, 7); 

    let totalSlots = 0;
    let totalRealTimeOccupied = 0; 
    let todayRevenue = 0;
    let monthlyRevenue = 0; 
    let todayTransactions = 0;
    const allAreas = []; 
    let parkingName = "";

    // 1. Determine which IDs this specific user can see
    let allowedIds = [];
    if (role === 'admin') {
      // Admins see everything
      const snapshot = await db.collection("parkingAreas").get();
      allowedIds = snapshot.docs.map(doc => doc.id);
    } else {
      // ANY Manager sees only their assigned IDs from Firestore
      allowedIds = user.parkingIds || [];
    }

    // 2. Loop through allowed IDs and aggregate data
    for (const id of allowedIds) {
      const pDoc = await db.collection("parkingAreas").doc(id).get();
      
      if (pDoc.exists) {
        const pData = pDoc.data();
        if (pData.status === "inactive" || pData.status === false) continue;

        allAreas.push({ id: pDoc.id, name: pData.name || "Unnamed Area" });

        // If 'all' is selected, we sum every ID. If a specific ID is selected, we only sum that one.
        if (!parkingId || parkingId === 'all' || parkingId === id) {
          totalSlots += Number(pData.totalSlots || 0);

          const liveSnapshot = await db.collection("liveSessions").where("parkingId", "==", id).get();
          const pendingSnapshot = await db.collection("reservations")
            .where("parkingId", "==", id)
            .where("status", "==", "pending")
            .get();
          
          totalRealTimeOccupied += (liveSnapshot.size + pendingSnapshot.size);

          if (parkingId === id) parkingName = pData.name;

          // Add Revenue from this specific lot to the running total
          const rDoc = await db.collection("revenueAnalytics").doc(`daily_${id}_${todayId}`).get();
          if (rDoc.exists) {
            todayRevenue += Number(rDoc.data().totalRevenue || 0);
            todayTransactions += Number(rDoc.data().transactionCount || 0);
          }

          const mDoc = await db.collection("revenueAnalytics").doc(`monthly_${id}_${currentMonthId}`).get();
          if (mDoc.exists) {
            monthlyRevenue += Number(mDoc.data().totalRevenue || 0);
          }
        }
      }
    }

    // 3. Set the Dashboard Title
    if (!parkingId || parkingId === 'all') {
      parkingName = role === 'admin' ? "System Overview" : "My Managed Areas";
    }

    res.status(200).json({
      success: true,
      data: {
        parkingName,
        totalSlots,
        occupiedSlots: totalRealTimeOccupied,
        availableSlots: Math.max(0, totalSlots - totalRealTimeOccupied),
        todayRevenue,
        monthlyRevenue, 
        todayTransactions,
        totalParkingAreas: allAreas.length,
        areasList: allAreas, 
        lastUpdated: now
      }
    });

  } catch (err) {
    console.error("Dashboard Stats Error:", err.message);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};