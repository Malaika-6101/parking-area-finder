

const { db } = require("../../config/Firebase");

// ============================================================
// 👥 1. GET ALL MANAGERS (For Admin to choose who to peek at)
// ============================================================
exports.getAllManagers = async (req, res) => {
  try {
    const managersSnapshot = await db.collection("users")
      .where("role", "==", "manager")
      .get();

    const managers = managersSnapshot.docs.map(doc => ({
      userId: doc.id,
      name: doc.data().name,
      email: doc.data().email,
      parkingCount: (doc.data().parkingIds || []).length
    }));

    res.status(200).json({ success: true, managers });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================
// 🕵️‍♂️ 2. ADMIN PEEK: View a specific Manager's Dashboard
// ============================================================
exports.getManagerDashboardAsAdmin = async (req, res) => {
  try {
    const { targetManagerId } = req.params; 

    // 1. Fetch parking areas belonging to this manager
    const parkingSnapshot = await db.collection("parkingAreas")
      .where("ownerId", "==", targetManagerId)
      .get();

    if (parkingSnapshot.empty) {
      return res.status(200).json({ 
        success: true, 
        message: "No parking lots found for this manager.",
        parkings: [] 
      });
    }

    const parkingData = parkingSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    const parkingIds = parkingData.map(p => p.id);

    // 2. Fetch reservations for revenue calculation
    const resSnapshot = await db.collection("reservations")
      .where("parkingId", "in", parkingIds)
      .get();
    
    const allReservations = resSnapshot.docs.map(doc => doc.data());

    let totalRevenue = 0;

    const parkings = parkingData.map(parking => {
      const lotRes = allReservations.filter(r => r.parkingId === parking.id);
      
      const revenue = lotRes
        .filter(r => r.paymentStatus === "paid")
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
        
      totalRevenue += revenue;

      return {
        id: parking.id,
        name: parking.name,
        // ✅ UPDATED: Trust the availableSlots field for manual gate entry support
        available: parking.availableSlots || 0,
        occupied: (parking.totalSlots || 0) - (parking.availableSlots || 0),
        totalSlots: parking.totalSlots || 0,
        revenue: revenue,
        status: parking.status || "active"
      };
    });

    res.status(200).json({
      success: true,
      adminViewing: targetManagerId,
      summary: { totalRevenue, totalLots: parkingData.length },
      parkings
    });

  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};