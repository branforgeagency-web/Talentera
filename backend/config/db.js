const mongoose = require("mongoose");
const dns = require("dns");

// Set DNS servers to resolve MongoDB Atlas SRV records if local DNS fails
dns.setServers(["8.8.8.8", "1.1.1.1"]);

async function connectDB() {
  try {
    // Pool and timeouts sized for many users at once: requests queue briefly for a free connection
    // instead of failing, and a dead connection is dropped quickly instead of hanging a request.
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      maxPoolSize: Number(process.env.MONGO_MAX_POOL || 50),
      minPoolSize: Number(process.env.MONGO_MIN_POOL || 5),
      serverSelectionTimeoutMS: 15000,
      socketTimeoutMS: 90000,
      connectTimeoutMS: 15000,
      maxIdleTimeMS: 60000,
      retryWrites: true,
    });
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  }
}

module.exports = connectDB;

