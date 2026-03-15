const pool = require("../config/db");

// Get all tickets for a project
exports.getProjectTickets = async (req, res) => {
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

        // Get all tickets for this project
        const tickets = await conn.query(
            `SELECT 
        t.id,
        t.title,
        t.description,
        t.stage_id,
        t.assigned_to,
        t.priority,
        t.story_points,
        t.created_by,
        t.created_at,
        t.updated_at,
        u.full_name as assignee_name,
        u.email as assignee_email
       FROM tickets t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.project_id = ?
       ORDER BY t.created_at DESC`,
            [projectId]
        );

        res.json({
            status: "success",
            data: tickets.map(t => ({
                id: t.id,
                title: t.title,
                description: t.description,
                stageId: t.stage_id,
                assigneeId: t.assigned_to,
                assignee: t.assigned_to ? {
                    id: t.assigned_to,
                    fullName: t.assignee_name,
                    email: t.assignee_email
                } : null,
                priority: t.priority,
                storyPoints: t.story_points,
                projectId: projectId,
                createdBy: t.created_by,
                createdAt: t.created_at,
                updatedAt: t.updated_at
            }))
        });

    } catch (error) {
        console.error("Get project tickets error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Get single ticket
exports.getTicket = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        conn = await pool.getConnection();

        const tickets = await conn.query(
            `SELECT 
        t.*,
        u.full_name as assignee_name,
        u.email as assignee_email
       FROM tickets t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.id = ?`,
            [id]
        );

        if (tickets.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Ticket not found"
            });
        }

        const ticket = tickets[0];

        // Check if user has access to this project
        const access = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR pm.user_id = ?)`,
            [ticket.project_id, req.user.id, req.user.id]
        );

        if (access.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied"
            });
        }

        res.json({
            status: "success",
            data: {
                id: ticket.id,
                title: ticket.title,
                description: ticket.description,
                stageId: ticket.stage_id,
                assigneeId: ticket.assigned_to,
                assignee: ticket.assigned_to ? {
                    id: ticket.assigned_to,
                    fullName: ticket.assignee_name,
                    email: ticket.assignee_email
                } : null,
                priority: ticket.priority,
                storyPoints: ticket.story_points,
                projectId: ticket.project_id,
                createdBy: ticket.created_by,
                createdAt: ticket.created_at,
                updatedAt: ticket.updated_at
            }
        });

    } catch (error) {
        console.error("Get ticket error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Create new ticket
exports.createTicket = async (req, res) => {
    let conn;
    try {
        const { projectId } = req.params;
        const { title, description, stageId, assigneeId, priority = "MEDIUM", storyPoints } = req.body;

        // Validation
        if (!title || !title.trim()) {
            return res.status(400).json({
                status: "error",
                message: "Ticket title is required"
            });
        }

        if (!stageId) {
            return res.status(400).json({
                status: "error",
                message: "Stage ID is required"
            });
        }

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

        // Verify stage belongs to this project
        const stages = await conn.query(
            `SELECT id FROM stages WHERE id = ? AND project_id = ?`,
            [stageId, projectId]
        );

        if (stages.length === 0) {
            return res.status(400).json({
                status: "error",
                message: "Invalid stage for this project"
            });
        }

        // If assigneeId provided, verify they are a project member
        if (assigneeId) {
            const members = await conn.query(
                `SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?`,
                [projectId, assigneeId]
            );

            if (members.length === 0) {
                return res.status(400).json({
                    status: "error",
                    message: "Assignee must be a project member"
                });
            }
        }

        // Create ticket
        const result = await conn.query(
            `INSERT INTO tickets 
       (project_id, stage_id, title, description, assigned_to, priority, story_points, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [projectId, stageId, title.trim(), description || null, assigneeId || null, priority, storyPoints || null, req.user.id]
        );

        const ticketId = Number(result.insertId);

        // Record creation activity
        await conn.query(
            `INSERT INTO ticket_activities (ticket_id, user_id, action_type) VALUES (?, ?, ?)`,
            [ticketId, req.user.id, "CREATED"]
        );

        // Fetch created ticket
        const created = await conn.query(
            `SELECT 
        t.*,
        u.full_name as assignee_name,
        u.email as assignee_email
       FROM tickets t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.id = ?`,
            [ticketId]
        );

        const ticket = created[0];

        res.status(201).json({
            status: "success",
            data: {
                id: ticket.id,
                title: ticket.title,
                description: ticket.description,
                stageId: ticket.stage_id,
                assigneeId: ticket.assigned_to,
                assignee: ticket.assigned_to ? {
                    id: ticket.assigned_to,
                    fullName: ticket.assignee_name,
                    email: ticket.assignee_email
                } : null,
                priority: ticket.priority,
                storyPoints: ticket.story_points,
                projectId: ticket.project_id,
                createdBy: ticket.created_by,
                createdAt: ticket.created_at,
                updatedAt: ticket.updated_at
            }
        });

    } catch (error) {
        console.error("Create ticket error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Update ticket (including drag-drop stage changes)
exports.updateTicket = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        const { title, description, stageId, assigneeId, priority, storyPoints } = req.body;

        conn = await pool.getConnection();

        // Get current ticket
        const tickets = await conn.query(
            `SELECT * FROM tickets WHERE id = ?`,
            [id]
        );

        if (tickets.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Ticket not found"
            });
        }

        const projectId = tickets[0].project_id;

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

        // Build update query dynamically
        const updates = [];
        const values = [];

        if (title !== undefined) {
            if (!title.trim()) {
                return res.status(400).json({
                    status: "error",
                    message: "Title cannot be empty"
                });
            }
            updates.push("title = ?");
            values.push(title.trim());
        }

        if (description !== undefined) {
            updates.push("description = ?");
            values.push(description || null);
        }

        if (stageId !== undefined) {
            // Verify stage belongs to this project
            const stages = await conn.query(
                `SELECT id FROM stages WHERE id = ? AND project_id = ?`,
                [stageId, projectId]
            );

            if (stages.length === 0) {
                return res.status(400).json({
                    status: "error",
                    message: "Invalid stage for this project"
                });
            }

            updates.push("stage_id = ?");
            values.push(stageId);
        }

        if (assigneeId !== undefined) {
            if (assigneeId) {
                // Verify assignee is a project member
                const members = await conn.query(
                    `SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?`,
                    [projectId, assigneeId]
                );

                if (members.length === 0) {
                    return res.status(400).json({
                        status: "error",
                        message: "Assignee must be a project member"
                    });
                }
            }
            updates.push("assigned_to = ?");
            values.push(assigneeId || null);
        }

        if (priority !== undefined) {
            updates.push("priority = ?");
            values.push(priority);
        }

        if (storyPoints !== undefined) {
            updates.push("story_points = ?");
            values.push(storyPoints || null);
        }

        if (updates.length === 0) {
            return res.status(400).json({
                status: "error",
                message: "No fields to update"
            });
        }

        const currentTicket = tickets[0];
        const activities = [];

        // Track specific changes
        if (title !== undefined && title.trim() !== currentTicket.title) {
            activities.push(["UPDATED_TITLE", "title", currentTicket.title, title.trim()]);
        }
        if (description !== undefined && description !== currentTicket.description) {
            activities.push(["UPDATED_DESCRIPTION", "description", currentTicket.description, description]);
        }
        if (stageId !== undefined && stageId !== currentTicket.stage_id) {
            activities.push(["UPDATED_STAGE", "stage_id", currentTicket.stage_id, stageId]);
        }
        if (assigneeId !== undefined && assigneeId !== currentTicket.assigned_to) {
            activities.push(["UPDATED_ASSIGNEE", "assigned_to", currentTicket.assigned_to, assigneeId]);
        }
        if (priority !== undefined && priority !== currentTicket.priority) {
            activities.push(["UPDATED_PRIORITY", "priority", currentTicket.priority, priority]);
        }
        if (storyPoints !== undefined && storyPoints !== currentTicket.story_points) {
            activities.push(["UPDATED_STORY_POINTS", "story_points", currentTicket.story_points, storyPoints]);
        }

        // Update ticket
        values.push(id);
        await conn.query(
            `UPDATE tickets SET ${updates.join(", ")} WHERE id = ?`,
            values
        );

        // Insert activities
        if (activities.length > 0) {
            for (const [actionType, fieldName, oldValue, newValue] of activities) {
                await conn.query(
                    `INSERT INTO ticket_activities (ticket_id, user_id, action_type, field_name, old_value, new_value)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [id, req.user.id, actionType, fieldName, oldValue ? String(oldValue) : null, newValue ? String(newValue) : null]
                );
            }
        }

        // Fetch updated ticket
        const updated = await conn.query(
            `SELECT 
        t.*,
        u.full_name as assignee_name,
        u.email as assignee_email
       FROM tickets t
       LEFT JOIN users u ON t.assigned_to = u.id
       WHERE t.id = ?`,
            [id]
        );

        const ticket = updated[0];

        res.json({
            status: "success",
            data: {
                id: ticket.id,
                title: ticket.title,
                description: ticket.description,
                stageId: ticket.stage_id,
                assigneeId: ticket.assigned_to,
                assignee: ticket.assigned_to ? {
                    id: ticket.assigned_to,
                    fullName: ticket.assignee_name,
                    email: ticket.assignee_email
                } : null,
                priority: ticket.priority,
                storyPoints: ticket.story_points,
                projectId: ticket.project_id,
                createdBy: ticket.created_by,
                createdAt: ticket.created_at,
                updatedAt: ticket.updated_at
            }
        });

    } catch (error) {
        console.error("Update ticket error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Delete ticket
exports.deleteTicket = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        conn = await pool.getConnection();

        // Get ticket
        const tickets = await conn.query(
            `SELECT project_id, created_by FROM tickets WHERE id = ?`,
            [id]
        );

        if (tickets.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Ticket not found"
            });
        }

        const ticket = tickets[0];

        // Check if user has access (project member or ticket creator)
        const access = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR pm.user_id = ? OR ? = ?)`,
            [ticket.project_id, req.user.id, req.user.id, ticket.created_by, req.user.id]
        );

        if (access.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied"
            });
        }

        // Delete ticket
        await conn.query(`DELETE FROM tickets WHERE id = ?`, [id]);

        res.json({
            status: "success",
            message: "Ticket deleted successfully"
        });

    } catch (error) {
        console.error("Delete ticket error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Get ticket activities
exports.getTicketActivities = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        conn = await pool.getConnection();

        // Verify ticket exists
        const tickets = await conn.query(
            `SELECT project_id FROM tickets WHERE id = ?`,
            [id]
        );

        if (tickets.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Ticket not found"
            });
        }

        const projectId = tickets[0].project_id;

        // Check access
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

        // Fetch activities
        const activities = await conn.query(
            `SELECT 
        a.id,
        a.ticket_id,
        a.action_type,
        a.field_name,
        a.old_value,
        a.new_value,
        a.created_at,
        u.id as user_id,
        u.full_name as user_name,
        u.email as user_email
       FROM ticket_activities a
       JOIN users u ON a.user_id = u.id
       WHERE a.ticket_id = ?
       ORDER BY a.created_at DESC`,
            [id]
        );

        res.json({
            status: "success",
            data: activities.map(a => ({
                id: a.id,
                ticketId: a.ticket_id,
                actionType: a.action_type,
                fieldName: a.field_name,
                oldValue: a.old_value,
                newValue: a.new_value,
                createdAt: a.created_at,
                user: {
                    id: a.user_id,
                    fullName: a.user_name,
                    email: a.user_email
                }
            }))
        });

    } catch (error) {
        console.error("Get ticket activities error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Add a comment to a ticket
exports.addTicketComment = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        const { text } = req.body;

        if (!text || !text.trim()) {
            return res.status(400).json({
                status: "error",
                message: "Comment text is required"
            });
        }

        conn = await pool.getConnection();

        // Verify ticket exists
        const tickets = await conn.query(
            `SELECT project_id FROM tickets WHERE id = ?`,
            [id]
        );

        if (tickets.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Ticket not found"
            });
        }

        const projectId = tickets[0].project_id;

        // Check access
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

        // Insert comment
        const result = await conn.query(
            `INSERT INTO ticket_activities (ticket_id, user_id, action_type, new_value)
             VALUES (?, ?, 'COMMENT', ?)`,
            [id, req.user.id, text.trim()]
        );

        const activityId = Number(result.insertId);

        // Fetch inserted comment
        const comments = await conn.query(
            `SELECT 
        a.id,
        a.ticket_id,
        a.action_type,
        a.new_value,
        a.created_at,
        u.id as user_id,
        u.full_name as user_name,
        u.email as user_email
       FROM ticket_activities a
       JOIN users u ON a.user_id = u.id
       WHERE a.id = ?`,
            [activityId]
        );

        const a = comments[0];

        res.status(201).json({
            status: "success",
            data: {
                id: a.id,
                ticketId: a.ticket_id,
                actionType: a.action_type,
                newValue: a.new_value,
                createdAt: a.created_at,
                user: {
                    id: a.user_id,
                    fullName: a.user_name,
                    email: a.user_email
                }
            }
        });

    } catch (error) {
        console.error("Add ticket comment error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};
