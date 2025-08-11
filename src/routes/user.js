const express = require("express")
const { body, validationResult } = require("express-validator")
const User = require("../models/User")
const Wallet = require("../models/Wallet")
const auth = require("../middleware/auth")
const logger = require("../utils/logger")

const router = express.Router()

// Get user profile
router.get("/profile", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select(
      "-password -twoFactorSecret -emailVerificationToken -passwordResetToken",
    )

    res.json({
      success: true,
      user,
    })
  } catch (error) {
    logger.error("Get profile error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Update user profile
router.put(
  "/profile",
  auth,
  [
    body("firstName").optional().trim().isLength({ min: 2 }).withMessage("First name must be at least 2 characters"),
    body("lastName").optional().trim().isLength({ min: 2 }).withMessage("Last name must be at least 2 characters"),
    body("tradingPreferences.defaultTradingPair").optional().isString(),
    body("tradingPreferences.riskLevel").optional().isIn(["low", "medium", "high"]),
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

      const { firstName, lastName, tradingPreferences } = req.body

      const updateData = {}
      if (firstName) updateData.firstName = firstName
      if (lastName) updateData.lastName = lastName
      if (tradingPreferences) updateData.tradingPreferences = tradingPreferences

      const user = await User.findByIdAndUpdate(req.userId, updateData, { new: true, runValidators: true }).select(
        "-password -twoFactorSecret",
      )

      logger.info(`Profile updated for user: ${user.email}`)

      res.json({
        success: true,
        message: "Profile updated successfully",
        user,
      })
    } catch (error) {
      logger.error("Update profile error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Get user statistics
router.get("/stats", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId)
    const wallets = await Wallet.find({ userId: req.userId, isActive: true })

    // Calculate portfolio value (mock calculation)
    let totalPortfolioValue = 0
    wallets.forEach((wallet) => {
      const mockPrice =
        wallet.currency === "BTC" ? 43250 : wallet.currency === "ETH" ? 2680 : wallet.currency === "USDT" ? 1 : 100
      totalPortfolioValue += (wallet.balance.available + wallet.balance.locked) * mockPrice
    })

    const stats = {
      accountAge: Math.floor((Date.now() - user.createdAt) / (1000 * 60 * 60 * 24)), // days
      totalPortfolioValue,
      kycLevel: user.kycLevel,
      kycStatus: user.kycStatus,
      twoFactorEnabled: user.twoFactorEnabled,
      lastLogin: user.lastLogin,
      totalWallets: wallets.length,
      activeWallets: wallets.filter((w) => w.balance.available > 0 || w.balance.locked > 0).length,
    }

    res.json({
      success: true,
      stats,
    })
  } catch (error) {
    logger.error("Get user stats error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Change password
router.put(
  "/change-password",
  auth,
  [
    body("currentPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword")
      .isLength({ min: 8 })
      .withMessage("New password must be at least 8 characters")
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage("New password must contain uppercase, lowercase, number and special character"),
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

      const { currentPassword, newPassword } = req.body
      const user = await User.findById(req.userId)

      // Verify current password
      const isCurrentPasswordValid = await user.comparePassword(currentPassword)
      if (!isCurrentPasswordValid) {
        return res.status(400).json({
          success: false,
          message: "Current password is incorrect",
        })
      }

      // Update password
      user.password = newPassword
      await user.save()

      logger.info(`Password changed for user: ${user.email}`)

      res.json({
        success: true,
        message: "Password changed successfully",
      })
    } catch (error) {
      logger.error("Change password error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

module.exports = router
