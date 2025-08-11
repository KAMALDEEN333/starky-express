const express = require("express")
const cors = require("cors")
const helmet = require("helmet")
const rateLimit = require("express-rate-limit")
const mongoose = require("mongoose")
const http = require("http")
const socketIo = require("socket.io")
require("dotenv").config()

const logger = require("./utils/logger")
const errorHandler = require("./middleware/errorHandler")

// Import routes
const authRoutes = require("./routes/auth")
const userRoutes = require("./routes/user")
const walletRoutes = require("./routes/wallet")
const tradingRoutes = require("./routes/trading")
const marketRoutes = require("./routes/market")
const adminRoutes = require("./routes/admin")

const app = express()
const server = http.createServer(app)
const io = socketIo(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"],
  },
})

// Security middleware
app.use(helmet())
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  }),
)

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: "Too many requests from this IP, please try again later.",
})
app.use("/api/", limiter)

// Body parsing middleware
app.use(express.json({ limit: "10mb" }))
app.use(express.urlencoded({ extended: true }))

// Database connection
mongoose
  .connect(process.env.MONGODB_URI || "mongodb://localhost:27017/nairo-exchange", {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => logger.info("Connected to MongoDB"))
  .catch((err) => logger.error("MongoDB connection error:", err))

// Socket.IO for real-time updates
io.on("connection", (socket) => {
  logger.info("User connected:", socket.id)

  socket.on("join-market", (market) => {
    socket.join(`market-${market}`)
    logger.info(`User ${socket.id} joined market ${market}`)
  })

  socket.on("disconnect", () => {
    logger.info("User disconnected:", socket.id)
  })
})

// Make io available to routes
app.set("io", io)

// API Routes
app.use("/api/auth", authRoutes)
app.use("/api/user", userRoutes)
app.use("/api/wallet", walletRoutes)
app.use("/api/trading", tradingRoutes)
app.use("/api/market", marketRoutes)
app.use("/api/admin", adminRoutes)

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  })
})

// Error handling middleware
app.use(errorHandler)

// 404 handler
app.use("*", (req, res) => {
  res.status(404).json({
    success: false,
    message: "API endpoint not found",
  })
})

const PORT = process.env.PORT || 5000

server.listen(PORT, () => {
  logger.info(`Nairo Exchange Backend running on port ${PORT}`)
})

module.exports = app
