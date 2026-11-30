# Deployment & Post-Cutover Verification Guide

## 1. Pre-Deployment Checklist
1. **Provision MongoDB** (MongoDB Atlas or managed MongoDB) and configure automated backups (`mongodump` / Atlas snapshots).
2. **Configure `server/.env`** from `server/.env.example`:
   - `NODE_ENV=production`
   - `PORT=5000` (or platform-assigned port)
   - `MONGODB_URI=<production-connection-string>`
   - `JWT_SECRET=<cryptographically-random-secret-at-least-32-chars>`
   - `CORS_ORIGIN=https://<your-frontend-domain>` (comma-separated if multiple)
3. **Deploy Backend First**:
   ```bash
   cd server
   npm ci --omit=dev
   npm run build
   npm start
   ```
4. **Verify Health Check**:
   ```bash
   curl https://<api-host>/health
   ```
   Expected response: `{"status":"ok","timestamp":"..."}`.

## 2. Post-Deployment Smoke Verification
Run the automated smoke test against the deployed backend URL:
```bash
cd server
BASE_URL=https://<api-host> npm run smoke
```
This verifies:
- `/health`
- Owner registration/login/profile (`/api/auth/register`, `/api/auth/me`)
- Menu & QR table reads (`/api/restaurants/:id/menu`, `/api/tables`)
- Customer order placement & tracking (`/api/restaurants/:id/orders`)
- Staff creation, login, & department item updates (`/api/staff`, `/api/auth/staff/login`)
- Order billing & `paid` transition (`/api/orders/:id/status`)
- Customer reviews & owner listing (`/api/restaurants/:id/reviews`, `/api/reviews`)
- Analytics & JSON export (`/api/analytics`, `/api/analytics/export`)
- Order history (`/api/orders/history`)

## 3. Monitoring & Rollback
- **Monitoring**:
  - Poll `GET /health` for uptime and database connectivity.
  - Monitor server logs (`morgan` + `[Error]` handler) for `4xx`/`5xx` spikes, Socket.IO disconnects, and MongoDB connection warnings.
- **Backup & Rollback**:
  - Keep the pre-cutover Firebase JSON export snapshot in secure backup storage during the post-cutover observation window.
  - Keep Firebase Realtime Database rules locked against normal frontend writes.
  - If a critical regression occurs, revert the static frontend deployment to the pre-cutover tag and restore the MongoDB snapshot if needed.
