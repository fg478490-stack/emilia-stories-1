# Emilia Stories

A self-hostable, admin-managed multilingual audio novel website.

## Included
- Public story library with search, genre and Indian-language filters
- Story detail and episode listing
- HTML audio player and basic play counts
- Single admin account provisioned from environment variables
- Admin dashboard for story covers, descriptions and MP3/audio uploads
- SQLite database and local upload storage

## Requirements
- Node.js 20 or newer
- npm

## Run locally
1. Extract this project.
2. Copy `.env.example` to `.env`.
3. Set a long random `SESSION_SECRET`.
4. Set `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD`.
5. In the project folder run:

   ```bash
   npm install
   npm start
   ```

6. Open `http://localhost:3000`.
7. Select **Admin** to sign in and publish stories.

## Important before public launch
This is a working starter implementation, not yet a hardened commercial streaming service.
- Use HTTPS in production and set `NODE_ENV=production`.
- Use persistent disk or object storage for `data/` and `uploads/`. Ephemeral hosting filesystems will lose uploads/database data.
- Set upload limits and allowed MIME types appropriate to your hosting provider.
- Add backups, malware scanning, rate limiting, CSRF protection, password reset/recovery and monitoring before accepting public traffic.
- For multiple servers, use shared PostgreSQL and object storage instead of local SQLite/files.
- Add copyright/licensing checks and a takedown process. Upload only audio you own or are licensed to distribute.
- The current admin account is created on first start. Changing `ADMIN_PASSWORD` later does not automatically rotate an existing account password; implement a secure password-change flow before production.
- This project intentionally has no listener accounts or creator registration, per the requested admin-only model.

## Supported language options
Malayalam, Tamil, Hindi, Telugu, Kannada, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, Konkani, Kashmiri, Manipuri, Sanskrit and Other. Story text and titles accept Unicode.

## Storage
SQLite database: `data/emilia.sqlite`
Uploaded images/audio: `uploads/`
