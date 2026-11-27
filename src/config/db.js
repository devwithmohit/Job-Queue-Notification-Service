import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

const mongooseOptions = {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  autoIndex: process.env.NODE_ENV !== 'production',
  maxPoolSize: 10,
  minPoolSize: 2,
};

let isConnected = false;

// Setup Mongoose connection lifecycle event listeners
mongoose.connection.on('connected', () => {
  isConnected = true;
  logger.info({ uri: sanitizeUri(process.env.MONGODB_URI) }, 'MongoDB connection established');
});

mongoose.connection.on('open', () => {
  logger.info('MongoDB database connection is open and ready');
});

mongoose.connection.on('disconnected', () => {
  isConnected = false;
  logger.warn('MongoDB connection disconnected');
});

mongoose.connection.on('reconnected', () => {
  isConnected = true;
  logger.info('MongoDB reconnected successfully');
});

mongoose.connection.on('error', (err) => {
  isConnected = false;
  logger.error({ err }, 'MongoDB connection error encountered');
});

function sanitizeUri(uri) {
  if (!uri) return '';
  try {
    return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:****@');
  } catch {
    return uri;
  }
}

/**
 * Connect to MongoDB strictly via process.env.MONGODB_URI.
 */
export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    const errorMsg = 'MONGODB_URI environment variable is required to connect to MongoDB. In-memory fallback has been removed.';
    logger.fatal(errorMsg);
    throw new Error(errorMsg);
  }

  logger.info({ uri: sanitizeUri(uri) }, 'Attempting MongoDB connection...');
  await mongoose.connect(uri, mongooseOptions);
  isConnected = true;
  return mongoose.connection;
}

/**
 * Disconnect from MongoDB gracefully.
 */
export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    logger.info('Closing MongoDB connection gracefully...');
    await mongoose.connection.close(false);
    isConnected = false;
    logger.info('MongoDB connection closed successfully');
  }
}

/**
 * Inspect MongoDB state for healthcheck endpoint.
 */
export function getDBStatus() {
  const readyStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const stateCode = mongoose.connection.readyState;
  return {
    state: readyStates[stateCode] || 'unknown',
    stateCode,
    isConnected: stateCode === 1,
    host: mongoose.connection.host || null,
    port: mongoose.connection.port || null,
    name: mongoose.connection.name || null,
  };
}

export default { connectDB, disconnectDB, getDBStatus };
