const Order = require("../models/Order")
const Trade = require("../models/Trade")
const Wallet = require("../models/Wallet")
const Market = require("../models/Market")
const logger = require("../utils/logger")

class MatchingEngine {
  constructor() {
    this.orderBooks = new Map() // symbol -> { bids: [], asks: [] }
    this.isProcessing = new Map() // symbol -> boolean
  }

  async processOrder(order) {
    const symbol = order.tradingPair

    // Prevent concurrent processing for the same symbol
    if (this.isProcessing.get(symbol)) {
      setTimeout(() => this.processOrder(order), 100)
      return
    }

    this.isProcessing.set(symbol, true)

    try {
      if (order.type === "market") {
        await this.processMarketOrder(order)
      } else {
        await this.processLimitOrder(order)
      }
    } catch (error) {
      logger.error("Order processing error:", error)
    } finally {
      this.isProcessing.set(symbol, false)
    }
  }

  async processMarketOrder(order) {
    const oppositeOrders = await this.getOppositeOrders(order)

    let remainingQuantity = order.quantity
    let totalExecutedValue = 0
    let totalExecutedQuantity = 0

    for (const oppositeOrder of oppositeOrders) {
      if (remainingQuantity <= 0) break

      const executeQuantity = Math.min(remainingQuantity, oppositeOrder.remainingQuantity)
      const executePrice = oppositeOrder.price

      // Create trade records
      await this.createTrade(order, oppositeOrder, executeQuantity, executePrice)

      // Update orders
      order.executedQuantity += executeQuantity
      oppositeOrder.executedQuantity += executeQuantity

      remainingQuantity -= executeQuantity
      totalExecutedValue += executeQuantity * executePrice
      totalExecutedQuantity += executeQuantity

      // Update order statuses
      if (oppositeOrder.executedQuantity >= oppositeOrder.quantity) {
        oppositeOrder.status = "completed"
        oppositeOrder.executedAt = new Date()
      } else {
        oppositeOrder.status = "partial"
      }

      await oppositeOrder.save()
    }

    // Update market order
    if (totalExecutedQuantity > 0) {
      order.averagePrice = totalExecutedValue / totalExecutedQuantity
      order.executedQuantity = totalExecutedQuantity

      if (order.executedQuantity >= order.quantity) {
        order.status = "completed"
        order.executedAt = new Date()
      } else {
        order.status = "partial"
      }
    } else {
      order.status = "failed"
    }

    await order.save()
  }

  async processLimitOrder(order) {
    const oppositeOrders = await this.getMatchingOrders(order)

    let remainingQuantity = order.quantity
    let totalExecutedValue = 0
    let totalExecutedQuantity = 0

    for (const oppositeOrder of oppositeOrders) {
      if (remainingQuantity <= 0) break

      // Check if prices match
      const canMatch = order.side === "buy" ? order.price >= oppositeOrder.price : order.price <= oppositeOrder.price

      if (!canMatch) break

      const executeQuantity = Math.min(remainingQuantity, oppositeOrder.remainingQuantity)
      const executePrice = oppositeOrder.price // Price improvement for taker

      // Create trade records
      await this.createTrade(order, oppositeOrder, executeQuantity, executePrice)

      // Update orders
      order.executedQuantity += executeQuantity
      oppositeOrder.executedQuantity += executeQuantity

      remainingQuantity -= executeQuantity
      totalExecutedValue += executeQuantity * executePrice
      totalExecutedQuantity += executeQuantity

      // Update opposite order status
      if (oppositeOrder.executedQuantity >= oppositeOrder.quantity) {
        oppositeOrder.status = "completed"
        oppositeOrder.executedAt = new Date()
      } else {
        oppositeOrder.status = "partial"
      }

      await oppositeOrder.save()
    }

    // Update limit order
    if (totalExecutedQuantity > 0) {
      order.averagePrice = totalExecutedValue / totalExecutedQuantity
      order.executedQuantity = totalExecutedQuantity

      if (order.executedQuantity >= order.quantity) {
        order.status = "completed"
        order.executedAt = new Date()
      } else {
        order.status = "partial"
      }
    }

    await order.save()
  }

  async getOppositeOrders(order) {
    const oppositeSide = order.side === "buy" ? "sell" : "buy"
    const sortOrder = order.side === "buy" ? 1 : -1 // Buy orders want lowest sell prices first

    return await Order.find({
      tradingPair: order.tradingPair,
      side: oppositeSide,
      status: { $in: ["pending", "partial"] },
    }).sort({ price: sortOrder, createdAt: 1 })
  }

  async getMatchingOrders(order) {
    const oppositeSide = order.side === "buy" ? "sell" : "buy"
    const priceFilter = order.side === "buy" ? { price: { $lte: order.price } } : { price: { $gte: order.price } }
    const sortOrder = order.side === "buy" ? 1 : -1

    return await Order.find({
      tradingPair: order.tradingPair,
      side: oppositeSide,
      status: { $in: ["pending", "partial"] },
      ...priceFilter,
    }).sort({ price: sortOrder, createdAt: 1 })
  }

  async createTrade(takerOrder, makerOrder, quantity, price) {
    const market = await Market.findOne({ symbol: takerOrder.tradingPair })
    const fee = quantity * price * market.fees.taker

    // Create trade for taker
    const takerTrade = new Trade({
      userId: takerOrder.userId,
      orderId: takerOrder._id,
      tradingPair: takerOrder.tradingPair,
      side: takerOrder.side,
      type: takerOrder.type,
      quantity: takerOrder.quantity,
      price: takerOrder.price,
      executedQuantity: quantity,
      executedPrice: price,
      fee: {
        amount: fee,
        currency: market.quoteAsset,
      },
      status: "completed",
      executedAt: new Date(),
    })

    // Create trade for maker
    const makerTrade = new Trade({
      userId: makerOrder.userId,
      orderId: makerOrder._id,
      tradingPair: makerOrder.tradingPair,
      side: makerOrder.side,
      type: makerOrder.type,
      quantity: makerOrder.quantity,
      price: makerOrder.price,
      executedQuantity: quantity,
      executedPrice: price,
      fee: {
        amount: quantity * price * market.fees.maker,
        currency: market.quoteAsset,
      },
      status: "completed",
      executedAt: new Date(),
    })

    await Promise.all([takerTrade.save(), makerTrade.save()])

    // Update wallets
    await this.updateWallets(takerTrade)
    await this.updateWallets(makerTrade)

    // Emit real-time updates
    if (global.io) {
      global.io.to(`market-${takerOrder.tradingPair}`).emit("trade", {
        symbol: takerOrder.tradingPair,
        price,
        quantity,
        side: takerOrder.side,
        timestamp: new Date(),
      })
    }

    logger.info(`Trade executed: ${quantity} ${takerOrder.tradingPair} at ${price}`)
  }

  async updateWallets(trade) {
    const market = await Market.findOne({ symbol: trade.tradingPair })
    const baseAsset = market.baseAsset
    const quoteAsset = market.quoteAsset

    if (trade.side === "buy") {
      // Buyer receives base asset, pays quote asset
      const baseWallet = await Wallet.findOne({ userId: trade.userId, currency: baseAsset })
      const quoteWallet = await Wallet.findOne({ userId: trade.userId, currency: quoteAsset })

      if (baseWallet) {
        baseWallet.balance.available += trade.executedQuantity
        await baseWallet.save()
      }

      if (quoteWallet) {
        const totalCost = trade.executedQuantity * trade.executedPrice + trade.fee.amount
        quoteWallet.balance.locked -= totalCost
        await quoteWallet.save()
      }
    } else {
      // Seller receives quote asset, pays base asset
      const baseWallet = await Wallet.findOne({ userId: trade.userId, currency: baseAsset })
      const quoteWallet = await Wallet.findOne({ userId: trade.userId, currency: quoteAsset })

      if (baseWallet) {
        baseWallet.balance.locked -= trade.executedQuantity
        await baseWallet.save()
      }

      if (quoteWallet) {
        const totalReceived = trade.executedQuantity * trade.executedPrice - trade.fee.amount
        quoteWallet.balance.available += totalReceived
        await quoteWallet.save()
      }
    }
  }
}

module.exports = new MatchingEngine()
