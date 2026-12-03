require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { Pool } = require('pg');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require(path.join(__dirname, 'swagger'));

const app = express();

// Security & parsing middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*'
}));
app.use(express.json({ limit: '1mb' }));

// Database connection pool (prefers connection strings from .env when set)
const isTest = process.env.NODE_ENV === 'test';
const connectionString = isTest
  ? process.env.TEST_DATABASE_URL
  : process.env.DATABASE_URL;

const pool = connectionString
  ? new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false }
    })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      database: isTest ? 'my_backend_test' : (process.env.DB_NAME || 'raisha'),
      user: process.env.DB_USER || process.env.USER,
      password: process.env.DB_PASSWORD || ''
    });

// Root health check route
app.get('/', (req, res) => {
  res.status(200).send('Server is running');
});

// Swagger API docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Import and mount routes
const userRoutes = require(path.join(__dirname, 'routes/users'))(pool);
const taskRoutes = require(path.join(__dirname, 'routes/tasks'))(pool);

app.use('/users', userRoutes);
app.use('/tasks', taskRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global Error Handler Middleware
const errorHandler = require(path.join(__dirname, 'middleware/errorHandler'));
app.use(errorHandler);

// Start server if not running tests
if (!isTest) {
  const PORT = process.env.PORT || 3000;
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
  });

  process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => {
      pool.end().catch(() => {});
      process.exit(0);
    });
  });
}
module.exports = app;