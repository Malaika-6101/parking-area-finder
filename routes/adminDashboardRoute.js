const express = require('express');
const router = express.Router();

// 1. IMPORT THE WHOLE CONTROLLER OBJECT
// We remove the { } because we need the full object to access .getAllUsers, .updateUser, etc.
const adminDashboardApisController = require('../controllers/adminControllers/adminDashboardApisController'); 

// 2. DEFINE THE ENDPOINTS
// Dashboard stats
router.get('/overview-stats', adminDashboardApisController.getDashboardStats);

// User Management
router.get('/users', adminDashboardApisController.getAllUsers);
router.patch('/users/:id', adminDashboardApisController.updateUser);

// Revenue
router.get('/manager-revenue/:managerId', adminDashboardApisController.getManagerRevenue);


router.get('/parking-spots', adminDashboardApisController.getAllParkingSpots);
router.patch('/parking-spots/:id', adminDashboardApisController.updateSpotStatus);
router.get('/bookings', adminDashboardApisController.getAllBookings);
router.post('/bookings/restore', adminDashboardApisController.restoreBooking);
router.patch('/bookings/:id/status', adminDashboardApisController.updateBookingStatus);
router.get('/manager-audit-ledger', adminDashboardApisController.getManagerAuditLedger);
router.post('/send-announcement', adminDashboardApisController.sendAnnouncement);
router.get('/analytics/booking-chart', adminDashboardApisController.getBookingChartData);
router.get('/profile/:email', adminDashboardApisController.getAdminProfile);
router.put('/update-profile', adminDashboardApisController.updateAdminProfile);

router.get('/admin-live-feed/history', adminDashboardApisController.getAdminLiveFeedHistory);
module.exports = router;