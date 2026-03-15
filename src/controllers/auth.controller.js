const pool = require("../config/db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

// Signup - Create new user
exports.signup = async (req, res) => {
    let conn;
    try {
        const { fullName, email, password, role = "USER" } = req.body;

        // Validation
        if (!fullName || !email || !password) {
            return res.status(400).json({
                status: "error",
                message: "Full name, email and password are required"
            });
        }

        // Email format validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid email format"
            });
        }

        // Password length validation
        if (password.length < 6) {
            return res.status(400).json({
                status: "error",
                message: "Password must be at least 6 characters"
            });
        }

        conn = await pool.getConnection();

        // Check if email already exists
        const existing = await conn.query(
            "SELECT id FROM users WHERE email = ?",
            [email]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                status: "error",
                message: "Email already exists"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Insert user
        const result = await conn.query(
            `INSERT INTO users (full_name, email, password, role)
       VALUES (?, ?, ?, ?)`,
            [fullName, email, hashedPassword, role.toUpperCase()]
        );

        const userId = Number(result.insertId);

        // Generate JWT token
        const token = jwt.sign(
            { id: userId, email, role: role.toUpperCase() },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(201).json({
            status: "success",
            data: {
                token,
                user: {
                    id: userId,
                    fullName,
                    email,
                    role: role.toUpperCase()
                }
            }
        });

    } catch (error) {
        console.error("Signup error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Login - Authenticate user
exports.login = async (req, res) => {
    let conn;
    try {
        const { email, password } = req.body;

        // Validation
        if (!email || !password) {
            return res.status(400).json({
                status: "error",
                message: "Email and password are required"
            });
        }

        conn = await pool.getConnection();

        // Find user by email
        const users = await conn.query(
            `SELECT id, full_name, email, password, role 
       FROM users WHERE email = ?`,
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({
                status: "error",
                message: "Invalid email or password"
            });
        }

        const user = users[0];

        // Verify password
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({
                status: "error",
                message: "Invalid email or password"
            });
        }

        // Generate JWT token
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.json({
            status: "success",
            data: {
                token,
                user: {
                    id: user.id,
                    fullName: user.full_name,
                    email: user.email,
                    role: user.role
                }
            }
        });

    } catch (error) {
        console.error("Login error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Get current user profile
exports.getMe = async (req, res) => {
    let conn;
    try {
        conn = await pool.getConnection();

        const users = await conn.query(
            `SELECT id, full_name, email, role, created_at 
       FROM users WHERE id = ?`,
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "User not found"
            });
        }

        const user = users[0];

        res.json({
            status: "success",
            data: {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                role: user.role,
                createdAt: user.created_at
            }
        });

    } catch (error) {
        console.error("Get me error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};
