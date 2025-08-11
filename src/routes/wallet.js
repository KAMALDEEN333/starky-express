const express = require("express")
const { body, validationResult } = require("express-validator")
const Wallet = require("../models/Wallet")
const auth = require("../middleware/auth")
const logger = require("../utils/logger")

const router = express.Router()

// Get user wallets
router.get("/", auth, async (req, res) => {
  try {
    const wallets = await Wallet.find({ userId: req.userId, isActive: true })
      .select("-privateKey")
      .sort({ currency: 1 })

    // Calculate total portfolio value (simplified - in real app, you'd use current market prices)
    let totalValue = 0
    const walletsWithValue = wallets.map((wallet) => {
      // Mock price calculation - in real app, fetch from price API
      const mockPrice =
        wallet.currency === "BTC" ? 43250 : wallet.currency === "ETH" ? 2680 : wallet.currency === "USDT" ? 1 : 100

      const value = wallet.totalBalance * mockPrice
      totalValue += value

      return {
        ...wallet.toObject(),
        currentPrice: mockPrice,
        value: value,
        totalBalance: wallet.totalBalance,
      }
    })

    res.json({
      success: true,
      wallets: walletsWithValue,
      totalPortfolioValue: totalValue,
    })
  } catch (error) {
    logger.error("Get wallets error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Get specific wallet
router.get("/:currency", auth, async (req, res) => {
  try {
    const { currency } = req.params

    let wallet = await Wallet.findOne({
      userId: req.userId,
      currency: currency.toUpperCase(),
      isActive: true,
    }).select("-privateKey")

    // Create wallet if it doesn't exist
    if (!wallet) {
      wallet = new Wallet({
        userId: req.userId,
        currency: currency.toUpperCase(),
        balance: {
          available: 0,
          locked: 0,
        },
      })
      await wallet.save()
    }

    res.json({
      success: true,
      wallet: {
        ...wallet.toObject(),
        totalBalance: wallet.totalBalance,
      },
    })
  } catch (error) {
    logger.error("Get wallet error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Deposit (simulate)
router.post(
  "/deposit",
  auth,
  [
    body("currency").notEmpty().withMessage("Currency is required"),
    body("amount").isFloat({ min: 0.001 }).withMessage("Amount must be at least 0.001"),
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

      const { currency, amount } = req.body

      // Find or create wallet
      let wallet = await Wallet.findOne({
        userId: req.userId,
        currency: currency.toUpperCase(),
      })

      if (!wallet) {
        wallet = new Wallet({
          userId: req.userId,
          currency: currency.toUpperCase(),
          balance: {
            available: 0,
            locked: 0,
          },
        })
      }

      // Add to available balance
      wallet.balance.available += Number.parseFloat(amount)
      await wallet.save()

      logger.info(`Deposit: ${amount} ${currency} to user ${req.userId}`)

      res.json({
        success: true,
        message: "Deposit successful",
        wallet: {
          currency: wallet.currency,
          balance: wallet.balance,
          totalBalance: wallet.totalBalance,
        },
      })
    } catch (error) {
      logger.error("Deposit error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Withdraw (simulate)
router.post(
  "/withdraw",
  auth,
  [
    body("currency").notEmpty().withMessage("Currency is required"),
    body("amount").isFloat({ min: 0.001 }).withMessage("Amount must be at least 0.001"),
    body("address").notEmpty().withMessage("Withdrawal address is required"),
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

      const { currency, amount, address } = req.body

      // Find wallet
      const wallet = await Wallet.findOne({
        userId: req.userId,
        currency: currency.toUpperCase(),
        isActive: true,
      })

      if (!wallet) {
        return res.status(404).json({
          success: false,
          message: "Wallet not found",
        })
      }

      // Check balance
      if (wallet.balance.available < Number.parseFloat(amount)) {
        return res.status(400).json({
          success: false,
          message: "Insufficient balance",
        })
      }

      // Deduct from available balance
      wallet.balance.available -= Number.parseFloat(amount)
      await wallet.save()

      logger.info(`Withdrawal: ${amount} ${currency} from user ${req.userId} to ${address}`)

      res.json({
        success: true,
        message: "Withdrawal initiated successfully",
        wallet: {
          currency: wallet.currency,
          balance: wallet.balance,
          totalBalance: wallet.totalBalance,
        },
      })
    } catch (error) {
      logger.error("Withdraw error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Get transaction history (simplified)
router.get("/transactions", auth, async (req, res) => {
  try {
    const { currency, type, limit = 50, page = 1 } = req.query

    // In a real application, you'd have a separate Transaction model
    // For now, we'll return mock data
    const mockTransactions = [
      {
        id: "1",
        type: "deposit",
        currency: "BTC",
        amount: 0.5,
        status: "completed",
        txHash: "0x1234567890abcdef",
        createdAt: new Date(Date.now() - 86400000), // 1 day ago
      },
      {
        id: "2",
        type: "withdrawal",
        currency: "ETH",
        amount: 2.0,
        status: "pending",
        txHash: null,
        createdAt: new Date(Date.now() - 3600000), // 1 hour ago
      },
      {
        id: "3",
        type: "trade",
        currency: "USDT",
        amount: 1000,
        status: "completed",
        txHash: null,
        createdAt: new Date(Date.now() - 1800000), // 30 minutes ago
      },
    ]

    let filteredTransactions = mockTransactions

    if (currency) {
      filteredTransactions = filteredTransactions.filter((tx) => tx.currency.toLowerCase() === currency.toLowerCase())
    }

    if (type) {
      filteredTransactions = filteredTransactions.filter((tx) => tx.type === type)
    }

    const startIndex = (Number.parseInt(page) - 1) * Number.parseInt(limit)
    const endIndex = startIndex + Number.parseInt(limit)
    const paginatedTransactions = filteredTransactions.slice(startIndex, endIndex)

    res.json({
      success: true,
      transactions: paginatedTransactions,
      pagination: {
        page: Number.parseInt(page),
        limit: Number.parseInt(limit),
        total: filteredTransactions.length,
        pages: Math.ceil(filteredTransactions.length / Number.parseInt(limit)),
      },
    })
  } catch (error) {
    logger.error("Get transactions error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

module.exports = router
