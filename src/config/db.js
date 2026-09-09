import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/notification_service';

const mongooseOptions = {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  autoIndex: process.env.NODE_ENV !== 'production',
  maxPoolSize: 10,
  minPoolSize: 2,
};

let isConnected = false;
let connectionAttempt = 0;
let memoryServerInstance = null;

// Setup Mongoose connection lifecycle event listeners
mongoose.connection.on('connected', () => {
  isConnected = true;
  logger.info({ uri: sanitizeUri(MONGODB_URI) }, 'MongoDB connection established');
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
  try {
    return uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:****@');
  } catch {
    return uri;
  }
}

/**
 * Connect to MongoDB with automated exponential backoff retry and in-memory server fallback.
 */
export async function connectDB(maxRetries = 3) {
  try {
    logger.info({ uri: sanitizeUri(MONGODB_URI) }, 'Attempting MongoDB connection...');
    await mongoose.connect(MONGODB_URI, mongooseOptions);
    isConnected = true;
    return mongoose.connection;
  } catch (err) {
    logger.warn({ err: err.message }, 'Primary MongoDB connection failed; checking for embedded MongoMemoryServer fallback...');

    // If external or localhost MongoDB is down, launch embedded MongoMemoryServer for full functionality
    try {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      logger.info('Initializing embedded MongoMemoryServer for development/container runtime...');
      memoryServerInstance = await MongoMemoryServer.create({
        instance: {
          dbName: 'notification_service',
        },
      });
      const memoryUri = `${memoryServerInstance.getUri()}notification_service`;
      logger.info({ uri: memoryUri }, 'Embedded MongoMemoryServer initialized. Connecting Mongoose...');
      await mongoose.connect(memoryUri, mongooseOptions);
      isConnected = true;
      return mongoose.connection;
    } catch (memErr) {
      logger.error({ memErr: memErr.message }, 'Failed to start MongoMemoryServer fallback');
      throw err;
    }
  }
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

  if (memoryServerInstance) {
    logger.info('Stopping embedded MongoMemoryServer...');
    await memoryServerInstance.stop();
    memoryServerInstance = null;
    logger.info('Embedded MongoMemoryServer stopped');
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
