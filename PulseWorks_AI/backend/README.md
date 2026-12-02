# PulseWorks Backend

Express + MongoDB backend for PulseWorks AI.

## Setup

1. Open a terminal in this `pulseworks-backend` folder.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `MONGO_URI`, `CLIENT_ORIGIN`, and the three Cloudinary credentials in `.env`.
5. Run `npm run dev`.

Never commit or share `.env`. Keep Cloudinary API secret private.

## Task attachment upload

- Method: `POST`
- URL: `http://localhost:5000/api/tasks/TASK_ID/attachments`
- Postman Body: `form-data`
- Key: `attachment` (change key type from Text to **File**)
- Value: choose a JPEG, PNG, WEBP, or GIF image up to **5 MB**.
- The API validates the MIME type and file signature, uploads through Cloudinary over its secure API, and stores Cloudinary's `secure_url`, `public_id`, file name, MIME type, and size in the task's `attachments` array in MongoDB.

Example success response contains `data.attachment.url` beginning with `https://`.

## Existing routes

- `GET /api/health`
- `GET /api/tasks`
- `POST /api/tasks`
- `GET /api/tasks/:id`
- `PUT /api/tasks/:id`
- `DELETE /api/tasks/:id`
- `POST /api/tasks/:id/attachments`
- `GET /api/users`
- `POST /api/users`
- `GET /api/users/:id`
- `PUT /api/users/:id`
- `DELETE /api/users/:id`
