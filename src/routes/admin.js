const express = require("express")
const User = require("../models/User")
const Market = require("../models/Market")
const Trade = require("../models/Trade")
const Order = require("../models/Order")
const auth = require("../middleware/auth")
const logger = require("../utils/logger")

const router = express.Router()

// Admin middleware
const adminAuth = async (req, res, next) => {
  try {
    // In a real application, you'd have proper admin role checking
    const user = await User.findById(req.userId)
    if (!user || user.email !== "admin@nairoexchange.com") {
      return res.status(403).json({
        success: false,
        message: "Admin access required",
      })
    }
    next()
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
}

// Get platform statistics
router.get("/stats", auth, adminAuth, async (req, res) => {
  try {
    const totalUsers = await User.countDocuments()
    const activeUsers = await User.countDocuments({ isActive: true })
    const verifiedUsers = await User.countDocuments({ kycStatus: "approved" })
    const totalTrades = await Trade.countDocuments()
    const totalOrders = await Order.countDocuments()
    const activeOrders = await Order.countDocuments({ status: { $in: ["pending", "partial"] } })

    // Calculate total trading volume (last 24h)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const recentTrades = await Trade.find({
      status: "completed",
      executedAt: { $gte: oneDayAgo },
    })

    const volume24h = recentTrades.reduce((sum, trade) => sum + trade.executedQuantity * trade.executedPrice, 0)

    const stats = {
      users: {
        total: totalUsers,
        active: activeUsers,
        verified: verifiedUsers,
        suspended: totalUsers - activeUsers,
      },
      trading: {
        totalTrades,
        totalOrders,
        activeOrders,
        volume24h,
      },
      markets: await Market.countDocuments({ isActive: true }),
    }

    res.json({
      success: true,
      stats,
    })
  } catch (error) {
    logger.error("Get admin stats error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get all users (with pagination)
router.get("/users", auth, adminAuth, async (req, res) => {
  try {
    const { page = 1, limit = 20, search, status } = req.query

    const filter = {}
    if (search) {
      filter.$or = [
        { email: { $regex: search, $options: "i" } },
        { firstName: { $regex: search, $options: "i" } },
        { lastName: { $regex: search, $options: "i" } },
      ]
    }
    if (status) filter.kycStatus = status

    const users = await User.find(filter)
      .select("-password -twoFactorSecret")
      .sort({ createdAt: -1 })
      .limit(Number.parseInt(limit))
      .skip((Number.parseInt(page) - 1) * Number.parseInt(limit))

    const total = await User.countDocuments(filter)

    res.json({
      success: true,
      users,
      pagination: {
        page: Number.parseInt(page),
        limit: Number.parseInt(limit),
        total,
        pages: Math.ceil(total / Number.parseInt(limit)),
      },
    })
  } catch (error) {
    logger.error("Get users error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Update user status
router.put("/users/:userId/status", auth, adminAuth, async (req, res) => {
  try {
    const { userId } = req.params
    const { kycStatus, isSuspended, suspensionReason } = req.body

    const updateData = {}
    if (kycStatus) updateData.kycStatus = kycStatus
    if (typeof isSuspended === "boolean") {
      updateData.isSuspended = isSuspended
      if (isSuspended && suspensionReason) {
        updateData.suspensionReason = suspensionReason
      }
    }

    const user = await User.findByIdAndUpdate(userId, updateData, { new: true }).select("-password -twoFactorSecret")

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      })
    }

    logger.info(`User status updated: ${user.email} by admin`)

    res.json({
      success: true,
      message: "User status updated successfully",
      user,
    })
  } catch (error) {
    logger.error("Update user status error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Create new market
router.post("/markets", auth, adminAuth, async (req, res) => {
  try {
    const { symbol, baseAsset, quoteAsset, initialPrice, tradingRules, fees } = req.body

    const market = new Market({
      symbol: symbol.toUpperCase(),
      baseAsset: baseAsset.toUpperCase(),
      quoteAsset: quoteAsset.toUpperCase(),
      price: {
        current: initialPrice,
        open: initialPrice,
        high: initialPrice,
        low: initialPrice,
      },
      tradingRules: tradingRules || {},
      fees: fees || { maker: 0.001, taker: 0.001 },
    })

    await market.save()

    logger.info(`New market created: ${symbol} by admin`)

    res.status(201).json({
      success: true,
      message: "Market created successfully",
      market,
    })
  } catch (error) {
    logger.error("Create market error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Update market status
router.put("/markets/:symbol/status", auth, adminAuth, async (req, res) => {
  try {
    const { symbol } = req.params
    const { isActive } = req.body

    const market = await Market.findOneAndUpdate({ symbol: symbol.toUpperCase() }, { isActive }, { new: true })

    if (!market) {
      return res.status(404).json({
        success: false,
        message: "Market not found",
      })
    }

    logger.info(`Market status updated: ${symbol} - ${isActive ? "activated" : "deactivated"} by admin`)

    res.json({
      success: true,
      message: "Market status updated successfully",
      market,
    })
  } catch (error) {
    logger.error("Update market status error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

module.exports = router
