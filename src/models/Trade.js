const mongoose = require("mongoose")

const tradeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    tradingPair: {
      type: String,
      required: true,
      uppercase: true,
    },
    side: {
      type: String,
      enum: ["buy", "sell"],
      required: true,
    },
    type: {
      type: String,
      enum: ["market", "limit", "stop-loss", "take-profit"],
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    executedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    executedPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    fee: {
      amount: {
        type: Number,
        default: 0,
      },
      currency: {
        type: String,
        default: "USDT",
      },
    },
    status: {
      type: String,
      enum: ["pending", "partial", "completed", "cancelled", "failed"],
      default: "pending",
    },
    executedAt: Date,
  },
  {
    timestamps: true,
  },
)

// Index for efficient queries
tradeSchema.index({ userId: 1, createdAt: -1 })
tradeSchema.index({ tradingPair: 1, createdAt: -1 })
tradeSchema.index({ status: 1 })

module.exports = mongoose.model("Trade", tradeSchema)
