const swaggerDocument = {
    openapi: '3.0.0',
    info: {
      title: 'My Backend API',
      version: '1.0.0',
      description: 'Express + PostgreSQL API with JWT access/refresh token rotation, RBAC, and task CRUD'
    },
    servers: [
      {
        url: 'https://my-backend-api-tvmg.onrender.com',
        description: 'Production server (Render)'
      },
      {
        url: 'http://localhost:3000',
        description: 'Local development server'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      },
      schemas: {
        UserRegister: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', example: 'user@example.com' },
            password: { type: 'string', example: 'password123' },
            role: { type: 'string', enum: ['user', 'admin'], example: 'user' }
          }
        },
        UserLogin: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', example: 'user@example.com' },
            password: { type: 'string', example: 'password123' }
          }
        },
        RefreshRequest: {
          type: 'object',
          required: ['refreshToken'],
          properties: {
            refreshToken: { type: 'string', example: 'your_refresh_token_here' }
          }
        },
        TaskInput: {
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string', example: 'Finish DBMS lab writeup' },
            completed: { type: 'boolean', example: false }
          }
        }
      }
    },
    paths: {
      '/': {
        get: {
          summary: 'Health check',
          responses: {
            200: { description: 'Server is running' }
          }
        }
      },
      '/users/register': {
        post: {
          summary: 'Register a new user',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/UserRegister' }
              }
            }
          },
          responses: {
            201: { description: 'User registered successfully' },
            400: { description: 'Validation error or duplicate email' }
          }
        }
      },
      '/users/login': {
        post: {
          summary: 'Login and receive access + refresh tokens',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/UserLogin' }
              }
            }
          },
          responses: {
            200: { description: 'Login successful' },
            401: { description: 'Invalid credentials' }
          }
        }
      },
      '/users/refresh': {
        post: {
          summary: 'Rotate refresh token and get a new access token',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RefreshRequest' }
              }
            }
          },
          responses: {
            200: { description: 'Token refreshed successfully' },
            401: { description: 'Invalid, expired, or revoked refresh token' }
          }
        }
      },
      '/users/logout': {
        post: {
          summary: 'Revoke a refresh token',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RefreshRequest' }
              }
            }
          },
          responses: {
            200: { description: 'Logged out successfully' }
          }
        }
      },
      '/users/profile': {
        get: {
          summary: 'Get current authenticated user profile',
          security: [{ bearerAuth: [] }],
          responses: {
            200: { description: 'Current user profile' },
            401: { description: 'Unauthorized' }
          }
        }
      },
      '/users': {
        get: {
          summary: 'List all users (Admin only)',
          security: [{ bearerAuth: [] }],
          responses: {
            200: { description: 'List of users' },
            403: { description: 'Forbidden' }
          }
        }
      },
      '/tasks': {
        get: {
          summary: 'List tasks with search and pagination',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
          ],
          responses: {
            200: { description: 'Paginated task list' },
            401: { description: 'Unauthorized' }
          }
        },
        post: {
          summary: 'Create a new task',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TaskInput' }
              }
            }
          },
          responses: {
            201: { description: 'Task created' },
            400: { description: 'Validation error' }
          }
        }
      },
      '/tasks/{id}': {
        put: {
          summary: 'Update a task by ID',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TaskInput' }
              }
            }
          },
          responses: {
            200: { description: 'Task updated' },
            404: { description: 'Task not found' }
          }
        },
        delete: {
          summary: 'Delete a task by ID',
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'integer' } }
          ],
          responses: {
            200: { description: 'Task deleted successfully' },
            404: { description: 'Task not found' }
          }
        }
      }
    }
  };
  
  module.exports = swaggerDocument;