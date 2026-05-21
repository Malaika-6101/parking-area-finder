const { db } = require("../config/Firebase");
const admin = require("firebase-admin");

exports.logActivity = async (parkingId, message, type, category = 'notification', status = 'primary') => {
  try {
    await db.collection("notifications").add({
      parkingId,
      msg: message, // Standardized to match your frontend .msg
      type,         // 'Check-In', 'Payment', etc.
      category,     // 'live-feed' OR 'user-notification'
      status,       // 'success', 'danger', 'warning', 'primary'
      isRead: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error("Error logging activity:", err);
  }
};