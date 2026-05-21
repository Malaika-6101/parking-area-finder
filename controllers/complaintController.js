const { db } = require("../config/Firebase");
const admin = require("firebase-admin");
const { sendEmail } = require("../utils/emailService");
const { logActivity } = require('../utils/liveFeedService');


exports.submitComplaint = async (req, res) => {
    try {
        const { subject, description, parkingId, bookingId, transactionId } = req.body;

        // 1. Validation
        if (!parkingId || parkingId.trim() === "") {
            return res.status(400).json({ 
                success: false, 
                message: "Parking Area ID is required to submit a complaint." 
            });
        }

        const authUserId = req.user?.userId || req.userData?.userId || req.user?.uid || req.userData?.uid;
        if (!authUserId) {
            return res.status(401).json({ success: false, message: "Unauthorized: User ID not found." });
        }

        // 2. 48-Hour Limit Check
        const lastComplaintQuery = await db.collection("complaints")
            .where("userId", "==", authUserId)
            .where("parkingAreaId", "==", parkingId)
            .orderBy("createdAt", "desc")
            .limit(1)
            .get();

        if (!lastComplaintQuery.empty) {
            const lastComplaintData = lastComplaintQuery.docs[0].data();
            const lastCreatedAt = lastComplaintData.createdAt.toDate(); 
            const now = new Date();
            const hoursSinceLast = (now - lastCreatedAt) / (1000 * 60 * 60);

            if (hoursSinceLast < 48) {
                const remainingHours = Math.ceil(48 - hoursSinceLast);
                return res.status(429).json({ 
                    success: false, 
                    message: `Limit reached for this facility: You can report another issue for this parking area in ${remainingHours} hours.` 
                });
            }
        }

        // 3. Fetch User & Parking Data
        const userDoc = await db.collection("users").where("userId", "==", authUserId).limit(1).get();
        if (userDoc.empty) return res.status(404).json({ success: false, message: "User profile not found." });
        const userData = userDoc.docs[0].data();

        const parkingDoc = await db.collection("parkingAreas").doc(parkingId).get();
        if (!parkingDoc.exists) return res.status(404).json({ success: false, message: "Parking area not found." });
        const parkingName = parkingDoc.data().name;

        // 4. Sequential ID Logic
        const counterRef = db.collection("counters").doc("complaints");
        let customId = "";
        await db.runTransaction(async (transaction) => {
            const counterDoc = await transaction.get(counterRef);
            let nextCount = (counterDoc.exists ? (counterDoc.data().lastCount || 0) : 0) + 1;
            customId = `CMP-${nextCount.toString().padStart(6, '0')}`;
            transaction.set(counterRef, { lastCount: nextCount }, { merge: true });
        });

        // 5. Create Document
        const complaintRef = db.collection("complaints").doc(customId);
        const complaintData = {
            complaintId: customId,
            userId: userData.userId,
            username: userData.username,
            userEmail: userData.email,
            role: userData.role,
            subject,
            description,
            parkingAreaId: parkingId,
            parkingAreaName: parkingName,
            bookingId: bookingId || null,
            transactionId: transactionId || null,
            status: "pending", // Always pending for new submissions
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };

        await complaintRef.set(complaintData);

        // 6. Email Confirmation
        await sendEmail(
            userData.email, 
            `Complaint Received: ${customId}`, 
            `Hi ${userData.username},\n\nWe received your complaint regarding "${subject}".\n\nID: ${customId}`
        );

        res.status(201).json({ success: true, message: "Complaint submitted", complaintId: customId });

    } catch (err) {
        console.error("Complaint Error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};


// 2. Admin updates complaint status
exports.updateComplaintStatus = async (req, res) => {
    try {
        const { complaintId } = req.params;
        const { status, adminResponse } = req.body; // adminResponse is optional

        const complaintRef = db.collection("complaints").doc(complaintId);
        const doc = await complaintRef.get();

        if (!doc.exists) return res.status(404).json({ success: false, message: "Complaint not found." });
        
        const complaintData = doc.data();

        // Update Database
        await complaintRef.update({
            status: status,
            adminResponse: adminResponse || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        // --- SEND RESPONSE EMAIL (OPTIONAL) ---
        if (adminResponse) {
            // Use the email stored in the complaint document
            const userEmail = complaintData.userEmail;
            
            // If email wasn't in doc, find it from users collection
            if (!userEmail) {
                const userDoc = await db.collection("users").where("userId", "==", complaintData.userId).get();
                if (!userDoc.empty) {
                    const foundEmail = userDoc.docs[0].data().email;
                    await sendAdminUpdateEmail(foundEmail, complaintData.username, complaintId, status, adminResponse);
                }
            } else {
                await sendAdminUpdateEmail(userEmail, complaintData.username, complaintId, status, adminResponse);
            }
        }

        

        res.status(200).json({ success: true, message: `Status updated to ${status}` });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};






// Helper to keep updateComplaintStatus clean
async function sendAdminUpdateEmail(email, username, complaintId, status, adminResponse) {
    const subject = `Update on your Complaint: ${complaintId}`;
    const body = `Hi ${username},\n\nYour complaint status has been updated to: ${status}.\n\nAdmin Message: ${adminResponse}\n\nThank you for your patience.`;
    await sendEmail(email, subject, body);
}



// 3. Admin fetches all complaints
exports.getAllComplaints = async (req, res) => {
    try {
        const complaintsSnapshot = await db.collection("complaints")
            .orderBy("createdAt", "desc")
            .get();

        const complaints = [];
        complaintsSnapshot.forEach(doc => {
            complaints.push({ id: doc.id, ...doc.data() });
        });

        res.status(200).json({ 
            success: true, 
            data: complaints 
        });
    } catch (err) {
        console.error("Error fetching complaints:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

// 4. Admin deletes a complaint
exports.deleteComplaint = async (req, res) => {
    try {
        const { complaintId } = req.params;
        await db.collection("complaints").doc(complaintId).delete();

        // ==========================================
        // 🔥 MINIMAL LIVE FEED ADDITION HERE
        // ==========================================
        const adminId = req.userData?.uid || "admin_system";
        const adminName = req.userData?.name || "Administrator";
        
        try {
            logActivity(adminId, adminName, "complaint_deleted", `Admin deleted complaint ID: ${complaintId}`);
        } catch (feedErr) {
            console.error("Live feed logging bypassed:", feedErr.message);
        }
        // ==========================================

        res.status(200).json({ success: true, message: "Complaint deleted successfully" });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};