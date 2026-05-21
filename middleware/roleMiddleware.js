const {db} = require("../config/Firebase");

exports.verifyManager = async (req, res, next) => {
  const email = req.user.email;
  const userDoc = await db.collection("users").doc(email).get();
  if (!userDoc.exists) return res.status(404).json({ message: "User not found" });

  const user = userDoc.data();
  if (user.role !== "manager") return res.status(403).json({ message: "Manager access required" });

  req.userData = user;
  next();
};

exports.verifyAdmin = async (req, res, next) => {
  const email = req.user.email;
  const userDoc = await db.collection("users").doc(email).get();
  if (!userDoc.exists) return res.status(404).json({ message: "User not found" });

  const user = userDoc.data();
  if (user.role !== "admin") return res.status(403).json({ message: "Admin access required" });

  next();
};
