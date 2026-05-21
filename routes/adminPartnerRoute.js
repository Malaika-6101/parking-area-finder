const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");


// Admin approves/rejects partner requests

router.get('/partner-requests', adminController.getPartnerRequests);
// This matches your handlePartnerRequest(requestId, action) call
router.post('/partner-requests/:requestId', adminController.handlePartnerRequest);
module.exports = router;