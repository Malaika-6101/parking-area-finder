
const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");

// Public routes
// router.post("/send-otp", authController.sendOtp);
router.post("/send-otp", authController.sendOtp);

router.post("/verify-otp", authController.verifyOtp);
router.post("/complete-registration", authController.completeRegistration);
router.post("/forgot-password", authController.forgotPassword);
router.post("/verify-reset-otp", authController.verifyResetOtp);
router.post("/reset-password", authController.resetPassword);
// Public route
router.post("/login", authController.login);


// Protected routes (use token from Authorization header)
router.get("/profile", authMiddleware.verifyToken, authController.profile);

// Optional: route to refresh access token
router.post("/refresh-token", authController.refreshToken);
router.post("/logout", authMiddleware.verifyToken, authController.logout);


module.exports = router;

