const jwt = require("jsonwebtoken")
const User = require("../models/User")
const logger = require("../utils/logger")

const auth = async (req, res, next) => {
  try {
    const token = req.header("Authorization")?.replace("Bearer ", "")

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Access denied. No token provided.",
      })
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || "nairo-exchange-secret")

    // Check if user still exists and is active
    const user = await User.findById(decoded.userId)
    if (!user || !user.isActive || user.isSuspended) {
      return res.status(401).json({
        success: false,
        message: "Access denied. Invalid token or account suspended.",
      })
    }

    req.userId = decoded.userId
    req.user = user
    next()
  } catch (error) {
    logger.error("Auth middleware error:", error)
    res.status(401).json({
      success: false,
      message: "Access denied. Invalid token.",
    })
  }
}

module.exports = auth
