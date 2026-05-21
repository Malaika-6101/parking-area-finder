const express = require("express");
const router = express.Router();
const partnerController = require("../controllers/partnerController");
const authMiddleware = require("../middleware/authMiddleware");

router.post("/become", authMiddleware.verifyToken, partnerController.becomePartner);



module.exports = router;