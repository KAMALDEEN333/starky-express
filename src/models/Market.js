const mongoose = require("mongoose")

const marketSchema = new mongoose.Schema(
  {
    symbol: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
    },
    baseAsset: {
      type: String,
      required: true,
      uppercase: true,
    },
    quoteAsset: {
      type: String,
      required: true,
      uppercase: true,
    },
    price: {
      current: {
        type: Number,
        required: true,
        min: 0,
      },
      open: {
        type: Number,
        required: true,
        min: 0,
      },
      high: {
        type: Number,
        required: true,
        min: 0,
      },
      low: {
        type: Number,
        required: true,
        min: 0,
      },
      close: {
        type: Number,
        min: 0,
      },
    },
    volume: {
      base: {
        type: Number,
        default: 0,
        min: 0,
      },
      quote: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    change: {
      amount: {
        type: Number,
        default: 0,
      },
      percentage: {
        type: Number,
        default: 0,
      },
    },
    tradingRules: {
      minQuantity: {
        type: Number,
        default: 0.001,
      },
      maxQuantity: {
        type: Number,
        default: 1000000,
      },
      stepSize: {
        type: Number,
        default: 0.001,
      },
      minPrice: {
        type: Number,
        default: 0.01,
      },
      maxPrice: {
        type: Number,
        default: 1000000,
      },
      tickSize: {
        type: Number,
        default: 0.01,
      },
    },
    fees: {
      maker: {
        type: Number,
        default: 0.001, // 0.1%
      },
      taker: {
        type: Number,
        default: 0.001, // 0.1%
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
)

// Index for efficient queries
marketSchema.index({ symbol: 1 })
marketSchema.index({ isActive: 1 })

module.exports = mongoose.model("Market", marketSchema)
