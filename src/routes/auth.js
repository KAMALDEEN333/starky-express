const express = require("express")
const jwt = require("jsonwebtoken")
const speakeasy = require("speakeasy")
const QRCode = require("qrcode")
const { body, validationResult } = require("express-validator")
const User = require("../models/User")
const auth = require("../middleware/auth")
const logger = require("../utils/logger")

const router = express.Router()

// Register
router.post(
  "/register",
  [
    body("firstName").trim().isLength({ min: 2 }).withMessage("First name must be at least 2 characters"),
    body("lastName").trim().isLength({ min: 2 }).withMessage("Last name must be at least 2 characters"),
    body("email").isEmail().normalizeEmail().withMessage("Please provide a valid email"),
    body("password")
      .isLength({ min: 8 })
      .withMessage("Password must be at least 8 characters")
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage("Password must contain uppercase, lowercase, number and special character"),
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

      const { firstName, lastName, email, password } = req.body

      // Check if user already exists
      const existingUser = await User.findOne({ email })
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: "User already exists with this email",
        })
      }

      // Create new user
      const user = new User({
        firstName,
        lastName,
        email,
        password,
      })

      await user.save()

      // Generate JWT token
      const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || "nairo-exchange-secret", {
        expiresIn: "7d",
      })

      logger.info(`New user registered: ${email}`)

      res.status(201).json({
        success: true,
        message: "User registered successfully",
        token,
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          kycStatus: user.kycStatus,
          kycLevel: user.kycLevel,
        },
      })
    } catch (error) {
      logger.error("Registration error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Login
router.post(
  "/login",
  [
    body("email").isEmail().normalizeEmail().withMessage("Please provide a valid email"),
    body("password").notEmpty().withMessage("Password is required"),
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

      const { email, password, twoFactorCode } = req.body

      // Find user
      const user = await User.findOne({ email })
      if (!user) {
        return res.status(401).json({
          success: false,
          message: "Invalid credentials",
        })
      }

      // Check password
      const isPasswordValid = await user.comparePassword(password)
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: "Invalid credentials",
        })
      }

      // Check if account is suspended
      if (user.isSuspended) {
        return res.status(403).json({
          success: false,
          message: "Account is suspended",
          reason: user.suspensionReason,
        })
      }

      // Check 2FA if enabled
      if (user.twoFactorEnabled) {
        if (!twoFactorCode) {
          return res.status(200).json({
            success: true,
            requiresTwoFactor: true,
            message: "Two-factor authentication required",
          })
        }

        const verified = speakeasy.totp.verify({
          secret: user.twoFactorSecret,
          encoding: "base32",
          token: twoFactorCode,
          window: 2,
        })

        if (!verified) {
          return res.status(401).json({
            success: false,
            message: "Invalid two-factor authentication code",
          })
        }
      }

      // Update last login
      user.lastLogin = new Date()
      user.ipAddress = req.ip
      user.userAgent = req.get("User-Agent")
      await user.save()

      // Generate JWT token
      const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET || "nairo-exchange-secret", {
        expiresIn: "7d",
      })

      logger.info(`User logged in: ${email}`)

      res.json({
        success: true,
        message: "Login successful",
        token,
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          kycStatus: user.kycStatus,
          kycLevel: user.kycLevel,
          twoFactorEnabled: user.twoFactorEnabled,
        },
      })
    } catch (error) {
      logger.error("Login error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

// Get current user
router.get("/me", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password -twoFactorSecret")

    res.json({
      success: true,
      user,
    })
  } catch (error) {
    logger.error("Get user error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Setup 2FA
router.post("/setup-2fa", auth, async (req, res) => {
  try {
    const user = await User.findById(req.userId)

    if (user.twoFactorEnabled) {
      return res.status(400).json({
        success: false,
        message: "Two-factor authentication is already enabled",
      })
    }

    const secret = speakeasy.generateSecret({
      name: `Nairo Exchange (${user.email})`,
      issuer: "Nairo Exchange",
    })

    // Generate QR code
    const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url)

    // Save secret temporarily (not enabled yet)
    user.twoFactorSecret = secret.base32
    await user.save()

    res.json({
      success: true,
      secret: secret.base32,
      qrCode: qrCodeUrl,
      manualEntryKey: secret.base32,
    })
  } catch (error) {
    logger.error("Setup 2FA error:", error)
    res.status(500).json({
      success: false,
      message: "Internal server error",
    })
  }
})

// Verify and enable 2FA
router.post(
  "/verify-2fa",
  auth,
  [body("token").isLength({ min: 6, max: 6 }).withMessage("Token must be 6 digits")],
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

      const { token } = req.body
      const user = await User.findById(req.userId)

      if (!user.twoFactorSecret) {
        return res.status(400).json({
          success: false,
          message: "Two-factor authentication setup not initiated",
        })
      }

      const verified = speakeasy.totp.verify({
        secret: user.twoFactorSecret,
        encoding: "base32",
        token,
        window: 2,
      })

      if (!verified) {
        return res.status(400).json({
          success: false,
          message: "Invalid token",
        })
      }

      user.twoFactorEnabled = true
      await user.save()

      logger.info(`2FA enabled for user: ${user.email}`)

      res.json({
        success: true,
        message: "Two-factor authentication enabled successfully",
      })
    } catch (error) {
      logger.error("Verify 2FA error:", error)
      res.status(500).json({
        success: false,
        message: "Internal server error",
      })
    }
  },
)

module.exports = router
