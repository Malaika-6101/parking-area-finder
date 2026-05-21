
const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/authMiddleware");

// Controller import
const reservationController = require("../controllers/reservationController"); 

// --- 1. SEARCH & COLLECTIONS (Static Paths First) ---
router.get("/manager/search", verifyToken, reservationController.managerSearchByPlate);
router.get("/active-sessions", verifyToken, reservationController.getActiveSessions);

// --- 2. SPECIFIC AREA DATA ---
router.get("/arrivals/:parkingId", verifyToken, reservationController.getPendingArrivals);


router.post("/book", verifyToken, reservationController.reserveSlot);


router.post("/manual-checkin", verifyToken, reservationController.manualCheckIn);

// --- 4. STATUS UPDATES (Dynamic IDs last) ---
router.patch("/check-in/:reservationId", verifyToken, reservationController.updateReservationStatus);
router.post("/check-out/:reservationId", verifyToken, reservationController.checkOutAndPay);
router.patch("/cancel/:reservationId", verifyToken, reservationController.cancelReservation);
// router.put("/flag/:reservationId", verifyToken, reservationController.toggleFlag); 


// router.patch("/flag/:reservationId", verifyToken, reservationController.toggleFlag);
// Point the restore path to your existing update controller
router.patch("/restore/:reservationId", verifyToken, reservationController.updateReservationStatus);
router.get("/transactions/:parkingId", verifyToken, reservationController.getHistory);



module.exports = router;