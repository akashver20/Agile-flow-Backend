const pool = require("../config/db");

// Get all members of a project
exports.getProjectMembers = async (req, res) => {
    let conn;
    try {
        const { projectId } = req.params;
        conn = await pool.getConnection();

        // Check if user has access to this project
        const access = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR pm.user_id = ?)`,
            [projectId, req.user.id, req.user.id]
        );

        if (access.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied"
            });
        }

        // Get all members
        const members = await conn.query(
            `SELECT 
        u.id,
        u.full_name,
        u.email,
        u.role as user_role,
        pm.role as project_role
       FROM project_members pm
       JOIN users u ON pm.user_id = u.id
       WHERE pm.project_id = ?
       ORDER BY pm.role DESC, u.full_name ASC`,
            [projectId]
        );

        res.json({
            status: "success",
            data: members.map(m => ({
                id: m.id,
                fullName: m.full_name,
                email: m.email,
                role: m.user_role,
                projectRole: m.project_role
            }))
        });

    } catch (error) {
        console.error("Get project members error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Invite user to project
exports.inviteMember = async (req, res) => {
    let conn;
    try {
        const { projectId } = req.params;
        const { userId, email, role = "MEMBER" } = req.body;

        if (!userId && !email) {
            return res.status(400).json({
                status: "error",
                message: "User ID or Email is required"
            });
        }

        conn = await pool.getConnection();

        // Check if requester is project admin or creator
        const adminAccess = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR (pm.user_id = ? AND pm.role = 'ADMIN'))`,
            [projectId, req.user.id, req.user.id]
        );

        if (adminAccess.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied. Only project admins can invite members."
            });
        }

        let targetUserId = userId;

        // If email provided, find user
        if (!targetUserId && email) {
            const userByEmail = await conn.query(
                `SELECT id FROM users WHERE email = ?`,
                [email]
            );

            if (userByEmail.length === 0) {
                return res.status(404).json({
                    status: "error",
                    message: "User with this email not found"
                });
            }
            targetUserId = userByEmail[0].id;
        }

        // Check if user exists (if we have ID directly)
        const users = await conn.query(
            `SELECT id, full_name, email FROM users WHERE id = ?`,
            [targetUserId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "User not found"
            });
        }

        // Check if user is already a member
        const existing = await conn.query(
            `SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?`,
            [projectId, targetUserId]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                status: "error",
                message: "User is already a project member"
            });
        }

        // Add member
        await conn.query(
            `INSERT INTO project_members (project_id, user_id, role)
       VALUES (?, ?, ?)`,
            [projectId, targetUserId, role]
        );

        const user = users[0];

        res.status(201).json({
            status: "success",
            data: {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                projectRole: role
            }
        });

    } catch (error) {
        console.error("Invite member error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Remove member from project
exports.removeMember = async (req, res) => {
    let conn;
    try {
        const { projectId, userId } = req.params;
        conn = await pool.getConnection();

        // Check if requester is project admin or creator
        const adminAccess = await conn.query(
            `SELECT created_by FROM projects WHERE id = ?`,
            [projectId]
        );

        if (adminAccess.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Project not found"
            });
        }

        const project = adminAccess[0];

        // Can't remove the project creator
        if (Number(userId) === project.created_by) {
            return res.status(400).json({
                status: "error",
                message: "Cannot remove project creator"
            });
        }

        // Check if requester has admin access
        const isAdmin = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR (pm.user_id = ? AND pm.role = 'ADMIN'))`,
            [projectId, req.user.id, req.user.id]
        );

        if (isAdmin.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied. Only project admins can remove members."
            });
        }

        // Remove member
        const result = await conn.query(
            `DELETE FROM project_members WHERE project_id = ? AND user_id = ?`,
            [projectId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                status: "error",
                message: "Member not found in this project"
            });
        }

        res.json({
            status: "success",
            message: "Member removed successfully"
        });

    } catch (error) {
        console.error("Remove member error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};
