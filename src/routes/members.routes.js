const express = require("express");
const router = express.Router();
const {
    getProjectMembers,
    inviteMember,
    removeMember
} = require("../controllers/members.controller");
const authMiddleware = require("../middlewares/auth.middleware");

// All routes are protected
router.use(authMiddleware);

router.get("/projects/:projectId/members", getProjectMembers);
router.post("/projects/:projectId/members", inviteMember);
router.delete("/projects/:projectId/members/:userId", removeMember);

module.exports = router;
