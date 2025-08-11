const mongoose = require("mongoose")

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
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
      min: 0,
    },
    stopPrice: {
      type: Number,
      min: 0,
    },
    executedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingQuantity: {
      type: Number,
      min: 0,
    },
    averagePrice: {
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
    timeInForce: {
      type: String,
      enum: ["GTC", "IOC", "FOK"], // Good Till Cancelled, Immediate or Cancel, Fill or Kill
      default: "GTC",
    },
    clientOrderId: String,
    executedAt: Date,
    cancelledAt: Date,
  },
  {
    timestamps: true,
  },
)

// Calculate remaining quantity before saving
orderSchema.pre("save", function (next) {
  this.remainingQuantity = this.quantity - this.executedQuantity
  next()
})

// Index for efficient queries
orderSchema.index({ userId: 1, createdAt: -1 })
orderSchema.index({ tradingPair: 1, status: 1 })
orderSchema.index({ status: 1, createdAt: -1 })

module.exports = mongoose.model("Order", orderSchema)
