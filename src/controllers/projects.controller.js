const pool = require("../config/db");

// Get all projects for authenticated user
exports.getProjects = async (req, res) => {
    let conn;
    try {
        conn = await pool.getConnection();

        // Get projects where user is a member or creator
        const projects = await conn.query(
            `SELECT DISTINCT 
        p.id,
        p.name,
        p.description,
        p.created_by,
        p.created_at,
        p.updated_at,
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count
       FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.created_by = ? OR pm.user_id = ?
       ORDER BY p.updated_at DESC`,
            [req.user.id, req.user.id]
        );

        res.json({
            status: "success",
            data: projects.map(p => ({
                id: p.id,
                name: p.name,
                description: p.description,
                createdBy: p.created_by,
                memberCount: p.member_count,
                createdAt: p.created_at,
                updatedAt: p.updated_at
            }))
        });

    } catch (error) {
        console.error("Get projects error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Get single project with stages
exports.getProject = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        conn = await pool.getConnection();

        // Get project details
        const projects = await conn.query(
            `SELECT p.*, 
        (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count
       FROM projects p
       WHERE p.id = ?`,
            [id]
        );

        if (projects.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Project not found"
            });
        }

        const project = projects[0];

        // Check if user has access to this project
        const access = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR pm.user_id = ?)`,
            [id, req.user.id, req.user.id]
        );

        if (access.length === 0) {
            return res.status(403).json({
                status: "error",
                message: "Access denied"
            });
        }

        // Get stages for this project
        const stages = await conn.query(
            `SELECT id, name, position
       FROM stages
       WHERE project_id = ?
       ORDER BY position ASC`,
            [id]
        );

        res.json({
            status: "success",
            data: {
                id: project.id,
                name: project.name,
                description: project.description,
                createdBy: project.created_by,
                memberCount: project.member_count,
                createdAt: project.created_at,
                updatedAt: project.updated_at,
                stages: stages.map(s => ({
                    id: s.id,
                    name: s.name,
                    position: s.position
                }))
            }
        });

    } catch (error) {
        console.error("Get project error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Create new project with stages
exports.createProject = async (req, res) => {
    let conn;
    try {
        const { name, description, stages = [] } = req.body;

        // Validation
        if (!name || !name.trim()) {
            return res.status(400).json({
                status: "error",
                message: "Project name is required"
            });
        }

        if (stages.length === 0) {
            return res.status(400).json({
                status: "error",
                message: "At least one stage is required"
            });
        }

        conn = await pool.getConnection();
        await conn.beginTransaction();

        // Create project
        const projectResult = await conn.query(
            `INSERT INTO projects (name, description, created_by)
       VALUES (?, ?, ?)`,
            [name.trim(), description || null, req.user.id]
        );

        const projectId = Number(projectResult.insertId);

        // Add creator as project member with ADMIN role
        await conn.query(
            `INSERT INTO project_members (project_id, user_id, role)
       VALUES (?, ?, 'ADMIN')`,
            [projectId, req.user.id]
        );

        // Create stages
        for (let i = 0; i < stages.length; i++) {
            const stage = stages[i];
            if (stage.name && stage.name.trim()) {
                await conn.query(
                    `INSERT INTO stages (project_id, name, position)
           VALUES (?, ?, ?)`,
                    [projectId, stage.name.trim(), i]
                );
            }
        }

        await conn.commit();

        // Fetch created project with stages
        const createdProject = await conn.query(
            `SELECT * FROM projects WHERE id = ?`,
            [projectId]
        );

        const createdStages = await conn.query(
            `SELECT id, name, position FROM stages WHERE project_id = ? ORDER BY position`,
            [projectId]
        );

        res.status(201).json({
            status: "success",
            data: {
                id: projectId,
                name: createdProject[0].name,
                description: createdProject[0].description,
                createdBy: createdProject[0].created_by,
                memberCount: 1,
                createdAt: createdProject[0].created_at,
                updatedAt: createdProject[0].updated_at,
                stages: createdStages.map(s => ({
                    id: s.id,
                    name: s.name,
                    position: s.position
                }))
            }
        });

    } catch (error) {
        if (conn) await conn.rollback();
        console.error("Create project error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Update project
exports.updateProject = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        const { name, description, stages = [] } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                status: "error",
                message: "Project name is required"
            });
        }

        conn = await pool.getConnection();
        await conn.beginTransaction();

        // Check if user is project creator or admin member
        const access = await conn.query(
            `SELECT 1 FROM projects p
       LEFT JOIN project_members pm ON p.id = pm.project_id
       WHERE p.id = ? AND (p.created_by = ? OR (pm.user_id = ? AND pm.role = 'ADMIN'))`,
            [id, req.user.id, req.user.id]
        );

        if (access.length === 0) {
            await conn.rollback();
            return res.status(403).json({
                status: "error",
                message: "Access denied. Only project admins can update projects."
            });
        }

        // Update project details
        await conn.query(
            `UPDATE projects 
       SET name = ?, description = ?
       WHERE id = ?`,
            [name.trim(), description || null, id]
        );

        // --- Stage Synchronization ---
        if (stages.length > 0) {
            // 1. Get existing stages
            const existingStages = await conn.query(
                `SELECT id FROM stages WHERE project_id = ?`,
                [id]
            );
            const existingStageIds = existingStages.map(s => Number(s.id));
            const providedStageIds = stages.filter(s => s.id).map(s => Number(s.id));

            console.log(`Syncing project ${id}: Existing IDs [${existingStageIds}], Provided IDs [${providedStageIds}]`);

            // 2. Identify stages to delete
            const stagesToDelete = existingStageIds.filter(eid => !providedStageIds.includes(eid));

            for (const stageId of stagesToDelete) {
                // Check if stage has tickets
                const ticketCount = await conn.query(
                    `SELECT COUNT(*) as count FROM tickets WHERE stage_id = ?`,
                    [stageId]
                );

                if (ticketCount[0].count > 0) {
                    await conn.rollback();
                    return res.status(400).json({
                        status: "error",
                        message: `Cannot delete stage (ID: ${stageId}) because it contains tickets. Please move or delete the tickets first.`
                    });
                }

                // Delete the empty stage
                await conn.query(`DELETE FROM stages WHERE id = ?`, [stageId]);
            }

            // 3. Update or Insert stages
            for (let i = 0; i < stages.length; i++) {
                const stage = stages[i];
                const stageName = stage.name.trim();

                if (stage.id) {
                    // Update existing stage
                    await conn.query(
                        `UPDATE stages SET name = ?, position = ? WHERE id = ? AND project_id = ?`,
                        [stageName, i, stage.id, id]
                    );
                } else {
                    // Insert new stage
                    await conn.query(
                        `INSERT INTO stages (project_id, name, position) VALUES (?, ?, ?)`,
                        [id, stageName, i]
                    );
                }
            }
        }

        await conn.commit();

        // Fetch updated project with stages
        const updated = await conn.query(
            `SELECT * FROM projects WHERE id = ?`,
            [id]
        );

        const updatedStages = await conn.query(
            `SELECT id, name, position FROM stages WHERE project_id = ? ORDER BY position`,
            [id]
        );

        res.json({
            status: "success",
            data: {
                id: updated[0].id,
                name: updated[0].name,
                description: updated[0].description,
                createdBy: updated[0].created_by,
                createdAt: updated[0].created_at,
                updatedAt: updated[0].updated_at,
                stages: updatedStages.map(s => ({
                    id: s.id,
                    name: s.name,
                    position: s.position
                }))
            }
        });

    } catch (error) {
        if (conn) await conn.rollback();
        console.error("Update project error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};

// Delete project
exports.deleteProject = async (req, res) => {
    let conn;
    try {
        const { id } = req.params;
        conn = await pool.getConnection();

        // Check if user is project creator
        const projects = await conn.query(
            `SELECT created_by FROM projects WHERE id = ?`,
            [id]
        );

        if (projects.length === 0) {
            return res.status(404).json({
                status: "error",
                message: "Project not found"
            });
        }

        if (projects[0].created_by !== req.user.id) {
            return res.status(403).json({
                status: "error",
                message: "Access denied. Only project creator can delete projects."
            });
        }

        // Delete project (cascade will delete stages, tickets, members)
        await conn.query(`DELETE FROM projects WHERE id = ?`, [id]);

        res.json({
            status: "success",
            message: "Project deleted successfully"
        });

    } catch (error) {
        console.error("Delete project error:", error);
        res.status(500).json({
            status: "error",
            message: error.message
        });
    } finally {
        if (conn) conn.release();
    }
};
