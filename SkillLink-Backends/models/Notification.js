const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: [
        "booking_request",
        "booking_accepted",
        "booking_rejected",
        "booking_cancelled",
        "booking_completed",        
        "payment_received",
        "funds_released",
        "chat_message",
        "warning_received",
        "account_suspended",
        "account_banned",
        "appeal_accepted",
        "appeal_rejected",
        "circle_reply",
        "negotiation_new_offer",
        "negotiation_new_proposal",
        "negotiation_counteroffer",
        "negotiation_accepted",
        "negotiation_rejected",
        "negotiation_cancelled",
        "negotiation_expired", 
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    data: {
      bookingId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Booking",
      },
      clientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
      providerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
      // Additional metadata
      extra: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
    },
    read: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Index for faster queries
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
notificationSchema.index({ "data.bookingId": 1 });

module.exports = mongoose.model("Notification", notificationSchema);