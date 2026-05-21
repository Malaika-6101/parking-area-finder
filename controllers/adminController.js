
const { db } = require("../config/Firebase");
const jwt = require("jsonwebtoken");
const geofire = require('geofire-common');
const admin = require("firebase-admin"); 



const REQUEST_COLLECTION = "partnerRequests";
const USER_COLLECTION = "users";
const PARKING_COLLECTION = "parkingAreas";
const COUNTER_COLLECTION = "counters";




exports.getPartnerRequests = async (req, res) => {
    try {
        const snapshot = await db.collection('partnerRequests')
            .orderBy('createdAt', 'desc')
            .get();

        const requests = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        res.status(200).json({ requests });
    } catch (error) {
        console.error("Error fetching partner requests:", error);
        res.status(500).json({ message: "Failed to fetch requests" });
    }
};




exports.handlePartnerRequest = async (req, res) => {
    try {
        const { requestId } = req.params;
        const { action } = req.body; // 'approved', 'rejected', or 'deleted'

        // 🎯 PRESERVED EVERYTHING: Just added "deleted" to align with your frontend call
        if (!["approved", "rejected", "deleted"].includes(action)) {
            return res.status(400).json({ message: "Invalid action status" });
        }

        const result = await db.runTransaction(async (transaction) => {
            // --- 1. READ PHASE ---
            const requestRef = db.collection('partnerRequests').doc(requestId);
            const requestDoc = await transaction.get(requestRef);
            
            if (!requestDoc.exists) throw new Error("Request not found");
            const requestData = requestDoc.data();

            let counter = 1;
            if (action === "approved") {
                const userRef = db.collection('users').doc(requestData.email);
                const userDoc = await transaction.get(userRef);
                if (!userDoc.exists) throw new Error("User record not found");

                const counterRef = db.collection('counters').doc("parkingCounter");
                const counterDoc = await transaction.get(counterRef);
                if (counterDoc.exists) counter = (counterDoc.data().value || 0) + 1;
            }

            // --- 2. WRITE PHASE ---
            
            // ALWAYS update the original request status field seamlessly
            transaction.update(requestRef, { requestStatus: action });

            if (action === "approved") {
                const year = new Date().getFullYear();
                const parkingId = `PA-${year}-${counter.toString().padStart(5, "0")}`;
                const hash = geofire.geohashForLocation([requestData.latitude, requestData.longitude]);

                // Update User Role & Parking Link
                transaction.update(db.collection('users').doc(requestData.email), {
                    role: "manager",
                    parkingIds: admin.firestore.FieldValue.arrayUnion(parkingId)
                });

                // Update Global Counter
                transaction.set(db.collection('counters').doc("parkingCounter"), { value: counter });

                // Create Parking Area (Cleaned up fields as requested)
                const { requestStatus, ...restOfData } = requestData; // Remove requestStatus from new record
                
                transaction.set(db.collection('parkingAreas').doc(parkingId), {
                    ...restOfData,
                    parkingId,
                    geohash: hash,
                    ownerId: requestData.userId,
                    status: 'approved', // Only use 'status' here, no requestStatus
                    createdAt: new Date()
                });

                return { status: "approved", parkingId };
            } 
            
            return { status: action };
        });

        return res.status(200).json({ 
            message: result.status === "approved" ? "Approved! Request updated and Parking Area created." : `Status updated to ${result.status}.`,
            status: result.status 
        });

    } catch (err) {
        console.error("Transaction Error:", err);
        res.status(500).json({ message: err.message });
    }
};