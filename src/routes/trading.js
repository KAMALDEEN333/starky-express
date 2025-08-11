const express = require("express")
const { body, validationResult } = require("express-validator")
const Order = require("../models/Order")
const Trade = require("../models/Trade")
const Wallet = require("../models/Wallet")
const Market = require("../models/Market")
const auth = require("../middleware/auth")
const logger = require("../utils/logger")

const router = express.Router()

// Place order
router.post(
  "/order",
  auth,
  [
    body("tradingPair").notEmpty().withMessage("Trading pair is required"),
    body("side").isIn(["buy", "sell"]).withMessage("Side must be buy or sell"),
    body("type").isIn(["market", "limit", "stop-loss", "take-profit"]).withMessage("Invalid order type"),
    body("quantity").isFloat({ min: 0.001 }).withMessage("Quantity must be at least 0.001"),
    body("price").optional().isFloat({ min: 0.01 }).withMessage("Price must be at least 0.01"),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req)
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        })
      }

      const { tradingPair, side, type, quantity, price, stopPrice, timeInForce } = req.body

      // Check if market exists and is active
      const market = await Market.findOne({ symbol: tradingPair, isActive: true })
      if (!market) {
        return res.status(400).json({
          success: false,
          message: "Trading pair not found or inactive",
        })
      }

      // Validate quantity and price against market rules
      if (quantity < market.tradingRules.minQuantity || quantity > market.tradingRules.maxQuantity) {
        return res.status(400).json({
          success: false,
          message: `Quantity must be between ${market.tradingRules.minQuantity} and ${market.tradingRules.maxQuantity}`,
        })
      }

      if (type !== "market" && price) {
        if (price < market.tradingRules.minPrice || price > market.tradingRules.maxPrice) {
          return res.status(400).json({
            success: false,
            message: `Price must be between ${market.tradingRules.minPrice} and ${market.tradingRules.maxPrice}`,
          })
        }
      }

      // Check user's wallet balance
      const currency = side === "buy" ? market.quoteAsset : market.baseAsset
      const requiredAmount = side === "buy" ? quantity * (price || market.price.current) : quantity

      const wallet = await Wallet.findOne({ userId: req.userId, currency })
      if (!wallet || wallet.balance.available < requiredAmount) {
        return res.status(400).json({
          success: false,
          message: "Insufficient balance",
        })
      }

      // Create order
      const order = new Order({
        userId: req.userId,
        tradingPair,
        side,
        type,
        quantity,
        price: type === "market" ? market.price.current : price,
        stopPrice,
        timeInForce: timeInForce || "GTC",
        clientOrderId: req.body.clientOrderId,
      })

      await order.save()

      // Lock funds in wallet
      wallet.balance.available -= requiredAmount
      wallet.balance.locked += requiredAmount
      await wallet.save()

      // Emit real-time update
      const io = req.app.get("io")
      io.to(`market-${tradingPair}`).emit("new-order", {
        orderId: order._id,
        side,
        type,
        quantity,
        price: order.price,
      })

      logger.info(`Order placed: ${order._id} by user ${req.userId}`)

      res.status(201).json({
        success: true,
        message: "Order placed successfully",
        order: {
          id: order._id,
          tradingPair: order.tradingPair,
          side: order.side,
          type: order.type,
          quantity: order.quantity,
          price: order.price,
          status: order.status,
          createdAt: order.createdAt,
        },
      })
    } catch (error) {
      logger.error("Place order error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Get user orders
router.get("/orders", auth, async (req, res) => {
  try {
    const { status, tradingPair, limit = 50, page = 1 } = req.query

    const filter = { userId: req.userId }
    if (status) filter.status = status
    if (tradingPair) filter.tradingPair = tradingPair

    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(Number.parseInt(limit))
      .skip((Number.parseInt(page) - 1) * Number.parseInt(limit))

    const total = await Order.countDocuments(filter)

    res.json({
      success: true,
      orders,
      pagination: {
        page: Number.parseInt(page),
        limit: Number.parseInt(limit),
        total,
        pages: Math.ceil(total / Number.parseInt(limit)),
      },
    })
  } catch (error) {
    logger.error("Get orders error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Cancel order
router.delete("/order/:orderId", auth, async (req, res) => {
  try {
    const { orderId } = req.params

    const order = await Order.findOne({ _id: orderId, userId: req.userId })
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      })
    }

    if (order.status !== "pending" && order.status !== "partial") {
      return res.status(400).json({
        success: false,
        message: "Order cannot be cancelled",
      })
    }

    // Update order status
    order.status = "cancelled"
    order.cancelledAt = new Date()
    await order.save()

    // Release locked funds
    const market = await Market.findOne({ symbol: order.tradingPair })
    const currency = order.side === "buy" ? market.quoteAsset : market.baseAsset
    const lockedAmount = order.side === "buy" ? order.remainingQuantity * order.price : order.remainingQuantity

    const wallet = await Wallet.findOne({ userId: req.userId, currency })
    if (wallet) {
      wallet.balance.available += lockedAmount
      wallet.balance.locked -= lockedAmount
      await wallet.save()
    }

    // Emit real-time update
    const io = req.app.get("io")
    io.to(`market-${order.tradingPair}`).emit("order-cancelled", {
      orderId: order._id,
    })

    logger.info(`Order cancelled: ${orderId} by user ${req.userId}`)

    res.json({
      success: true,
      message: "Order cancelled successfully",
    })
  } catch (error) {
    logger.error("Cancel order error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get user trades
router.get("/trades", auth, async (req, res) => {
  try {
    const { tradingPair, limit = 50, page = 1 } = req.query

    const filter = { userId: req.userId }
    if (tradingPair) filter.tradingPair = tradingPair

    const trades = await Trade.find(filter)
      .sort({ createdAt: -1 })
      .limit(Number.parseInt(limit))
      .skip((Number.parseInt(page) - 1) * Number.parseInt(limit))

    const total = await Trade.countDocuments(filter)

    res.json({
      success: true,
      trades,
      pagination: {
        page: Number.parseInt(page),
        limit: Number.parseInt(limit),
        total,
        pages: Math.ceil(total / Number.parseInt(limit)),
      },
    })
  } catch (error) {
    logger.error("Get trades error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get order book
router.get("/orderbook/:tradingPair", async (req, res) => {
  try {
    const { tradingPair } = req.params
    const { depth = 20 } = req.query

    // Get buy orders (bids) - highest price first
    const bids = await Order.find({
      tradingPair,
      side: "buy",
      status: { $in: ["pending", "partial"] },
    })
      .sort({ price: -1 })
      .limit(Number.parseInt(depth))
      .select("price quantity remainingQuantity")

    // Get sell orders (asks) - lowest price first
    const asks = await Order.find({
      tradingPair,
      side: "sell",
      status: { $in: ["pending", "partial"] },
    })
      .sort({ price: 1 })
      .limit(Number.parseInt(depth))
      .select("price quantity remainingQuantity")

    // Aggregate orders by price level
    const aggregateBids = {}
    const aggregateAsks = {}

    bids.forEach((order) => {
      const price = order.price.toString()
      if (!aggregateBids[price]) {
        aggregateBids[price] = 0
      }
      aggregateBids[price] += order.remainingQuantity
    })

    asks.forEach((order) => {
      const price = order.price.toString()
      if (!aggregateAsks[price]) {
        aggregateAsks[price] = 0
      }
      aggregateAsks[price] += order.remainingQuantity
    })

    // Convert to arrays
    const bidArray = Object.entries(aggregateBids)
      .map(([price, quantity]) => [Number.parseFloat(price), quantity])
      .sort((a, b) => b[0] - a[0])

    const askArray = Object.entries(aggregateAsks)
      .map(([price, quantity]) => [Number.parseFloat(price), quantity])
      .sort((a, b) => a[0] - b[0])

    res.json({
      success: true,
      orderbook: {
        bids: bidArray,
        asks: askArray,
        lastUpdated: new Date().toISOString(),
      },
    })
  } catch (error) {
    logger.error("Get orderbook error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

module.exports = router
