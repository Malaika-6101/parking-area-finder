
const jwt = require("jsonwebtoken");

exports.verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization']; 
  if (!authHeader) return res.status(401).json({ message: "Unauthorized" });

  const token = authHeader.split(' ')[1]; 
  if (!token) return res.status(401).json({ message: "Unauthorized" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 🔹 THE MERGE:
    // This creates a clean object for your controllers to use
    req.userData = {
      uid: decoded.uid || decoded.id || decoded.userId, // Support all ID types
      email: decoded.email,
      username: decoded.username, // 🔹 Added so Navbar can see it
      role: decoded.role || 'user', 
      parkingIds: decoded.parkingIds || [] 
    };

    // 🔹 BACKWARD COMPATIBILITY:
    // This ensures verifyAdmin can still find 'req.user.email'
    req.user = decoded; 

    next();
  } catch (err) {
    console.error("JWT Verify Error:", err.message);
    return res.status(401).json({ message: "Invalid token" });
  }
};