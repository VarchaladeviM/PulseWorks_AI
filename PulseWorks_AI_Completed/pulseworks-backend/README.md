# PulseWorks Backend

Express 4 + MongoDB/Mongoose API for PulseWorks AI.

## Setup (Windows PowerShell)
1. Open terminal in `pulseworks-backend`.
2. Install packages: `npm install`
3. Copy `.env.example` to `.env` and set `MONGO_URI` to your MongoDB connection string. Keep `.env` private; never commit it.
4. Start development server: `npm run dev` (or `npm start`).
5. Health check: `http://localhost:5000/api/health`.

Set `CLIENT_ORIGIN` to the exact frontend origin, usually `http://localhost:5173`. For multiple allowed frontends, separate origins with commas.

## API routes
- GET, POST `/api/tasks`
- GET, PUT, DELETE `/api/tasks/:id`
- GET, POST `/api/users`
- GET, PUT, DELETE `/api/users/:id`
- GET `/api/health`

Task JSON example:
```json
{
  "title": "Build dashboard API",
  "description": "Create Express CRUD endpoints",
  "priority": "High",
  "status": "In Progress",
  "dueDate": "2026-12-10"
}
```

User JSON example:
```json
{"name":"Varchala","email":"varchala@example.com","password":"change-this-password"}
```

Passwords are hashed with bcrypt before storage and are never returned in API responses. Controllers use allowlisted fields rather than passing request bodies directly to MongoDB. This starter API does not yet implement login/JWT authorization; protect user-management routes before deploying publicly.
