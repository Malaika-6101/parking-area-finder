

// const express = require("express");
// const router = express.Router();

// // 1. Destructure all needed functions from the controller
// const { 
//     getNotifications, 
//     markAsRead, 
//     getLiveFeed 
// } = require("../controllers/managerControllers/notificationController");

// const { verifyToken, adminOnly } = require('../middleware/authMiddleware');

// // 2. Use the function names directly (No "notificationController." prefix needed)
// router.get("/:parkingId", getNotifications); 
// // 🎯 MARK AS READ ROUTES (Handles both structures to ensure it never 404s!)
// router.put("/mark-read/:parkingId", markAsRead);  // Matches: api.put('/notifications/mark-read/...')
// router.patch("/read/:parkingId", markAsRead)
// router.get('/live-feed/:parkingId', verifyToken, getLiveFeed);

// module.exports = router;







const express = require("express");
const router = express.Router();

const { 
    getNotifications, 
    markAsRead, 
    getLiveFeed 
} = require("../controllers/managerControllers/notificationController");

const { verifyToken } = require('../middleware/authMiddleware');

// 🏎️ Fetch matching records safely
router.get("/:parkingId", getNotifications); 

// 🎯 Accept both PUT and PATCH configurations to prevent 404 Route Dropouts
router.put("/mark-read/:parkingId", markAsRead);
router.patch("/read/:parkingId", markAsRead);
router.put("/read/:parkingId", markAsRead);

router.get('/live-feed/:parkingId', getLiveFeed);

module.exports = router;