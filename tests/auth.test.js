const request = require('supertest');
const app = require('../server');
const { Pool } = require('pg');

const pool = process.env.TEST_DATABASE_URL
  ? new Pool({ connectionString: process.env.TEST_DATABASE_URL })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      database: 'my_backend_test',
      user: process.env.DB_USER || process.env.USER,
      password: process.env.DB_PASSWORD || ''
    });

beforeAll(async () => {
  await pool.query('DELETE FROM refresh_tokens');
  await pool.query('DELETE FROM tasks');
  await pool.query('DELETE FROM users');
});

afterAll(async () => {
  await pool.end();
});

describe('User Authentication & RBAC Integration Tests', () => {
  let regularUserToken;
  let regularRefreshToken;
  let adminUserToken;

  test('POST /users/register - should register a regular user successfully', async () => {
    const res = await request(app)
      .post('/users/register')
      .send({
        email: 'user@example.com',
        password: 'password123',
        role: 'user'
      });

    expect(res.statusCode).toEqual(201);
    expect(res.body).toHaveProperty('message', 'User registered successfully');
    expect(res.body.user).toHaveProperty('email', 'user@example.com');
    expect(res.body.user).toHaveProperty('role', 'user');
  });

  test('POST /users/register - should reject duplicate email with 400', async () => {
    const res = await request(app)
      .post('/users/register')
      .send({
        email: 'user@example.com',
        password: 'password123',
        role: 'user'
      });

    expect(res.statusCode).toEqual(400);
    expect(res.body).toHaveProperty('error', 'Email already exists');
  });

  test('POST /users/register - should register an admin user successfully', async () => {
    const res = await request(app)
      .post('/users/register')
      .send({
        email: 'admin@example.com',
        password: 'password123',
        role: 'admin'
      });

    expect(res.statusCode).toEqual(201);
    expect(res.body.user).toHaveProperty('role', 'admin');
  });

  test('POST /users/login - should reject wrong password with 401', async () => {
    const res = await request(app)
      .post('/users/login')
      .send({
        email: 'user@example.com',
        password: 'wrongpassword'
      });

    expect(res.statusCode).toEqual(401);
    expect(res.body).toHaveProperty('error', 'Invalid email or password');
  });

  test('POST /users/login - should login regular user and return access + refresh tokens', async () => {
    const res = await request(app)
      .post('/users/login')
      .send({
        email: 'user@example.com',
        password: 'password123'
      });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('refreshToken');
    regularUserToken = res.body.token;
    regularRefreshToken = res.body.refreshToken;
  });

  test('POST /users/login - should login admin user and return JWT token', async () => {
    const res = await request(app)
      .post('/users/login')
      .send({
        email: 'admin@example.com',
        password: 'password123'
      });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('token');
    adminUserToken = res.body.token;
  });

  test('GET /users/profile - should access protected profile route with a valid token', async () => {
    const res = await request(app)
      .get('/users/profile')
      .set('Authorization', `Bearer ${regularUserToken}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('email', 'user@example.com');
  });

  test('POST /users/refresh - should rotate refresh token and return new tokens', async () => {
    const oldToken = regularRefreshToken;
    const res = await request(app)
      .post('/users/refresh')
      .send({ refreshToken: oldToken });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('refreshToken');
    expect(res.body.refreshToken).not.toEqual(oldToken);

    // Reusing the rotated token should be rejected
    const reuseRes = await request(app)
      .post('/users/refresh')
      .send({ refreshToken: oldToken });

    expect(reuseRes.statusCode).toEqual(401);

    regularUserToken = res.body.token;
    regularRefreshToken = res.body.refreshToken;
  });

  test('POST /users/logout - should revoke refresh token', async () => {
    const res = await request(app)
      .post('/users/logout')
      .send({ refreshToken: regularRefreshToken });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('message', 'Logged out successfully');

    const afterLogoutRes = await request(app)
      .post('/users/refresh')
      .send({ refreshToken: regularRefreshToken });

    expect(afterLogoutRes.statusCode).toEqual(401);
  });

  test('GET /users - should forbid regular user from accessing admin route', async () => {
    const res = await request(app)
      .get('/users')
      .set('Authorization', `Bearer ${regularUserToken}`);

    expect(res.statusCode).toEqual(403);
    expect(res.body).toHaveProperty('error', 'Access forbidden: Insufficient permissions');
  });

  test('GET /users - should allow admin user to access all users list', async () => {
    const res = await request(app)
      .get('/users')
      .set('Authorization', `Bearer ${adminUserToken}`);

    expect(res.statusCode).toEqual(200);
    expect(Array.isArray(res.body)).toBeTruthy();
    expect(res.body.length).toBeGreaterThanOrEqual(2);
  });
});