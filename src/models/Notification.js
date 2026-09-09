import mongoose from 'mongoose';

const errorTraceSchema = new mongoose.Schema(
  {
    attempt: { type: Number, required: true },
    error: { type: String, required: true },
    stack: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const deliveryInfoSchema = new mongoose.Schema(
  {
    messageId: { type: String },
    previewUrl: { type: String },
    response: { type: String },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: String,
      required: [true, 'Recipient email is required'],
      lowercase: true,
      trim: true,
      index: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid recipient email address'],
    },
    subject: {
      type: String,
      required: [true, 'Email subject is required'],
      trim: true,
      maxlength: [200, 'Subject cannot exceed 200 characters'],
    },
    template: {
      type: String,
      enum: ['welcome', 'password_reset', 'transactional', 'alert', 'custom'],
      default: 'custom',
      index: true,
    },
    content: {
      body: { type: String, trim: true },
      html: { type: String },
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: ['PENDING', 'QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED'],
      default: 'PENDING',
      index: true,
    },
    priority: {
      type: Number,
      enum: [1, 2, 3], // 1 = High, 2 = Normal, 3 = Low
      default: 2,
    },
    scheduledAt: {
      type: Date,
      index: true,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    jobId: {
      type: String,
      index: true,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    errors: [errorTraceSchema],
    deliveryInfo: {
      type: deliveryInfoSchema,
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for performant querying and filtering
notificationSchema.index({ status: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ scheduledAt: 1, status: 1 });
notificationSchema.index({ userId: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
export default Notification;
