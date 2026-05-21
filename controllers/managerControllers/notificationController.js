const { db } = require("../../config/Firebase");
const admin = require("firebase-admin");
const { logActivity } = require("../../utils/notificationHelper");







exports.getLiveFeed = async (req, res) => {
    try {
        const { parkingId } = req.params;

        // 🔹 PRESERVED: Check for user in multiple possible locations (req.user or req.userData)
        const user = req.user || req.userData;
        // 🎯 MINIMAL FIX: Fallback to query parameter if middleware token extraction is missing
        const email = user?.email || req.query.email;

        if (!email) {
            console.error("Live Feed Error: No email found in request object");
            return res.status(401).json({ success: false, message: "Unauthorized: Token missing or invalid" });
        }

        // 🎯 CRITICAL SEPARATION: Only display operational items in the live ticker feed
        const operationalTypes = ["reservation-paid", "check-in", "check-out"];

        // 🎯 FIX: Direct the feed extractor to the exact livefeed collection where logs write
        let query = db.collection("liveFeed");

        // 1. HANDLE FILTERING LOGIC (Preserving your exact multi-lot fallback parameters)
        if (parkingId && parkingId !== 'all') {
            const formattedId = parkingId.trim();
            query = query.where("userId", "==", formattedId);
        } else {
            // Manager logic for "All" - reading from your users config record
            const userDoc = await db.collection("users").doc(email).get();
            const userData = userDoc.data();
            const managedLots = userData?.parkingIds || [];

            if (managedLots.length > 0) {
                // If using unified notifications collection, query where userId matches your managed lots list
                query = query.where("userId", "in", managedLots);
            } else {
                return res.status(200).json({ success: true, data: [] });
            }
        }

        // 2. EXECUTE THE ACQUISITION
        // 🎯 CRITICAL CRASH FIX: Pulled ordering out of query parameters to avoid Index 500 server crashes
        const snapshot = await query.limit(50).get();

        let feed = [];

        snapshot.forEach(doc => {
            const data = doc.data();
            const actualType = data.type || data.actionType;

            // 🎯 Filter items into the stream in memory
            if (operationalTypes.includes(actualType)) {
                // Safe timestamp extraction logic
                let safeDate = new Date();
                if (data.timestamp) {
                    if (typeof data.timestamp.toDate === 'function') {
                        safeDate = data.timestamp.toDate();
                    } else {
                        const parsedMs = Date.parse(String(data.timestamp).replace(' at ', ' '));
                        if (!isNaN(parsedMs)) safeDate = new Date(parsedMs);
                    }
                }

                // 3. MAP RESULTS (Strictly No Prices - matching your exact output keys)
                feed.push({
                    id: doc.id,
                    type: actualType,
                    title: data.title || data.username || "Operational Event",
                    message: data.message || "Activity recorded successfully",
                    vehicleNumber: data.vehicleNumber || data.plate || "N/A",
                    parkingId: data.parkingId || data.userId || "",
                    rawTimestamp: safeDate
                });
            }
        });

        // 🎯 FIX: Safe descending order sorting inside Javascript
        feed.sort((a, b) => b.rawTimestamp - a.rawTimestamp);

        // Convert the temporary working date elements to your component's exact string key expectation
        const finalizedFeed = feed.map(item => {
            const { rawTimestamp, ...cleanData } = item;
            return {
                ...cleanData,
                time: rawTimestamp.toISOString() // Formats date into standard string for time-ago parsers
            };
        }).slice(0, 15); // Retain your strict query limit of 15 feed rows

        return res.status(200).json({ success: true, data: finalizedFeed });

    } catch (err) {
        console.error("Live Feed Backend Error:", err.stack || err.message);
        return res.status(500).json({ success: false, message: "Internal server error" });
    }
};








exports.getNotifications = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const { email } = req.query; 

    console.log("--- NOTIFICATION DEBUG START ---");
    console.log(`Scoped Fetch -> Parking ID: ${parkingId} | Manager Email Filter: ${email || 'None'}`);

    const alertTypes = ["announcement", "flagged-vehicle", "warning", "reservation-paid", "check-in"];
    let notifications = [];

    const notificationsRef = db.collection("Notifications");
    let snapshotsToProcess = [];

    // 🏎️ Track A: Fetch operational logs strictly assigned to this parking area ID
    if (parkingId && parkingId !== 'all') {
      const formattedId = parkingId.trim();
      console.log(`Executing Track A: Searching userId == "${formattedId}"`);
      const opSnapshot = await notificationsRef.where("userId", "==", formattedId).limit(50).get();
      snapshotsToProcess.push(opSnapshot);
    }

    // 📢 Track B: Fetch targeted broadcast announcements matching the manager's email profile identity
    if (email && email.trim() !== "" && email !== 'None' && email !== 'all') {
      const formattedEmail = email.trim();
      console.log(`Executing Track B: Searching type == "announcement" AND userId == "${formattedEmail}"`);
      const targetedAnnouncementSnapshot = await notificationsRef
        .where("type", "==", "announcement")
        .where("userId", "==", formattedEmail)
        .limit(30)
        .get();
      snapshotsToProcess.push(targetedAnnouncementSnapshot);
    } 

    // 🌐 Track C: Global Fallback (If no specific tracks matched or if dashboard demands 'all' with no email)
    if (parkingId === 'all' && (!email || email === 'None' || email === 'all')) {
      console.log("Executing Track C: Absolute global fallback (Loading latest 50 items)");
      const allSnapshot = await notificationsRef.limit(50).get();
      snapshotsToProcess.push(allSnapshot);
    }

    const processedIds = new Set();

    // Loop through collections safely and merge results seamlessly
    for (const snapshot of snapshotsToProcess) {
      if (!snapshot || snapshot.empty) continue;

      snapshot.forEach(doc => {
        if (processedIds.has(doc.id)) return; // Deduplicate: No double entries allowed
        
        const data = doc.data();
        const actualType = data.type || data.actionType;
        const isReadStatus = data.isRead === undefined ? false : data.isRead;

        // Check if the notification type is valid for the manager application panel
        if (alertTypes.includes(actualType)) {
          processedIds.add(doc.id);
          console.log(`   + Combined Doc Included: ${doc.id} | Type: ${actualType} | Target Value: ${data.userId}`);

          let safeDate = new Date(0); 
          if (data.timestamp) {
            if (typeof data.timestamp.toDate === 'function') {
              safeDate = data.timestamp.toDate(); 
            } else {
              const cleanedString = String(data.timestamp).replace(' at ', ' ');
              const parsedMs = Date.parse(cleanedString);
              if (!isNaN(parsedMs)) {
                safeDate = new Date(parsedMs);
              }
            }
          }

          notifications.push({
            id: doc.id,
            ...data,
            type: actualType,
            isRead: isReadStatus,
            title: data.title || data.username || "System Alert",
            message: data.message || "No content details",
            vehicleNumber: data.vehicleNumber || data.plate || "N/A",
            rawTimestamp: safeDate
          });
        }
      });
    }

    // Sort combined results cleanly by timeline tracking descending
    notifications.sort((a, b) => b.rawTimestamp - a.rawTimestamp);

    // Map through final objects to format human-readable view timestamps
    const finalizedNotifications = notifications.map(noti => {
      const { rawTimestamp, ...cleanData } = noti;
      
      let displayTime = "Just now";
      if (rawTimestamp.getTime() !== 0) {
        displayTime = rawTimestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } else if (typeof cleanData.timestamp === 'string') {
        displayTime = cleanData.timestamp; 
      }

      return {
        ...cleanData,
        timeLabel: displayTime
      };
    }).slice(0, 20); // Cap list response sizing cleanly at 20 viewable entries

    console.log("Final consolidated targets count sent:", finalizedNotifications.length, "items");
    console.log("--- NOTIFICATION DEBUG END ---");

    return res.status(200).json({ success: true, data: finalizedNotifications });
  } 
  catch (err) {
    console.error("!!! NOTIFICATION BACKEND CRASH !!!", err.stack || err.message);
    return res.status(500).json({ success: false, message: "Server Error", error: err.message });
  }
};


exports.markAsRead = async (req, res) => {
  try {
    const { parkingId } = req.params;
    const { email } = req.query; // 🎯 FIX: Capture the email parameter from the query string

    if (!parkingId) {
      return res.status(400).json({ success: false, message: "Parking ID is required." });
    }

    console.log("--- MARK AS READ START ---");
    console.log(`Clearing notifications for Area: ${parkingId} | Email: ${email || 'None'}`);

    const notificationsRef = db.collection("Notifications");
    let snapshotsToProcess = [];

    // 🏎️ Query A: Find operational notifications for this parking ID
    if (parkingId !== 'all') {
      const formattedId = parkingId.trim();
      const opSnapshot = await notificationsRef
        .where("userId", "==", formattedId)
        .where("isRead", "==", false) // Only fetch what actually needs updating
        .limit(50)
        .get();
      snapshotsToProcess.push(opSnapshot);
    }

    // 📢 Query B: Find announcements matching this manager's email profile
    if (email && email.trim() !== "") {
      const announcementSnapshot = await notificationsRef
        .where("type", "==", "announcement")
        .where("userId", "==", email.trim())
        .where("isRead", "==", false)
        .limit(30)
        .get();
      snapshotsToProcess.push(announcementSnapshot);
    } else if (parkingId === 'all') {
      // Admin fallback to find unread items globally
      const allSnapshot = await notificationsRef.where("isRead", "==", false).limit(100).get();
      snapshotsToProcess.push(allSnapshot);
    }

    const batch = db.batch();
    const processedIds = new Set();
    let updateCount = 0;

    // Process our snapshots and add them to the write batch
    for (const snapshot of snapshotsToProcess) {
      snapshot.forEach((doc) => {
        if (processedIds.has(doc.id)) return; // Prevent duplicate batch operations
        
        processedIds.add(doc.id);
        batch.update(doc.ref, { isRead: true });
        updateCount++;
      });
    }

    if (updateCount === 0) {
      console.log("No unread items found matching this profile.");
      console.log("--- MARK AS READ END ---");
      return res.status(200).json({ success: true, message: "All notifications are already read." });
    }

    // Commit all updates together
    await batch.commit();
    
    console.log(`✅ Database successfully updated! Marked ${updateCount} notifications as read.`);
    console.log("--- MARK AS READ END ---");
    
    return res.status(200).json({ success: true, message: `Successfully cleared ${updateCount} notifications.` });
  } catch (err) {
    console.error("!!! MarkAsRead Backend Error !!!", err.message);
    return res.status(500).json({ success: false, message: "Server error handling read update", error: err.message });
  }
};


exports.cleanupOldFeed = async (req, res) => {
  try {
    // 1. Calculate the 48-hour threshold
    const twoDaysAgo = admin.firestore.Timestamp.fromDate(
        new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    );
    
    // 2. Fetch documents older than 2 days
    const oldDocs = await db.collection("notifications")
      .where("createdAt", "<", twoDaysAgo)
      .limit(500) // Safety limit: process in batches to avoid timeout
      .get();

    if (oldDocs.empty) {
        return res.status(200).json({ success: true, message: "Nothing to clean up." });
    }

    // 3. Delete using a batch write for efficiency
    const batch = db.batch();
    oldDocs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();

    console.log(`Cleaned up ${oldDocs.size} old notifications.`);
    return res.status(200).json({ success: true, message: `Deleted ${oldDocs.size} old records.` });
  } catch (err) {
    console.error("Cleanup Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};