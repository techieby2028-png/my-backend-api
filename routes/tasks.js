const express = require('express');
const { body, validationResult } = require('express-validator');
const path = require('path');
const authenticateToken = require(path.join(__dirname, '../middleware/auth'));

module.exports = (pool) => {
  const router = express.Router();

  // All task routes require authentication
  router.use(authenticateToken);

  // GET /tasks - Get all tasks with pagination, filtering, and search
  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user.id;
      let { page = 1, limit = 10, completed, search } = req.query;

      page = parseInt(page, 10);
      limit = parseInt(limit, 10);
      const offset = (page - 1) * limit;

      let query = 'SELECT * FROM tasks WHERE user_id = $1';
      const queryParams = [userId];
      let paramIndex = 2;

      if (completed !== undefined) {
        query += ` AND completed = $${paramIndex}`;
        queryParams.push(completed === 'true');
        paramIndex++;
      }

      if (search) {
        query += ` AND title ILIKE $${paramIndex}`;
        queryParams.push(`%${search}%`);
        paramIndex++;
      }

      query += ` ORDER BY id DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
      queryParams.push(limit, offset);

      const result = await pool.query(query, queryParams);

      const countQuery = 'SELECT COUNT(*) FROM tasks WHERE user_id = $1';
      const countResult = await pool.query(countQuery, [userId]);
      const totalTasks = parseInt(countResult.rows[0].count, 10);

      res.status(200).json({
        total: totalTasks,
        page,
        limit,
        totalPages: Math.ceil(totalTasks / limit),
        tasks: result.rows
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /tasks - Create a new task
  router.post('/', [
    body('title').notEmpty().withMessage('Title is required')
  ], async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { title } = req.body;
      const userId = req.user.id;

      const result = await pool.query(
        'INSERT INTO tasks (user_id, title) VALUES ($1, $2) RETURNING *',
        [userId, title]
      );

      res.status(201).json(result.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // PUT /tasks/:id - Update a task
  router.put('/:id', async (req, res, next) => {
    try {
      const { id } = req.params;
      const { title, completed } = req.body;
      const userId = req.user.id;

      const result = await pool.query(
        'UPDATE tasks SET title = COALESCE($1, title), completed = COALESCE(NULLIF($2::boolean, NULL), completed) WHERE id = $3 AND user_id = $4 RETURNING *',
        [title, completed, id, userId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Task not found' });
      }

      res.status(200).json(result.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // DELETE /tasks/:id - Delete a task
  router.delete('/:id', async (req, res, next) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const result = await pool.query(
        'DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING *',
        [id, userId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Task not found' });
      }

      res.status(200).json({ message: 'Task deleted successfully' });
    } catch (err) {
      next(err);
    }
  });

  return router;
};