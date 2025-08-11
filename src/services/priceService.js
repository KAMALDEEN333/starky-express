const axios = require("axios")
const Market = require("../models/Market")
const logger = require("../utils/logger")

class PriceService {
  constructor() {
    this.updateInterval = 30000 // 30 seconds
    this.isRunning = false
  }

  async start() {
    if (this.isRunning) return

    this.isRunning = true
    logger.info("Price service started")

    // Initial update
    await this.updatePrices()

    // Set up interval
    this.intervalId = setInterval(async () => {
      await this.updatePrices()
    }, this.updateInterval)
  }

  async stop() {
    if (!this.isRunning) return

    this.isRunning = false
    if (this.intervalId) {
      clearInterval(this.intervalId)
    }
    logger.info("Price service stopped")
  }

  async updatePrices() {
    try {
      const markets = await Market.find({ isActive: true })

      for (const market of markets) {
        await this.updateMarketPrice(market)
      }

      logger.info(`Updated prices for ${markets.length} markets`)
    } catch (error) {
      logger.error("Price update error:", error)
    }
  }

  async updateMarketPrice(market) {
    try {
      // In a real application, you would fetch from external APIs like Binance, CoinGecko, etc.
      // For demo purposes, we'll simulate price changes
      const currentPrice = market.price.current
      const volatility = 0.02 // 2% max change
      const change = (Math.random() - 0.5) * 2 * volatility
      const newPrice = currentPrice * (1 + change)

      // Update market data
      const previousPrice = market.price.current
      market.price.current = Number.parseFloat(newPrice.toFixed(2))
      market.price.high = Math.max(market.price.high, market.price.current)
      market.price.low = Math.min(market.price.low, market.price.current)

      // Calculate change
      market.change.amount = market.price.current - market.price.open
      market.change.percentage = ((market.price.current - market.price.open) / market.price.open) * 100

      market.lastUpdated = new Date()
      await market.save()

      // Emit real-time price update
      if (global.io) {
        global.io.to(`market-${market.symbol}`).emit("price-update", {
          symbol: market.symbol,
          price: market.price.current,
          change: market.change,
          timestamp: market.lastUpdated,
        })
      }
    } catch (error) {
      logger.error(`Error updating price for ${market.symbol}:`, error)
    }
  }

  async fetchExternalPrice(symbol) {
    try {
      // Example: Fetch from Binance API
      const response = await axios.get(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol.replace("/", "")}`)
      return {
        price: Number.parseFloat(response.data.lastPrice),
        change: Number.parseFloat(response.data.priceChangePercent),
        volume: Number.parseFloat(response.data.volume),
        high: Number.parseFloat(response.data.highPrice),
        low: Number.parseFloat(response.data.lowPrice),
      }
    } catch (error) {
      logger.error(`Error fetching external price for ${symbol}:`, error)
      return null
    }
  }
}

module.exports = new PriceService()
