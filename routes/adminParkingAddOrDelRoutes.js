const express = require("express");
const router = express.Router();
const adminParkingController = require("../controllers/adminParkingController");
const authMiddleware = require("../middleware/authMiddleware");
const verifyAdminAccessMiddleware = require("../middleware/verifyAdminAccessMiddleware");

// ===============================
// Add parking manually (SYSTEM-owned)
// POST /api/admin/parkings
// ===============================
router.post(
  "/",
  authMiddleware.verifyToken,
  verifyAdminAccessMiddleware.verifyAdmin,
  adminParkingController.addParking
);

// ===============================
// Delete parking
// DELETE /api/admin/parkings/:parkingId
// ===============================
router.delete(
  "/:parkingId",
  authMiddleware.verifyToken,
  verifyAdminAccessMiddleware.verifyAdmin,
  adminParkingController.deleteParking
);

router.get(
  "/deletion-requests", 
  authMiddleware.verifyToken, 
  verifyAdminAccessMiddleware.verifyAdmin, 
  adminParkingController.getPendingDeletionRequests
);



// ==============================================================
// Process Deletion Request (Approve / Reject Action)
// POST /api/admin/parkings/deletion-requests/:requestId
// ==============================================================
router.post(
  "/deletion-requests/:requestId",
  authMiddleware.verifyToken,
  verifyAdminAccessMiddleware.verifyAdmin,
  adminParkingController.handleDeletionRequest
);



module.exports = router;

