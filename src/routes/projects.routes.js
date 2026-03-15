const express = require("express");
const router = express.Router();
const {
    getProjects,
    getProject,
    createProject,
    updateProject,
    deleteProject
} = require("../controllers/projects.controller");
const authMiddleware = require("../middlewares/auth.middleware");

// All routes are protected
router.use(authMiddleware);

router.get("/", getProjects);
router.get("/:id", getProject);
router.post("/", createProject);
router.put("/:id", updateProject);
router.delete("/:id", deleteProject);

module.exports = router;
