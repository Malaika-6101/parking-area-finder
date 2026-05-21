
const { db } = require("../config/Firebase");
const geofire = require('geofire-common');
const admin = require("firebase-admin"); // 🔹 Added to support serverTimestamp() and arrayUnion()
const { logActivity } = require('../utils/liveFeedService');



// ===============================
// 1️⃣ Add Parking Manually (SYSTEM-owned)
// ===============================
exports.addParking = async (req, res) => {
  try {
    const user = req.userData; 

    // 🔹 2. Updated Security Check
    if (!user || user.email !== SYSTEM_OWNER_EMAIL) {
      return res.status(403).json({ 
        message: "Access Denied: Only the System Owner can manually add parking areas." 
      });
    }

    const {
      name, latitude, longitude, totalSlots,
      pricePerHour, openingTime, closingTime,
      address, city, security, status,
      licenseProof = null,
      description = null
    } = req.body;

    // ===============================
    //  Required fields check (ORIGINAL)
    // ===============================
    const requiredFields = [
      name, latitude, longitude, totalSlots,
      pricePerHour, openingTime, closingTime,
      address, city, security, status
    ];

    if (requiredFields.some(field => field === undefined || field === null || field === "")) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // ===============================
    //  Validation (ORIGINAL)
    // ===============================
    if (latitude < -90 || latitude > 90)
      return res.status(400).json({ message: "Invalid latitude" });
    if (longitude < -180 || longitude > 180)
      return res.status(400).json({ message: "Invalid longitude" });
    if (totalSlots <= 0)
      return res.status(400).json({ message: "Slots must be > 0" });
    if (pricePerHour < 0)
      return res.status(400).json({ message: "Invalid price" });

    const allowedStatus = ["active", "inactive"];
    if (!allowedStatus.includes(status))
      return res.status(400).json({ message: "Invalid status value" });

    // ===============================
    //  Generate parkingId using counter (ORIGINAL)
    // ===============================
    const counterRef = db.collection("counters").doc("parkingCounter");
    const counterDoc = await counterRef.get();
    let counter = 1;
    if (counterDoc.exists) counter = counterDoc.data().value + 1;

    const year = new Date().getFullYear();
    const paddedCounter = counter.toString().padStart(5, "0");
    const parkingId = `PA-${year}-${paddedCounter}`;

    await counterRef.set({ value: counter });

    const hash = geofire.geohashForLocation([latitude, longitude]);

    // ===============================
    //  Prepare parking document (ORIGINAL)
    // ===============================
    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    const parkingData = {
      parkingId,
      ownerId: "SYSTEM", 
      name: name.trim(),
      latitude,
      longitude,
      geohash: hash,
      totalSlots,
      availableSlots: totalSlots,
      pricePerHour,
      openingTime,
      closingTime,
      address: address.trim(),
      city: city.trim(),
      security: security.trim(),
      status,
      licenseProof,
      description,
      createdAt: new Date()
    };

    // --- ORIGINAL SET ---
    await parkingRef.set(parkingData);

    // 🔹 NEW INJECTION: Link ID to User's parkingIds array
    // We use user.email because your Firestore doc IDs are the emails.
    const userRef = db.collection("users").doc(user.email);
    await userRef.update({
      parkingIds: admin.firestore.FieldValue.arrayUnion(parkingId)
    });

    // ==========================================
    // 🔥 MINIMAL LIVE FEED ADDITION HERE
    // ==========================================
    const adminId = user.uid || user.id || "system_owner";
    const adminName = user.name || "System Owner";
    logActivity(adminId, adminName, "parking_area_created", `Owner created a new parking zone: "${name.trim()}" (${parkingId})`);
    // ==========================================

    return res.status(201).json({
      message: "Parking added successfully and linked to your profile",
      parking: parkingData
    });

  } catch (err) {
    console.error("Add Parking Error:", err);
    return res.status(500).json({ message: "Server error" });
  }
};



exports.deleteParking = async (req, res) => {
  try {
    const user = req.userData; 

    if (!user || user.role !== 'admin') {
      return res.status(403).json({ 
        message: "Access Denied: Only admins can remove parking areas." 
      });
    }

    const { parkingId } = req.params;
    if (!parkingId) return res.status(400).json({ message: "parkingId is required" });

    const parkingRef = db.collection("parkingAreas").doc(parkingId);
    const parkingDoc = await parkingRef.get();
    
    if (!parkingDoc.exists) {
      return res.status(404).json({ message: "Parking area not found" });
    }

    const parkingData = parkingDoc.data();

    // 1. 🧹 CLEAN STATE LIFE CYCLE: Completely drop the pending flags out of existence
    await parkingRef.update({
      deleted: true,
      status: "inactive",
      deletionPending: admin.firestore.FieldValue.delete(), // Completely deletes field from Firestore
      deleteStatus: "complete",                             // Mark lifecycle stage complete
      deletedAt: admin.firestore.FieldValue.serverTimestamp() 
    });

    let managerId = parkingData.ownerId || parkingData.userId || parkingData.managedBy || parkingData.requestedBy || null;
    let arrayRemovedSuccessfully = false;

    // --- STRATEGY A: Try parsing direct document references ---
    if (managerId) {
      const userRef = db.collection("users").doc(managerId);
      const userDoc = await userRef.get();

      if (userDoc.exists) {
        await userRef.update({
          parkingIds: admin.firestore.FieldValue.arrayRemove(parkingId)
        });
        arrayRemovedSuccessfully = true;
        console.log(`Successfully removed ${parkingId} via Strategy A (Doc ID Match: ${managerId})`);
      }
    }

    // --- STRATEGY B: Array Search (Catches when document ID is an email like malaikanavid52@gmail.com) ---
    if (!arrayRemovedSuccessfully) {
      const userQuerySnapshot = await db.collection("users")
        .where("parkingIds", "array-contains", parkingId)
        .get();

      if (!userQuerySnapshot.empty) {
        // Loop through any user records containing this id to scrub it clean completely
        const batch = db.batch();
        userQuerySnapshot.docs.forEach(doc => {
          batch.update(doc.ref, {
            parkingIds: admin.firestore.FieldValue.arrayRemove(parkingId)
          });
          if (!managerId) managerId = doc.id; // Save correct doc ID (the email) for notifications
        });
        await batch.commit();
        arrayRemovedSuccessfully = true;
        console.log(`Successfully removed ${parkingId} via Strategy B (Array Contains query lookup)`);
      }
    }

    // Fallback assignment to prevent notification crashes
    const targetUid = managerId || "anonymous_manager";

    // 3. Send Notification to the Manager
    await db.collection("notifications").add({
      userId: targetUid,
      parkingId: parkingId,
      title: "Parking Area Deleted",
      message: `Your parking area ${parkingId} has been deactivated and removed by the administration.`,
      type: "parking_deleted",
      isRead: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      adminComment: "Deactivated by Administrator."
    });

    // ==========================================
    // 🔥 MINIMAL LIVE FEED ADDITION HERE
    // ==========================================
    const adminId = user.uid || user.id || "admin_system";
    const adminName = user.name || "Administrator";
    const zoneName = parkingData.name || "Unknown Zone";
    logActivity(adminId, adminName, "parking_area_deleted", `Admin deleted parking zone: "${zoneName}" (${parkingId})`);
    // ==========================================

    return res.json({ 
      success: true, 
      message: "Parking successfully deactivated and removed from all manager profile tracklists." 
    });

  } catch (err) {
    console.error("Delete Parking Error:", err);
    return res.status(500).json({ message: "Server error", error: err.message });
  }
};


exports.handleDeletionRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { action, adminComment } = req.body; // action: 'approve' or 'reject'

    if (!requestId || !action) {
      return res.status(400).json({ success: false, message: "Request ID and action are required." });
    }

    // 1. Get metadata from the deletion request (parkingId and manager's userId)
    const requestRef = db.collection("deletionRequests").doc(requestId);
    const requestDoc = await requestRef.get();

    if (!requestDoc.exists) {
      return res.status(404).json({ success: false, message: "Deletion request not found." });
    }

    const { parkingId, requestedBy: managerId } = requestDoc.data();

    const notificationsRef = db.collection("notifications");
    const parkingRef = db.collection("parkingAreas").doc(parkingId);

    // --- CASE 1: APPROVE DELETION ---
    if (action === "approve") {
      // Mark the request itself as approved
      await requestRef.update({ 
        status: "approved", 
        processedAt: admin.firestore.FieldValue.serverTimestamp() 
      });

      // Send Approval Notification to the Manager (No parking doc change needed since you already deleted it/handled it)
      await notificationsRef.add({
        userId: managerId,
        parkingId: parkingId,
        title: "Deletion Request Approved",
        message: `Your request to delete parking area ${parkingId} has been approved by the admin.`,
        type: "deletion_approval",
        isRead: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        adminComment: adminComment || "Approved by Administrator."
      });

      return res.status(200).json({
        success: true,
        message: "Request approved and manager notified successfully."
      });
    }

    // --- CASE 2: REJECT DELETION ---
    if (action === "reject") {
      // Mark the request itself as rejected
      await requestRef.update({ 
        status: "rejected", 
        processedAt: admin.firestore.FieldValue.serverTimestamp() 
      });

      // 🔹 UPDATED: Restore status to active, drop deletionPending, and completely strip deleteStatus field
      await parkingRef.update({
        status: "active",
        deleted: false,
        deletionPending: false,
        deleteStatus: admin.firestore.FieldValue.delete() // Wipes the field out of the doc entirely
      });

      // Send Rejection Notification to the Manager
      await notificationsRef.add({
        userId: managerId,
        parkingId: parkingId,
        title: "Deletion Request Rejected",
        message: `Your request to delete parking area ${parkingId} was rejected. Your parking area remains active.`,
        type: "deletion_rejection",
        isRead: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        adminComment: adminComment || "No specific comments provided."
      });

      return res.status(200).json({
        success: true,
        message: "Request rejected, parking area restored, and manager notified successfully."
      });
    }

    return res.status(400).json({ success: false, message: "Invalid action type." });

  } catch (err) {
    console.error("ERROR IN PROCESSING DELETION:", err.message);
    return res.status(500).json({ success: false, message: "Server error", error: err.message });
  }
};

exports.getPendingDeletionRequests = async (req, res) => {
  try {
    // 1. Query the 'deletionRequests' collection for 'pending' status
    const snapshot = await db.collection("deletionRequests")
      .where("status", "==", "pending")
      .orderBy("createdAt", "desc") // Newest requests first
      .get();

    // 2. If no documents exist, return an empty array
    if (snapshot.empty) {
      return res.status(200).json({
        success: true,
        message: "No pending deletion requests found.",
        requests: []
      });
    }

    // 3. Map through documents to build a clean data array
    const requests = snapshot.docs.map(doc => {
      const data = doc.data();
      
      // Convert Firestore timestamp to a readable local string if it exists
      let readableDate = "N/A";
      if (data.createdAt && typeof data.createdAt.toDate === "function") {
        readableDate = data.createdAt.toDate().toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }); // Formats to: "15 April 2026"
      }

      return {
        id: doc.id, // The unique autogenerated document ID from Firestore
        parkingId: data.parkingId || "N/A",
        requestedBy: data.requestedBy || "N/A",
        reason: data.reason || "No reason provided",
        status: data.status || "pending",
        createdAt: readableDate
      };
    });

    // 4. Send successful response back to frontend
    return res.status(200).json({
      success: true,
      count: requests.length,
      requests: requests
    });

  } catch (err) {
    console.error("ADMIN FETCH ERROR:", err.message);
    return res.status(500).json({ 
      success: false, 
      message: "Failed to fetch deletion requests.", 
      error: err.message 
    });
  }
};




