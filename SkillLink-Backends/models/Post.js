const mongoose = require("mongoose");

const postSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // ===== Dual-direction discriminator =====
    type: {
      type: String,
      enum: ["offer", "request"],
      default: "offer",
      index: true,
    },

    // ===== Pricing model (offers only) =====
    // "fixed"    → price required, "Book Now" enabled
    // "negotiable" → price optional (suggested starting price), "Make an Offer"
    pricingMode: {
      type: String,
      enum: ["fixed", "negotiable"],
      default: "fixed",
    },

    name: String,

    skill: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      required: true,
    },

    // Only required when type="offer" AND pricingMode="fixed".
    // Enforced in controller, not schema (backward compat).
    price: {
      type: Number,
      min: 0,
      default: null,
    },

    // ===== Request-only fields =====
    budgetMin: {
      type: Number,
      min: 0,
      default: null,
    },
    budgetMax: {
      type: Number,
      min: 0,
      default: null,
    },
    preferredDate: {
      type: Date,
      default: null,
    },

    rating: {
      type: Number,
      default: 5,
    },

    jobsCompleted: {
      type: Number,
      default: 0,
    },

    location: {
      type: String,
      default: "",
    },

    locationCity: {
      type: String,
      default: "",
    },
    locationState: {
      type: String,
      default: "",
    },
    locationCountry: {
      type: String,
      default: "Nigeria",
    },

    tags: [String],

    savedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    media: {
      type: String,
      default: null,
    },

    mediaType: {
      type: String,
      enum: ["image", "video"],
      default: "image",
    },

    likes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    likesCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Feed query performance
postSchema.index({ type: 1, createdAt: -1 });
postSchema.index({ user: 1, type: 1 });

module.exports = mongoose.model("Post", postSchema);