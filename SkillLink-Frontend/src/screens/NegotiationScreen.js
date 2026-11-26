import React, { useState, useEffect, useRef, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useNavigation, useRoute, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AuthContext } from "../../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  getNegotiationById,
  counterNegotiation,
  acceptNegotiation,
  rejectNegotiation,
  cancelNegotiation,
} from "../services/api";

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

const STATUS_LABELS = {
  pending: "Awaiting Response",
  countered: "In Negotiation",
  accepted: "Accepted",
  rejected: "Rejected",
  cancelled: "Cancelled",
  expired: "Expired",
};

const STATUS_COLORS = {
  pending: "warning",
  countered: "warning",
  accepted: "success",
  rejected: "danger",
  cancelled: "gray",
  expired: "warning",
};

export default function NegotiationScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { negotiationId } = route.params || {};
  const { user } = useContext(AuthContext);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [neg, setNeg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [counterOpen, setCounterOpen] = useState(false);
  const [counterAmount, setCounterAmount] = useState("");
  const [counterDescription, setCounterDescription] = useState("");
  const [counterDate, setCounterDate] = useState("");
  const [counterSubmitting, setCounterSubmitting] = useState(false);
  const [counterError, setCounterError] = useState("");

  const pollRef = useRef(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await getNegotiationById(negotiationId);
      if (res.success) {
        setNeg(res.data);
        // Stop polling on terminal states
        if (
          !["pending", "countered"].includes(res.data.status) &&
          pollRef.current
        ) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      }
    } catch (e) {
      console.log("Load negotiation error:", e);
    } finally {
      if (!silent) setLoading(false);
      if (!silent) setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    pollRef.current = setInterval(() => load(true), 10000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [negotiationId]);

  useFocusEffect(
    React.useCallback(() => {
      if (neg && ["pending", "countered"].includes(neg.status)) {
        load(true);
      }
    }, [neg?.status])
  );

  const otherParty = neg?.myRole === "customer" ? neg?.provider : neg?.customer;

  const openCounter = () => {
    setCounterAmount(String(neg.currentAmount || ""));
    setCounterDescription(neg.currentDescription || "");
    setCounterDate(
      neg.currentDeliveryDate
        ? new Date(neg.currentDeliveryDate).toISOString().split("T")[0]
        : ""
    );
    setCounterError("");
    setCounterOpen(true);
  };

  const handleCounter = async () => {
    const amt = Number(counterAmount);
    if (!counterAmount || isNaN(amt) || amt < 5000) {
      setCounterError("Amount must be at least ₦5,000.");
      return;
    }
    if (counterDescription.trim().length < 10) {
      setCounterError("Description must be at least 10 characters.");
      return;
    }

    setCounterSubmitting(true);
    setCounterError("");
    try {
      const res = await counterNegotiation(negotiationId, {
        amount: amt,
        description: counterDescription.trim(),
        deliveryDate: counterDate || null,
      });
      if (res.success) {
        setCounterOpen(false);
        load(true);
      } else {
        setCounterError(res.message || "Failed to counter");
      }
    } catch (err) {
      setCounterError(err.message || "Failed to counter");
    } finally {
      setCounterSubmitting(false);
    }
  };

  const handleAccept = () => {
    Alert.alert(
      "Accept Offer?",
      `Accept ₦${Number(neg.currentAmount).toLocaleString()}?\n\nA booking will be created and you'll proceed to payment.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Accept", onPress: doAccept },
      ]
    );
  };

  const doAccept = async () => {
    setActionLoading(true);
    try {
      const res = await acceptNegotiation(negotiationId);
      if (res.success) {
        const bookingId = res.data?.booking?._id;
        if (bookingId) {
          Alert.alert(
            "Booking Created",
            "Proceed to payment to confirm the booking.",
            [
              {
                text: "Go to Booking",
                onPress: () =>
                  navigation.replace("BookingScreen", { bookingId }),
              },
            ]
          );
        } else {
          load();
        }
      } else {
        Alert.alert("Cannot Accept", res.message || "Failed to accept");
        load(true);
      }
    } catch (e) {
      Alert.alert("Error", "Failed to accept");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = () => {
    Alert.alert(
      "Reject Negotiation?",
      "This will end the negotiation. The other party will be notified.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reject",
          style: "destructive",
          onPress: async () => {
            setActionLoading(true);
            try {
              const res = await rejectNegotiation(negotiationId);
              if (res.success) load();
              else Alert.alert("Error", res.message || "Failed");
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleCancel = () => {
    Alert.alert(
      "Cancel Negotiation?",
      "The other party will be notified. You can start a new negotiation later.",
      [
        { text: "Keep Open", style: "cancel" },
        {
          text: "Cancel",
          style: "destructive",
          onPress: async () => {
            setActionLoading(true);
            try {
              const res = await cancelNegotiation(negotiationId);
              if (res.success) load();
              else Alert.alert("Error", res.message || "Failed");
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Negotiation</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (!neg) {
    return (
      <View style={[styles.safeArea, { backgroundColor: colors.background, paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Negotiation</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.center}>
          <Text style={{ color: colors.textPrimary }}>Negotiation not found.</Text>
        </View>
      </View>
    );
  }

  const isActive = ["pending", "countered"].includes(neg.status);
  const statusColorKey = STATUS_COLORS[neg.status] || "gray";
  const statusColor = colors[statusColorKey] || colors.textTertiary;

  return (
    <KeyboardAvoidingView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
          onPress={() => navigation.goBack()}
        >
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
          {otherParty?.name || "Negotiation"}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 140 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Status pill */}
        <View
          style={[
            styles.statusPill,
            { backgroundColor: statusColor + "15", borderColor: statusColor + "40" },
          ]}
        >
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {STATUS_LABELS[neg.status] || neg.status}
          </Text>
        </View>

        {/* Post context */}
        {neg.post && (
          <View
            style={[
              styles.postCard,
              { backgroundColor: colors.card, borderColor: colors.inputBorder },
            ]}
          >
            <Text style={[styles.postLabel, { color: colors.textTertiary }]}>
              {neg.postType === "request" ? "REQUEST" : "SERVICE"}
            </Text>
            <Text style={[styles.postSkill, { color: colors.textPrimary }]} numberOfLines={2}>
              {neg.post.skill || "Service"}
            </Text>
            {neg.post.description ? (
              <Text style={[styles.postDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                {neg.post.description}
              </Text>
            ) : null}
          </View>
        )}

        {/* Current offer hero */}
        <View
          style={[
            styles.currentOfferCard,
            {
              backgroundColor: isActive ? colors.primary + "08" : colors.inputBackground,
              borderColor: isActive ? colors.primary + "30" : colors.inputBorder,
            },
          ]}
        >
          <Text style={[styles.currentOfferLabel, { color: colors.textTertiary }]}>
            {isActive ? "CURRENT OFFER" : "FINAL AMOUNT"}
          </Text>
          <Text style={[styles.currentOfferAmount, { color: colors.primary }]}>
            ₦{Number(neg.agreedAmount ?? neg.currentAmount).toLocaleString()}
          </Text>
          <Text style={[styles.currentOfferSub, { color: colors.textSecondary }]}>
            Round {neg.rounds} of {neg.maxRounds}
          </Text>
        </View>

        {/* Turn indicator — only when active */}
        {isActive && (
          <View
            style={[
              styles.turnBox,
              {
                backgroundColor: neg.isMyTurn ? colors.success + "12" : colors.warning + "12",
                borderColor: neg.isMyTurn ? colors.success + "40" : colors.warning + "40",
              },
            ]}
          >
            <Ionicons
              name={neg.isMyTurn ? "arrow-forward-circle" : "time-outline"}
              size={18}
              color={neg.isMyTurn ? colors.success : colors.warning}
            />
            <Text
              style={[
                styles.turnText,
                { color: neg.isMyTurn ? colors.success : colors.warning },
              ]}
            >
              {neg.isMyTurn
                ? "Your turn — accept, counter, or reject"
                : `Waiting for ${otherParty?.name || "the other party"}`}
            </Text>
          </View>
        )}

        {/* History timeline */}
        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
          HISTORY
        </Text>
        {neg.history?.map((entry, idx) => {
          const actionLabel =
            entry.action === "offer"
              ? "Offered"
              : entry.action === "counter"
              ? "Countered"
              : entry.action === "accept"
              ? "Accepted"
              : entry.action === "reject"
              ? "Rejected"
              : entry.action === "cancel"
              ? "Cancelled"
              : "Expired";
          const actionColor =
            entry.action === "accept"
              ? colors.success
              : entry.action === "reject"
              ? colors.danger
              : entry.action === "cancel" || entry.action === "expire"
              ? colors.textTertiary
              : colors.primary;
          return (
            <View
              key={idx}
              style={[
                styles.historyItem,
                { backgroundColor: colors.card, borderColor: colors.inputBorder },
              ]}
            >
              <View style={styles.historyHeader}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={[styles.historyDot, { backgroundColor: actionColor }]}
                  />
                  <Text style={[styles.historyActor, { color: colors.textPrimary }]}>
                    {entry.actor?.name || "System"}
                  </Text>
                  <Text style={[styles.historyAction, { color: actionColor }]}>
                    {actionLabel}
                  </Text>
                </View>
                <Text style={[styles.historyTime, { color: colors.textTertiary }]}>
                  {timeAgo(entry.createdAt)}
                </Text>
              </View>
              {entry.amount != null && (
                <Text style={[styles.historyAmount, { color: colors.primary }]}>
                  ₦{Number(entry.amount).toLocaleString()}
                </Text>
              )}
              {entry.description ? (
                <Text style={[styles.historyDesc, { color: colors.textSecondary }]}>
                  {entry.description}
                </Text>
              ) : null}
              {entry.deliveryDate ? (
                <Text style={[styles.historyDate, { color: colors.textTertiary }]}>
                  Delivery: {new Date(entry.deliveryDate).toLocaleDateString()}
                </Text>
              ) : null}
              {entry.reason ? (
                <Text style={[styles.historyReason, { color: colors.textTertiary }]}>
                  Reason: {entry.reason}
                </Text>
              ) : null}
            </View>
          );
        })}

        {/* Terminal state actions */}
        {neg.status === "accepted" && neg.booking && (
          <TouchableOpacity
            style={[styles.goToBookingBtn, { backgroundColor: colors.success }]}
            onPress={() =>
              navigation.replace("BookingScreen", { bookingId: neg.booking })
            }
          >
            <Ionicons name="arrow-forward" size={18} color={colors.textInverse} />
            <Text style={[styles.goToBookingText, { color: colors.textInverse }]}>
              Go to Booking
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Action bar — only when active and my turn */}
      {isActive && neg.isMyTurn && (
        <View
          style={[
            styles.actionBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.inputBorder,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.rejectBtn, { borderColor: colors.danger }]}
              onPress={handleReject}
              disabled={actionLoading}
            >
              <Text style={[styles.rejectText, { color: colors.danger }]}>Reject</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.counterBtn, { borderColor: colors.primary }]}
              onPress={openCounter}
              disabled={actionLoading}
            >
              <Text style={[styles.counterText, { color: colors.primary }]}>Counter</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.acceptBtn, { backgroundColor: colors.success }]}
              onPress={handleAccept}
              disabled={actionLoading}
            >
              {actionLoading ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Text style={[styles.acceptText, { color: colors.textInverse }]}>Accept</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Cancel button — non-turn while active */}
      {isActive && !neg.isMyTurn && neg.canCancel && (
        <View
          style={[
            styles.actionBar,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.inputBorder,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.cancelOnlyBtn, { borderColor: colors.inputBorder }]}
            onPress={handleCancel}
            disabled={actionLoading}
          >
            <Text style={[styles.cancelOnlyText, { color: colors.textTertiary }]}>
              Cancel Negotiation
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Counter modal */}
      <Modal
        visible={counterOpen}
        transparent
        animationType="slide"
        onRequestClose={() => !counterSubmitting && setCounterOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContainer, { backgroundColor: colors.card }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.inputBorder }]}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Counter Offer</Text>
              <TouchableOpacity
                onPress={() => !counterSubmitting && setCounterOpen(false)}
                disabled={counterSubmitting}
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={[styles.label, { color: colors.textSecondary }]}>Amount (₦) *</Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder, color: colors.textPrimary },
                ]}
                value={counterAmount}
                onChangeText={(t) => {
                  setCounterAmount(t.replace(/[^0-9]/g, ""));
                  if (counterError) setCounterError("");
                }}
                keyboardType="numeric"
                placeholder="Minimum ₦5,000"
                placeholderTextColor={colors.textTertiary}
              />

              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 12 }]}>
                Description *
              </Text>
              <TextInput
                style={[
                  styles.textArea,
                  { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder, color: colors.textPrimary },
                ]}
                value={counterDescription}
                onChangeText={(t) => {
                  setCounterDescription(t);
                  if (counterError) setCounterError("");
                }}
                placeholder="Explain your counter..."
                placeholderTextColor={colors.textTertiary}
                multiline
                maxLength={1000}
              />

              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 12 }]}>
                Delivery date (optional)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder, color: colors.textPrimary },
                ]}
                value={counterDate}
                onChangeText={setCounterDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textTertiary}
              />

              {counterError ? (
                <View
                  style={[
                    styles.errorBox,
                    { backgroundColor: colors.danger + "12", borderColor: colors.danger + "40" },
                  ]}
                >
                  <Ionicons name="alert-circle" size={14} color={colors.danger} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>
                    {counterError}
                  </Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { backgroundColor: colors.primary, opacity: counterSubmitting ? 0.7 : 1 },
                ]}
                onPress={handleCounter}
                disabled={counterSubmitting}
              >
                {counterSubmitting ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <Text style={[styles.submitText, { color: colors.textInverse }]}>
                    Send Counter Offer
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 8,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  headerTitle: { fontSize: 18, fontWeight: "800", flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },

  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: {
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },

  postCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  postLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  postSkill: { fontSize: 15, fontWeight: "800", marginBottom: 4 },
  postDesc: { fontSize: 12.5, lineHeight: 17 },

  currentOfferCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    alignItems: "center",
    marginBottom: 14,
  },
  currentOfferLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  currentOfferAmount: { fontSize: 32, fontWeight: "800", letterSpacing: -0.8 },
  currentOfferSub: { fontSize: 11.5, fontWeight: "600", marginTop: 4 },

  turnBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 18,
  },
  turnText: { fontSize: 13, fontWeight: "700", flex: 1 },

  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    marginBottom: 10,
    marginTop: 4,
  },
  historyItem: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  historyDot: { width: 8, height: 8, borderRadius: 4 },
  historyActor: { fontSize: 12.5, fontWeight: "700" },
  historyAction: { fontSize: 11, fontWeight: "800", letterSpacing: 0.2 },
  historyTime: { fontSize: 11, fontWeight: "500" },
  historyAmount: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3, marginBottom: 4 },
  historyDesc: { fontSize: 13, lineHeight: 18 },
  historyDate: { fontSize: 11.5, fontWeight: "500", marginTop: 6 },
  historyReason: { fontSize: 11.5, fontStyle: "italic", marginTop: 4 },

  goToBookingBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: 14,
    marginTop: 14,
  },
  goToBookingText: { fontSize: 15, fontWeight: "700" },

  actionBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  actionRow: { flexDirection: "row", gap: 8 },
  rejectBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
  },
  rejectText: { fontSize: 14, fontWeight: "700" },
  counterBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
  },
  counterText: { fontSize: 14, fontWeight: "700" },
  acceptBtn: {
    flex: 1.2,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
  },
  acceptText: { fontSize: 14, fontWeight: "700" },
  cancelOnlyBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  cancelOnlyText: { fontSize: 13.5, fontWeight: "600" },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 14,
    marginBottom: 8,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  label: { fontSize: 12.5, fontWeight: "700", marginBottom: 8 },
  input: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "500",
    borderWidth: 1,
    minHeight: 48,
  },
  textArea: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "500",
    borderWidth: 1,
    minHeight: 100,
    textAlignVertical: "top",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
  },
  errorText: { fontSize: 12.5, fontWeight: "600", flex: 1 },
  submitBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  submitText: { fontSize: 15, fontWeight: "700" },
});