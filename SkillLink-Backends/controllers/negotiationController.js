const Negotiation = require("../models/Negotiation");
const Post = require("../models/Post");
const Booking = require("../models/Booking");
const notificationController = require("./notificationController");

const MIN_BOOKING_PRICE = Number(process.env.MIN_BOOKING_PRICE) || 5000;
const MAX_ROUNDS = 10;
const EXPIRY_DAYS = 7;

// ======================================================
// HELPERS
// ======================================================
const populateNegotiation = (id) =>
  Negotiation.findById(id)
    .populate({
      path: "post",
      select: "skill description type pricingMode price budgetMin budgetMax media mediaType locationCity locationState user",
      populate: { path: "user", select: "name profileImage rating isVerified" },
    })
    .populate("customer", "name profileImage rating isVerified")
    .populate("provider", "name profileImage rating isVerified")
    .populate("history.actor", "name profileImage")
    .lean();

const decorateForUser = (n, userId) => {
  if (!n) return n;
  const uid = String(userId);
  const myRole = String(n.customer?._id) === uid
    ? "customer"
    : String(n.provider?._id) === uid
    ? "provider"
    : null;
  const isMyTurn = n.currentTurn === myRole;
  const isActive = ["pending", "countered"].includes(n.status);
  const isExpired = new Date(n.expiresAt) < new Date();
  const canCounter = isMyTurn && isActive && !isExpired && n.rounds < n.maxRounds;
  const canAccept = isMyTurn && isActive && !isExpired;
  const canReject = canAccept;
  const canCancel = myRole !== null && isActive && !isExpired;

  return {
    ...n,
    myRole,
    isMyTurn,
    canCounter,
    canAccept,
    canReject,
    canCancel,
  };
};

const fireNotification = async (userId, type, title, message, extra) => {
  try {
    await notificationController.createNotification(userId, type, title, message, {
      extra,
    });
  } catch (e) {
    console.error(`Negotiation notification (${type}) failed:`, e.message);
  }
};

const markAsExpired = async (neg) => {
  const updated = await Negotiation.findOneAndUpdate(
    { _id: neg._id, status: { $in: ["pending", "countered"] } },
    {
      $set: { status: "expired", expiredAt: new Date() },
      $push: {
        history: {
          action: "expire",
          reason: "Timed out after 7 days without agreement",
          createdAt: new Date(),
        },
      },
    },
    { new: true }
  );
  if (updated) {
    const skill = neg.post?.skill || "your negotiation";
    await Promise.all([
      fireNotification(
        updated.customer,
        "negotiation_expired",
        "Negotiation expired",
        `Your negotiation for "${skill}" expired without agreement.`,
        { negotiationId: String(updated._id), postId: String(updated.post) }
      ),
      fireNotification(
        updated.provider,
        "negotiation_expired",
        "Negotiation expired",
        `Your negotiation for "${skill}" expired without agreement.`,
        { negotiationId: String(updated._id), postId: String(updated.post) }
      ),
    ]);
  }
  return updated;
};

const lazyExpireList = async (negotiations) => {
  const now = new Date();
  const toExpire = negotiations.filter(
    (n) => ["pending", "countered"].includes(n.status) && new Date(n.expiresAt) < now
  );
  for (const n of toExpire) {
    await markAsExpired(n);
    n.status = "expired";
  }
};

// ======================================================
// CREATE NEGOTIATION
// POST /api/negotiations
// Body: { postId, amount, description, deliveryDate? }
// ======================================================
const createNegotiation = async (req, res) => {
  try {
    const { postId, amount, description, deliveryDate } = req.body;
    const userId = req.user._id;

    if (!postId || amount == null || !description) {
      return res.status(400).json({
        success: false,
        message: "postId, amount, and description are required.",
      });
    }
    const amt = Number(amount);
    if (isNaN(amt) || amt < MIN_BOOKING_PRICE) {
      return res.status(400).json({
        success: false,
        message: `Offers must be at least ₦${MIN_BOOKING_PRICE.toLocaleString()} (escrow minimum).`,
      });
    }
    if (String(description).trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: "Description must be at least 10 characters.",
      });
    }

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).json({ success: false, message: "Post not found." });
    }

    // Determine roles
    const isOfferPost = (post.type || "offer") === "offer";
    const isRequestPost = post.type === "request";

    if (!isOfferPost && !isRequestPost) {
      return res.status(400).json({ success: false, message: "Invalid post type." });
    }
    if (isOfferPost && post.pricingMode !== "negotiable") {
      return res.status(400).json({
        success: false,
        message: "This offer uses fixed pricing. Use the book button instead.",
      });
    }

    let customerId, providerId, initiatorRole, otherRole;
    if (isOfferPost) {
      if (String(post.user) === String(userId)) {
        return res.status(400).json({
          success: false,
          message: "You cannot negotiate on your own post.",
        });
      }
      customerId = userId;
      providerId = post.user;
      initiatorRole = "customer";
      otherRole = "provider";
    } else {
      // request post — the poster is the customer, the responder is the provider
      if (String(post.user) === String(userId)) {
        return res.status(400).json({
          success: false,
          message: "You cannot submit a proposal on your own request.",
        });
      }
      customerId = post.user;
      providerId = userId;
      initiatorRole = "provider";
      otherRole = "customer";
    }

    // Duplicate active negotiation check (unique index also enforces this)
    const existing = await Negotiation.findOne({
      post: post._id,
      customer: customerId,
      status: { $in: ["pending", "countered"] },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "You already have an active negotiation on this post.",
        data: { negotiationId: existing._id },
      });
    }

    const expiresAt = new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    const negotiation = await Negotiation.create({
      post: post._id,
      postType: post.type || "offer",
      customer: customerId,
      provider: providerId,
      status: "pending",
      currentTurn: otherRole,
      currentAmount: amt,
      currentDescription: String(description).trim(),
      currentDeliveryDate: deliveryDate ? new Date(deliveryDate) : null,
      rounds: 1,
      maxRounds: MAX_ROUNDS,
      expiresAt,
      history: [
        {
          actor: userId,
          actorRole: initiatorRole,
          action: "offer",
          amount: amt,
          description: String(description).trim(),
          deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        },
      ],
    });

    // Notify the other party
    const skill = post.skill || "your post";
    const notifType = isOfferPost ? "negotiation_new_offer" : "negotiation_new_proposal";
    const notifTitle = isOfferPost
      ? `New offer from ${req.user.name}`
      : `New proposal from ${req.user.name}`;
    const notifMessage = `${req.user.name} ${
      isOfferPost ? "offered" : "proposed"
    } ₦${amt.toLocaleString()} for: ${skill}`;

    await fireNotification(
      otherRole === "customer" ? customerId : providerId,
      notifType,
      notifTitle,
      notifMessage,
      {
        negotiationId: String(negotiation._id),
        postId: String(post._id),
        role: otherRole,
      }
    );

    const populated = await populateNegotiation(negotiation._id);
    res.status(201).json({
      success: true,
      data: decorateForUser(populated, userId),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "You already have an active negotiation on this post.",
      });
    }
    console.error("Create negotiation error:", error);
    res.status(500).json({ success: false, message: "Failed to create negotiation." });
  }
};

// ======================================================
// LIST MY NEGOTIATIONS
// GET /api/negotiations?role=customer|provider|all&status=&page=1&limit=20
// ======================================================
const listNegotiations = async (req, res) => {
  try {
    const userId = req.user._id;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);
    const skip = (page - 1) * limit;
    const role = req.query.role || "all";
    const statusFilter = req.query.status;

    const filter = {};
    if (role === "customer") filter.customer = userId;
    else if (role === "provider") filter.provider = userId;
    else filter.$or = [{ customer: userId }, { provider: userId }];

    if (statusFilter) filter.status = statusFilter;

    const [rawItems, total] = await Promise.all([
      Negotiation.find(filter)
        .populate({
          path: "post",
          select: "skill description type pricingMode price media mediaType",
        })
        .populate("customer", "name profileImage rating isVerified")
        .populate("provider", "name profileImage rating isVerified")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Negotiation.countDocuments(filter),
    ]);

    await lazyExpireList(rawItems);

    res.json({
      success: true,
      data: rawItems.map((n) => decorateForUser(n, userId)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("List negotiations error:", error);
    res.status(500).json({ success: false, message: "Failed to load negotiations." });
  }
};

// ======================================================
// GET ONE
// GET /api/negotiations/:id
// ======================================================
const getNegotiation = async (req, res) => {
  try {
    const userId = req.user._id;
    const populated = await populateNegotiation(req.params.id);
    if (!populated) {
      return res.status(404).json({ success: false, message: "Negotiation not found." });
    }
    const isParticipant =
      String(populated.customer?._id) === String(userId) ||
      String(populated.provider?._id) === String(userId);
    if (!isParticipant) {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    // Lazy expiry
    if (
      ["pending", "countered"].includes(populated.status) &&
      new Date(populated.expiresAt) < new Date()
    ) {
      await markAsExpired(populated);
      populated.status = "expired";
    }

    res.json({ success: true, data: decorateForUser(populated, userId) });
  } catch (error) {
    console.error("Get negotiation error:", error);
    res.status(500).json({ success: false, message: "Failed to load negotiation." });
  }
};

// ======================================================
// COUNTER
// POST /api/negotiations/:id/counter
// Body: { amount, description, deliveryDate? }
// ======================================================
const counterOffer = async (req, res) => {
  try {
    const userId = req.user._id;
    const { amount, description, deliveryDate } = req.body;

    const amt = Number(amount);
    if (isNaN(amt) || amt < MIN_BOOKING_PRICE) {
      return res.status(400).json({
        success: false,
        message: `Counteroffers must be at least ₦${MIN_BOOKING_PRICE.toLocaleString()}.`,
      });
    }
    if (!description || String(description).trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: "Description must be at least 10 characters.",
      });
    }

    const neg = await Negotiation.findById(req.params.id).populate("post", "skill");
    if (!neg) return res.status(404).json({ success: false, message: "Not found." });

    const uid = String(userId);
    const myRole =
      String(neg.customer) === uid ? "customer" : String(neg.provider) === uid ? "provider" : null;
    if (!myRole) return res.status(403).json({ success: false, message: "Not authorized." });

    if (!["pending", "countered"].includes(neg.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot counter a negotiation that is ${neg.status}.`,
      });
    }
    if (new Date(neg.expiresAt) < new Date()) {
      await markAsExpired(neg);
      return res.status(400).json({ success: false, message: "Negotiation has expired." });
    }
    if (neg.currentTurn !== myRole) {
      return res.status(403).json({ success: false, message: "It's not your turn." });
    }
    if (neg.rounds >= neg.maxRounds) {
      return res.status(400).json({
        success: false,
        message: `Maximum ${MAX_ROUNDS} rounds reached. Accept or reject to finish.`,
      });
    }

    const otherRole = myRole === "customer" ? "provider" : "customer";

    // Atomic update — same pattern as accept to prevent race conditions
    const updated = await Negotiation.findOneAndUpdate(
      {
        _id: neg._id,
        status: { $in: ["pending", "countered"] },
        currentTurn: myRole,
        rounds: { $lt: neg.maxRounds },
      },
      {
        $set: {
          status: "countered",
          currentTurn: otherRole,
          currentAmount: amt,
          currentDescription: String(description).trim(),
          currentDeliveryDate: deliveryDate ? new Date(deliveryDate) : null,
        },
        $inc: { rounds: 1 },
        $push: {
          history: {
            actor: userId,
            actorRole: myRole,
            action: "counter",
            amount: amt,
            description: String(description).trim(),
            deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
            createdAt: new Date(),
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        success: false,
        message: "Could not process counter. State may have changed.",
      });
    }

    const recipientId = otherRole === "customer" ? updated.customer : updated.provider;
    await fireNotification(
      recipientId,
      "negotiation_counteroffer",
      `Counteroffer from ${req.user.name}`,
      `${req.user.name} countered with ₦${amt.toLocaleString()} for: ${neg.post?.skill || "your post"}`,
      {
        negotiationId: String(updated._id),
        postId: String(updated.post),
        role: otherRole,
      }
    );

    const populated = await populateNegotiation(updated._id);
    res.json({ success: true, data: decorateForUser(populated, userId) });
  } catch (error) {
    console.error("Counter error:", error);
    res.status(500).json({ success: false, message: "Failed to counter." });
  }
};

// ======================================================
// ACCEPT → creates booking
// POST /api/negotiations/:id/accept
// ======================================================
const acceptOffer = async (req, res) => {
  try {
    const userId = req.user._id;
    const neg = await Negotiation.findById(req.params.id).populate("post");
    if (!neg) return res.status(404).json({ success: false, message: "Not found." });

    const uid = String(userId);
    const myRole =
      String(neg.customer) === uid ? "customer" : String(neg.provider) === uid ? "provider" : null;
    if (!myRole) return res.status(403).json({ success: false, message: "Not authorized." });

    if (!["pending", "countered"].includes(neg.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot accept a negotiation that is ${neg.status}.`,
      });
    }
    if (new Date(neg.expiresAt) < new Date()) {
      await markAsExpired(neg);
      return res.status(400).json({ success: false, message: "Negotiation has expired." });
    }
    if (neg.currentTurn !== myRole) {
      return res.status(403).json({ success: false, message: "It's not your turn." });
    }
    if (!neg.post) {
      return res.status(400).json({
        success: false,
        message: "The original post has been removed.",
      });
    }

    // Atomic accept with unique-index protection for request posts
    let accepted;
    try {
      accepted = await Negotiation.findOneAndUpdate(
        {
          _id: neg._id,
          status: { $in: ["pending", "countered"] },
          currentTurn: myRole,
        },
        {
          $set: {
            status: "accepted",
            agreedAmount: neg.currentAmount,
            agreedDescription: neg.currentDescription,
            agreedDeliveryDate: neg.currentDeliveryDate,
            acceptedAt: new Date(),
            acceptedUniqueKey:
              neg.postType === "request" ? String(neg.post._id) : null,
          },
          $push: {
            history: {
              actor: userId,
              actorRole: myRole,
              action: "accept",
              amount: neg.currentAmount,
              description: neg.currentDescription,
              deliveryDate: neg.currentDeliveryDate,
              createdAt: new Date(),
            },
          },
        },
        { new: true }
      );
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "This request has already been fulfilled by another proposal.",
        });
      }
      throw err;
    }

    if (!accepted) {
      return res.status(409).json({
        success: false,
        message: "Could not accept. State may have changed.",
      });
    }

    // Create the booking (skip pending_acceptance — negotiation IS the acceptance)
    const scheduledDate = accepted.agreedDeliveryDate
      ? new Date(accepted.agreedDeliveryDate)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    let booking;
    try {
      booking = await Booking.create({
        client: accepted.customer,
        provider: accepted.provider,
        post: accepted.post._id,
        serviceTitle:
          accepted.post.skill ||
          (accepted.post.description || "").slice(0, 100) ||
          "Service",
        scheduledDate,
        price: accepted.agreedAmount,
        message: accepted.agreedDescription,
        status: "accepted",
        negotiation: accepted._id,
      });
    } catch (bookingErr) {
      console.error("Booking creation from negotiation failed:", bookingErr);
      // Roll back the accept so the negotiation isn't stuck
      await Negotiation.updateOne(
        { _id: accepted._id },
        {
          $set: { status: "cancelled", cancelledAt: new Date() },
          $push: {
            history: {
              action: "cancel",
              reason: "Booking creation failed after acceptance",
              createdAt: new Date(),
            },
          },
        }
      );
      return res.status(500).json({
        success: false,
        message: "Failed to create booking. Please try again.",
      });
    }

    await Negotiation.findByIdAndUpdate(accepted._id, {
      $set: { booking: booking._id },
    });

    // If request post — cancel all other active negotiations on this post
    if (neg.postType === "request") {
      const others = await Negotiation.find({
        post: neg.post._id,
        _id: { $ne: accepted._id },
        status: { $in: ["pending", "countered"] },
      });

      for (const other of others) {
        await Negotiation.updateOne(
          { _id: other._id },
          {
            $set: { status: "cancelled", cancelledAt: new Date() },
            $push: {
              history: {
                action: "cancel",
                reason: "The request was fulfilled by another proposal",
                createdAt: new Date(),
              },
            },
          }
        );
        await fireNotification(
          other.provider,
          "negotiation_cancelled",
          "Proposal cancelled",
          `The request "${neg.post.skill}" was fulfilled by another provider.`,
          { negotiationId: String(other._id), postId: String(neg.post._id) }
        );
      }
    }

    // Notify other party
    const otherRole = myRole === "customer" ? "provider" : "customer";
    const recipientId = otherRole === "customer" ? accepted.customer : accepted.provider;
    await fireNotification(
      recipientId,
      "negotiation_accepted",
      "Negotiation accepted",
      `${req.user.name} accepted ₦${accepted.agreedAmount.toLocaleString()} for "${accepted.post.skill}". A booking has been created — proceed to payment.`,
      {
        negotiationId: String(accepted._id),
        postId: String(accepted.post._id),
        bookingId: String(booking._id),
        role: otherRole,
      }
    );

    const populated = await populateNegotiation(accepted._id);
    res.json({
      success: true,
      message: "Negotiation accepted. Booking created.",
      data: {
        negotiation: decorateForUser(populated, userId),
        booking,
      },
    });
  } catch (error) {
    console.error("Accept error:", error);
    res.status(500).json({ success: false, message: "Failed to accept offer." });
  }
};

// ======================================================
// REJECT
// POST /api/negotiations/:id/reject
// Body: { reason? }
// ======================================================
const rejectOffer = async (req, res) => {
  try {
    const userId = req.user._id;
    const { reason } = req.body;

    const neg = await Negotiation.findById(req.params.id).populate("post", "skill");
    if (!neg) return res.status(404).json({ success: false, message: "Not found." });

    const uid = String(userId);
    const myRole =
      String(neg.customer) === uid ? "customer" : String(neg.provider) === uid ? "provider" : null;
    if (!myRole) return res.status(403).json({ success: false, message: "Not authorized." });

    if (!["pending", "countered"].includes(neg.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot reject a negotiation that is ${neg.status}.`,
      });
    }
    if (neg.currentTurn !== myRole) {
      return res.status(403).json({ success: false, message: "It's not your turn." });
    }

    const updated = await Negotiation.findOneAndUpdate(
      { _id: neg._id, status: { $in: ["pending", "countered"] }, currentTurn: myRole },
      {
        $set: { status: "rejected", rejectedAt: new Date() },
        $push: {
          history: {
            actor: userId,
            actorRole: myRole,
            action: "reject",
            reason: reason || "",
            createdAt: new Date(),
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ success: false, message: "State may have changed." });
    }

    const otherRole = myRole === "customer" ? "provider" : "customer";
    const recipientId = otherRole === "customer" ? updated.customer : updated.provider;
    await fireNotification(
      recipientId,
      "negotiation_rejected",
      "Negotiation rejected",
      `${req.user.name} rejected the offer of ₦${updated.currentAmount.toLocaleString()} for "${neg.post?.skill || "your post"}".`,
      {
        negotiationId: String(updated._id),
        postId: String(updated.post),
        role: otherRole,
      }
    );

    const populated = await populateNegotiation(updated._id);
    res.json({ success: true, data: decorateForUser(populated, userId) });
  } catch (error) {
    console.error("Reject error:", error);
    res.status(500).json({ success: false, message: "Failed to reject." });
  }
};

// ======================================================
// CANCEL (either party, while active)
// POST /api/negotiations/:id/cancel
// ======================================================
const cancelNegotiation = async (req, res) => {
  try {
    const userId = req.user._id;
    const neg = await Negotiation.findById(req.params.id).populate("post", "skill");
    if (!neg) return res.status(404).json({ success: false, message: "Not found." });

    const uid = String(userId);
    const myRole =
      String(neg.customer) === uid ? "customer" : String(neg.provider) === uid ? "provider" : null;
    if (!myRole) return res.status(403).json({ success: false, message: "Not authorized." });

    if (!["pending", "countered"].includes(neg.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel a negotiation that is ${neg.status}.`,
      });
    }

    const updated = await Negotiation.findOneAndUpdate(
      { _id: neg._id, status: { $in: ["pending", "countered"] } },
      {
        $set: { status: "cancelled", cancelledAt: new Date() },
        $push: {
          history: {
            actor: userId,
            actorRole: myRole,
            action: "cancel",
            createdAt: new Date(),
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({ success: false, message: "State may have changed." });
    }

    const otherRole = myRole === "customer" ? "provider" : "customer";
    const recipientId = otherRole === "customer" ? updated.customer : updated.provider;
    await fireNotification(
      recipientId,
      "negotiation_cancelled",
      "Negotiation cancelled",
      `${req.user.name} cancelled the negotiation for "${neg.post?.skill || "your post"}".`,
      {
        negotiationId: String(updated._id),
        postId: String(updated.post),
        role: otherRole,
      }
    );

    const populated = await populateNegotiation(updated._id);
    res.json({ success: true, data: decorateForUser(populated, userId) });
  } catch (error) {
    console.error("Cancel error:", error);
    res.status(500).json({ success: false, message: "Failed to cancel." });
  }
};

// ======================================================
// GET ACTIVE BY POST — frontend uses to decide CTA
// GET /api/negotiations/by-post/:postId
// ======================================================
const getMyNegotiationForPost = async (req, res) => {
  try {
    const userId = req.user._id;
    const { postId } = req.params;

    const neg = await Negotiation.findOne({
      post: postId,
      customer: userId,
      status: { $in: ["pending", "countered"] },
    })
      .select("_id status")
      .lean();

    if (!neg) return res.json({ success: true, data: null });

    res.json({
      success: true,
      data: { negotiationId: neg._id, status: neg.status },
    });
  } catch (error) {
    console.error("Get negotiation by post error:", error);
    res.status(500).json({ success: false, message: "Failed to check." });
  }
};

module.exports = {
  createNegotiation,
  listNegotiations,
  getNegotiation,
  counterOffer,
  acceptOffer,
  rejectOffer,
  cancelNegotiation,
  getMyNegotiationForPost,
};