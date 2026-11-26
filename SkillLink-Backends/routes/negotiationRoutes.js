const express = require("express");
const router = express.Router();
const protect = require("../middleware/authMiddleware");
const ctrl = require("../controllers/negotiationController");

// All negotiation endpoints require auth
router.use(protect);

router.post("/", ctrl.createNegotiation);
router.get("/", ctrl.listNegotiations);
router.get("/by-post/:postId", ctrl.getMyNegotiationForPost);
router.get("/:id", ctrl.getNegotiation);
router.post("/:id/counter", ctrl.counterOffer);
router.post("/:id/accept", ctrl.acceptOffer);
router.post("/:id/reject", ctrl.rejectOffer);
router.post("/:id/cancel", ctrl.cancelNegotiation);

module.exports = router;