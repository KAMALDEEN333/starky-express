const mongoose = require("mongoose")

const walletSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
    },
    balance: {
      available: {
        type: Number,
        default: 0,
        min: 0,
      },
      locked: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    address: {
      type: String,
      sparse: true, // Allow multiple null values
    },
    privateKey: {
      type: String,
      select: false, // Never include in queries by default
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
)

// Compound index for user and currency
walletSchema.index({ userId: 1, currency: 1 }, { unique: true })

// Virtual for total balance
walletSchema.virtual("totalBalance").get(function () {
  return this.balance.available + this.balance.locked
})

module.exports = mongoose.model("Wallet", walletSchema)
