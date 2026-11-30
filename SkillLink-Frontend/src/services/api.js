import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { triggerLogout } from "./logout";

const API_BASE = process.env.EXPO_PUBLIC_API_URL || "http://localhost:5000/api";

// ================================
// AXIOS INSTANCE
// ================================
const api = axios.create({
  baseURL: API_BASE,
  headers: {
    "Content-Type": "application/json",
  },
});

// ================================
// REQUEST INTERCEPTOR (Attach Token + Debug)
// ================================
api.interceptors.request.use(
  async (config) => {
    const token = await AsyncStorage.getItem("userToken");
    console.log("🔑 [API] Token being sent to", config.url, ":", token ? `${token.slice(0,20)}...` : "NO TOKEN");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ================================
// RESPONSE INTERCEPTOR (Debugging)
// ================================
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      const data = error.response?.data;
      if (data?.code === "TOKEN_EXPIRED") {
        await AsyncStorage.removeItem("userToken");
        await AsyncStorage.removeItem("userData");
        triggerLogout(); // 👈 triggers logout in App
      }
    }
    if (error.response?.status === 403) {
      const data = error.response?.data;
      if (data?.code === "ACCOUNT_BANNED" || data?.code === "ACCOUNT_SUSPENDED") {
        try {
          await AsyncStorage.setItem("restrictionInfo", JSON.stringify(data));
          await AsyncStorage.removeItem("userToken");
          await AsyncStorage.removeItem("userData");
          triggerLogout();
        } catch (e) {
          console.log("Restriction save error:", e);
        }
      }
    }
    return Promise.reject(error);
  }
);

// ================================
// AUTH
// ================================
export const registerUser = async (userData) => {
  try {
    const res = await api.post("/auth/register", userData);
    return { success: true, ...res.data };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Register failed",
    };
  }
};

export const loginUser = async (userData) => {
  try {
    const res = await api.post("/auth/login", userData);
    return {
      success: !!res.data.token,
      token: res.data.token,
      user: res.data.user,
      message: res.data.message,
      code: res.data.code,
      restriction: res.data.restriction,
    };
  } catch (error) {
    return {
      success: false,
      token: null,
      message: error.response?.data?.message || "Login failed",
      code: error.response?.data?.code,
      restriction: error.response?.data?.restriction,
    };
  }
};

export const submitAppeal = async ({ email, password, reason }) => {
  try {
    const res = await api.post("/appeals", { email, password, reason });
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to submit appeal",
    };
  }
};
// ================================
// POSTS
// ================================
export const getPosts = async (page = 1, limit = 20) => {
  try {
    const res = await api.get(`/posts?page=${page}&limit=${limit}`);
    return res.data;
  } catch (error) {
    return [];
  }
};

export const searchPosts = async (query) => {
  try {
    const res = await api.get(`/posts/search?q=${encodeURIComponent(query)}`);
    return res.data;
  } catch (error) {
    console.log("Search error:", error);
    return [];
  }
};

export const createPost = async (postData) => {
  try {
    const res = await api.post("/posts", postData);
    return { success: true, ...res.data };
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Create post failed" };
  }
};

export const savePost = async (postId) => {
  try {
    const res = await api.put(`/posts/save/${postId}`);
    return res.data;
  } catch (error) {
    console.log("Save post error:", error.response?.data || error.message);
    return null;
  }
};

export const getMyPosts = async () => {
  try {
    const res = await api.get("/posts/myposts");
    return res.data;
  } catch (error) {
    return [];
  }
};

export const getUserPosts = async (userId) => {
  try {
    const res = await api.get(`/posts/user/${userId}`);
    return res.data;
  } catch (error) {
    return [];
  }
};

export const likePost = async (postId) => {
  try {
    const res = await api.post(`/posts/${postId}/like`);
    return res.data;
  } catch (error) {
    console.log('Like error:', error);
    return null;
  }
};

export const unlikePost = async (postId) => {
  try {
    const res = await api.delete(`/posts/${postId}/like`);
    return res.data;
  } catch (error) {
    console.log('Unlike error:', error);
    return null;
  }
};

export const updatePost = async (postId, postData) => {
  try {
    const res = await api.put(`/posts/${postId}`, postData);
    return res.data;
  } catch (error) {
    console.log('Update post error:', error);
    throw error;
  }
};

export const deletePost = async (postId) => {
  try {
    const res = await api.delete(`/posts/${postId}`);
    return res.data;
  } catch (error) {
    console.log('Delete post error:', error);
    throw error;
  }
};

// ================================
// USER
// ================================
export const getCurrentUser = async () => {
  try {
    const res = await api.get("/users/me");
    return { success: true, user: res.data };
  } catch (error) {
    console.log("Get current user error:", error.response?.data || error.message);
    return { success: false, message: "Failed to fetch user" };
  }
};

export const getUserProfile = async (userId) => {
  try {
    const res = await api.get(`/users/${userId}`);
    return res.data;
  } catch (error) {
    console.log("Fetch profile error:", error.response?.data || error.message);
    return null;
  }
};

export const updateUserProfile = async (userId, payload) => {
  try {
    const res = await api.put(`/users/${userId}`, payload);
    return { success: true, data: res.data };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Update failed",
    };
  }
};

export const sendHeartbeat = async () => {
  try {
    await api.post("/users/heartbeat");
  } catch (error) {
    // silently fail
  }
};

// ================================
// BOOKINGS
// ================================
export const getMyBookings = async () => {
  try {
    const response = await api.get('/bookings');
    return response.data; // { success, data }
  } catch (error) {
    console.log('Get bookings error:', error);
    throw error;
  }
};
 
export const getBookingById = async (bookingId) => {
  try {
    const response = await api.get(`/bookings/${bookingId}`);
    return response.data;
  } catch (error) {
    console.log('Get booking by ID error:', error);
    throw error;
  }
};

export const markBookingCompleted = async (bookingId) => {
  try {
    const response = await api.put(`/bookings/${bookingId}/complete`);
    return response.data;
  } catch (error) {
    console.log('Mark completed error:', error);
    throw error;
  }
};

export const confirmBookingCompletion = async (bookingId, otp = null) => {
  try {
    const body = otp ? { otp } : {};
    const response = await api.put(`/bookings/${bookingId}/confirm`, body);
    return response.data;
  } catch (error) {
    console.log("Confirm completion error:", error.response?.data || error.message);
    throw error;
  }
};

export const acceptBooking = async (bookingId) => {
  try {
    const response = await api.put(`/bookings/${bookingId}/accept`);
    return response.data;
  } catch (error) {
    console.log('Accept booking error:', error);
    throw error;
  }
};

export const rejectBooking = async (bookingId) => {
  try {
    const response = await api.put(`/bookings/${bookingId}/reject`);
    return response.data;
  } catch (error) {
    console.log('Reject booking error:', error);
    throw error;
  }
};

// ✅ FIXED: cancelBookingRequest with manual token fallback
export const cancelBookingRequest = async (bookingId) => {
  console.log("📞 [cancelBookingRequest] Called with ID:", bookingId);
  try {
    // Manually get token to ensure it's available
    const token = await AsyncStorage.getItem("userToken");
    console.log("📞 [cancelBookingRequest] Token exists:", !!token);
    if (!token) throw new Error("No token available");

    // Use api instance but override headers just in case
    const response = await api.put(
      `/bookings/${bookingId}/cancel-request`,
      {},
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    console.log("📞 [cancelBookingRequest] Response:", response.data);
    return response.data;
  } catch (error) {
    console.error("📞 [cancelBookingRequest] Error:", error.response?.data || error.message);
    throw error;
  }
};

// ================================
// WALLET
// ================================
export const getWalletBalance = async () => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.get("/wallet/balance", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error) {
    console.log("Get wallet balance error:", error);
    throw error;
  }
};

export const requestWithdrawal = async (amount) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.post("/wallet/withdraw", { amount }, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error) {
    console.log("Withdrawal error:", error);
    throw error;
  }
};

// ================================
// REVIEWS
// ================================
export const submitReview = async (bookingId, rating, comment) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.post(
      `/bookings/${bookingId}/review`,
      { rating, comment },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Submit review error:", error);
    throw error;
  }
};

export const getUserReviews = async (userId, page = 1, limit = 10, postId = null) => {
  try {
    let url = `/users/${userId}/reviews?page=${page}&limit=${limit}`;
    if (postId) url += `&postId=${postId}`;
    const response = await api.get(url);
    return response.data;
  } catch (error) {
    console.log("Get user reviews error:", error);
    return { success: false, data: [] };
  }
};

// ================================
// NOTIFICATIONS
// ================================

export const getNotifications = async (page = 1, limit = 20, unreadOnly = false) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const url = `/notifications?page=${page}&limit=${limit}${unreadOnly ? '&unreadOnly=true' : ''}`;
    console.log("🔔 [API] Fetching notifications:", url);
    
    const response = await api.get(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    
    console.log("🔔 [API] Notifications response:", response.data);
    return response.data;
  } catch (error) {
    console.log("❌ Get notifications error:", error.response?.data || error.message);
    return { success: false, data: [] };
  }
};

export const getUnreadNotificationCount = async () => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.get("/notifications/unread-count", {
      headers: { Authorization: `Bearer ${token}` },
    });
    
    console.log("🔔 [API] Unread count:", response.data);
    return response.data;
  } catch (error) {
    console.log("❌ Unread count error:", error.response?.data || error.message);
    return { success: false, count: 0 };
  }
};

export const markNotificationRead = async (notificationId) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.put(`/notifications/${notificationId}/read`, {}, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error) {
    console.log("❌ Mark read error:", error.response?.data || error.message);
    return { success: false };
  }
};

export const markAllNotificationsRead = async () => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.put("/notifications/read-all", {}, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error) {
    console.log("❌ Mark all read error:", error.response?.data || error.message);
    return { success: false };
  }
};

// Resend verification email
export const resendVerificationEmail = async (email) => {
  try {
    const response = await api.post('/auth/resend-verification', { email });
    return response.data;
  } catch (error) {
    console.log('Resend error:', error);
    return { success: false, message: 'Network error' };
  }
};

// ================================
// COMPLIANCE
// ================================

/**
 * Delete the current user's account permanently
 */
// ================================
// ACCOUNT DELETION (7-day grace period)
// ================================

export const requestAccountDeletion = async (password) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.post(
      "/users/request-delete",
      { password },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Request delete error:", error);
    throw error;
  }
};

export const cancelAccountDeletion = async () => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.post(
      "/users/cancel-delete",
      {},
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Cancel delete error:", error);
    throw error;
  }
};

/**
 * Submit a report for a user or post
 */
export const submitReport = async ({ type, reason, description, reportedUserId, reportedPostId }) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.post(
      "/reports",
      { type, reason, description, reportedUserId, reportedPostId },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Submit report error:", error);
    throw error;
  }
};

// ================================
// CHAT
// ================================

export const getMessages = async (bookingId) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const response = await api.get(`/chat/${bookingId}/messages`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.data;
  } catch (error) {
    console.log("Get messages error:", error);
    throw error;
  }
};

export const sendMessage = async (bookingId, text, location = null) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");

    const body = { text: text || "" };
    if (location) body.location = location;

    const response = await api.post(
      `/chat/${bookingId}/messages`,
      body,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Send message error:", error);
    throw error;
  }
};
export const markChatAsRead = async (bookingId) => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    if (!token) throw new Error("No token found");
    const response = await api.put(
      `/chat/${bookingId}/read`,
      {},
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return response.data;
  } catch (error) {
    console.log("Mark chat as read error:", error);
    return { success: false };
  }
};

export const checkRestriction = async ({ email, password }) => {
  try {
    const res = await api.post("/auth/check-restriction", { email, password });
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to check status",
    };
  }
};
// ================================
// PRODUCTS / STORES
// ================================
export const getProducts = async (page = 1, limit = 20, filters = {}) => {
  try {
    let url = `/products?page=${page}&limit=${limit}`;
    if (filters.q) url += `&q=${encodeURIComponent(filters.q)}`;
    if (filters.city) url += `&city=${encodeURIComponent(filters.city)}`;
    if (filters.category && filters.category !== "All") url += `&category=${encodeURIComponent(filters.category)}`;
    
    const res = await api.get(url);
    return res.data;
  } catch (error) {
    return { success: false, data: [] };
  }
};

export const getProductById = async (id) => {
  const res = await api.get(`/products/${id}`);
  return res.data;
};

export const createProduct = async (postData) => {
  try {
    const res = await api.post("/products", postData);
    return res.data;
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Failed to create product" };
  }
};

export const getProductMessages = async (productId, otherUserId) => {
  const res = await api.get(`/chat/product/${productId}/messages/${otherUserId}`);
  return res.data;
};

export const sendProductMessage = async (productId, text, recipientId) => {
  const res = await api.post(`/chat/product/${productId}/messages`, { text, recipientId });
  return res.data;
};
export const updateProduct = async (id, postData) => {
  try {
    const res = await api.put(`/products/${id}`, postData);
    return res.data;
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Failed to update product" };
  }
};

export const deleteProduct = async (id) => {
  try {
    const res = await api.delete(`/products/${id}`);
    return res.data;
  } catch (error) {
    return { success: false, message: error.response?.data?.message || "Failed to delete product" };
  }
};

export const getUserProducts = async (userId, page = 1, limit = 20) => {
  try {
    const res = await api.get(`/products/user/${userId}?page=${page}&limit=${limit}`);
    return res.data;
  } catch (error) {
    return { success: false, data: [] };
  }
};

// ================================
// STREET CIRCLES
// ================================

export const getCircles = async (page = 1, limit = 20) => {
  try {
    const res = await api.get(`/circles?page=${page}&limit=${limit}`);
    return res.data;
  } catch (error) {
    console.log("Get circles error:", error);
    return { success: false, data: [] };
  }
};

export const getMyCircle = async () => {
  try {
    const res = await api.get("/circles/mine");
    return res.data;
  } catch (error) {
    console.log("Get my circle error:", error);
    return { success: false, data: null };
  }
};

export const getCircleById = async (circleId) => {
  try {
    const res = await api.get(`/circles/${circleId}`);
    return res.data;
  } catch (error) {
    console.log("Get circle error:", error);
    return { success: false };
  }
};

export const joinCircle = async (circleId) => {
  try {
    const res = await api.post(`/circles/${circleId}/join`);
    return res.data;
  } catch (error) {
    console.log("Join circle error:", error);
    throw error;
  }
};

export const leaveCircle = async (circleId) => {
  try {
    const res = await api.post(`/circles/${circleId}/leave`);
    return res.data;
  } catch (error) {
    console.log("Leave circle error:", error);
    throw error;
  }
};

export const getCircleRequests = async (circleId, resolved = false, page = 1, limit = 20) => {
  try {
    const res = await api.get(
      `/circles/${circleId}/requests?resolved=${resolved}&page=${page}&limit=${limit}`
    );
    return res.data;
  } catch (error) {
    console.log("Get circle requests error:", error);
    return { success: false, data: [] };
  }
};

export const createCircleRequest = async (circleId, payload) => {
  try {
    const res = await api.post(`/circles/${circleId}/requests`, payload);
    return res.data;
  } catch (error) {
    console.log("Create circle request error:", error);
    throw error;
  }
};

export const getCircleRequest = async (circleId, requestId) => {
  try {
    const res = await api.get(`/circles/${circleId}/requests/${requestId}`);
    return res.data;
  } catch (error) {
    console.log("Get circle request error:", error);
    return { success: false };
  }
};

export const resolveCircleRequest = async (circleId, requestId) => {
  try {
    const res = await api.patch(`/circles/${circleId}/requests/${requestId}/resolve`);
    return res.data;
  } catch (error) {
    console.log("Resolve circle request error:", error);
    throw error;
  }
};

export const deleteCircleRequest = async (circleId, requestId) => {
  try {
    const res = await api.delete(`/circles/${circleId}/requests/${requestId}`);
    return res.data;
  } catch (error) {
    console.log("Delete circle request error:", error);
    throw error;
  }
};

export const createCircleReply = async (circleId, requestId, payload) => {
  try {
    const res = await api.post(
      `/circles/${circleId}/requests/${requestId}/replies`,
      payload
    );
    return res.data;
  } catch (error) {
    console.log("Create circle reply error:", error);
    throw error;
  }
};

export const deleteCircleReply = async (circleId, requestId, replyId) => {
  try {
    const res = await api.delete(
      `/circles/${circleId}/requests/${requestId}/replies/${replyId}`
    );
    return res.data;
  } catch (error) {
    console.log("Delete circle reply error:", error);
    throw error;
  }
};

export const searchUsers = async (query, limit = 10) => {
  try {
    const res = await api.get(
      `/users/search?q=${encodeURIComponent(query)}&limit=${limit}`
    );
    return res.data;
  } catch (error) {
    console.log("Search users error:", error);
    return { success: false, data: [] };
  }
};

// ================================
// NEGOTIATIONS
// ================================

export const createNegotiation = async (payload) => {
  try {
    const res = await api.post("/negotiations", payload);
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to create negotiation",
    };
  }
};

export const getNegotiations = async (role = "all", status = null, page = 1, limit = 20) => {
  try {
    let url = `/negotiations?role=${role}&page=${page}&limit=${limit}`;
    if (status) url += `&status=${status}`;
    const res = await api.get(url);
    return res.data;
  } catch (error) {
    return { success: false, data: [] };
  }
};

export const getNegotiationById = async (id) => {
  try {
    const res = await api.get(`/negotiations/${id}`);
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to load negotiation",
    };
  }
};

export const counterNegotiation = async (id, payload) => {
  try {
    const res = await api.post(`/negotiations/${id}/counter`, payload);
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to counter",
    };
  }
};

export const acceptNegotiation = async (id) => {
  try {
    const res = await api.post(`/negotiations/${id}/accept`, {});
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to accept",
    };
  }
};

export const rejectNegotiation = async (id, reason = "") => {
  try {
    const res = await api.post(`/negotiations/${id}/reject`, { reason });
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to reject",
    };
  }
};

export const cancelNegotiation = async (id) => {
  try {
    const res = await api.post(`/negotiations/${id}/cancel`, {});
    return res.data;
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to cancel",
    };
  }
};

export const getMyNegotiationForPost = async (postId) => {
  try {
    const res = await api.get(`/negotiations/by-post/${postId}`);
    return res.data;
  } catch (error) {
    return { success: false, data: null };
  }
};
// ================================
// EXPORT API INSTANCE (if needed)
// ================================
export { api };