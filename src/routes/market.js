const express = require("express")
const Market = require("../models/Market")
const Trade = require("../models/Trade")
const logger = require("../utils/logger")

const router = express.Router()

// Get all markets
router.get("/", async (req, res) => {
  try {
    const { isActive = true } = req.query

    const markets = await Market.find({ isActive }).sort({ volume: -1 }) // Sort by volume

    res.json({
      success: true,
      markets: markets.map((market) => ({
        symbol: market.symbol,
        baseAsset: market.baseAsset,
        quoteAsset: market.quoteAsset,
        price: market.price,
        volume: market.volume,
        change: market.change,
        lastUpdated: market.lastUpdated,
      })),
    })
  } catch (error) {
    logger.error("Get markets error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get specific market
router.get("/:symbol", async (req, res) => {
  try {
    const { symbol } = req.params

    const market = await Market.findOne({
      symbol: symbol.toUpperCase(),
      isActive: true,
    })

    if (!market) {
      return res.status(404).json({
        success: false,
        message: "Market not found",
      })
    }

    res.json({
      success: true,
      market,
    })
  } catch (error) {
    logger.error("Get market error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get market ticker (24h stats)
router.get("/:symbol/ticker", async (req, res) => {
  try {
    const { symbol } = req.params

    const market = await Market.findOne({
      symbol: symbol.toUpperCase(),
      isActive: true,
    })

    if (!market) {
      return res.status(404).json({
        success: false,
        message: "Market not found",
      })
    }

    // Get 24h trade statistics
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const trades = await Trade.find({
      tradingPair: symbol.toUpperCase(),
      status: "completed",
      executedAt: { $gte: oneDayAgo },
    })

    let volume = 0
    let high = market.price.current
    let low = market.price.current

    trades.forEach((trade) => {
      volume += trade.executedQuantity * trade.executedPrice
      if (trade.executedPrice > high) high = trade.executedPrice
      if (trade.executedPrice < low) low = trade.executedPrice
    })

    const ticker = {
      symbol: market.symbol,
      price: market.price.current,
      priceChange: market.change.amount,
      priceChangePercent: market.change.percentage,
      high24h: high,
      low24h: low,
      volume24h: volume,
      count: trades.length,
      lastUpdated: market.lastUpdated,
    }

    res.json({
      success: true,
      ticker,
    })
  } catch (error) {
    logger.error("Get ticker error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get recent trades for a market
router.get("/:symbol/trades", async (req, res) => {
  try {
    const { symbol } = req.params
    const { limit = 50 } = req.query

    const trades = await Trade.find({
      tradingPair: symbol.toUpperCase(),
      status: "completed",
    })
      .sort({ executedAt: -1 })
      .limit(Number.parseInt(limit))
      .select("side executedQuantity executedPrice executedAt")

    res.json({
      success: true,
      trades: trades.map((trade) => ({
        price: trade.executedPrice,
        quantity: trade.executedQuantity,
        side: trade.side,
        timestamp: trade.executedAt,
      })),
    })
  } catch (error) {
    logger.error("Get market trades error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get market depth (order book)
router.get("/:symbol/depth", async (req, res) => {
  try {
    const { symbol } = req.params
    const { limit = 100 } = req.query

    // This would typically come from a real-time order book
    // For now, we'll return mock data
    const mockDepth = {
      lastUpdateId: Date.now(),
      bids: [
        ["43200.00", "0.5"],
        ["43150.00", "1.2"],
        ["43100.00", "0.8"],
        ["43050.00", "2.1"],
        ["43000.00", "1.5"],
      ],
      asks: [
        ["43250.00", "0.7"],
        ["43300.00", "1.1"],
        ["43350.00", "0.9"],
        ["43400.00", "1.8"],
        ["43450.00", "1.3"],
      ],
    }

    res.json({
      success: true,
      depth: mockDepth,
    })
  } catch (error) {
    logger.error("Get market depth error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get kline/candlestick data
router.get("/:symbol/klines", async (req, res) => {
  try {
    const { symbol } = req.params
    const { interval = "1h", limit = 100 } = req.query

    // Mock kline data - in real app, this would come from a time-series database
    const mockKlines = []
    const now = Date.now()
    const intervalMs =
      interval === "1m"
        ? 60000
        : interval === "5m"
          ? 300000
          : interval === "15m"
            ? 900000
            : interval === "1h"
              ? 3600000
              : interval === "4h"
                ? 14400000
                : interval === "1d"
                  ? 86400000
                  : 3600000

    for (let i = Number.parseInt(limit); i > 0; i--) {
      const openTime = now - i * intervalMs
      const closeTime = openTime + intervalMs - 1
      const basePrice = 43000 + Math.random() * 500

      mockKlines.push([
        openTime, // Open time
        (basePrice + Math.random() * 100).toFixed(2), // Open price
        (basePrice + Math.random() * 200).toFixed(2), // High price
        (basePrice - Math.random() * 100).toFixed(2), // Low price
        (basePrice + Math.random() * 50).toFixed(2), // Close price
        (Math.random() * 10).toFixed(4), // Volume
        closeTime, // Close time
        (Math.random() * 430000).toFixed(2), // Quote asset volume
        Math.floor(Math.random() * 100), // Number of trades
        (Math.random() * 5).toFixed(4), // Taker buy base asset volume
        (Math.random() * 215000).toFixed(2), // Taker buy quote asset volume
        "0", // Ignore
      ])
    }

    res.json({
      success: true,
      klines: mockKlines,
    })
  } catch (error) {
    logger.error("Get klines error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

module.exports = router
