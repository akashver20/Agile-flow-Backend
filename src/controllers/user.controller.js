const pool = require("../config/db");

exports.getUsers = async (req, res) => {
  try {
    const conn = await pool.getConnection();
    const users = await conn.query(`
      SELECT 
        CAST(id AS UNSIGNED) AS id,
        full_name,
        email,
        role
      FROM users
    `);
    conn.release();
    console.log('users1', users)
    res.json({
      status: "success",
      data: users
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  }
};

const bcrypt = require("bcrypt");

exports.createUser = async (req, res) => {
  let conn;
  try {
    const { full_name, email, password, role = "USER" } = req.body;

    // 1️⃣ Basic validation
    if (!full_name || !email || !password) {
      return res.status(400).json({
        status: "error",
        message: "full_name, email and password are required"
      });
    }

    conn = await pool.getConnection();

    // 2️⃣ Check duplicate email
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

    // 3️⃣ Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 4️⃣ Insert user (prepared statement)
    const result = await conn.query(
      `INSERT INTO users (full_name, email, password, role)
       VALUES (?, ?, ?, ?)`,
      [full_name, email, hashedPassword, role]
    );

    res.status(201).json({
      status: "success",
      message: "User created successfully",
      user_id: Number(result.insertId)
    });

  } catch (error) {
    res.status(500).json({
      status: "error",
      message: error.message
    });
  } finally {
    if (conn) conn.release();
  }
};
