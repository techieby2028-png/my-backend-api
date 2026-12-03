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

describe('Tasks API Integration Tests', () => {
  let token;
  let createdTaskId;

  beforeAll(async () => {
    await pool.query('DELETE FROM tasks');
    await pool.query('DELETE FROM refresh_tokens');
    await pool.query('DELETE FROM users');

    await request(app)
      .post('/users/register')
      .send({
        email: 'taskuser@example.com',
        password: 'password123',
        role: 'user'
      });

    const loginRes = await request(app)
      .post('/users/login')
      .send({
        email: 'taskuser@example.com',
        password: 'password123'
      });

    token = loginRes.body.token;
  });

  afterAll(async () => {
    await pool.end();
  });

  test('GET /tasks - should reject unauthenticated requests', async () => {
    const res = await request(app).get('/tasks');
    expect(res.statusCode).toEqual(401);
  });

  test('POST /tasks - should reject empty task title with 400', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: '' });

    expect(res.statusCode).toEqual(400);
  });

  test('POST /tasks - should create a new task', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Finish DBMS lab writeup' });

    expect(res.statusCode).toEqual(201);
    expect(res.body).toHaveProperty('id');
    expect(res.body).toHaveProperty('title', 'Finish DBMS lab writeup');
    expect(res.body).toHaveProperty('completed', false);
    createdTaskId = res.body.id;
  });

  test('GET /tasks - should support search and pagination', async () => {
    const res = await request(app)
      .get('/tasks?search=DBMS&page=1&limit=5')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('tasks');
    expect(Array.isArray(res.body.tasks)).toBe(true);
    expect(res.body.tasks.length).toBeGreaterThanOrEqual(1);
  });

  test('PUT /tasks/:id - should update task title and completed status', async () => {
    const res = await request(app)
      .put(`/tasks/${createdTaskId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Finish DBMS lab writeup (reviewed)',
        completed: true
      });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('title', 'Finish DBMS lab writeup (reviewed)');
    expect(res.body).toHaveProperty('completed', true);
  });

  test('GET /tasks - should filter tasks by completed status', async () => {
    const res = await request(app)
      .get('/tasks?completed=true')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toEqual(200);
    expect(Array.isArray(res.body.tasks)).toBe(true);
    expect(res.body.tasks.some((task) => task.id === createdTaskId)).toBe(true);
  });

  test('DELETE /tasks/:id - should delete a task', async () => {
    const res = await request(app)
      .delete(`/tasks/${createdTaskId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('message', 'Task deleted successfully');
  });

  test('DELETE /tasks/:id - should return 404 for non-existent task', async () => {
    const res = await request(app)
      .delete(`/tasks/${createdTaskId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toEqual(404);
  });
});