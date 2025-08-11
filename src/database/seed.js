const mongoose = require("mongoose")
const Market = require("../models/Market")
const User = require("../models/User")
const Wallet = require("../models/Wallet")
require("dotenv").config()

const seedData = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/nairo-exchange")

    console.log("Connected to MongoDB")

    // Clear existing data
    await Market.deleteMany({})
    console.log("Cleared existing markets")

    // Seed markets
    const markets = [
      {
        symbol: "BTC/USDT",
        baseAsset: "BTC",
        quoteAsset: "USDT",
        price: {
          current: 43250.0,
          open: 42800.0,
          high: 43500.0,
          low: 42500.0,
        },
        volume: {
          base: 1250.5,
          quote: 53750000,
        },
        change: {
          amount: 450.0,
          percentage: 1.05,
        },
        tradingRules: {
          minQuantity: 0.001,
          maxQuantity: 1000,
          stepSize: 0.001,
          minPrice: 0.01,
          maxPrice: 1000000,
          tickSize: 0.01,
        },
        fees: {
          maker: 0.001,
          taker: 0.001,
        },
      },
      {
        symbol: "ETH/USDT",
        baseAsset: "ETH",
        quoteAsset: "USDT",
        price: {
          current: 2680.5,
          open: 2650.0,
          high: 2720.0,
          low: 2630.0,
        },
        volume: {
          base: 8750.2,
          quote: 23450000,
        },
        change: {
          amount: 30.5,
          percentage: 1.15,
        },
        tradingRules: {
          minQuantity: 0.01,
          maxQuantity: 10000,
          stepSize: 0.01,
          minPrice: 0.01,
          maxPrice: 100000,
          tickSize: 0.01,
        },
      },
      {
        symbol: "SOL/USDT",
        baseAsset: "SOL",
        quoteAsset: "USDT",
        price: {
          current: 98.75,
          open: 94.2,
          high: 102.5,
          low: 93.8,
        },
        volume: {
          base: 125000,
          quote: 12250000,
        },
        change: {
          amount: 4.55,
          percentage: 4.83,
        },
        tradingRules: {
          minQuantity: 0.1,
          maxQuantity: 100000,
          stepSize: 0.1,
          minPrice: 0.01,
          maxPrice: 10000,
          tickSize: 0.01,
        },
      },
      {
        symbol: "ADA/USDT",
        baseAsset: "ADA",
        quoteAsset: "USDT",
        price: {
          current: 0.52,
          open: 0.525,
          high: 0.535,
          low: 0.515,
        },
        volume: {
          base: 25000000,
          quote: 13000000,
        },
        change: {
          amount: -0.005,
          percentage: -0.95,
        },
        tradingRules: {
          minQuantity: 1,
          maxQuantity: 1000000,
          stepSize: 1,
          minPrice: 0.001,
          maxPrice: 100,
          tickSize: 0.001,
        },
      },
    ]

    await Market.insertMany(markets)
    console.log("Seeded markets successfully")

    // Create demo user
    const demoUser = new User({
      firstName: "Demo",
      lastName: "User",
      email: "demo@nairoexchange.com",
      password: "DemoPassword123!",
      isEmailVerified: true,
      kycStatus: "approved",
      kycLevel: 2,
    })

    await demoUser.save()
    console.log("Created demo user")

    // Create demo wallets
    const currencies = ["BTC", "ETH", "SOL", "ADA", "USDT"]
    const wallets = currencies.map((currency) => ({
      userId: demoUser._id,
      currency,
      balance: {
        available: currency === "USDT" ? 10000 : Math.random() * 10,
        locked: 0,
      },
    }))

    await Wallet.insertMany(wallets)
    console.log("Created demo wallets")

    console.log("Database seeded successfully!")
    console.log("Demo user credentials:")
    console.log("Email: demo@nairoexchange.com")
    console.log("Password: DemoPassword123!")

    process.exit(0)
  } catch (error) {
    console.error("Seeding error:", error)
    process.exit(1)
  }
}

seedData()
