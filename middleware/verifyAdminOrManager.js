
// const {db} = require("../config/Firebase");

// // 🔹 Added only this constant
// const SYSTEM_OWNER_EMAIL = "malaikanavid52@gmail.com";

// exports.verifyAdminOrManager = async (req, res, next) => {
//   try {
//     const userFromToken = req.user;
//     if (!userFromToken || !userFromToken.email) {
//       return res.status(401).json({ message: "Unauthorized — invalid token" });
//     }

//     const email = userFromToken.email;

//     const userDoc = await db.collection("users").doc(email).get();
//     if (!userDoc.exists) return res.status(404).json({ message: "User not found" });

//     const user = userDoc.data();

//     // 🔹 Minimal Change: Added the email check to your existing condition
//     if (user.role !== "admin" && user.role !== "manager" && email !== SYSTEM_OWNER_EMAIL) {
//       return res.status(403).json({ message: "Admin or Manager access required" });
//     }

//     req.userData = user;
//     next();

//   } catch (err) {
//     console.error("Admin/Manager verification error:", err);
//     return res.status(500).json({ message: "Server error during verification" });
//   }
// };

















const { db } = require("../config/Firebase");

exports.verifyAdminOrManager = async (req, res, next) => {
  try {
    const userFromToken = req.user;
    if (!userFromToken || !userFromToken.email) {
      return res.status(401).json({ message: "Unauthorized — invalid token" });
    }

    const email = userFromToken.email;

    const userDoc = await db.collection("users").doc(email).get();
    if (!userDoc.exists) return res.status(404).json({ message: "User not found" });

    const user = userDoc.data();

    // Reverted to standard role-based check
    if (user.role !== "admin" && user.role !== "manager") {
      return res.status(403).json({ message: "Admin or Manager access required" });
    }

    req.userData = user;
    next();

  } catch (err) {
    console.error("Admin/Manager verification error:", err);
    return res.status(500).json({ message: "Server error during verification" });
  }
};