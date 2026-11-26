const mongoose = require("mongoose");

const historyEntrySchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null, // null for system events (expiry)
    },
    actorRole: {
      type: String,
      enum: ["customer", "provider", null],
      default: null,
    },
    action: {
      type: String,
      enum: ["offer", "counter", "accept", "reject", "cancel", "expire"],
      required: true,
    },
    amount: {
      type: Number,
      default: null,
    },
    description: {
      type: String,
      default: "",
    },
    deliveryDate: {
      type: Date,
      default: null,
    },
    reason: {
      type: String,
      default: "",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const negotiationSchema = new mongoose.Schema(
  {
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      required: true,
      index: true,
    },
    postType: {
      type: String,
      enum: ["offer", "request"],
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    provider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    status: {
      type: String,
      enum: ["pending", "countered", "accepted", "rejected", "expired", "cancelled"],
      default: "pending",
      index: true,
    },
    currentTurn: {
      type: String,
      enum: ["customer", "provider"],
      required: true,
    },

    currentAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    currentDescription: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    currentDeliveryDate: {
      type: Date,
      default: null,
    },

    agreedAmount: {
      type: Number,
      default: null,
    },
    agreedDescription: {
      type: String,
      default: null,
    },
    agreedDeliveryDate: {
      type: Date,
      default: null,
    },

    rounds: {
      type: Number,
      default: 1,
      min: 1,
    },
    maxRounds: {
      type: Number,
      default: 10,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },

    // Used to enforce "only one accepted negotiation per request post"
    // via a partial unique index. Always null for offer-post negotiations.
    acceptedUniqueKey: {
      type: String,
      default: null,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    expiredAt: {
      type: Date,
      default: null,
    },

    history: {
      type: [historyEntrySchema],
      default: [],
    },
  },
  { timestamps: true }
);

// One *active* negotiation per (post, customer) at a time.
// Accepted/rejected/expired/cancelled ones don't block a new negotiation.
negotiationSchema.index(
  { post: 1, customer: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["pending", "countered"] },
    },
  }
);

// Hard guarantee: at most one accepted negotiation per request post.
// Offer-post negotiations leave acceptedUniqueKey null, so this index ignores them.
negotiationSchema.index(
  { acceptedUniqueKey: 1 },
  {
    unique: true,
    partialFilterExpression: { acceptedUniqueKey: { $type: "string" } },
  }
);

// Feed queries
negotiationSchema.index({ customer: 1, status: 1, updatedAt: -1 });
negotiationSchema.index({ provider: 1, status: 1, updatedAt: -1 });

module.exports = mongoose.model("Negotiation", negotiationSchema);