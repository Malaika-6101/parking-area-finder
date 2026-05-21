


// const express = require("express");
// const router = express.Router();
// const parkingController = require("../controllers/parkingController");
// const authMiddleware = require("../middleware/authMiddleware");
// const roleMiddleware = require("../middleware/roleMiddleware");
// const verifyAdminOrManager = require("../middleware/verifyAdminOrManager")

// // Manager gate clicker
// router.patch(
//   "/sync-gate/:parkingId",
//   authMiddleware.verifyToken,
//   verifyAdminOrManager.verifyAdminOrManager,
//   parkingController.syncGateSlots
// );

// // Manager profile update
// router.put(
//   "/:parkingId",
//   authMiddleware.verifyToken,
//   roleMiddleware.verifyManager,
//   parkingController.updateParking
// );

// module.exports = router;










const express = require("express");
const router = express.Router();
const parkingController = require("../controllers/parkingController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const verifyAdminOrManager = require("../middleware/verifyAdminOrManager");

// NEW: Fetch existing parking data for the settings page
router.get(
  "/:parkingId",
  authMiddleware.verifyToken,
  verifyAdminOrManager.verifyAdminOrManager, // Both Admins and Managers can view settings
  parkingController.getParkingById
);

// Manager gate clicker (Existing)
router.patch(
  "/sync-gate/:parkingId",
  authMiddleware.verifyToken,
  verifyAdminOrManager.verifyAdminOrManager,
  parkingController.syncGateSlots
);

// Manager profile update (Existing)
router.put(
  "/:parkingId",
  authMiddleware.verifyToken,
  roleMiddleware.verifyManager,
  parkingController.updateParking
);

module.exports = router;