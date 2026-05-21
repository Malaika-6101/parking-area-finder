const express = require("express");
const router = express.Router();
const discoveryController = require("../controllers/discoveryController");
const authMiddleware = require("../middleware/authMiddleware");

// GET /api/discovery/nearby?lat=xxx&lng=xxx
router.get("/nearby", authMiddleware.verifyToken, discoveryController.getNearbyParkings);

module.exports = router;