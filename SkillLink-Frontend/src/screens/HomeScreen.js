import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { useContext, useEffect, useState, useRef, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Animated,
  SafeAreaView,
  ActivityIndicator,
  Image,
  Modal,
  RefreshControl,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthContext } from "../../context/AuthContext";
import {
  api,
  getPosts,
  searchPosts,
  savePost,
  likePost,
  unlikePost,
  getUnreadNotificationCount,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../services/api";
import { PostContext } from "../../context/PostContext";
import { useVideoPlayer, VideoView } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { isUserActive } from "../utils/helpers";
import CreatePostChoiceScreen from "./CreatePostChoiceScreen";

const VideoItem = ({ uri, style }) => {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.muted = false;
  });

  return (
    <VideoView
      player={player}
      style={style}
      contentFit="cover"
      nativeControls
    />
  );
};

const NotificationItem = ({ notification, onPress, colors }) => {
  const getIcon = (type) => {
    switch (type) {
      case "booking_request": return "calendar-outline";
      case "booking_accepted": return "checkmark-circle-outline";
      case "booking_rejected": return "close-circle-outline";
      case "booking_cancelled": return "ban-outline";
      case "booking_completed": return "checkmark-done-outline";
      case "payment_received": return "cash-outline";
      case "funds_released": return "wallet-outline";
      case "chat_message": return "chatbubble-ellipses-outline";
      case "negotiation_new_offer": return "pricetag-outline";
      case "negotiation_new_proposal": return "pricetag-outline";
      case "negotiation_counteroffer": return "swap-horizontal-outline";
      case "negotiation_accepted": return "checkmark-done-circle-outline";
      case "negotiation_rejected": return "close-circle-outline";
      case "negotiation_cancelled": return "ban-outline";
      case "negotiation_expired": return "time-outline";
      default: return "notifications-outline";
    }
  };

  const getIconColor = (type) => {
    switch (type) {
      case "booking_request": return colors.primary;
      case "booking_accepted": return colors.success;
      case "booking_rejected": return colors.danger;
      case "booking_cancelled": return colors.warning;
      case "booking_completed": return colors.success;
      case "payment_received": return colors.success;
      case "funds_released": return colors.primary;
      case "chat_message": return colors.primary;
      case "negotiation_new_offer": return colors.primary;
      case "negotiation_new_proposal": return colors.primary;
      case "negotiation_counteroffer": return colors.warning;
      case "negotiation_accepted": return colors.success;
      case "negotiation_rejected": return colors.danger;
      case "negotiation_cancelled": return colors.textTertiary;
      case "negotiation_expired": return colors.textTertiary;
      default: return colors.textTertiary;
    }
  };

  return (
    <TouchableOpacity
      style={[
        styles.notificationItem,
        {
          backgroundColor: notification.read ? colors.card : colors.primaryLight + "30",
          borderColor: colors.inputBorder,
        },
      ]}
      onPress={() => onPress(notification)}
      activeOpacity={0.7}
    >
      <View style={styles.notificationIconContainer}>
        <Ionicons
          name={getIcon(notification.type)}
          size={22}
          color={getIconColor(notification.type)}
        />
      </View>
      <View style={styles.notificationContent}>
        <Text
          style={[styles.notificationTitle, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          {notification.title}
        </Text>
        <Text
          style={[styles.notificationMessage, { color: colors.textSecondary }]}
          numberOfLines={2}
        >
          {notification.message}
        </Text>
        <Text style={[styles.notificationTime, { color: colors.textTertiary }]}>
          {new Date(notification.createdAt).toLocaleDateString()}{" "}
          {new Date(notification.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </Text>
      </View>
      {!notification.read && (
        <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />
      )}
    </TouchableOpacity>
  );
};

export default function HomeScreen() {
  const navigation = useNavigation();
  const { logout, userToken, user } = useContext(AuthContext);
  const { refreshFlag, newPost, clearNewPost } = useContext(PostContext);
  const { colors, toggleTheme, theme } = useTheme();
  const insets = useSafeAreaInsets();

  const [hasMore, setHasMore] = useState(true);
  const [allPosts, setAllPosts] = useState([]);
  const [posts, setPosts] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);

  const [savedPosts, setSavedPosts] = useState([]);
  const [likedPosts, setLikedPosts] = useState([]);

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationModalVisible, setNotificationModalVisible] = useState(false);
  const [notificationPage, setNotificationPage] = useState(1);
  const [notificationHasMore, setNotificationHasMore] = useState(false);

  const [postTypeFilter, setPostTypeFilter] = useState("all");
  const [showCreateChoice, setShowCreateChoice] = useState(false);

  const fabScale = useRef(new Animated.Value(1)).current;
  const searchTimeout = useRef(null);

  const goToUserProfile = (userId) => {
    if (!userId) return;
    navigation.navigate("UsersProfile", { userId });
  };

  const goToAllReviews = (userId, providerName, postId, postSkill) => {
    if (!userId) return;
    navigation.navigate("ReviewsScreen", { userId, providerName, postId, postSkill });
  };

  const mergeUniquePosts = (prev, incoming) => {
    const map = new Map();
    [...prev, ...incoming].forEach((post) => {
      if (post?._id) map.set(post._id, post);
    });
    return Array.from(map.values());
  };

  const fetchUnreadCount = async () => {
    try {
      const res = await getUnreadNotificationCount();
      if (res?.success) setUnreadCount(res.count || 0);
    } catch (error) {
      console.log("Unread count error:", error);
    }
  };

  const fetchNotifications = async (pageNum = 1, append = false) => {
    setNotificationsLoading(true);
    try {
      const res = await getNotifications(pageNum, 20);
      if (res.success) {
        if (append) {
          setNotifications((prev) => [...prev, ...res.data]);
        } else {
          setNotifications(res.data);
        }
        setNotificationHasMore(res.pagination?.pages > pageNum);
        setNotificationPage(pageNum);
      }
    } catch (error) {
      console.log("Fetch notifications error:", error);
    } finally {
      setNotificationsLoading(false);
    }
  };

  const handleNotificationPress = async (notification) => {
    if (!notification.read) {
      await markNotificationRead(notification._id);
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setNotifications((prev) =>
        prev.map((n) =>
          n._id === notification._id ? { ...n, read: true } : n
        )
      );
    }

    if (
      notification.type?.startsWith("negotiation_") &&
      notification.data?.extra?.negotiationId
    ) {
      setNotificationModalVisible(false);
      navigation.navigate("Negotiation", {
        negotiationId: notification.data.extra.negotiationId,
      });
      return;
    }

    if (notification.type === "chat_message" && notification.data?.bookingId) {
      setNotificationModalVisible(false);
      navigation.navigate("Chat", {
        bookingId: notification.data.bookingId,
        otherPartyName: notification.title.replace("New message from ", ""),
        otherPartyImage: null,
      });
      return;
    }
    if (notification.type === "chat_message" && notification.data?.extra?.productId) {
      setNotificationModalVisible(false);
      navigation.navigate("Chat", {
        productId: notification.data.extra.productId,
        recipientId: notification.data.clientId,
        otherPartyName: notification.title.replace("New message from ", ""),
        otherPartyImage: null,
      });
      return;
    }
    if (notification.data?.bookingId) {
      setNotificationModalVisible(false);
      const clientId = notification.data?.clientId;
      const providerId = notification.data?.providerId;
      const targetTab =
        String(clientId) === String(user?._id)
          ? "client"
          : String(providerId) === String(user?._id)
          ? "worker"
          : "client";
      navigation.navigate("Dashboard", { initialTab: targetTab });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (error) {
      console.log("Mark all error:", error);
    }
  };

  const openNotificationModal = () => {
    setNotificationModalVisible(true);
    fetchNotifications(1, false);
    fetchUnreadCount();
  };

  const loadMoreNotifications = () => {
    if (!notificationsLoading && notificationHasMore) {
      fetchNotifications(notificationPage + 1, true);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchUnreadCount();
      const interval = setInterval(() => {
        fetchUnreadCount();
      }, 30000);
      return () => clearInterval(interval);
    }, [])
  );

  const loadPosts = async (pageNumber = 1, limit = 20) => {
    try {
      setLoading(true);
      const response = await getPosts(pageNumber, limit);
      if (response.success) {
        setHasMore(response.hasMore);
        const rankedPosts = response.posts;
        if (pageNumber === 1) {
          setAllPosts(rankedPosts);
          setPosts(rankedPosts);
        } else {
          setAllPosts((prev) => mergeUniquePosts(prev, rankedPosts));
          setPosts((prev) => mergeUniquePosts(prev, rankedPosts));
        }
      }
    } catch (error) {
      console.log("Load posts error:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadMorePosts = () => {
    if (loading || !hasMore) return;
    const nextPage = page + 1;
    setPage(nextPage);
    loadPosts(nextPage);
  };

  const performSearch = useCallback(async (query, location) => {
    if (!query.trim() && !location.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    setIsSearching(true);
    try {
      let url = `/posts/search?q=${encodeURIComponent(query)}`;
      if (location.trim()) url += `&city=${encodeURIComponent(location.trim())}`;
      const response = await api.get(url);
      setSearchResults(response.data);
    } catch (error) {
      console.log("Search error:", error);
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const handleSearch = (text) => {
    setSearchQuery(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => performSearch(text, locationFilter), 300);
  };

  const handleLocationFilter = (text) => {
    setLocationFilter(text);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => performSearch(searchQuery, text), 300);
  };

  const clearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    setIsSearching(false);
    setSearchLoading(false);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
  };

  const clearLocationFilter = () => {
    setLocationFilter("");
    if (searchQuery.trim()) performSearch(searchQuery, "");
    else {
      setSearchResults([]);
      setIsSearching(false);
    }
  };

  const toggleSave = async (id) => {
    try {
      await savePost(id, userToken);
      if (savedPosts.includes(id)) setSavedPosts(savedPosts.filter((p) => p !== id));
      else setSavedPosts([...savedPosts, id]);
    } catch (error) {
      console.log("Save error:", error);
    }
  };

  const toggleLike = async (postId) => {
    const isLiked = likedPosts.includes(postId);
    setLikedPosts((prev) =>
      isLiked ? prev.filter((id) => id !== postId) : [...prev, postId]
    );
    setPosts((prevPosts) =>
      prevPosts.map((post) =>
        post._id === postId
          ? {
              ...post,
              likesCount: isLiked ? (post.likesCount || 1) - 1 : (post.likesCount || 0) + 1,
            }
          : post
      )
    );
    try {
      if (isLiked) await unlikePost(postId);
      else await likePost(postId);
    } catch (error) {
      console.log("Like API error:", error);
    }
  };

  const refreshPosts = () => {
    setPage(1);
    loadPosts(1, 20);
    fetchUnreadCount();
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadPosts(1, 20), fetchUnreadCount()]);
      setPage(1);
    } catch (error) {
      console.log("Refresh error:", error);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setAllPosts([]);
    setPosts([]);
    setPage(1);
    refreshPosts();
  }, [userToken]);

  useEffect(() => {
    if (newPost) {
      setAllPosts((prev) => [newPost, ...prev]);
      setPosts((prev) => [newPost, ...prev]);
      clearNewPost();
    }
    refreshPosts();
  }, [refreshFlag]);

  const getCardAnimation = (index) => {
    const translateY = new Animated.Value(24);
    const opacity = new Animated.Value(0);
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 0,
        duration: 300,
        delay: Math.min(index * 40, 240),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 300,
        delay: Math.min(index * 40, 240),
        useNativeDriver: true,
      }),
    ]).start();
    return { transform: [{ translateY }], opacity };
  };

  const getPriceLabel = (item) => {
    const isRequest = (item.type || "offer") === "request";
    if (isRequest) {
      if (item.budgetMin && item.budgetMax) {
        return `₦${Number(item.budgetMin).toLocaleString()}–₦${Number(item.budgetMax).toLocaleString()}`;
      }
      if (item.budgetMin) return `From ₦${Number(item.budgetMin).toLocaleString()}`;
      if (item.budgetMax) return `Up to ₦${Number(item.budgetMax).toLocaleString()}`;
      return "Open budget";
    }
    if (item.pricingMode === "negotiable") {
      return item.price ? `From ₦${Number(item.price).toLocaleString()}` : "Negotiable";
    }
    return `₦${Number(item.price || 0).toLocaleString()}`;
  };

  const renderItem = ({ item, index }) => {
    const animStyle = getCardAnimation(index);
    const isLiked = likedPosts.includes(item._id);
    const likeCount = item.likesCount || 0;
    const isSaved = savedPosts.includes(item._id);
    const rating = Number(item.user?.rating || 0).toFixed(1);
    const userActive = isUserActive(item.user?.lastActive);
    const isRequest = (item.type || "offer") === "request";

    return (
      <Animated.View style={[styles.cardWrapper, animStyle]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.inputBorder,
              shadowColor: colors.shadowColor,
            },
          ]}
        >
          <View style={styles.cardHeader}>
            <TouchableOpacity
              onPress={() => goToUserProfile(item.user?._id)}
              activeOpacity={0.85}
              style={styles.avatarWrap}
            >
              <View
                style={[
                  styles.avatarContainer,
                  { backgroundColor: colors.primary, borderColor: colors.card },
                ]}
              >
                {item.user?.profileImage ? (
                  <Image
                    source={{ uri: item.user.profileImage }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <Text style={[styles.avatarText, { color: colors.textInverse }]}>
                    {item.user?.name?.charAt(0)?.toUpperCase() || "U"}
                  </Text>
                )}
              </View>
              <View
                style={[
                  styles.onlineDot,
                  {
                    backgroundColor: userActive ? "#22C55E" : "#94A3B8",
                    borderColor: colors.card,
                  },
                ]}
              />
            </TouchableOpacity>

            <View style={styles.headerInfo}>
               <TouchableOpacity
                  onPress={() => goToUserProfile(item.user?._id)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[styles.name, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.user?.name || "User"}
                  </Text>
               </TouchableOpacity>

              <View style={styles.skillRow}>
                <Text
                  style={[styles.skill, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {item.skill || "Skilled Worker"}
                </Text>
                <Ionicons
                  name="checkmark-circle"
                  size={13}
                  color={colors.primary}
                  style={styles.verifiedIcon}
                />
              </View>

              {item.location ? (
                <View style={styles.locationRow}>
                  <Ionicons name="location-outline" size={11} color={colors.textTertiary} />
                  <Text
                    style={[styles.locationText, { color: colors.textTertiary }]}
                    numberOfLines={1}
                  >
                    {item.location}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={[styles.ratingPill, { backgroundColor: "#FEF3C7" }]}>
              <Ionicons name="star" size={12} color="#F59E0B" />
              <Text style={styles.ratingPillText}>{rating}</Text>
            </View>
          </View>

          <View style={styles.typeBadgeRow}>
            <View
              style={[
                styles.typeBadge,
                {
                  backgroundColor: isRequest ? colors.warning + "20" : colors.primaryLight,
                },
              ]}
            >
              <Text
                style={[
                  styles.typeBadgeText,
                  { color: isRequest ? colors.warning : colors.primary },
                ]}
              >
                {isRequest ? "REQUEST" : "OFFER"}
              </Text>
            </View>
          </View>

          {item.description ? (
            <Text
              style={[styles.description, { color: colors.textPrimary }]}
              numberOfLines={2}
            >
              {item.description}
            </Text>
          ) : null}

          {item.media && item.mediaType === "image" && (
            <View style={styles.mediaWrap}>
              <Image
                source={{ uri: item.media }}
                style={styles.media}
                resizeMode="cover"
              />
            </View>
          )}
          {item.media && item.mediaType === "video" && (
            <View style={styles.mediaWrap}>
              <VideoItem uri={item.media} style={styles.media} />
            </View>
          )}

          {item.tags?.length > 0 && (
            <View style={styles.tagRow}>
              <View
                style={[
                  styles.tag,
                  { backgroundColor: colors.primaryLight },
                ]}
              >
                <Text
                  style={[styles.tagText, { color: colors.primary }]}
                  numberOfLines={1}
                >
                  #{item.tags.slice(0, 2).join(" and ")}
                </Text>
              </View>
            </View>
          )}

          <View style={[styles.divider, { backgroundColor: colors.inputBorder }]} />

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => toggleLike(item._id)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={isLiked ? "heart" : "heart-outline"}
                size={20}
                color={isLiked ? "#EF4444" : colors.textSecondary}
              />
              <Text style={[styles.actionButtonText, { color: colors.textPrimary }]}>
                {likeCount}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => goToAllReviews(item.user?._id, item.user?.name, item._id, item.skill)}
              activeOpacity={0.7}
            >
              <Ionicons
                name="chatbubble-outline"
                size={19}
                color={colors.textSecondary}
              />
              <Text style={[styles.actionButtonText, { color: colors.textPrimary }]}>
                {item.reviewCount || 0}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionButton, styles.actionRight]}
              onPress={() => toggleSave(item._id)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={isSaved ? "bookmark" : "bookmark-outline"}
                size={18}
                color={isSaved ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.actionButtonText,
                  { color: isSaved ? colors.primary : colors.textPrimary },
                ]}
              >
                {isSaved ? "Saved" : "Save"}
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.viewProfileButton, { borderColor: colors.primary }]}
            onPress={() => goToUserProfile(item.user?._id)}
            activeOpacity={0.85}
          >
            <View style={styles.viewProfileLeft}>
              <Ionicons
                name={isRequest ? "person-outline" : "person-outline"}
                size={16}
                color={colors.primary}
              />
              <Text style={[styles.viewProfileText, { color: colors.primary }]}>
                {isRequest ? "View Requester" : "View Profile"}
              </Text>
            </View>
            <View
              style={[
                styles.viewProfilePricePill,
                {
                  backgroundColor: isRequest
                    ? colors.warning + "15"
                    : colors.primaryLight,
                },
              ]}
            >
              <Text
                style={[
                  styles.viewProfilePriceText,
                  { color: isRequest ? colors.warning : colors.primary },
                ]}
              >
                {getPriceLabel(item)}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </Animated.View>
    );
  };

  const renderSkeleton = () => (
    <View style={styles.skeletonContainer}>
      {[1, 2, 3].map((_, idx) => (
        <View
          key={idx}
          style={[
            styles.skeletonCard,
            { backgroundColor: colors.card, borderColor: colors.inputBorder },
          ]}
        >
          <View style={styles.skeletonHeader}>
            <View
              style={[styles.skeletonAvatar, { backgroundColor: colors.inputBackground }]}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View
                style={[styles.skeletonText, { backgroundColor: colors.inputBackground }]}
              />
              <View
                style={[
                  styles.skeletonTextShort,
                  { backgroundColor: colors.inputBackground },
                ]}
              />
            </View>
          </View>
          <View
            style={[styles.skeletonBodyLine, { backgroundColor: colors.inputBackground }]}
          />
          <View
            style={[
              styles.skeletonBodyLineShort,
              { backgroundColor: colors.inputBackground },
            ]}
          />
          <View
            style={[styles.skeletonMedia, { backgroundColor: colors.inputBackground }]}
          />
        </View>
      ))}
    </View>
  );

  const handleFabPressIn = () =>
    Animated.spring(fabScale, { toValue: 0.9, useNativeDriver: true }).start();
  const handleFabPressOut = () =>
    Animated.spring(fabScale, { toValue: 1, useNativeDriver: true }).start();

  const applyTypeFilter = (list) => {
    if (postTypeFilter === "all") return list;
    return list.filter((p) => (p.type || "offer") === postTypeFilter);
  };

  const displayData = isSearching
    ? applyTypeFilter(searchResults)
    : applyTypeFilter(posts);

  const isListLoading =
    (isSearching && searchLoading) ||
    (!isSearching && loading && posts.length === 0);
  const isEmpty = displayData.length === 0 && !isListLoading;

  const ListHeader = (
    <>
            <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBar,
            {backgroundColor: colors.card, borderColor: colors.inputBorder },
          ]}
        >
          <Ionicons
            name="search-outline"
            size={19}
            color={colors.textSecondary}
            style={styles.searchIcon}
          />
          <TextInput
            placeholder="Search skills, professionals..."
            placeholderTextColor={colors.textTertiary}
            value={searchQuery}
            onChangeText={handleSearch}
            style={[styles.searchInput, { color: colors.textPrimary }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={clearSearch} style={styles.clearButton}>
              <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>

        <View
          style={[
            styles.cityBar,
            { backgroundColor: colors.card, borderColor: colors.inputBorder },
          ]}
        >
          <Ionicons
            name="location"
            size={16}
            color={colors.primary}
            style={styles.cityIcon}
          />
          <TextInput
            style={[styles.cityInput, { color: colors.textPrimary }]}
            placeholder="City"
            placeholderTextColor={colors.textPrimary}
            value={locationFilter}
            onChangeText={handleLocationFilter}
            returnKeyType="search"
          />
          {locationFilter.length > 0 ? (
            <TouchableOpacity onPress={clearLocationFilter} style={styles.clearCity}>
              <Ionicons name="close-circle" size={16} color={colors.textTertiary} />
            </TouchableOpacity>
          ) : (
            <Ionicons name="chevron-down" size={16} color={colors.textPrimary} />
          )}
        </View>
      </View>

            {!isSearching && (
        <View style={[styles.segmentedControl, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}>
          {[
            { key: "all", label: "All" },
            { key: "offer", label: "Offers" },
            { key: "request", label: "Requests" },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.segment,
                postTypeFilter === tab.key && { backgroundColor: colors.primary },
              ]}
              onPress={() => setPostTypeFilter(tab.key)}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.segmentText,
                  {
                    color:
                      postTypeFilter === tab.key
                        ? colors.textInverse
                        : colors.textSecondary,
                  },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!isSearching && (
        <View style={styles.discoveryRow}>
          <TouchableOpacity
            style={[styles.discoveryCard, { backgroundColor: colors.card, borderColor: colors.inputBorder, borderWidth: 1 }]}
            onPress={() => navigation.navigate("StoresScreen")}
            activeOpacity={0.8}
          >
            <View style={styles.discoveryHeader}>
              <View style={[styles.discoveryIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="storefront" size={22} color={colors.primary} />
              </View>
            </View>
            <Text style={[styles.discoveryTitle, { color: colors.textPrimary }]}>Street Stores</Text>
            <Text style={[styles.discoverySub, { color: colors.textSecondary }]} numberOfLines={2}>
              Buy and sell products near you
            </Text>
            <View style={[styles.discoveryBtn, { backgroundColor: colors.primary }]}>
              <Text style={styles.discoveryBtnText}>Shop Now</Text>
              <Ionicons name="chevron-forward" size={12} color={colors.textInverse} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.discoveryCard, { backgroundColor: colors.card, borderColor: colors.inputBorder, borderWidth: 1 }]}
            onPress={() => navigation.navigate("CirclesScreen")}
            activeOpacity={0.8}
          >
            <View style={styles.discoveryHeader}>
              <View style={[styles.discoveryIconWrap, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="people" size={22} color={colors.primary} />
              </View>
            </View>
            <Text style={[styles.discoveryTitle, { color: colors.textPrimary }]}>Street Circles</Text>
            <Text style={[styles.discoverySub, { color: colors.textSecondary }]} numberOfLines={2}>
              Get recommendations from neighbors in your area
            </Text>
            <View style={[styles.discoveryBtn, { backgroundColor: colors.primary }]}>
              <Text style={styles.discoveryBtnText}>Explore</Text>
              <Ionicons name="chevron-forward" size={12} color={colors.textInverse} />
            </View>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.fixedHeader,
          {
            paddingTop: Platform.OS === "android" ? insets.top + 8 : 8,
          },
        ]}
      >
        <View style={styles.brandBlock}>
          <View style={styles.brandRow}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Street</Text>
            <Ionicons
              name="flash"
              size={18}
              color={colors.primary}
              style={styles.brandSpark}
            />
          </View>
          <Text style={[styles.subtitle, { color: colors.textTertiary }]}>
            Find trusted professionals near you
          </Text>
        </View>

        <View style={styles.topButtons}>
          <TouchableOpacity
            style={[
              styles.iconButton,
              { backgroundColor: colors.card, borderColor: colors.inputBorder },
            ]}
            onPress={openNotificationModal}
            activeOpacity={0.7}
          >
            <Ionicons
              name="notifications-outline"
              size={19}
              color={colors.textPrimary}
            />
            {unreadCount > 0 && (
              <View
                style={[
                  styles.bellBadge,
                  { backgroundColor: colors.danger, borderColor: colors.card },
                ]}
              >
                <Text style={styles.bellBadgeText}>
                  {unreadCount > 99 ? "99+" : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.iconButton,
              { backgroundColor: colors.card, borderColor: colors.inputBorder },
            ]}
            onPress={toggleTheme}
            activeOpacity={0.7}
          >
            <Ionicons
              name={theme === "light" ? "moon-outline" : "sunny-outline"}
              size={19}
              color={colors.textPrimary}
            />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        <FlatList
          data={isListLoading ? [] : displayData}
          keyExtractor={(item, index) => item._id || index.toString()}
          renderItem={renderItem}
          ListHeaderComponent={ListHeader}
          ListEmptyComponent={
            isListLoading ? (
              renderSkeleton()
            ) : isEmpty ? (
              <View style={styles.emptyContainer}>
                <View
                  style={[
                    styles.emptyIconWrap,
                    { backgroundColor: colors.inputBackground },
                  ]}
                >
                  <Ionicons
                    name={isSearching ? "search-outline" : "cube-outline"}
                    size={28}
                    color={colors.textTertiary}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  {isSearching
                    ? "No results found"
                    : postTypeFilter === "offer"
                    ? "No service offers yet"
                    : postTypeFilter === "request"
                    ? "No service requests yet"
                    : "No posts yet"}
                </Text>
                <Text style={[styles.emptySubtitle, { color: colors.textTertiary }]}>
                  {isSearching
                    ? "Try adjusting your search terms or location filter"
                    : postTypeFilter === "request"
                    ? "Be the first to request a service in your area."
                    : "Be the first to create a service post!"}
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={
            !isSearching && loading && posts.length > 0 ? (
              <ActivityIndicator
                size="small"
                color={colors.primary}
                style={styles.footerLoader}
              />
            ) : null
          }
          showsVerticalScrollIndicator={false}
          initialNumToRender={5}
          maxToRenderPerBatch={5}
          windowSize={5}
          onEndReached={!isSearching ? loadMorePosts : undefined}
          onEndReachedThreshold={0.3}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
        />
      </View>

      <Animated.View
        style={[styles.fabWrap, { transform: [{ scale: fabScale }] }]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={[
            styles.floatingButton,
            { backgroundColor: colors.primary, shadowColor: colors.primary },
          ]}
          onPress={() => setShowCreateChoice(true)}
          onPressIn={handleFabPressIn}
          onPressOut={handleFabPressOut}
          activeOpacity={1}
        >
          <Ionicons name="add" size={26} color={colors.textInverse} />
        </TouchableOpacity>
      </Animated.View>

      <CreatePostChoiceScreen
        visible={showCreateChoice}
        onClose={() => setShowCreateChoice(false)}
      />

      <Modal
        visible={notificationModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setNotificationModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.notificationModalContainer, { backgroundColor: colors.card }]}>
            <View style={[styles.notificationModalHeader, { borderBottomColor: colors.inputBorder }]}>
              <Text style={[styles.notificationModalTitle, { color: colors.textPrimary }]}>
                Notifications
              </Text>
              <View style={styles.notificationModalActions}>
                {unreadCount > 0 && (
                  <TouchableOpacity onPress={handleMarkAllRead} activeOpacity={0.7}>
                    <Text style={[styles.markAllReadText, { color: colors.primary }]}>
                      Mark all read
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => setNotificationModalVisible(false)}
                  style={{ marginLeft: 14 }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="close" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            {notifications.length === 0 && !notificationsLoading ? (
              <View style={styles.emptyNotifications}>
                <Ionicons
                  name="notifications-off-outline"
                  size={44}
                  color={colors.textTertiary}
                />
                <Text style={[styles.emptyNotificationsText, { color: colors.textTertiary }]}>
                  No notifications yet
                </Text>
              </View>
            ) : (
              <FlatList
                data={notifications}
                keyExtractor={(item) => item._id}
                renderItem={({ item }) => (
                  <NotificationItem
                    notification={item}
                    onPress={handleNotificationPress}
                    colors={colors}
                  />
                )}
                contentContainerStyle={styles.notificationList}
                onEndReached={loadMoreNotifications}
                onEndReachedThreshold={0.2}
                ListFooterComponent={
                  notificationsLoading ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                      style={styles.notificationLoader}
                    />
                  ) : null
                }
                showsVerticalScrollIndicator={false}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },

  fixedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "transparent",
  },

  brandBlock: { flex: 1, paddingRight: 8 },
  brandRow: { flexDirection: "row", alignItems: "center" },
  title: {
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.8,
    lineHeight: 32,
  },
  brandSpark: { marginLeft: -2, marginTop: 2 },
  subtitle: {
    fontSize: 12.5,
    fontWeight: "500",
    marginTop: 2,
    letterSpacing: 0.1,
  },
  topButtons: { flexDirection: "row", gap: 8, paddingTop: 4 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  bellBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  bellBadgeText: { color: "#FFFFFF", fontSize: 9.5, fontWeight: "800" },

      searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  searchBar: {
    flex: 1,             // ← Search bar takes up remaining space
    minWidth: 0,         // ← Crucial: allows the flex child to shrink past its content size
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 48,
  },
  searchIcon: { marginRight: 8 },
  searchInput: { 
    flex: 1, 
    minWidth: 0,         // ← Crucial: allows the input text to shrink/truncate
    fontSize: 14.5, 
    fontWeight: "500", 
    paddingVertical: 0 
  },
  clearButton: { padding: 2 },

  cityBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 48,
    width: 105,          // ← Fixed width prevents it from pushing the search bar off-screen
  },
  cityIcon: { marginRight: 6 },
  cityInput: {
    flex: 1,             // ← Takes up remaining space inside the 105px box
    minWidth: 0,         // ← Allows text to shrink
    fontSize: 14,
    fontWeight: "600",
    paddingVertical: 0,
  },
  clearCity: { padding: 2 },

  segmentedControl: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginBottom: 14,
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: { fontSize: 13, fontWeight: "700" },

  cardWrapper: { marginBottom: 14 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  avatarWrap: { position: "relative", marginRight: 12 },
  avatarContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    overflow: "hidden",
  },
  avatarImage: { width: 50, height: 50, borderRadius: 25 },
  avatarText: { fontWeight: "700", fontSize: 19 },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
  },
  headerInfo: { flex: 1, paddingRight: 8 },
  name: {
    fontWeight: "700",
    fontSize: 16,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  skillRow: { flexDirection: "row", alignItems: "center", marginBottom: 3 },
  skill: {
    fontSize: 13,
    fontWeight: "600",
    maxWidth: "85%",
    marginRight: 4,
  },
  verifiedIcon: {},
  locationRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  locationText: { fontSize: 11.5, fontWeight: "500" },
  ratingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  ratingPillText: { fontSize: 12.5, fontWeight: "700", color: "#92400E" },

  typeBadgeRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },

  description: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "400",
    marginBottom: 12,
  },
  mediaWrap: {
    marginHorizontal: -14,
    marginBottom: 12,
    },
  media: {
    width: "100%",
    aspectRatio: 1.5,
    backgroundColor: "#E2E8F0",
  },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  tagText: { fontSize: 12, fontWeight: "600" },
  divider: { height: 1, marginBottom: 8 },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 12,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  actionRight: { marginLeft: "auto" },
  actionButtonText: { fontWeight: "600", fontSize: 13.5 },

  viewProfileButton: {
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1.5,
  },
  viewProfileLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  viewProfileText: {
    fontWeight: "700",
    fontSize: 14.5,
    letterSpacing: 0.1,
  },
  viewProfilePricePill: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  viewProfilePriceText: {
    fontWeight: "800",
    fontSize: 13,
  },

  fabWrap: {
    position: "absolute",
    bottom: 24,
    right: 20,
  },
  floatingButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 14,
    elevation: 8,
  },
  skeletonContainer: { gap: 14, paddingTop: 4 },
  skeletonCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  skeletonHeader: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  skeletonAvatar: { width: 50, height: 50, borderRadius: 25 },
  skeletonText: { height: 13, borderRadius: 6, marginBottom: 8, width: "60%" },
  skeletonTextShort: { height: 11, borderRadius: 6, width: "35%" },
  skeletonBodyLine: { height: 12, borderRadius: 6, marginBottom: 8, width: "92%" },
  skeletonBodyLineShort: { height: 12, borderRadius: 6, marginBottom: 14, width: "58%" },
  skeletonMedia: { height: 200, borderRadius: 14 },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
  },
  emptyIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 16.5, fontWeight: "700", marginBottom: 6 },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
    maxWidth: 260,
    lineHeight: 18,
  },
  footerLoader: { marginVertical: 20 },
  listContent: { paddingHorizontal: 16, paddingBottom: 100 },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  notificationModalContainer: {
    borderRadius: 24,
    padding: 18,
    width: "92%",
    maxHeight: "80%",
  },
  notificationModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  notificationModalTitle: { fontSize: 19, fontWeight: "700" },
  notificationModalActions: { flexDirection: "row", alignItems: "center" },
  markAllReadText: { fontSize: 13, fontWeight: "600" },
  notificationList: { gap: 8, paddingBottom: 8 },
  notificationItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 4,
  },
  notificationIconContainer: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.04)",
    marginRight: 10,
  },
  notificationContent: { flex: 1 },
  notificationTitle: { fontSize: 14.5, fontWeight: "600", marginBottom: 2 },
  notificationMessage: { fontSize: 13, marginBottom: 2, lineHeight: 18 },
  notificationTime: { fontSize: 11.5 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginLeft: 6,
  },
  emptyNotifications: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  emptyNotificationsText: { fontSize: 15, marginTop: 10 },
  notificationLoader: { paddingVertical: 14 },

  discoveryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  discoveryCard: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    justifyContent: "space-between",
    minHeight: 140,
  },
  discoveryHeader: {
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 8,
  },
  discoveryIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  discoveryTitle: {
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 2,
  },
  discoverySub: {
    fontSize: 10.5,
    lineHeight: 14,
    marginBottom: 10,
  },
  discoveryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  discoveryBtnText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
});