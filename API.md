# Smart Restaurant QR-Based Ordering System — API Reference

Base URL: `http://localhost:5000` (configurable via `PORT` in `server/.env`)

## Health Check
- `GET /health` — Returns `{ status, timestamp }`.

## Public & Customer Routes
- `GET /api/restaurants/:restaurantId` — Public restaurant metadata & settings.
- `GET /api/restaurants/:restaurantId/menu` — Available menu items (`?category=&type=`).
- `GET /api/restaurants/:restaurantId/tables` — Active tables.
- `POST /api/restaurants/:restaurantId/orders` — Place a customer order (`{ tableNumber, items, note?, customerName? }`). Totals are calculated server-side.
- `GET /api/restaurants/:restaurantId/orders/:orderId` — Track order status.
- `POST /api/restaurants/:restaurantId/reviews` — Submit customer review (`{ rating, comment?, customerName?, orderId?, foodRating?, serviceRating?, ambienceRating? }`).
- `GET /api/restaurants/:restaurantId/reviews` — List visible reviews and average rating.

## Authentication Routes
- `POST /api/auth/register` — Register a restaurant owner (`{ name, email, phone, countryCode?, password }`).
- `POST /api/auth/login` — Owner login (`{ email?, phone?, password }`).
- `GET /api/auth/me` — Get authenticated owner profile (`Authorization: Bearer <token>`).
- `POST /api/auth/staff/login` — Staff login (`{ phone, password }`).

## Owner Routes (JWT `role: "owner"`)
- `GET /api/restaurants/me` — Get own restaurant settings.
- `PUT /api/restaurants/me` — Update restaurant name, phone, countryCode, qrBaseUrl, settings.
- `GET /api/menu/owner` — List all menu items (including unavailable).
- `POST /api/menu` — Create menu item.
- `PUT /api/menu/:id` — Update menu item.
- `DELETE /api/menu/:id` — Delete menu item.
- `GET /api/tables` — List restaurant tables.
- `POST /api/tables` — Create table with QR token.
- `GET /api/tables/:id` — Get single table.
- `PATCH /api/tables/:id` — Update table.
- `DELETE /api/tables/:id` — Soft-deactivate table.
- `POST /api/tables/:id/regenerate-qr` — Regenerate table QR token.
- `GET /api/orders` — List orders (`?status=&tableNumber=&startDate=&endDate=&page=&limit=`).
- `GET /api/orders/history` — Paginated, date-filtered order history.
- `GET /api/orders/:orderId` — Get single order.
- `PATCH /api/orders/:orderId/status` — Transition order status (`pending -> confirmed -> preparing -> ready -> served -> delivered -> paid` or `cancelled`).
- `GET /api/reviews` — List all reviews with moderation status.
- `PATCH /api/reviews/:id/status` — Moderate review (`{ status: "visible" | "hidden" }`).
- `GET /api/analytics` — Live analytics summary (`?startDate=&endDate=`).
- `GET /api/analytics/export` — Downloadable JSON analytics report.
- `GET /api/staff` — List staff members.
- `POST /api/staff` — Create staff member.
- `GET /api/staff/:id` — Get single staff member.
- `PATCH /api/staff/:id` — Update staff member / mark salary paid.
- `DELETE /api/staff/:id` — Soft-deactivate staff member.

## Staff Routes (JWT `role` in staff roles)
- `GET /api/staff/orders` — List orders containing items in the staff member's department.
- `PATCH /api/staff/orders/:orderId/items/:itemId/status` — Transition item status (`pending -> accepted -> preparing -> ready` for kitchen/bar, `ready -> served` for waiter/host/delivery).
