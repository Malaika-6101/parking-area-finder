// utils/transactionHelper.js
const admin = require('firebase-admin');

const createTransactionRecord = async (db, data) => {
    try {
        const transactionRef = db.collection('transactions').doc(); 
        
        let maskedAccount = "N/A";
        if (data.accountUsed && data.accountUsed !== "N/A") {
            const rawAccount = String(data.accountUsed);
            const lastFour = rawAccount.slice(-4);
            const mask = "*".repeat(Math.max(0, rawAccount.length - 4));
            maskedAccount = `${mask}${lastFour}`;
        }

        const transactionData = {
            transactionId: transactionRef.id,
            reservationId: data.reservationId,
            parkingId: data.parkingId,
            userId: data.userId || "GUEST",
            userName: data.userName || "Unknown",
            vehicleNumber: data.vehicleNumber,
            amount: Number(data.amount) || 0,
            paymentMethod: data.paymentMethod || "Online",
            paymentGateway: data.paymentGateway || "JazzCash",
            accountUsed: maskedAccount, 
            paymentStatus: "paid",
            type: data.type || "prepaid_online",
            createdAt: admin.firestore.FieldValue.serverTimestamp(), 
        };

        await transactionRef.set(transactionData);
        return transactionRef.id;
    } catch (error) {
        console.error("❌ Transaction Log Error:", error);
        throw error;
    }
};

module.exports = { createTransactionRecord }; // Export as an object