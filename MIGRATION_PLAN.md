# Firebase to Node.js/Express/MongoDB Migration Plan

## 1. Scope and Migration Goal

Replace Firebase Realtime Database and direct browser-side writes with a Node.js, Express.js, Mongoose, MongoDB, JWT, and Socket.IO backend while preserving the existing customer and owner-dashboard UI and behavior.

The migration will use a phased, strangler-style cutover:

- Keep existing UI markup and CSS unchanged unless an API integration requires a script change.
- Freeze and document the behavior of the customer menu, cart, checkout, tracking, owner dashboard, billing, and staff management screens.
- Introduce MongoDB-backed REST APIs beside the existing Firebase implementation.
- Switch frontend modules to API calls one domain at a time.
- Remove Firebase only after migration verification passes.
- Add staff authentication and role/department-based order workflows after core data and owner flows are stable.

This plan does not require moving existing frontend files into a `client/` directory. Keeping the current paths reduces broken links and avoids unnecessary UI changes.

## 2. Existing Application Summary

### Frontend

- Plain HTML, CSS, and browser JavaScript; no frontend framework or build step.
- `index.html` and `customer-menu.js`: restaurant menu, category/type filters, session cart, checkout, table validation, order placement, and order-status tracking.
- `review.html` and `review.js`: star rating and feedback submission, with last-order information read from `sessionStorage`.
- `dashboard/owner-dashboard.html`, CSS, and JS: single-page owner dashboard with Orders, Tables, Billing, Menu, QR Code, Settings, Reviews, Analytics, Staff, and Order History sections.
- `dashboard/staff-management.js`: existing Firebase-backed staff records and salary-management UI.
- `dashboard/order-history.js`: date-range order history using Firebase listeners.
- Chart.js is used for dashboard revenue and item analytics.
- The current QR flow identifies a restaurant from a `restaurant` URL parameter or `sessionStorage`.

### Existing Owner Features

- Signup/login/password reset and OTP-based verification flows.
- Current 24-hour order view and status updates.
- Confirm, deliver, and mark-paid order actions.
- Billing view and printable bill.
- Table add/delete/free actions.
- Menu add/edit/delete/availability/image actions.
- Restaurant settings and password changes.
- Review viewing and average-rating calculations.
- Revenue/item analytics and JSON report export.
- Staff CRUD, search/filter, salary tracking, and active/inactive status.
- Order-history date filtering.

### Existing Customer Features

- Menu browsing and filtering.
- Add, increase, decrease, and remove cart items.
- Tax calculation at 5%.
- Table-number validation.
- Special instructions.
- Order placement.
- Success confirmation.
- Firebase order-status tracking.
- Rating and feedback submission.

## 3. Firebase Services and Data Usage

### Firebase SDK Usage

- Firebase App Compat SDK 8.10.1.
- Firebase Realtime Database Compat SDK 8.10.1.
- Firebase Authentication is **not** used.
- Firebase Storage is **not** used.
- Firebase Hosting and Cloud Functions are **not** required by the existing code.

### Realtime Database Paths

| Path | Usage |
|---|---|
| `restaurants/{restaurantId}` | Owner account, restaurant settings, and nested staff records |
| `restaurants` | Owner lookup by email/phone during auth |
| `menus/{restaurantId}/items` | Customer menu and dashboard menu CRUD |
| `orders/{restaurantId}` | Order placement, owner updates, analytics, history, and tracking |
| `tables/{restaurantId}` | Table list and table status |
| `feedbacks/{restaurantId}` | Customer reviews |
| `analytics/{restaurantId}/summary` | Cached analytics summary |

### Firebase Authentication Risks

The current owner password is Base64-encoded, not hashed. OTP codes are randomly generated and held in `sessionStorage`. The existing dashboard checks credentials in browser code, so Firebase data access is not a reliable authorization boundary.

## 4. Current REST API Implementation

The `server/` application is already partially implemented.

It currently includes:

- Express application setup in `server/server.js`.
- MongoDB and environment configuration.
- Mongoose models for Restaurant, User, MenuItem, Order, Table, and Review.
- Owner registration/login/profile routes.
- Staff login route.
- Owner-only staff CRUD routes.
- Public and owner-only menu routes.
- Owner-only table routes.
- bcrypt password hashing and JWT utilities.
- Jest/Supertest tests using MongoDB Memory Server.

The backend is **not complete**. Missing or incomplete areas include:

- Public restaurant lookup/settings routes.
- Complete order controllers and routes.
- Review controllers and routes.
- Analytics controllers and routes.
- Server-side order-history endpoints.
- Socket.IO server setup and event rooms.
- Role/permission middleware for staff operations beyond owner-only checks.
- Department-based order routing.
- Staff dashboard UI.
- Frontend API integration.
- Standard validation and global rate limiting.

## 5. Staff Account Feature

The target staff model will remain separate from owner credentials:

- Owner: full restaurant access.
- Staff: role and department from `chef`, `cook`, `waiter`, `cashier`, `bartender`, `host`, `delivery`, or `cleaner`.
- Staff departments: Indian, Chinese, Continental, Desserts, Beverages, Snacks, General, or Service.
- Staff login uses phone and password and returns a JWT containing user ID, role, department, and restaurant ID.
- Owner-only staff creation and management remain restaurant-scoped.
- Staff operations must verify restaurant ownership and department on every request.
- Order items will carry menu snapshots and department/status fields.
- Chef/cook/bartender views can operate on department queues.
- Waiter/host views can update served-state items assigned to service.
- Cashier can view billing and mark paid.
- Delivery staff can update delivery status where applicable.

The UI decision is not to be committed until implementation approval: either a separate staff HTML page or role-aware tabs in the existing dashboard. The migration plan preserves the existing dashboard UI and does not assume a replacement design.

## 6. Migration Risks and Controls

| Risk | Impact | Control |
|---|---|---|
| Restaurant ID shape changes from Firebase string keys to MongoDB ObjectIds | Breaks QR URLs and all frontend lookups | Add stable restaurant slugs/tokens and an explicit API contract; support a compatibility identifier during cutover |
| Data not migrated exactly | Lost accounts, menu, orders, tables, or reviews | Export Firebase JSON, normalize it, validate counts and checksums, and keep a verified backup |
| Password migration | Existing Base64 passwords cannot be safely transformed | Require a password reset for migrated owners; never import reversible Base64 strings as passwords |
| Firebase Realtime listeners become HTTP polling or stale data | Lost real-time UX | Use Socket.IO for order/menu/table events and refetch canonical API data on reconnect |
| Order status semantics differ | Invalid transitions and billing inconsistencies | Centralize server-side allowed transitions and enforce them for owner/staff roles |
| Table status races | Multiple orders can occupy the same table incorrectly | Derive or atomically update table occupancy within order transactions |
| Staff cross-restaurant access | Unauthorized data mutation | Enforce both JWT restaurant ID and database filters on every staff/owner query |
| Base64 menu images | Large MongoDB documents and slow reads | Freeze current behavior initially; add file/object-storage migration later if approved |
| Browser XSS | Unsafe names, notes, and review text | Escape dynamic HTML and use server-side validation/sanitization |
| Direct browser API calls | Leaked or client-forged JWTs/roles | Store short-lived JWTs as appropriate for the existing static frontend and require bearer auth on protected APIs |
| Socket rooms are too broad | Staff/owner privacy leaks | Join rooms only after JWT authentication and only in `{restaurantId, department}` combinations |
| CORS or JWT configuration | Broken cross-origin behavior | Configure an explicit allowed-origin list for local and production hosts |
| Partial cutover leaves two sources of truth | Divergent orders/menu/tables | Use one backend for writes during cutover and disable Firebase writes as each domain is switched |
| Existing static app lacks build tooling | Fragile API integration and duplicated helpers | Add a small shared `client/js/api-client.js` or keep the existing same-origin style as a minimal shared fetch wrapper |

## 7. Key Compatibility Decisions

Before implementation starts, these choices must be confirmed:

1. MongoDB deployment: local MongoDB or MongoDB Atlas.
2. OTP delivery: keep demo OTP behavior or add email/SMS delivery.
3. Image storage: retain Base64 initially or add server-side upload/storage.
4. Staff dashboard: separate staff page or role-aware existing owner dashboard.
5. JWT storage: continue session storage or use a safer auth storage pattern appropriate to deployment.
6. Migration cutover: preserve Firebase as read-only fallback for a limited period or stop Firebase writes immediately after each domain is verified.

## 7.1 Approved Implementation Conventions

1. **Restaurant-scoped public routes** use the restaurant ID in the URL:
   - `/api/restaurants/:restaurantId/menu`
   - `/api/restaurants/:restaurantId/tables`
   - `/api/restaurants/:restaurantId/orders`
   - `/api/restaurants/:restaurantId/reviews`
2. **Authenticated owner/staff routes** use `/api` resources and derive the restaurant ID exclusively from the verified JWT claims.
   - Owner routes use `/api/staff`, `/api/menu`, `/api/tables`, `/api/orders`, and `/api/analytics`.
   - Staff routes use `/api/staff/orders`.
   - The authenticated restaurant ID is never accepted as a trust boundary from a request body or query string.
3. **Restaurant isolation** is mandatory for every database operation:
   - Owner JWT payload identifies the restaurant; owner queries filter by `restaurant: req.user.id`.
   - Staff JWT payload identifies the restaurant and department; staff queries filter by both `restaurant: req.user.restaurantId` and the applicable department.
   - Resource IDs are always combined with the JWT-derived restaurant ID in `findOne`, `findOneAndUpdate`, and `findOneAndDelete` filters.
4. **Order items** have independent workflow status fields:
   - `pending`, `accepted`, `preparing`, `ready`, and `served`.
   - Each item also stores `department`, optional `assignedTo`, and status timestamps.
   - Item status transitions are separate from the aggregate order status.

## 8. Phase-by-Phase Implementation Plan

### Phase 0 — Baseline and Migration Preparation

Goal: create a reliable baseline and stop accidental changes to existing behavior.

Tasks:

- Export Firebase data for restaurants, menus, tables, orders, feedback, staff, and analytics.
- Record fixture screenshots, API-independent UI behavior, and sample Firebase records.
- Create migration and validation scripts outside existing source modules where possible.
- Verify existing pages run unchanged from the current paths.
- Confirm `.env`, MongoDB connection, JWT secret, CORS origins, and test database configuration.
- Run existing Jest/Supertest suites.
- Add `.gitignore` if absent and remove no source files yet.

Validation gate:

- Existing customer/menu/dashboard pages render.
- Existing auth tests and Phase 2 tests pass.
- Firebase export is complete and record counts are documented.

Files created:

- `.gitignore`
- `MIGRATION_PLAN.md`
- `server/scripts/export-firebase-data.*` (implementation phase)
- `server/scripts/validate-migration.*` (implementation phase)
- `server/tests/migration-data.test.js` (implementation phase)

Files modified:

- `server/.env.example`
- `server/config/config.js`
- `server/config/db.js`
- `server/package.json` only if missing migration/validation dependencies are required

Files not changed:

- Existing HTML/CSS/JS UI files
- `firebase-config.js`

### Phase 1 — Authentication and Core Data Cutover

Goal: establish owner/staff auth and MongoDB tenant isolation.

Tasks:

- Review and harden the existing Restaurant and User models.
- Keep owner-only signup/login/me behavior, but remove Base64 password dependencies.
- Migrated accounts will use password reset rather than importing reversible Base64 strings.
- Add protected `/api/auth/logout` behavior if the deployment requires server-side revocation.
- Add password-reset endpoints and token storage only after migration approval.
- Standardize JWT payload and ensure it includes owner or staff role and restaurant ID.
- Add `requireRole` and `requirePermission` middleware.
- Enforce tenant filters for every restaurant-scoped operation.
- Seed one or more restaurants and menu datasets from migration/export scripts.

Validation gate:

- Owner registration/login/me work.
- Staff login/active-status checks work.
- Owner cannot access another restaurant.
- Staff cannot access owner-only endpoints.
- Password hashes are never returned.

Files modified:

- `server/models/Restaurant.js`
- `server/models/User.js`
- `server/controllers/auth.controller.js`
- `server/controllers/staff.controller.js`
- `server/routes/auth.routes.js`
- `server/routes/staff.routes.js`
- `server/middleware/auth.middleware.js`
- `server/utils/auth.js`
- `server/server.js`
- `server/tests/auth.test.js`
- `server/tests/phase2.test.js`

Files created:

- `server/middleware/rbac.middleware.js`
- `server/middleware/validate.middleware.js`
- `server/middleware/error.middleware.js`
- `server/routes/restaurant.routes.js`
- `server/controllers/restaurant.controller.js`
- `server/utils/seed.js`
- `server/tests/rbac.test.js`

### Phase 2 — Restaurant, Menu, Tables, and Shared API Client

Goal: replace menu/table reads and owner CRUD.

Tasks:

- Implement public restaurant lookup and settings endpoints.
- Normalize MongoDB menu records to the existing menu shape.
- Add menu create/update/delete/availability routes.
- Add public table reads by restaurant.
- Rework table routes for tenant isolation and soft-delete behavior.
- Add a shared browser API helper.
- Update customer menu loading and table loading to use REST APIs.
- Update owner menu and table tabs to use REST APIs.
- Add Socket.IO menu/table updates only after the API contract is stable.

Validation gate:

- Customer sees seeded and owner-created menu items.
- Customer filters and available-state behavior remain unchanged.
- Owner menu CRUD works.
- Valid and invalid table numbers behave consistently.
- No direct menu/table Firebase writes remain in migrated frontend modules.

Files created:

- `client/js/api-client.js` only if frontend remains at current root? (Alternative: `js/api-client.js`)
- `server/routes/restaurant.routes.js`
- `server/routes/order.routes.js`
- `server/routes/table.routes.js` already exists
- `server/tests/menu.test.js`
- `server/tests/table.test.js`

Files modified:

- `customer-menu.js`
- `dashboard/owner-dashboard.js`
- `server/server.js`
- `server/routes/menu.routes.js`
- `server/controllers/menu.controller.js`
- `server/routes/table.routes.js`
- `server/controllers/table.controller.js`
- `server/models/MenuItem.js`
- `server/models/Table.js`

Files replaced if a final cutover removes fallback code:

- `firebase-config.js`

### Phase 3 — Orders, Checkout, Billing, and Real-Time Updates

Goal: migrate order placement, status tracking, billing, and live notifications.

Tasks:

- Implement order creation using MongoDB menu/table lookups.
- Do not trust browser-calculated totals: recalculate subtotal, tax, and total server-side.
- Atomically validate table and mark occupied/occupied state.
- Create order-item snapshots for menu name, price, quantity, category, and instructions.
- Implement owner and staff order queries with filters.
- Implement allowed order-state transitions.
- Add real-time order events and restaurant-scoped rooms.
- Update customer checkout and order tracking.
- Update owner order and billing tabs.
- Implement paid, delivered, served, preparing, and ready actions according to role.

Validation gate:

- Customer cart and UI remain unchanged.
- Server totals match UI totals.
- Invalid or reused table requests are handled consistently.
- Owner sees a new order without refresh.
- Customer status tracking updates through REST and Socket.IO.
- Invalid status transitions are rejected.

Files created:

- `server/routes/order.routes.js`
- `server/controllers/order.controller.js`
- `server/services/order.service.js`
- `server/services/socket.service.js`
- `server/socket/index.js`
- `server/tests/order.test.js`
- `server/tests/billing.test.js`

Files modified:

- `customer-menu.js`
- `index.html`
- `dashboard/owner-dashboard.js`
- `dashboard/owner-dashboard.html`
- `server/models/Order.js`
- `server/models/Table.js`
- `server/server.js`
- `server/package.json`

### Phase 4 — Staff Accounts and Staff Dashboard

Goal: add authenticated department-based staff workflows.

Tasks:

- Complete staff account creation fields and password reset.
- Add role/department/permission checks.
- Map menu categories to departments; allow restaurant-configurable mapping.
- Route order items to department queues.
- Add staff order list and item-status endpoints.
- Restrict staff to their restaurant and department.
- Add staff-specific dashboard UI only after selecting the UI approach.
- Join staff to restaurant/department Socket.IO rooms after JWT verification.
- Test chef, waiter, cashier, and bartender actions separately.

Validation gate:

- Owner creates staff and credentials.
- Staff login returns correct role/department.
- Each role sees only permitted orders/actions.
- Cross-department and cross-restaurant access is rejected.
- Existing staff-management tab continues to work for owners.

Files created:

- `dashboard/staff-dashboard.html`
- `dashboard/staff-dashboard.css`
- `dashboard/staff-dashboard.js`
- `server/routes/permission.routes.js` only if settings expose permissions
- `server/tests/staff-order.test.js`

Files modified:

- `dashboard/staff-management.js`
- `dashboard/owner-dashboard.html`
- `dashboard/owner-dashboard.js`
- `server/models/User.js`
- `server/models/Order.js`
- `server/controllers/staff.controller.js`
- `server/routes/staff.routes.js`
- `server/routes/order.routes.js`
- `server/services/order.service.js`
- `server/middleware/rbac.middleware.js`

### Phase 5 — Reviews, Analytics, Settings, and Order History

Goal: migrate all remaining dashboard data domains.

Tasks:

- Add review submission/list/moderation endpoints.
- Update review submission.
- Compute analytics from MongoDB orders rather than storing stale summaries.
- Keep JSON export behavior.
- Implement restaurant settings.
- Implement date-range/pagination order history.
- Replace dashboard Firebase listeners.

Validation gate:

- Customer review appears in owner dashboard.
- Analytics totals match migrated order records.
- Export remains usable in the existing format.
- Settings and restaurant header preserve existing values.
- History date filters preserve existing behavior.

Files created:

- `server/routes/review.routes.js`
- `server/routes/analytics.routes.js`
- `server/controllers/review.controller.js`
- `server/controllers/analytics.controller.js`
- `server/controllers/restaurant.controller.js`
- `server/tests/review.test.js`
- `server/tests/analytics.test.js`

Files modified:

- `review.js`
- `review.html`
- `dashboard/owner-dashboard.js`
- `dashboard/order-history.js`
- `server/models/Review.js`
- `server/models/Restaurant.js`

### Phase 6 — Migration Verification and Dual-Write Cutoff

Goal: prove data equivalence before removing Firebase.

Tasks:

- Import/export reconciliation for restaurant, menu, table, order, review, and staff counts.
- Verify order totals and status timelines.
- Compare UI behavior against the frozen baseline.
- Temporarily disable or isolate remaining Firebase writes.
- Run integration tests for customer-to-owner-to-staff flows.
- Run security tests for tenant isolation, XSS, malformed JWTs, invalid transitions, and duplicate requests.

Validation gate:

- Automated tests pass.
- All migrated entities reconcile by key/count.
- No frontend module writes to Firebase.
- No protected API lacks authentication/authorization.
- Customer and owner flows pass manual browser verification.

Files modified:

- Frontend modules whose Firebase calls remain
- `server/server.js`
- Relevant routes/controllers/models
- Server and frontend test suites

Files created:

- `server/tests/integration.test.js`
- `server/tests/security.test.js`
- Migration reconciliation report in session/artifact storage, not source code

### Phase 7 — Firebase Removal and Security Hardening

Goal: finish cutover and remove legacy runtime dependencies.

Tasks:

- Remove Firebase SDK scripts from customer, review, and dashboard HTML.
- Remove `firebase-config.js` only after all Firebase references are gone.
- Replace Base64 session auth flows with JWT behavior.
- Remove OTP browser-storage logic or replace it with server-issued OTP delivery.
- Add Helmet, strict CORS, rate limiting, validation, and safe error responses.
- Escape dynamic HTML and remove `innerHTML` injection of unsanitized content.
- Add indexes and pagination for order and history queries.
- Audit `.env`, repository history, and browser bundles for secrets.
- Document API endpoints and local setup.

Validation gate:

- No `firebase`, `window.db`, `firebase-config.js`, or Realtime Database calls remain.
- Production build/start succeeds.
- Security middleware is active.
- Full smoke and browser flows pass.

Files removed:

- `firebase-config.js`

Files modified:

- `index.html`
- `review.html`
- `dashboard/owner-dashboard.html`
- `customer-menu.js`
- `review.js`
- `dashboard/owner-dashboard.js`
- `dashboard/staff-management.js`
- `dashboard/order-history.js`
- `server/server.js`
- `server/package.json`
- `README.md`

Files created:

- `.env.example` at repository root or server root if deployment requires it
- `API.md`
- `.gitignore`
- Security configuration/rate-limit middleware files

### Phase 8 — Deployment and Post-Cutover Verification

Goal: deploy with a rollback and monitoring path.

Tasks:

- Deploy MongoDB and Express API before enabling the migrated frontend.
- Set production JWT secret and restricted CORS origin.
- Seed or import production data.
- Keep the Firebase backup unavailable to normal frontend writes.
- Run smoke tests against deployed URLs.
- Monitor 4xx/5xx responses, Socket.IO connection failures, and database errors.
- Keep rollback package and exported Firebase snapshot available for a limited period.

Validation gate:

- Health check passes.
- Login, menu, order, tracking, billing, staff, review, analytics, and QR flows pass.
- MongoDB backup and rollback snapshot exist.
- No unresolved critical security or data-loss issues.

## 9. File Replacement and Modification Summary

### Preserve with UI-only API Integration

- `index.html`
- `customer-menu.css`
- `customer-menu.js`
- `review.html`
- `review.js`
- `dashboard/owner-dashboard.html`
- `dashboard/owner-dashboard.css`
- `dashboard/owner-dashboard.js`
- `dashboard/staff-management.js`
- `dashboard/order-history.js`
- `default-menu-dataset.js`

### Existing Server Files to Complete or Replace

- `server/server.js`: add Socket.IO, routes, strict CORS, validation, and error middleware.
- `server/config/config.js`: add strict startup config and required secrets.
- `server/config/db.js`: retain, improve reconnect/shutdown handling.
- `server/models/*.js`: retain and complete tenant, unique, status, and audit fields.
- `server/routes/*.js`: extend or replace partial route layouts.
- `server/controllers/*.js`: complete missing domains and remove placeholder code.
- `server/middleware/auth.middleware.js`: extend owner/staff/permission enforcement.
- `server/utils/auth.js`: retain hashing/JWT helpers and add reset-token support if selected.

### New Backend Files Likely Required

- `server/routes/restaurant.routes.js`
- `server/routes/order.routes.js`
- `server/routes/review.routes.js`
- `server/routes/analytics.routes.js`
- `server/controllers/restaurant.controller.js`
- `server/controllers/order.controller.js`
- `server/controllers/review.controller.js`
- `server/controllers/analytics.controller.js`
- `server/middleware/rbac.middleware.js`
- `server/middleware/validate.middleware.js`
- `server/middleware/error.middleware.js`
- `server/middleware/rate-limit.middleware.js`
- `server/services/order.service.js`
- `server/services/socket.service.js`
- `server/socket/index.js`
- `server/utils/seed.js`
- `server/tests/order.test.js`
- `server/tests/review.test.js`
- `server/tests/analytics.test.js`
- `server/tests/staff-order.test.js`
- `server/tests/integration.test.js`

### New Frontend Files Likely Required

- `js/api-client.js` or `client/js/api-client.js`, depending on whether the existing root layout is preserved.
- `dashboard/staff-dashboard.html`
- `dashboard/staff-dashboard.css`
- `dashboard/staff-dashboard.js`
- `.env.example`
- `API.md`

### Files to Remove Last

- `firebase-config.js`
- Firebase SDK script tags in the existing HTML files
- Direct Firebase calls in all existing JS modules
- Placeholder controller files

## 10. Proposed API Structure

### Public and Customer Routes

- `GET /api/restaurants/:restaurantId`
- `GET /api/restaurants/:restaurantId/menu`
- `GET /api/restaurants/:restaurantId/tables`
- `POST /api/restaurants/:restaurantId/orders`
- `GET /api/restaurants/:restaurantId/orders/:orderId`
- `POST /api/restaurants/:restaurantId/reviews`

### Authentication Routes

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `POST /api/auth/staff/login`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

### JWT-Derived Owner Routes

- `PUT /api/restaurants/me`
- `POST /api/menu`
- `PUT /api/menu/:itemId`
- `DELETE /api/menu/:itemId`
- `GET /api/tables`
- `POST /api/tables`
- `PATCH /api/tables/:tableId`
- `DELETE /api/tables/:tableId`
- `GET /api/orders`
- `GET /api/orders/history`
- `GET /api/orders/:orderId`
- `PATCH /api/orders/:orderId/status`
- `GET /api/reviews`
- `GET /api/analytics`
- `GET /api/analytics/export`
- `GET /api/staff`
- `POST /api/staff`
- `PUT /api/staff/:staffId`
- `PATCH /api/staff/:staffId/deactivate`
- `DELETE /api/staff/:staffId`

### JWT-Derived Staff Routes

- `GET /api/staff/orders`
- `PATCH /api/staff/orders/:orderId/items/:itemId/status`

This convention is authoritative for implementation. Public/customer routes include the restaurant ID because customers have not authenticated. Authenticated owner/staff routes derive the restaurant ID from JWT claims and must never accept a client-supplied restaurant ID for isolation.
