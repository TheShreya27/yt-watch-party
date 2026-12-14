require("dotenv").config();

const cors = require("cors");
const express = require("express");
const { createServer } = require("node:http");
const { Server } = require("socket.io");
const RoomManager = require("./RoomManager");
const AuthManager = require("./auth/AuthManager");
const registerRoomHandlers = require("./socket/roomHandler");

const CLIENT_URL = process.env.CLIENT_URL;
const PORT = process.env.PORT || 3001;

const corsOptions = {
  origin: (origin, callback) => {
    // Allow all requests from localhost, Vercel deployments, or matching CLIENT_URL
    if (
      !origin ||
      origin.startsWith("http://localhost:") ||
      origin.startsWith("http://127.0.0.1:") ||
      origin.endsWith(".vercel.app") ||
      !CLIENT_URL ||
      origin === CLIENT_URL ||
      origin.replace(/\/$/, "") === CLIENT_URL.replace(/\/$/, "")
    ) {
      return callback(null, true);
    }
    return callback(null, true); // Fallback: allow connection
  },
  methods: ["GET", "POST"],
  credentials: true,
};

const app = express();
app.use(cors(corsOptions));
app.use(express.json());

const authManager = new AuthManager();

app.get("/health", (request, response) => {
  response.json({ status: "ok" });
});

app.post("/api/auth/register", (request, response) => {
  try {
    const result = authManager.register(request.body || {});
    response.status(201).json(result);
  } catch (error) {
    response.status(400).json({ error: error.message || "Registration failed." });
  }
});

app.post("/api/auth/login", (request, response) => {
  try {
    const result = authManager.login(request.body || {});
    response.json(result);
  } catch (error) {
    response.status(401).json({ error: error.message || "Login failed." });
  }
});

app.get("/api/auth/me", (request, response) => {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const user = authManager.verifyToken(token);
  if (!user) {
    return response.status(401).json({ error: "Invalid or expired session." });
  }
  return response.json({ user });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: corsOptions,
});
const roomManager = new RoomManager();

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  const user = authManager.verifyToken(token);
  if (!user) {
    return next(new Error("Authentication required. Please sign in."));
  }
  socket.data.authUser = user;
  return next();
});

io.on("connection", (socket) => {
  registerRoomHandlers(io, socket, roomManager);
});

if (require.main === module) {
  httpServer.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`\n❌ Port ${PORT} is already in use.`);
      console.error(`Run this to fix: Stop-Process -Id (Get-NetTCPConnection -LocalPort ${PORT}).OwningProcess -Force\n`);
      process.exit(0);
    } else {
      throw err;
    }
  });

  httpServer.listen(PORT, () => {
    console.log(`✅ Server listening on port ${PORT}`);
  });
}

module.exports = { app, httpServer, io, roomManager, authManager };
