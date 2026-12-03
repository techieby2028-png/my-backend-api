const request = require('supertest');
const app = require('../server');

describe('GET /', () => {
  it('should return server running message', async () => {
    const res = await request(app).get('/');
    expect(res.statusCode).toEqual(200);
    expect(res.text).toContain('Server is running');
  });
});