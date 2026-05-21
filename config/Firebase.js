const admin = require("firebase-admin");
const serviceAccount = require("./serviceAccountKey.json"); // your JSON file

// Initialize Firebase Admin SDK
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

// Get Firestore instance
const db = admin.firestore();

module.exports = { db, admin };
