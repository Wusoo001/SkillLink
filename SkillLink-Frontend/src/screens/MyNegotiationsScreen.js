import React, { useState, useCallback, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AuthContext } from "../../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { getNegotiations } from "../services/api";

const timeAgo = (date) => {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
};

const STATUS_META = {
  pending: { label: "Pending", color: "warning" },
  countered: { label: "Countered", color: "warning" },
  accepted: { label: "Accepted", color: "success" },
  rejected: { label: "Rejected", color: "danger" },
  cancelled: { label: "Cancelled", color: "gray" },
  expired: { label: "Expired", color: "gray" },
};

export default function MyNegotiationsScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { user } = useContext(AuthContext);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const initialTab = route.params?.initialTab || "customer";
  const [role, setRole] = useState(initialTab);
  const [statusFilter, setStatusFilter] = useState("all");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const res = await getNegotiations(role, null, 1, 50);
      if (res.success) {
        let data = res.data || [];
        if (statusFilter === "active") {
          data = data.filter((n) => ["pending", "countered"].includes(n.status));
        } else if (statusFilter !== "all") {
          data = data.filter((n) => n.status === statusFilter);
        }
        setItems(data);
      }
    } catch (e) {
      console.log("Load negotiations error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [role, statusFilter])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const renderCard = ({ item }) => {
    const meta = STATUS_META[item.status] || { label: item.status, color: "gray" };
    const statusColor = colors[meta.color] || colors.textTertiary;
    const otherParty = item.myRole === "customer" ? item.provider : item.customer;

    return (
      <TouchableOpacity
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.inputBorder },
        ]}
        onPress={() => navigation.navigate("Negotiation", { negotiationId: item._id })}
        activeOpacity={0.85}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <Text style={[styles.avatarText, { color: colors.textInverse }]}>
              {otherParty?.name?.charAt(0)?.toUpperCase() || "U"}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.otherName, { color: colors.textPrimary }]} numberOfLines={1}>
              {otherParty?.name || "User"}
            </Text>
            <Text style={[styles.postSkill, { color: colors.textTertiary }]} numberOfLines={1}>
              {item.post?.skill || "Service"}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusColor + "15", borderColor: statusColor + "40" },
            ]}
          >
            <Text style={[styles.statusBadgeText, { color: statusColor }]}>
              {meta.label}
            </Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View>
            <Text style={[styles.amountLabel, { color: colors.textTertiary }]}>
              {["pending", "countered"].includes(item.status) ? "Current offer" : "Final amount"}
            </Text>
            <Text style={[styles.amount, { color: colors.primary }]}>
              ₦
              {Number(
                item.agreedAmount ?? item.currentAmount
              ).toLocaleString()}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            {item.isMyTurn && ["pending", "countered"].includes(item.status) && (
              <View style={[styles.turnPill, { backgroundColor: colors.success + "15" }]}>
                <Text style={[styles.turnText, { color: colors.success }]}>Your turn</Text>
              </View>
            )}
            <Text style={[styles.time, { color: colors.textTertiary }]}>
              {timeAgo(item.updatedAt || item.createdAt)}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.safeArea,
        { backgroundColor: colors.background, paddingTop: insets.top + 8 },
      ]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
          My Negotiations
        </Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Role tabs */}
      <View
        style={[
          styles.tabBar,
          { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder },
        ]}
      >
        {[
          { key: "customer", label: "As Customer" },
          { key: "provider", label: "As Provider" },
        ].map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tab, role === t.key && { backgroundColor: colors.primary }]}
            onPress={() => setRole(t.key)}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.tabText,
                { color: role === t.key ? colors.textInverse : colors.textSecondary },
              ]}
            >
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Status filter chips */}
      <View style={styles.filterRow}>
        {[
          { key: "all", label: "All" },
          { key: "active", label: "Active" },
          { key: "accepted", label: "Accepted" },
          { key: "rejected", label: "Rejected" },
        ].map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[
              styles.filterChip,
              {
                backgroundColor:
                  statusFilter === f.key ? colors.primary : colors.card,
                borderColor:
                  statusFilter === f.key ? colors.primary : colors.inputBorder,
              },
            ]}
            onPress={() => setStatusFilter(f.key)}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.filterChipText,
                {
                  color:
                    statusFilter === f.key ? colors.textInverse : colors.textSecondary,
                },
              ]}
            >
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item._id}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="swap-horizontal-outline" size={44} color={colors.textTertiary} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No negotiations yet
              </Text>
              <Text style={[styles.emptySub, { color: colors.textTertiary }]}>
                {role === "customer"
                  ? "Make an offer on a negotiable service, or submit proposals to requests you post."
                  : "Submit a proposal on a service request, or respond to offers on your services."}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  headerTitle: { fontSize: 18, fontWeight: "800" },
  tabBar: {
    flexDirection: "row",
    marginHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    marginBottom: 10,
    gap: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  tabText: { fontSize: 13, fontWeight: "700" },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterChipText: { fontSize: 12.5, fontWeight: "700" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", marginTop: 12, marginBottom: 6 },
  emptySub: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 300,
  },
  listContent: { paddingHorizontal: 20, paddingBottom: 40 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 15, fontWeight: "800" },
  otherName: { fontSize: 14.5, fontWeight: "700", marginBottom: 2 },
  postSkill: { fontSize: 12, fontWeight: "500" },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  amountLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    marginBottom: 3,
  },
  amount: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
  turnPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 4,
  },
  turnText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.3 },
  time: { fontSize: 11, fontWeight: "500" },
});