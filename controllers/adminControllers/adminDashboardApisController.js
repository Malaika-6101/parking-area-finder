
const { db } = require("../../config/Firebase");
const admin = require('firebase-admin');
const { logActivity } = require('../../utils/liveFeedService');

// 1. Get Dashboard Overview Stats
exports.getDashboardStats = async (req, res) => {
    try {
        const parkingSnap = await db.collection('parkingAreas').get();
        const totalAreas = parkingSnap.size;
        
        let totalSlots = 0;
        let availableSlots = 0;

        parkingSnap.forEach(doc => {
            const data = doc.data();
            const t = parseInt(data.totalSlots || 0);
            const a = parseInt(data.availableSlots || 0);
            totalSlots += t;
            availableSlots += (a > t) ? t : a; 
        });

       const usersSnap = await db.collection('users').where('status', '==', 'Active').get();
        const activeUsers = usersSnap.size;
        const occupiedSlots = totalSlots - availableSlots;

        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        const monthStr = todayStr.substring(0, 7);

        let todayRevenue = 0;
        let monthlyRevenue = 0;

        const dailySnap = await db.collection('revenueAnalytics').where('date', '==', todayStr).get();
        dailySnap.forEach(doc => { todayRevenue += (doc.data().totalRevenue || 0); });

        const monthlySnap = await db.collection('revenueAnalytics').where('date', '==', monthStr).get();
        monthlySnap.forEach(doc => { monthlyRevenue += (doc.data().totalRevenue || 0); });

        const stats = {
            totalAreas,
            totalSlots,
            availableSlots,
            occupiedSlots,
            activeUsers,
            occupiedPercentage: totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0,
            monthlyRevenue, 
            todayRevenue
        };

        res.status(200).json({ success: true, stats }); 
    } catch (error) {
        console.error("Error fetching dashboard stats:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// 2. Get all users with stats
exports.getAllUsers = async (req, res) => {
    try {
        const snapshot = await db.collection('users').get();
        const users = [];
        let totalUsers = 0;
        let totalManagers = 0;
        let inactiveUsers = 0;

        snapshot.forEach(doc => {
            const data = doc.data();
            users.push({ id: doc.id, ...data });
            if (data.role === 'Manager') totalManagers++;
            if (data.role === 'User') totalUsers++;
            if (data.status === false) inactiveUsers++;
        });

        res.status(200).json({ 
            success: true, 
            users, 
            stats: { totalUsers, totalManagers, inactiveUsers } 
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};




exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        
        // --- Keep your original code exactly as it is ---
        await db.collection('users').doc(id).update(req.body);

        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        logActivity(adminId, adminName, "user_updated", `Admin updated profile for user ID: ${id}`);
        // ==========================================

        // --- Keep your original response exactly as it is ---
        res.status(200).json({ success: true, message: "User updated successfully" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};


// 4. Get Specific Manager Revenue
exports.getManagerRevenue = async (req, res) => {
    try {
        const { managerId } = req.params;
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        const monthStr = todayStr.substring(0, 7);

        const revSnap = await db.collection('revenueAnalytics')
            .where('managerId', '==', managerId)
            .orderBy('date', 'desc')
            .limit(10)
            .get();

        let daily = 0;
        let monthly = 0;
        const history = [];

        revSnap.forEach(doc => {
            const data = doc.data();
            if (data.date === todayStr) daily += data.totalRevenue;
            if (data.date.startsWith(monthStr)) monthly += data.totalRevenue;
            history.push(data);
        });

        res.status(200).json({ success: true, daily, monthly, history });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};





exports.getAllParkingSpots = async (req, res) => {
    try {
        const spotsSnapshot = await db.collection('parkingAreas').get();
        const usersSnapshot = await db.collection('users').get();

        const userMap = {};
        usersSnapshot.forEach(doc => {
            const userData = doc.data();
            userMap[userData.userId] = userData.username; 
        });

        const spots = [];
        let totalSpots = 0;
        let activeSpots = 0;
        let inactiveSpots = 0;

        spotsSnapshot.forEach(doc => {
            const data = doc.data();
            
            // --- MINIMAL UPDATE START ---
            // Skip spots that have been soft-deleted
            if (data.deleted === true) return; 
            // --- MINIMAL UPDATE END ---

            spots.push({
                id: doc.id,
                ...data,
                manager: userMap[data.ownerId] || "Unknown Manager",
                price: data.priceMode === 'hourly' ? `Rs. ${data.pricePerHour}/hr` : `Rs. ${data.pricePerDay}/day`
            });

            totalSpots++;
            if (data.status === 'active') activeSpots++;
            if (data.status === 'inactive' || data.status === 'reported') inactiveSpots++;
        });

        res.status(200).json({
            success: true,
            spots,
            stats: { totalSpots, activeSpots, inactiveSpots }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};






exports.updateSpotStatus = async (req, res) => {
    try {
        const { id } = req.params; // This will be the parkingId/Doc ID
        const { status } = req.body;

        // Validation: Ensure status is either 'active' or 'inactive'
        if (!['active', 'inactive'].includes(status.toLowerCase())) {
            return res.status(400).json({ success: false, message: "Invalid status value" });
        }

        const spotRef = db.collection('parkingAreas').doc(id);
        const doc = await spotRef.get();

        if (!doc.exists) {
            return res.status(404).json({ success: false, message: "Parking spot not found" });
        }

        await spotRef.update({ 
            status: status.toLowerCase(),
            updatedAt: new Date().toISOString() 
        });

        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        logActivity(adminId, adminName, `spot_${status.toLowerCase()}`, `Admin updated status for spot ID: ${id} to ${status.toUpperCase()}`);
        // ==========================================

        res.status(200).json({ 
            success: true, 
            message: `Spot ${id} is now ${status}` 
        });
    } catch (error) {
        console.error("Error in updateSpotStatus:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};


exports.getAllBookings = async (req, res) => {
    try {
        const snapshot = await db.collection('reservations').orderBy('createdAt', 'desc').get();
        
        const bookings = [];
        let totalBookings = 0;
        let activeNow = 0;
        let canceled = 0;

        snapshot.forEach(doc => {
            const data = doc.data();
            const status = data.status || 'pending';

            // IMPORTANT: Convert Firestore Timestamp objects to Strings here
            // This prevents the [object Object] issue in the frontend
            const formattedData = { ...data };
            if (data.createdAt && data.createdAt.toDate) {
                formattedData.createdAt = data.createdAt.toDate().toString();
            }
            if (data.scheduledDate && data.scheduledDate.toDate) {
                formattedData.scheduledDate = data.scheduledDate.toDate().toString();
            }

            bookings.push({
                ...formattedData, // Spread data first
                id: data.reservationId || doc.id, // Explicitly set ID last
                status: status
            });

            totalBookings++;
            // Stats logic
            if (status === 'pending' || status === 'paid' || status === 'checked-in') activeNow++;
            if (status === 'expired' || status === 'canceled') canceled++;
        });

        res.status(200).json({ 
            success: true, 
            bookings,
            stats: { totalBookings, activeNow, canceled }
        });
    } catch (error) {
        console.error("Error fetching bookings:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};



exports.getBookingChartData = async (req, res) => {
  try {
    // 1. Calculate the timestamp for 7 days ago (at the start of that day)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    // 2. Fetch reservations from the last 7 days
    const reservationsSnapshot = await db.collection("reservations")
      .where("createdAt", ">=", admin.firestore.FieldValue.serverTimestamp() ? sevenDaysAgo : sevenDaysAgo) 
      .get();

    // 3. Initialize an empty mapper template for tracking daily occurrences
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const bookingCounts = {};
    
    // Initialize the last 7 calendar days with 0 so they always show up on the chart
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayName = daysOfWeek[d.getDay()];
      bookingCounts[dayName] = 0;
    }

    // 4. Aggregate the matching records
    reservationsSnapshot.forEach(doc => {
      const data = doc.data();
      if (data.createdAt) {
        // Handle both Firestore Timestamps and regular ISO strings safely
        const date = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
        const dayName = daysOfWeek[date.getDay()];
        
        // Only increment if the day falls within our active 7-day tracking window
        if (bookingCounts[dayName] !== undefined) {
          bookingCounts[dayName]++;
        }
      }
    });

    // 5. Structure the data in chronological order (Oldest day to Today)
    const formattedData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayName = daysOfWeek[d.getDay()];
      formattedData.push({
        day: dayName,
        bookings: bookingCounts[dayName]
      });
    }

    return res.status(200).json({
      success: true,
      data: formattedData
    });

  } catch (err) {
    console.error("Error generating booking chart analytical metrics:", err.message);
    return res.status(500).json({ success: false, message: "Server error aggregating data." });
  }
};







// Restore a booking with capacity check
exports.restoreBooking = async (req, res) => {
    const { bookingId, parkingId } = req.body;

    if (!bookingId || !parkingId) {
        return res.status(400).json({ success: false, message: "Missing Booking ID or Parking ID" });
    }

    try {
        // 1. Check Parking Area Capacity
        const parkingRef = db.collection('parkingAreas').doc(parkingId);
        const parkingDoc = await parkingRef.get();

        if (!parkingDoc.exists) {
            return res.status(404).json({ success: false, message: "Parking area not found" });
        }

        const parkingData = parkingDoc.data();
        const total = parseInt(parkingData.totalSlots || 0);
        const available = parseInt(parkingData.availableSlots || 0);

        // If available slots are 0, we cannot restore
        if (available <= 0) {
            return res.status(400).json({ 
                success: false, 
                message: "This parking area is full. Please wait for a slot to become available." 
            });
        }

        // 2. Perform the restoration
        const bookingRef = db.collection('reservations').doc(bookingId);
        await bookingRef.update({
            status: 'pending', // Restoring usually sets it back to an active 'paid' state
            updatedAt: new Date().toISOString()
        });

        // 3. Optional: Decrement available slots in the parking area
        await parkingRef.update({
            availableSlots: available - 1
        });

        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        logActivity(adminId, adminName, "booking_restored", `Admin restored booking ID: ${bookingId} for parking area ID: ${parkingId}`);
        // ==========================================

        res.status(200).json({ 
            success: true, 
            message: "Booking restored successfully and slot reserved." 
        });
    } catch (error) {
        console.error("Error restoring booking:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Simple Status Update (for Cancel functionality)
exports.updateBookingStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        
        await db.collection('reservations').doc(id).update({
            status: status.toLowerCase(),
            updatedAt: new Date().toISOString()
        });
        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        logActivity(adminId, adminName, `booking_${status.toLowerCase()}`, `Admin marked booking ID: ${id} as ${status.toUpperCase()}`);
        // ==========================================

        res.status(200).json({ success: true, message: `Booking marked as ${status}` });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};



exports.getManagerAuditLedger = async (req, res) => {
    try {
        const [parkingSnapshot, usersSnapshot, transactionSnapshot] = await Promise.all([
            db.collection('parkingAreas').get(),
            db.collection('users').get(),
            db.collection('transactions').get()
        ]);

        const managerNamesMap = {};
        usersSnapshot.forEach(doc => {
            const userData = doc.data();
            managerNamesMap[userData.userId] = userData.username || "Unnamed Manager";
        });

        const managersList = []; // This will now hold one entry per ZONE
        const parkingMap = {};

        parkingSnapshot.forEach(doc => {
            const data = doc.data();
            const managerRealName = managerNamesMap[data.ownerId] || "Unnamed Manager";

            // Map for transaction lookup
            parkingMap[data.parkingId] = {
                managerId: data.ownerId,
                managerZone: data.name,
                realName: managerRealName
            };

            // CREATE A UNIQUE CARD FOR EVERY ZONE
            // We use parkingId as the unique key instead of ownerId
            managersList.push({
                id: data.ownerId,        // Manager's ID
                parkingId: data.parkingId, // Unique ID for this specific card
                name: managerRealName, 
                zone: data.name,         // Single string, not an array
                totalTransactions: 0,
                revenue: 0
            });
        });

        const transactions = [];
        transactionSnapshot.forEach(doc => {
            const tx = doc.data();
            const managerInfo = parkingMap[tx.parkingId];

            if (managerInfo && tx.paymentStatus === "paid") { 
                transactions.push({
                    transId: doc.id,
                    ...tx,
                    managerId: managerInfo.managerId
                });

                // Find the specific card for THIS parking area and update its stats
                const card = managersList.find(m => m.parkingId === tx.parkingId);
                if (card) {
                    card.totalTransactions += 1;
                    card.revenue += Number(tx.amount || 0);
                }
            }
        });

        res.status(200).json({ success: true, managers: managersList, transactions });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};



exports.sendAnnouncement = async (req, res) => {
    try {
        const { targetType, recipientId, message } = req.body;

        if (!message) {
            return res.status(400).json({ success: false, message: "Message is required" });
        }

        const notificationsRef = db.collection('Notifications');
        const batch = db.batch();
        const timestamp = admin.firestore.FieldValue.serverTimestamp();

        let targetUids = [];

        // Scenario 1 & 3: All Users or All Managers
        if (targetType === 'all_users' || targetType === 'all_managers') {
            const roleToFetch = targetType === 'all_users' ? 'user' : 'manager';
            
            // Querying based on the lowercase role seen in image_a3d6b2.png
            const usersSnap = await db.collection('users').where('role', '==', roleToFetch).get();
            
            usersSnap.forEach(doc => {
                // Using doc.id because the email is the Document ID in your DB
                targetUids.push(doc.id); 
            });
            
            console.log(`Targeting ${roleToFetch}: Found ${targetUids.length} recipients.`);
        } 
        // Scenario 2 & 4: Single User or Single Manager
        else if (targetType === 'single_user' || targetType === 'single_manager') {
            if (!recipientId) return res.status(400).json({ success: false, message: "Recipient ID required" });
            
            const userDoc = await db.collection('users').doc(recipientId).get();
            if (!userDoc.exists) return res.status(404).json({ success: false, message: "Target ID not found" });
            
            targetUids.push(recipientId);
        }

        if (targetUids.length === 0) {
            return res.status(404).json({ success: false, message: "No recipients found for this group" });
        }

        // Create notification documents for each target
        targetUids.forEach(uid => {
            // .doc() inside the loop ensures a unique ID for every single manager/user
            const newNotifRef = notificationsRef.doc(); 
            batch.set(newNotifRef, {
                userId: uid, 
                message: message,
                title: "Admin Announcement",
                type: "announcement",
                isRead: false,
                timestamp: timestamp
            });
        });

        await batch.commit();

        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        logActivity(adminId, adminName, "announcement_sent", `Admin broadcasted an announcement (${targetType}) to ${targetUids.length} recipient(s)`);
        // ==========================================

        res.status(200).json({ 
            success: true, 
            message: `Announcement sent to ${targetUids.length} recipient(s)` 
        });

    } catch (error) {
        console.error("Announcement Error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};





exports.getAdminLiveFeedHistory = async (req, res) => {
  try {
    const feedSnapshot = await db.collection("adminLiveFeed")
      .orderBy("timestamp", "desc")
      .limit(50) // Fetch the 50 most recent events
      .get();

    const activities = [];
    feedSnapshot.forEach(doc => {
      activities.push({ id: doc.id, ...doc.data() });
    });

    return res.status(200).json({ success: true, data: activities });
  } catch (err) {
    console.error("Error fetching admin live feed history:", err);
    return res.status(500).json({ success: false, message: "Server error fetching history." });
  }
};



exports.getAdminProfile = async (req, res) => {
    try {
        const { email } = req.params;

        if (!email) {
            return res.status(400).json({ success: false, message: "Admin email parameter is required." });
        }

        // Fetching the user record where the email is the Document ID
        const userDoc = await db.collection('users').doc(email).get();

        if (!userDoc.exists) {
            return res.status(404).json({ success: false, message: "Admin profile not found." });
        }

        const userData = userDoc.data();

        return res.status(200).json({
            success: true,
            data: {
                username: userData.username,
                phone: userData.phone,
                email: userData.email,
                status: userData.status,
                role: userData.role
            }
        });

    } catch (error) {
        console.error("Error fetching admin profile:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};



exports.updateAdminProfile = async (req, res) => {
    try {
        const { email, username, phone } = req.body;

        if (!email || !username || !phone) {
            return res.status(400).json({ success: false, message: "Email, username, and phone are required parameters." });
        }

        const userRef = db.collection('users').doc(email);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            return res.status(404).json({ success: false, message: "Admin user record not found." });
        }

        // Explicitly updating only username and phone to protect passwords, tokens, and roles
        const updatedFields = {
            username: username,
            phone: phone,
            updatedAt: new Date().toISOString()
        };

        await userRef.update(updatedFields);

        // ==========================================
        // 🔥 LIVE FEED LOGGING INTEGRATION
        // ==========================================
        const adminId = userDoc.data().userId || "admin_system";
        logActivity(adminId, username, "admin_profile_updated", `Admin updated their profile credentials (Username & Phone)`);
        // ==========================================

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully!",
            data: updatedFields
        });

    } catch (error) {
        console.error("Error updating admin profile:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};