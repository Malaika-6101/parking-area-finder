

const { db } = require("../config/Firebase");

const USER_COLLECTION = "users";
const REQUEST_COLLECTION = "partnerRequests";

exports.becomePartner = async (req, res) => {
  try {
    const email = req.user.email;

    const {
      name,
      latitude,
      longitude,
      totalSlots,
      pricePerHour,
      openingTime,
      closingTime,
      address,
      city,
      security,
      status,
      licenseProof,
      description
    } = req.body || {};

    // ===============================
    // 1️⃣ REQUIRED FIELD CHECK
    // ===============================
    if (!name || latitude === undefined || longitude === undefined ||
        !address || !city || !security || !status) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    // ===============================
    // 2️⃣ SANITIZE TEXT FIELDS
    // ===============================
    const cleanName = name.trim();
    const cleanAddress = address.trim();
    const cleanCity = city.trim();
    const cleanSecurity = security.trim();

    // ===============================
    // 3️⃣ BUSINESS LOGIC VALIDATION
    // ===============================
    if (latitude < -90 || latitude > 90)
      return res.status(400).json({ message: "Invalid latitude" });
    if (longitude < -180 || longitude > 180)
      return res.status(400).json({ message: "Invalid longitude" });
    if (totalSlots !== undefined && totalSlots <= 0)
      return res.status(400).json({ message: "Slots must be greater than 0" });
    if (pricePerHour !== undefined && pricePerHour < 0)
      return res.status(400).json({ message: "Invalid price" });
    
    const allowedStatus = ["active", "inactive"];
    if (!allowedStatus.includes(status))
      return res.status(400).json({ message: "Invalid parking status" });

    // ===============================
    // 4️⃣ GET USER
    // ===============================
    const userDoc = await db.collection(USER_COLLECTION).doc(email).get();
    if (!userDoc.exists)
      return res.status(404).json({ message: "User not found" });

    const user = userDoc.data();

    // ALLOW MULTIPLE PARKINGS
    // Remove old "Already a partner" check
    // if (user.role === "manager") { ... }

    // ===============================
    // 5️⃣ SAVE REQUEST
    // ===============================
    const requestRef = db.collection(REQUEST_COLLECTION).doc();
    const requestData = {
      requestId: requestRef.id,
      userId: user.userId,
      username: user.username || "Unknown",
      email,
      name: cleanName,
      latitude,
      longitude,
      totalSlots: totalSlots || null,
      availableSlots: totalSlots || 0,
   pricePerHour: pricePerHour || null,
      
      // 🔹 DUAL FIELD ADDITION: Calculate daily rate immediately
      pricePerDay: pricePerHour ? pricePerHour * 24 : null,
      priceMode: "hourly", // Defaulting to hourly on request
      openingTime: openingTime || null,
      closingTime: closingTime || null,
      address: cleanAddress,
      city: cleanCity,
      security: cleanSecurity,
      status,
      licenseProof: licenseProof || null,
      description: description || null,
      requestStatus: "pending",
      createdAt: new Date()
    };

    await requestRef.set(requestData);

    res.json({
      message: "Partner request submitted. Await admin approval.",
      request: requestData
    });

  } catch (err) {
    console.error("Become Partner Error:", err);
    res.status(500).json({ message: "Request failed" });
  }
};




