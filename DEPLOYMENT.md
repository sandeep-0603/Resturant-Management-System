# Vercel Deployment & Post-Cutover Verification Guide

This project deploys cleanly as **two Vercel projects** from the same GitHub repository:
1. **Frontend Project** (Root Directory: `.`) — static HTML/CSS/JS + dashboard routes.
2. **Backend Project** (Root Directory: `server`) — Express.js + Mongoose + Socket.IO API.

---

## 1. GitHub Repository Preparation
Ensure all local changes are committed and `.env` files are ignored (`.gitignore` excludes `.env`, `server/.env`, `node_modules/`):
```powershell
git status
git add .
git commit -m "Prepare Smart Restaurant system for Vercel deployment"
git push origin main
```

---

## 2. Vercel Account Setup
1. Sign in at [https://vercel.com](https://vercel.com) with your GitHub account.
2. Grant Vercel access to your repository.

---

## 3. MongoDB Atlas Network Access
1. Open **MongoDB Atlas → Security → Network Access**.
2. Add IP Address `0.0.0.0/0` (Allow Access from Anywhere) so Vercel Serverless Functions can connect from dynamic IPs.
3. Keep your existing `MONGODB_URI` pointing to the `smart_restaurant` database (no schema or collection changes required).

---

## 4. Backend Vercel Project Creation (`server/`)
1. In Vercel, click **Add New → Project** and import your GitHub repository.
2. Set **Root Directory** to `server`.
3. **Framework Preset**: `Other` (Vercel uses `server/vercel.json` + `server/api/index.js`).
4. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `MONGODB_URI` = `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/smart_restaurant`
   - `JWT_SECRET` = `<your-32+-char-random-secret>`
   - `JWT_EXPIRES_IN` = `7d`
   - `CORS_ORIGIN` = `https://<your-frontend-project>.vercel.app`
   - *(Optional, for cross-instance Socket.IO)* `REDIS_URL` = `rediss://default:<password>@<upstash-host>:<port>`
5. In **Vercel Project Settings → Functions**, enable **Fluid Compute** if you are using persistent WebSocket / Socket.IO connections on Vercel Functions.
6. Click **Deploy** and note your backend URL (e.g. `https://smart-restaurant-api.vercel.app`).
7. Verify health:
   ```bash
   curl https://<your-backend-project>.vercel.app/health
   ```
   Expected: `{"status":"ok","db":"connected","timestamp":"..."}`.

---

## 5. Frontend Vercel Project Creation (`.`)
1. In Vercel, click **Add New → Project** and import the **same** GitHub repository again.
2. Leave **Root Directory** as `.` (repository root).
3. **Framework Preset**: `Other` (uses root `vercel.json`).
4. Add **Environment Variable**:
   - `API_BASE_URL` = `https://<your-backend-project>.vercel.app`
   *(During build, `vercel.json` writes `js/env.js` with `window.API_BASE_URL` so no production URL is hardcoded in source.)*
5. Click **Deploy** and note your frontend URL (e.g. `https://smart-restaurant-app.vercel.app`).

---

## 6. CORS Configuration
Once the frontend URL is finalized:
1. Confirm `CORS_ORIGIN` in the **Backend** Vercel project exactly matches your frontend origin (no trailing slash), e.g.:
   `https://smart-restaurant-app.vercel.app`
2. If you add a custom domain later, comma-separate both origins:
   `https://smart-restaurant-app.vercel.app,https://menu.yourdomain.com`
3. Redeploy the backend project after changing `CORS_ORIGIN`.

---

## 7. Socket.IO & Optional Redis Configuration
- **Client**: `js/api-client.js` configures Socket.IO with `transports: ['websocket', 'polling']`, exponential backoff reconnection, room resubscription on `connect`, and automatic MongoDB REST state refetch on reconnect (`customer-menu.js`, `dashboard/owner-dashboard.js`, `dashboard/staff-dashboard.js`).
- **Serverless Considerations**:
  - Standard serverless invocations have finite lifetimes and may scale across multiple instances.
  - **Recommended**: Enable **Vercel Fluid Compute** on the backend project and configure **Upstash Redis** (`REDIS_URL`) with `@socket.io/redis-adapter` + `redis` installed in `server/` if you expect concurrent multi-instance traffic:
    ```bash
    cd server
    npm install @socket.io/redis-adapter redis
    ```
  - **Fallback**: `customer-menu.js` automatically runs a lightweight 8s reconciliation poll only while `customerOrderSocket` is disconnected, ensuring customers never miss status updates even if a serverless socket disconnects.

---

## 8. Testing Production URLs
Run the automated smoke test against your deployed backend:
```bash
cd server
BASE_URL=https://<your-backend-project>.vercel.app npm run smoke
```
Manual browser checks on `https://<your-frontend-project>.vercel.app`:
1. Open `/dashboard` (redirects to `/dashboard/owner-dashboard.html`) and log in.
2. Open the **QR Code** tab and verify the generated customer URL uses your production Vercel domain.
3. Open the customer menu URL, add items to cart, place an order, and verify real-time updates as kitchen staff (`/dashboard/staff-dashboard.html`) accept/prepare/serve items.
4. Submit a customer review (`/review.html`) and verify it appears in the Owner Dashboard Reviews & Analytics tabs.

---

## 9. Redeployment After Code Changes
Every `git push` to `main` triggers automatic Vercel deployments for both projects.
To redeploy manually via CLI:
```bash
vercel --prod
```

---

## 10. Troubleshooting Common Errors
- **CORS error in browser**: Verify `CORS_ORIGIN` on the backend Vercel project matches the exact frontend `https://...vercel.app` origin (no trailing `/`), then redeploy the backend.
- **Frontend calls wrong API URL**: Verify `API_BASE_URL` is set on the **Frontend** Vercel project and redeploy so `js/env.js` is regenerated.
- **503 Database connection unavailable**: Check `MONGODB_URI` and confirm `0.0.0.0/0` is allowed in MongoDB Atlas Network Access.
- **Socket.IO events not arriving across instances**: Install `@socket.io/redis-adapter` + `redis` and set `REDIS_URL` in the backend Vercel project.

---

## 11. Rollback Procedure
1. In **Vercel Dashboard → Deployments**, select the previous healthy deployment for either Frontend or Backend and click **Promote to Production**.
2. Restore MongoDB Atlas from your scheduled Atlas snapshot if any data rollback is required.
