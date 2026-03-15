const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const projectsRoutes = require("./routes/projects.routes");
const ticketsRoutes = require("./routes/tickets.routes");
const membersRoutes = require("./routes/members.routes");

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Health check route
app.get("/", (req, res) => {
  res.json({
    status: "success",
    message: "AgileFlow API is running 🚀",
    version: "1.0.0",
    endpoints: {
      auth: "/api/auth",
      users: "/api/users",
      projects: "/api/projects",
      tickets: "/api/tickets",
      members: "/api/members"
    }
  });
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/projects", projectsRoutes);
app.use("/api/tickets", ticketsRoutes);
app.use("/api/members", membersRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    status: "error",
    message: "Route not found"
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error("Global error:", err);
  res.status(500).json({
    status: "error",
    message: err.message || "Internal server error"
  });
});

module.exports = app;
