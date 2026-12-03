const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const path = require('path');
const authenticateToken = require(path.join(__dirname, '../middleware/auth'));
const authorizeRole = require(path.join(__dirname, '../middleware/authorize'));

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretkey';
const REFRESH_TOKEN_DAYS = 7;

function generateRefreshToken() {
  return crypto.randomBytes(64).toString('hex');
}

function getRefreshExpiryDate() {
  return new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
}

module.exports = (pool) => {
  const router = express.Router();

  // POST /users/register - Register a new user
  router.post('/register', [
    body('email').isEmail().withMessage('Invalid email format'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters long')
  ], async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { email, password, role } = req.body;
      const userRole = role === 'admin' ? 'admin' : 'user';

      const hashedPassword = await bcrypt.hash(password, 10);

      const result = await pool.query(
        'INSERT INTO users (email, password, role) VALUES ($1, $2, $3) RETURNING id, email, role, created_at',
        [email, hashedPassword, userRole]
      );

      res.status(201).json({
        message: 'User registered successfully',
        user: result.rows[0]
      });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(400).json({ error: 'Email already exists' });
      }
      next(err);
    }
  });

  // POST /users/login - Login user and issue access + refresh tokens
  router.post('/login', [
    body('email').isEmail().withMessage('Invalid email format'),
    body('password').notEmpty().withMessage('Password is required')
  ], async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { email, password } = req.body;

      const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      if (result.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const user = result.rows[0];
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '15m' }
      );

      const refreshToken = generateRefreshToken();
      const expiresAt = getRefreshExpiryDate();

      await pool.query(
        'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
        [user.id, refreshToken, expiresAt]
      );

      res.status(200).json({
        message: 'Login successful',
        token,
        refreshToken
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /users/refresh - Rotate refresh token and issue a new access token
  router.post('/refresh', [
    body('refreshToken').notEmpty().withMessage('Refresh token is required')
  ], async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const client = await pool.connect();
    try {
      const { refreshToken } = req.body;

      await client.query('BEGIN');

      const tokenResult = await client.query(
        `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked, u.email, u.role
         FROM refresh_tokens rt
         JOIN users u ON u.id = rt.user_id
         WHERE rt.token = $1`,
        [refreshToken]
      );

      if (tokenResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(401).json({ error: 'Invalid refresh token' });
      }

      const stored = tokenResult.rows[0];

      if (stored.revoked || new Date(stored.expires_at) < new Date()) {
        await client.query('ROLLBACK');
        return res.status(401).json({ error: 'Refresh token expired or revoked' });
      }

      // Revoke old refresh token (rotation)
      await client.query(
        'UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1',
        [stored.id]
      );

      const newRefreshToken = generateRefreshToken();
      const newExpiresAt = getRefreshExpiryDate();

      await client.query(
        'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
        [stored.user_id, newRefreshToken, newExpiresAt]
      );

      await client.query('COMMIT');

      const newAccessToken = jwt.sign(
        { id: stored.user_id, email: stored.email, role: stored.role },
        JWT_SECRET,
        { expiresIn: '15m' }
      );

      res.status(200).json({
        message: 'Token refreshed successfully',
        token: newAccessToken,
        refreshToken: newRefreshToken
      });
    } catch (err) {
      await client.query('ROLLBACK');
      next(err);
    } finally {
      client.release();
    }
  });

  // POST /users/logout - Revoke a refresh token
  router.post('/logout', [
    body('refreshToken').notEmpty().withMessage('Refresh token is required')
  ], async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const { refreshToken } = req.body;
      await pool.query(
        'UPDATE refresh_tokens SET revoked = TRUE WHERE token = $1',
        [refreshToken]
      );
      res.status(200).json({ message: 'Logged out successfully' });
    } catch (err) {
      next(err);
    }
  });

  // GET /users/profile - Current authenticated user profile
  router.get('/profile', authenticateToken, async (req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT id, email, role, created_at FROM users WHERE id = $1',
        [req.user.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.status(200).json(result.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // GET /users - Admin only: view all users
  router.get('/', authenticateToken, authorizeRole('admin'), async (req, res, next) => {
    try {
      const result = await pool.query('SELECT id, email, role, created_at FROM users');
      res.status(200).json(result.rows);
    } catch (err) {
      next(err);
    }
  });

  return router;
};