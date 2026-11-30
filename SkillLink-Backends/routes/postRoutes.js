const express = require("express");
const Post = require("../models/Post");
const User = require("../models/User");
const protect = require("../middleware/authMiddleware");
const optionalAuth = require("../middleware/optionalAuth");
const Review = require("../models/Review");

const router = express.Router();
const jwt = require("jsonwebtoken"); 

/*
========================================
CREATE POST
========================================
*/
router.post("/", async (req, res) => {
  try {
    console.log("📦 POST /posts body:", req.body);
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "No token provided" });
    }
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.id || decoded.userId;
    if (!userId) throw new Error("Invalid token payload");

    const user = await User.findById(userId);
    if (!user) return res.status(401).json({ message: "User not found" });

    const {
      type = "offer",
      pricingMode = "fixed",
      skill,
      description,
      tags,
      location,
      locationCity,
      locationState,
      locationCountry,
      media,
      mediaType,
      price,
      budgetMin,
      budgetMax,
      preferredDate,
    } = req.body;

    // ===== Direction-specific validation =====
    if (!["offer", "request"].includes(type)) {
      return res.status(400).json({ message: "Invalid post type" });
    }

    if (type === "offer") {
      if (!["fixed", "negotiable"].includes(pricingMode)) {
        return res.status(400).json({ message: "Invalid pricing mode" });
      }
      if (pricingMode === "fixed") {
        const priceNum = Number(price);
        const MIN_PRICE = Number(process.env.MIN_BOOKING_PRICE) || 5000;
        if (!priceNum || isNaN(priceNum) || priceNum < MIN_PRICE) {
          return res.status(400).json({
            message: `Fixed-price offers must be at least ₦${MIN_PRICE.toLocaleString()}.`,
          });
        }
      }
      // negotiable → price optional, can be null or a suggested number
    }

    if (type === "request") {
      if (budgetMin != null && budgetMax != null && Number(budgetMin) > Number(budgetMax)) {
        return res.status(400).json({ message: "Budget min cannot exceed max" });
      }
    }

    const post = new Post({
      user: user._id,
      name: user.name,
      type,
      pricingMode: type === "offer" ? pricingMode : undefined,
      skill,
      description,
      price:
        type === "offer" && price != null && price !== "" ? Number(price) : null,
      budgetMin:
        type === "request" && budgetMin != null && budgetMin !== ""
          ? Number(budgetMin)
          : null,
      budgetMax:
        type === "request" && budgetMax != null && budgetMax !== ""
          ? Number(budgetMax)
          : null,
      preferredDate: type === "request" && preferredDate ? new Date(preferredDate) : null,
      tags: tags || [],
      location: location || "",
      locationCity: locationCity || "",
      locationState: locationState || "",
      locationCountry: locationCountry || "Nigeria",
      media: media || null,
      mediaType: mediaType || "image",
    });

    await post.save();
    res.json(post);
  } catch (error) {
    console.error("❌ POST /posts error:", error);
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Invalid or expired token" });
    }
    res.status(500).json({ message: error.message || "Server error" });
  }
});

// GET / – newest first, per‑post reviews
// GET / – ranked feed (weighted score), paginated
router.get("/", optionalAuth, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const typeFilter = req.query.type; // "offer" | "request" | undefined

    const feedFilter = {};
    if (typeFilter === "offer" || typeFilter === "request") {
      feedFilter.type = typeFilter;
    }

    const totalPosts = await Post.countDocuments(feedFilter);

    // Ranking considers the most recent N posts, then paginates by score.
    const CANDIDATE_POOL = 500;
    const posts = await Post.find(feedFilter)
      .populate("user", "name profileImage email lastActive rating jobsCompleted isVerified")
      .sort({ createdAt: -1 })
      .limit(CANDIDATE_POOL);

    const postIds = posts.map(p => p._id);
    let reviewsMap = {};
    let countMap = {};

    if (postIds.length > 0) {
      const reviewData = await Review.aggregate([
        { $match: { post: { $in: postIds } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: "$post",
            totalCount: { $sum: 1 },
            reviews: { $push: "$$ROOT" },
          },
        },
        {
          $project: {
            totalCount: 1,
            reviews: { $slice: ["$reviews", 3] },
          },
        },
      ]);

      const allReviews = reviewData.flatMap(g => g.reviews);
      if (allReviews.length > 0) {
        await Review.populate(allReviews, { path: "client", select: "name profileImage" });
      }

      reviewData.forEach(group => {
        const postId = group._id.toString();
        countMap[postId] = group.totalCount;
        reviewsMap[postId] = group.reviews.map(r => ({
          _id: r._id,
          rating: r.rating,
          comment: r.comment,
          client: r.client ? { name: r.client.name, profileImage: r.client.profileImage } : null,
          createdAt: r.createdAt,
        }));
      });
    }

    const postsWithReviews = posts.map(post => ({
      ...post._doc,
      media: post.media || null,
      mediaType: post.mediaType || "image",
      reviews: reviewsMap[post._id.toString()] || [],
      reviewCount: countMap[post._id.toString()] || 0,
    }));

    // ============ FEED RANKING ============
    const now = Date.now();
    const viewerCity = (req.user?.locationDetails?.city || "").toLowerCase().trim();

    const scored = postsWithReviews.map(post => {
      const ratingNorm = Math.min(post.user?.rating || 0, 5) / 5;
      const jobsNorm = Math.min(post.user?.jobsCompleted || 0, 100) / 100;
      const reputation = (ratingNorm * 0.6 + jobsNorm * 0.4) * 35;

      const hoursSince = (now - new Date(post.createdAt).getTime()) / 3600000;
      const freshness = Math.max(0, 1 - hoursSince / 48) * 25;

      const postCity = (post.locationCity || "").toLowerCase().trim();
      const locationScore = (viewerCity && postCity && viewerCity === postCity) ? 15 : 0;

      const engagementRaw = (post.likesCount || 0) + (post.reviewCount || 0) * 3;
      const engagement = (Math.min(engagementRaw, 50) / 50) * 15;

      const verification = post.user?.isVerified ? 10 : 0;

      const score = reputation + freshness + locationScore + engagement + verification;
      return { ...post, rankingScore: Math.round(score * 10) / 10 };
    });

    scored.sort((a, b) => {
      if (b.rankingScore !== a.rankingScore) return b.rankingScore - a.rankingScore;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const start = (page - 1) * limit;
    const pagedPosts = scored.slice(start, start + limit);

    res.json({
      success: true,
      hasMore: start + limit < scored.length,
      posts: pagedPosts,
    });
  } catch (error) {
    console.error("❌ GET /posts error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

/*
========================================
SEARCH POSTS BY SKILL
========================================
*/
// ================================================
// SEARCH POSTS (name + skill + description + city + state)
// ================================================
router.get("/search", async (req, res) => {
  try {
    const { q, city, state, country, minPrice, maxPrice } = req.query;

    let filter = {};
    let nameMatchedUserIds = [];

        // Support filtering search results by post type
    if (req.query.type === "offer" || req.query.type === "request") {
      filter.type = req.query.type;
    }

    // 1. If there's a text query, find users whose NAME matches
    if (q && q.trim().length > 0) {
      const nameRegex = { $regex: q.trim(), $options: "i" };
      const matchingUsers = await User.find({ name: nameRegex }).select("_id");
      nameMatchedUserIds = matchingUsers.map((u) => u._id);
    }

    // 2. Build text search $or conditions (Post fields + matched users)
    if (q && q.trim().length > 0) {
      const searchRegex = { $regex: q.trim(), $options: "i" };
      filter.$or = [
        { skill: searchRegex },
        { description: searchRegex },
        { tags: { $in: [new RegExp(q.trim(), "i")] } },
        { location: searchRegex },
        { locationCity: searchRegex },
        { locationState: searchRegex },
        // ✅ Posts created by users whose name matches
        ...(nameMatchedUserIds.length > 0
          ? [{ user: { $in: nameMatchedUserIds } }]
          : []),
      ];
    }

    // 3. City filter
    if (city && city.trim().length > 0) {
      const cityRegex = { $regex: city.trim(), $options: "i" };
      const cityOr = [
        { locationCity: cityRegex },
        { location: cityRegex },
      ];

      if (filter.$or) {
        // Combine existing text $or with city $or using $and
        filter = {
          $and: [{ $or: filter.$or }, { $or: cityOr }],
        };
      } else {
        filter.$or = cityOr;
      }
    }

    // 4. State filter
    if (state && state.trim().length > 0) {
      filter.locationState = { $regex: state.trim(), $options: "i" };
    }

    // 5. Country filter
    if (country && country.trim().length > 0) {
      filter.locationCountry = { $regex: country.trim(), $options: "i" };
    }

    // 6. Price range
    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = parseFloat(minPrice);
      if (maxPrice) filter.price.$lte = parseFloat(maxPrice);
    }

    const posts = await Post.find(filter)
      .populate(
        "user",
        "name profileImage email lastActive rating jobsCompleted isVerified"
      )
      .sort({ createdAt: -1 });

    console.log(
      `🔍 Search: q="${q || ""}" city="${city || ""}" → ${posts.length} results` +
        (nameMatchedUserIds.length > 0
          ? ` (${nameMatchedUserIds.length} users matched name)`
          : "")
    );

    res.json(posts);
  } catch (error) {
    console.error("Search error:", error);
    res.status(500).json({ message: "Server error" });
  }
});
/*
========================================
SAVE / UNSAVE POST
========================================
*/
router.put("/save/:id", protect, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    const alreadySaved = post.savedBy.includes(req.user.id);
    if (alreadySaved) {
      post.savedBy = post.savedBy.filter(
        (userId) => userId.toString() !== req.user.id
      );
    } else {
      post.savedBy.push(req.user.id);
    }
    await post.save();
    res.json(post);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

/*
========================================
GET MY POSTS
========================================
*/
router.get("/myposts", protect, async (req, res) => {
  try {
    const posts = await Post.find({
      user: req.user.id
    }).sort({ createdAt: -1 });
    res.json(posts);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

/*
========================================
GET POSTS BY USER
========================================
*/
router.get("/user/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 500, 500);

       const posts = await Post.find({ user: userId })
      .populate("user", "name profileImage") 
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    const postIds = posts.map((p) => p._id);
    let countMap = {};
    if (postIds.length > 0) {
      const reviewCounts = await require("../models/Review").aggregate([
        { $match: { post: { $in: postIds } } },
        { $group: { _id: "$post", totalCount: { $sum: 1 } } },
      ]);
      reviewCounts.forEach((g) => {
        countMap[g._id.toString()] = g.totalCount;
      });
    }

    const enriched = posts.map((post) => ({
      ...post._doc,
      reviewCount: countMap[post._id.toString()] || 0,
    }));

    res.json(enriched);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

/*
========================================
LIKE / UNLIKE POST
========================================
*/
router.post('/:id/like', protect, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ message: 'Post not found' });
  if (post.likes.includes(req.user.id)) {
    return res.status(400).json({ message: 'Already liked' });
  }
  post.likes.push(req.user.id);
  post.likesCount = post.likes.length;
  await post.save();
  res.json({ message: 'Liked', likesCount: post.likesCount });
});

router.delete('/:id/like', protect, async (req, res) => {
  const post = await Post.findById(req.params.id);
  if (!post) return res.status(404).json({ message: 'Post not found' });
  post.likes = post.likes.filter(id => id.toString() !== req.user.id);
  post.likesCount = post.likes.length;
  await post.save();
  res.json({ message: 'Unliked', likesCount: post.likesCount });
});

/*
========================================
EDIT POST (PUT /:id)
========================================
*/
router.put("/:id", protect, async (req, res) => {
  console.log("🔵 PUT /posts/:id received:", req.params.id);
  console.log("📦 Request body:", req.body);
  try {
    const postId = req.params.id;
    const userId = req.user.id;

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Check ownership
    if (post.user.toString() !== userId) {
      return res.status(403).json({ message: "Unauthorized to edit this post" });
    }

    // Allowed fields to update
    const {
    skill, description, price, tags,
    location, locationCity, locationState, locationCountry,
    media, mediaType,
    pricingMode, budgetMin, budgetMax, preferredDate,
    } = req.body;

    if (skill !== undefined) post.skill = skill;
    if (description !== undefined) post.description = description;
    if (pricingMode !== undefined && post.type === "offer") {
      if (!["fixed", "negotiable"].includes(pricingMode)) {
        return res.status(400).json({ message: "Invalid pricing mode" });
      }
      post.pricingMode = pricingMode;
    }
    if (price !== undefined) {
      const priceNum = price === null || price === "" ? null : Number(price);
      if (post.type === "offer" && post.pricingMode === "fixed") {
        const MIN_PRICE = Number(process.env.MIN_BOOKING_PRICE) || 5000;
        if (!priceNum || priceNum < MIN_PRICE) {
          return res.status(400).json({
            message: `Fixed-price offers must be at least ₦${MIN_PRICE.toLocaleString()}.`,
          });
        }
      }
      post.price = priceNum;
    }
    if (post.type === "request") {
      if (budgetMin !== undefined) post.budgetMin = budgetMin === null ? null : Number(budgetMin);
      if (budgetMax !== undefined) post.budgetMax = budgetMax === null ? null : Number(budgetMax);
      if (preferredDate !== undefined) post.preferredDate = preferredDate ? new Date(preferredDate) : null;
    }
    if (tags !== undefined) post.tags = tags || [];
    if (location !== undefined) post.location = location || "";
    if (locationCity !== undefined) post.locationCity = locationCity || "";
    if (locationState !== undefined) post.locationState = locationState || "";
    if (locationCountry !== undefined) post.locationCountry = locationCountry || "Nigeria";
    if (media !== undefined) post.media = media || null;
    if (mediaType !== undefined) post.mediaType = mediaType || "image";
    await post.save();

    res.json({ success: true, post });
  } catch (error) {
    console.error("❌ PUT /posts/:id error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
});

/*
========================================
DELETE POST (DELETE /:id)
========================================
*/
router.delete("/:id", protect, async (req, res) => {
  console.log("🔴 DELETE /posts/:id received:", req.params.id);
  try {
    const postId = req.params.id;
    const userId = req.user.id;

    const post = await Post.findById(postId);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Check ownership
    if (post.user.toString() !== userId) {
      return res.status(403).json({ message: "Unauthorized to delete this post" });
    }

    await post.deleteOne();

    res.json({ success: true, message: "Post deleted successfully" });
  } catch (error) {
    console.error("❌ DELETE /posts/:id error:", error);
    res.status(500).json({ message: error.message || "Server error" });
  }
});

module.exports = router;