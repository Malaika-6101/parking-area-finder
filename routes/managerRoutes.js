// // const managerController = require("../controllers/managerControllers/getDashboardStats");


// // const express = require("express");
// // const router = express.Router();

// // const { verifyToken } = require("../middleware/authMiddleware");

// // // GET dashboard data
// // router.get("/dashboard", verifyToken, managerController.getDashboardStats);

// // module.exports = router;













// const express = require("express");
// const router = express.Router();
// const { verifyToken } = require("../middleware/authMiddleware");

// // Import the two controllers we actually use
// const dashboardController = require("../controllers/managerControllers/getDashboardStats");
// const reservationController = require("../controllers/reservationController");

// // 1. Dashboard Stats 
// router.get("/dashboard/:parkingId", verifyToken, dashboardController.getDashboardStats);

// // 2. Active Sessions (Pointing to reservationController now)
// router.get("/active/:parkingId", verifyToken, reservationController.getActiveSessions);

// // 3. History (Pointing to reservationController now)
// router.get("/history/:parkingId", verifyToken, reservationController.getHistory);

// // Add this to managerRoutes.js
// router.post("/manual-checkin", verifyToken, reservationController.manualCheckIn);


// module.exports = router;





const express = require("express");
const router = express.Router();

// Middleware Imports
const { verifyToken } = require("../middleware/authMiddleware");
const { verifyAdminOrManager } = require("../middleware/verifyAdminOrManager");

// Controller Imports
const dashboardController = require("../controllers/managerControllers/getDashboardStats");
const reservationController = require("../controllers/reservationController");

/**
 * --- 1. DASHBOARD STATS ---
 * Note: We apply verifyAdminOrManager to BOTH routes so that 
 * the controller has access to req.userData.role and req.userData.parkingIds
 */

// Handles /dashboard/123 (Specific lot)
router.get(
    "/dashboard/:parkingId", 
    verifyToken, 
    verifyAdminOrManager, 
    dashboardController.getDashboardStats
);

// Handles /dashboard (The "All Parking Areas" default)
router.get(
    "/dashboard", 
    verifyToken, 
    verifyAdminOrManager, 
    dashboardController.getDashboardStats
);


/**
 * --- 2. ACTIVE SESSIONS & HISTORY ---
 */

// Active Sessions for a specific area
router.get(
    "/active/:parkingId", 
    verifyToken, 
    verifyAdminOrManager, // Added here to ensure security
    reservationController.getActiveSessions
);

// Transaction History for a specific area
router.get(
    "/history/:parkingId", 
    verifyToken, 
    verifyAdminOrManager, // Added here to ensure security
    reservationController.getHistory
);


/**
 * --- 3. OTHER MANAGER ACTIONS ---
 */

// Manual Entry Check-in
router.post(
    "/manual-checkin", 
    verifyToken, 
    verifyAdminOrManager, 
    reservationController.manualCheckIn
);

module.exports = router;