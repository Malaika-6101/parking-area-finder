


const { db } = require("../config/Firebase");
const geofire = require('geofire-common');
const admin = require('firebase-admin');

// ============================================================
// 1️⃣ UPDATE PARKING (The "Settings" Logic)
// Use this for changing price, name, or total capacity.
// ============================================================
// ============================================================
// 1️⃣ UPDATE PARKING (Facility Details Only)
// ============================================================
exports.updateParking = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const user = req.userData || req.user;
    
    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    const parkingDoc = await parkingRef.get();
    
    if (!parkingDoc.exists) return res.status(404).json({ message: "Parking not found" });
    const parking = parkingDoc.data();

    // 1. Permission Check
    if (user.role !== "admin" && parking.ownerId !== user.userId) {
      return res.status(403).json({ message: "Not your parking area" });
    }

    /** * 2. THE SECURITY STRIP: 
     * We pull managerName and jobTitle out of req.body here.
     * By not putting them into 'updateData', they are never saved to this document.
     */
    const { 
      managerName, 
      jobTitle, 
      totalSlots, 
      status, 
      latitude, 
      longitude,
      pricePerHour, 
      pricePerDay,
      priceMode,
      
      ...facilityData 
    } = req.body;

    // Create the update object using ONLY facility-related fields
    let updateData = { 
      ...facilityData, 
      updatedAt: new Date().toISOString() 
    };

    // 🔹 DUAL FIELD & MODE LOGIC
    // If pricePerHour is provided, sync the daily rate automatically
    if (pricePerHour !== undefined) {
      const hourly = Number(pricePerHour);
      updateData.pricePerHour = hourly;
      updateData.pricePerDay = hourly * 24; // Syncs the database
    }

    // 🔹 SAVE THE RADIO BUTTON MODE
    if (priceMode !== undefined) {
      updateData.priceMode = priceMode; // "hourly" or "daily"
    }

    // 3. Handle the "Online/Offline" toggle logic
    if (status !== undefined) {
      updateData.status = (status === "online" || status === "active" || status === true) ? "active" : "inactive";
    }

    // 4. Automatic Slot Sync (Crucial for capacity management)
    if (totalSlots !== undefined) {
      const oldTotal = parking.totalSlots || 0;
      const diff = Number(totalSlots) - oldTotal;
      updateData.totalSlots = Number(totalSlots);
      updateData.availableSlots = Math.max(0, (parking.availableSlots || 0) + diff);
    }

    // 5. Geohash Recalculation (In case the map location changed)
    if (latitude !== undefined || longitude !== undefined) {
      const newLat = latitude ?? parking.latitude;
      const newLng = longitude ?? parking.longitude;
      updateData.geohash = geofire.geohashForLocation([newLat, newLng]);
    }

    // 6. Perform the Update to the PARKING document only
    await parkingRef.update(updateData);

    return res.json({
      success: true,
      message: "Facility Settings Updated!",
      data: updateData
    });

  } catch (err) {
    console.error("Update Error:", err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
};
// ============================================================
// 2️⃣ SYNC GATE SLOTS (The "Gate Clicker" Logic)
// Use this for second-by-second Entry/Exit buttons.
// ============================================================
exports.syncGateSlots = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const { action } = req.body;
    
    // 1. Get user data from middleware
    const user = req.userData || req.user; 

    const parkingRef = db.collection("parkingAreas").doc(parkingId);

    const result = await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(parkingRef);
      if (!doc.exists) throw new Error("Parking area not found");

      const data = doc.data();

      //  THE FIX: ALLOW ADMINS / RESTRICT MANAGERS
      const currentUserRole = (user.role || "").toLowerCase();
      const currentUserId = user.userId || user.id;

      // If user is NOT an admin, they must be the owner
      if (currentUserRole !== "admin") {
        if (data.ownerId !== currentUserId) {
          throw new Error("Unauthorized: You do not manage this parking area");
        }
      }
      // Admin bypasses the above check automatically

      const currentAvailable = data.availableSlots || 0;
      const total = data.totalSlots || 0;

      let updatedValue = currentAvailable;
      if (action === "in") {
        if (currentAvailable <= 0) throw new Error("Parking is already full");
        updatedValue = currentAvailable - 1;
      } else if (action === "out") {
        if (currentAvailable >= total) throw new Error("Already at maximum capacity");
        updatedValue = currentAvailable + 1;
      } else {
        throw new Error("Invalid action. Use 'in' or 'out'");
      }

      transaction.update(parkingRef, { availableSlots: updatedValue });
      return updatedValue;
    });

    return res.json({
      success: true, // Always good for frontend logic
      message: `Gate sync successful: Car ${action === "in" ? "Entered" : "Exited"}`,
      data: {
        parkingId: parkingId,
        action: action, // "in" or "out"
        availableSlots: result, // The new count
        lastSync: new Date().toISOString()
      }
    });

  } catch (err) {
    console.error("Gate Sync Error:", err);
    const statusCode = err.message.includes("Unauthorized") ? 403 : 400;
    return res.status(statusCode).json({ message: err.message });
  }
};








// Add this to your existing parkingController.js
exports.getParkingById = async (req, res) => {
  try {
    const { parkingId } = req.params;

    // Fetch the document from the 'parkingAreas' collection
    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    const doc = await parkingRef.get();

    // Check if the document exists
    if (!doc.exists) {
      return res.status(404).json({ 
        success: false, 
        message: "Parking facility not found" 
      });
    }

    // Return the data to the frontend
    return res.json({
      success: true,
      data: doc.data()
    });

  } catch (err) {
    return res.status(500).json({ 
      success: false, 
      message: err.message 
    });
  }
};