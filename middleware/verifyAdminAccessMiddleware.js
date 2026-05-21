const {db} = require("../config/Firebase");

exports.verifyAdmin = async (req, res, next) => {
  try {
    //  The token has already set req.user
    const userFromToken = req.user;

    if (!userFromToken || !userFromToken.email) {
      return res.status(401).json({ message: "Unauthorized — invalid token" });
    }

    const email = userFromToken.email;

    //  Fetch full user data from Firestore
    const userDoc = await db.collection("users").doc(email).get();
    if (!userDoc.exists) return res.status(404).json({ message: "User not found" });

    const user = userDoc.data();

    if (user.role !== "admin") return res.status(403).json({ message: "Admin access required" });

    //  Attach userData here for controller
    req.userData = user;

    next(); // continue to the controller

  } catch (err) {
    console.error("Admin verification error:", err);
    res.status(500).json({ message: "Server error during admin verification" });
  }
};




