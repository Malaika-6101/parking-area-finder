const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminControllers/getManagerDashboard");
const { verifyToken } = require("../middleware/authMiddleware");
const { verifyAdmin } = require("../middleware/verifyAdminAccessMiddleware");

// GOD MODE: Admin peeks at a manager's dashboard
// URL example: /api/admin/peek/USR-2026-0001
router.get(
  "/peek/:targetManagerId", 
  verifyToken, 
  verifyAdmin, 
  adminController.getManagerDashboardAsAdmin
);

module.exports = router;