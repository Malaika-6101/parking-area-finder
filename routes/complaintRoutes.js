const express = require('express');
const router = express.Router();
const complaintController = require('../controllers/complaintController');
const { verifyToken } = require('../middleware/authMiddleware'); // Assuming you have this

// User/Manager submits a complaint
router.post('/submit', verifyToken, complaintController.submitComplaint);



module.exports = router;