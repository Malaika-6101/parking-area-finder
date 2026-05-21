// routes/adminResponseToComplaintsRoute.js
const express = require('express');
const router = express.Router();
const complaintController = require('../controllers/complaintController');
const { verifyToken } = require('../middleware/authMiddleware');

// --- ADMIN ONLY ACTIONS ---

// Fetch all complaints for the admin dashboard
// Hits: GET /api/admin/complaints
router.get('/', verifyToken, complaintController.getAllComplaints);

// Update status and add admin response/email
// Hits: PATCH /api/admin/complaints/status/:complaintId
router.patch('/status/:complaintId', verifyToken, complaintController.updateComplaintStatus);

// Delete a complaint
// Hits: DELETE /api/admin/complaints/:complaintId
router.delete('/:complaintId', verifyToken, complaintController.deleteComplaint);

module.exports = router;