const { db } = require("../config/Firebase");

// GET /api/user/profile
exports.getUserProfile = async (req, res) => {
  try {
    const email = req.user.email; 
    const userDoc = await db.collection("users").doc(email).get();

    if (!userDoc.exists) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    const data = userDoc.data();
    return res.json({
      success: true,
      data: {
        // Fallback to username if managerName isn't set yet
        managerName: data.managerName || data.username || "",
        jobTitle: data.jobTitle || "Manager",
        phone: data.phone || "" // 🔹 Added phone fetch
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// PATCH /api/user/profile
exports.updateUserProfile = async (req, res) => {
  try {
    const email = req.user.email;
    const { managerName, jobTitle, phone } = req.body; // 🔹 Added phone to destructuring

    const userRef = db.collection("users").doc(email);
    
    // This updates the user collection without touching the admin approval logic
    await userRef.update({
      managerName,
      username: managerName, // 🔹 Keep this to ensure Navbar/UI stays in sync
      jobTitle: "Manager",
      phone, // 🔹 Added phone update
      updatedAt: new Date().toISOString()
    });

    return res.json({ success: true, message: "Profile updated!" });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};