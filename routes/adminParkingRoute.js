const express = require("express");
const router = express.Router();
const parkingController = require("../controllers/parkingController");
const authMiddleware = require("../middleware/authMiddleware");
const verifyAdminOrManager = require("../middleware/verifyAdminOrManager");

// Admin updates any parking
router.put(
  "/:parkingId",
  authMiddleware.verifyToken,
  verifyAdminOrManager.verifyAdminOrManager, // use the combined middleware
  parkingController.updateParking
);

module.exports = router;