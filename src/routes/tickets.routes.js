const express = require("express");
const router = express.Router();
const {
    getProjectTickets,
    getTicket,
    createTicket,
    updateTicket,
    deleteTicket,
    getTicketActivities,
    addTicketComment
} = require("../controllers/tickets.controller");
const authMiddleware = require("../middlewares/auth.middleware");

// All routes are protected
router.use(authMiddleware);

// Project-specific tickets
router.get("/projects/:projectId/tickets", getProjectTickets);
router.post("/projects/:projectId/tickets", createTicket);

// Individual ticket operations
router.get("/:id", getTicket);
router.put("/:id", updateTicket);
router.delete("/:id", deleteTicket);
router.get("/:id/activities", getTicketActivities);
router.post("/:id/activities/comments", addTicketComment);

module.exports = router;
