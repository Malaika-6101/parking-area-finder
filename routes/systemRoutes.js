const express = require("express");
const router = express.Router();
const systemController = require("../controllers/systemController");
const { verifyToken } = require("../middleware/authMiddleware");

// --- Routes for the "System & Data" Tab ---

// 1. Export Transactions to PDF
router.get("/export-pdf/:parkingId", verifyToken, systemController.exportTransactionsPDF);

// 2. Export Transactions to CSV
router.get('/export-csv/:parkingId', verifyToken, systemController.exportTransactionsCSV);

// 3. Update Facility Status (Online/Offline Toggle)
router.patch("/status/:parkingId", verifyToken, systemController.updateParkingStatus);

// 4. Cleanup old records (6-month purge)
router.delete("/cleanup-logs/:parkingId", verifyToken, systemController.clearOldLogs);

// 5. Fetch Activity Logs (Combined or Individual)
router.get("/parking-logs", verifyToken, systemController.getParkingLogs);

// In your routes file
router.post("/request-deletion/:parkingId", verifyToken, systemController.requestDeletion);
router.get('/occupancy/:parkingId', verifyToken, systemController.getOccupancyData);

module.exports = router;