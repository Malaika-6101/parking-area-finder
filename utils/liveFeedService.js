const { db } = require("../config/Firebase");
const admin = require("firebase-admin");

exports.logActivity = async (userId, username, actionType, message) => {
  console.log("Attempting to write livefeed log for:", username); 
  try {
    const uName = username ? username.trim() : "Unknown User";
    const uId = userId ? userId.trim() : "anonymous";
    
    const docRef = await db.collection("adminLiveFeed").add({
      userId: uId,
      username: uName,
      actionType,
      message,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log("Livefeed logged successfully with ID:", docRef.id);
  } catch (err) {
    console.error("CRITICAL LIVEFEED ERROR:", err.message);
  }
};