# 🍽️ Smart QR-Based Restaurant Ordering & Management System

A modern, web-based restaurant management platform that simplifies restaurant operations through QR-based food ordering, real-time order tracking, and centralized restaurant management.

Customers can scan a QR code placed on their table, browse the digital menu, select food items, and place orders directly from their smartphones without waiting for a physical menu or manual order-taking.

---

## 🚀 Project Overview

The **Smart QR-Based Restaurant Ordering & Management System** is designed to improve the dining experience and streamline restaurant operations.

The platform connects customers, restaurant owners, and kitchen staff through a centralized digital system.

It provides an efficient way to manage food menus, tables, orders, staff activities, customer reviews, and restaurant analytics.

## ✨ Key Features

### 👤 Customer Module

- QR-code-based restaurant menu access.
- Browse digital food menus.
- View food details and prices.
- Add food items to cart.
- Place restaurant orders.
- Track order status in real time.
- Submit restaurant reviews.

### 👨‍🍳 Staff & Kitchen Management

- Secure staff authentication.
- View incoming customer orders.
- Manage and update order statuses.
- Coordinate restaurant order processing.
- Receive real-time order notifications.

### 👨‍💼 Restaurant Owner / Admin

- Restaurant dashboard.
- Food menu management.
- Table management.
- Staff management.
- Order management.
- Customer review management.
- Restaurant analytics.

### ⚡ Real-Time Functionality

- Socket.IO integration.
- Live order notifications.
- Automatic customer order-status updates.
- Restaurant-specific communication rooms.
- Authenticated real-time connections.

### 🔐 Security

- JWT-based authentication.
- Password hashing using bcryptjs.
- Role-based access control.
- API rate limiting.
- Secure HTTP headers using Helmet.
- CORS configuration.

---

## 🛠️ Technology Stack

| Layer                   | Technologies                |
| ----------------------- | --------------------------- |
| Frontend                | HTML5, CSS3, JavaScript     |
| Backend                 | Node.js, Express.js         |
| Database                | MongoDB Atlas               |
| ODM                     | Mongoose                    |
| Real-Time Communication | Socket.IO                   |
| Authentication          | JWT                         |
| Password Security       | bcryptjs                    |
| Security                | Helmet, CORS, Rate Limiting |
| API Architecture        | REST APIs                   |
| Testing                 | Jest, Supertest             |
| Version Control         | Git & GitHub                |

---

## 🏗️ System Architecture

```text
             CUSTOMER
                 |
                 v
          SCAN TABLE QR
                 |
                 v
          DIGITAL MENU
                 |
                 v
          SELECT FOOD
                 |
                 v
            ADD TO CART
                 |
                 v
           PLACE ORDER
                 |
                 v
       FRONTEND APPLICATION
                 |
                 v
          REST API REQUEST
                 |
                 v
          NODE.JS + EXPRESS
                 |
          +------+------+
          |             |
          v             v
       MONGODB       SOCKET.IO
          |             |
          v             v
      SAVE ORDER    LIVE UPDATES
                        |
                 +------+------+
                 |             |
                 v             v
             KITCHEN       CUSTOMER
```

---

## 📂 Project Structure

```text
Smart-Restaurant/
│
├── server/
│   ├── config/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── tests/
│   ├── utils/
│   ├── server.js
│   ├── package.json
│   └── package-lock.json
│
├── index.html
├── customer-menu.js
├── customer-menu.css
│
├── dashboard/
│
├── .gitignore
├── .env.example
├── README.md
└── DEPLOYMENT.md
```

_Note: This is a representative structure. Additional project files and pages may exist._

---

## ⚙️ Installation & Setup

### Prerequisites

Install the following before running the project:

- Node.js
- npm
- MongoDB Atlas account
- Git
- Visual Studio Code (recommended)

### Step 1: Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

Navigate into the project:

```bash
cd YOUR_PROJECT_FOLDER
```

### Step 2: Install Backend Dependencies

```bash
cd server
npm install
```

### Step 3: Configure Environment Variables

Create a `.env` file inside the `server` directory.

Add the following variables:

```env
PORT=5000
NODE_ENV=development

MONGODB_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_jwt_secret
JWT_EXPIRES_IN=7d

CORS_ORIGIN=http://localhost:3000
```

Replace the example values with your actual configuration.

**Important:** Never upload your `.env` file or database credentials to GitHub.

### Step 4: Start the Backend

```bash
npm run dev
```

The backend will start on:

```text
http://localhost:5000
```

### Step 5: Open the Frontend

Open the frontend `index.html` using VS Code Live Server or your configured local web server.

Ensure the frontend API URL points to your local backend.

---

## 🔗 API Modules

The backend provides REST API modules for:

| Endpoint           | Description                 |
| ------------------ | --------------------------- |
| `/health`          | Backend health check        |
| `/api/auth`        | Authentication              |
| `/api/staff`       | Staff management            |
| `/api/menu`        | Food menu management        |
| `/api/tables`      | Restaurant table management |
| `/api/restaurants` | Restaurant management       |
| `/api/orders`      | Order management            |
| `/api/reviews`     | Customer reviews            |
| `/api/analytics`   | Restaurant analytics        |

---

## 🧪 Testing

The project uses Jest and Supertest for backend testing.

Run the test suite:

```bash
npm test -- --runInBand
```

Run the smoke test:

```bash
npm run smoke
```

Check backend syntax:

```bash
npm run build
```

---

## ☁️ Deployment

The application is being prepared for deployment using:

- **Frontend:** Vercel
- **Backend:** Vercel
- **Database:** MongoDB Atlas

Refer to [DEPLOYMENT.md](DEPLOYMENT.md) for deployment instructions.

Production deployment requires appropriate environment variables, database access configuration, and real-time communication configuration.

---

## 🎯 Project Objectives

1. Simplify restaurant ordering through QR codes.
2. Reduce manual order-taking processes.
3. Improve communication between customers and kitchen staff.
4. Provide real-time order tracking.
5. Simplify restaurant management operations.
6. Improve operational efficiency through digital solutions.

---

## 🌟 Future Enhancements

- Online payment gateway integration.
- AI-powered food recommendations.
- Advanced sales and revenue analytics.
- Multi-restaurant management.
- Customer loyalty and rewards.
- Advanced inventory management.

---

## 👨‍💻 Development

This project focuses on applying full-stack web development concepts to solve practical challenges in restaurant operations.

**Project Category:** Full-Stack Web Development

**Project Name:** Smart QR-Based Restaurant Ordering & Management System

---

## 📄 License

This project is developed for educational and practical application purposes.

A license can be added when the project's distribution terms are finalized.
