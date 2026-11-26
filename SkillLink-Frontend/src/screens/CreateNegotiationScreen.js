import React, { useState, useEffect, useContext, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { createNegotiation, getMyNegotiationForPost } from "../services/api";

export default function CreateNegotiationScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const {
    mode = "make-offer",
    postId,
    postSkill = "service",
    postTitle = "",
    askingAmount = null,
    otherPartyName = "the other party",
  } = route.params || {};

  const isMakeOffer = mode === "make-offer";

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");

  const btnScale = useRef(new Animated.Value(1)).current;

  // Check for existing active negotiation
  useEffect(() => {
    (async () => {
      try {
        const res = await getMyNegotiationForPost(postId);
        if (res?.success && res.data?.negotiationId) {
          Alert.alert(
            "Active Negotiation",
            "You already have an active negotiation on this post.",
            [
              {
                text: "View It",
                onPress: () =>
                  navigation.replace("Negotiation", {
                    negotiationId: res.data.negotiationId,
                  }),
              },
            ],
            { cancelable: false }
          );
          return;
        }
        setChecking(false);
      } catch {
        setChecking(false);
      }
    })();
  }, [postId]);

  const handleSubmit = async () => {
    const amt = Number(amount);
    if (!amount || isNaN(amt) || amt < 5000) {
      setError("Amount must be at least ₦5,000 (escrow minimum).");
      return;
    }
    if (description.trim().length < 10) {
      setError("Description must be at least 10 characters.");
      return;
    }
    if (deliveryDate) {
      const dt = new Date(deliveryDate);
      if (isNaN(dt.getTime())) {
        setError("Delivery date must be YYYY-MM-DD (or leave blank).");
        return;
      }
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await createNegotiation({
        postId,
        amount: amt,
        description: description.trim(),
        deliveryDate: deliveryDate || null,
      });
      if (res.success) {
        navigation.replace("Negotiation", { negotiationId: res.data._id });
      } else {
        setError(res.message || "Failed to create");
        setSubmitting(false);
      }
    } catch (err) {
      setError(err.message || "Failed to create");
      setSubmitting(false);
    }
  };

  const animatePressIn = () =>
    Animated.spring(btnScale, { toValue: 0.97, useNativeDriver: true }).start();
  const animatePressOut = () =>
    Animated.spring(btnScale, { toValue: 1, useNativeDriver: true }).start();

  if (checking) {
    return (
      <View style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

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
          {isMakeOffer ? "Make an Offer" : "Submit Proposal"}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Context card */}
        <View
          style={[
            styles.contextCard,
            { backgroundColor: colors.primaryLight, borderColor: colors.primary + "40" },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
            <Ionicons
              name={isMakeOffer ? "briefcase-outline" : "search-outline"}
              size={16}
              color={colors.primary}
            />
            <Text style={[styles.contextLabel, { color: colors.primary }]}>
              {isMakeOffer ? "You're offering on a service" : "You're proposing on a request"}
            </Text>
          </View>
          <Text style={[styles.contextTitle, { color: colors.textPrimary }]} numberOfLines={2}>
            {postSkill}
          </Text>
          {postTitle ? (
            <Text style={[styles.contextDesc, { color: colors.textSecondary }]} numberOfLines={2}>
              {postTitle}
            </Text>
          ) : null}
          {askingAmount ? (
            <Text style={[styles.contextHint, { color: colors.textTertiary }]}>
              {isMakeOffer
                ? `Seller asking ~₦${Number(askingAmount).toLocaleString()}`
                : `Buyer's budget: up to ₦${Number(askingAmount).toLocaleString()}`}
            </Text>
          ) : null}
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>
          {isMakeOffer ? "Your offer amount (₦) *" : "Your proposed price (₦) *"}
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.card,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={amount}
          onChangeText={(t) => {
            setAmount(t.replace(/[^0-9]/g, ""));
            if (error) setError("");
          }}
          placeholder="e.g., 8000"
          placeholderTextColor={colors.textTertiary}
          keyboardType="numeric"
        />
        <Text style={[styles.helper, { color: colors.textTertiary }]}>
          Minimum ₦5,000 (escrow requirement)
        </Text>

        <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
          {isMakeOffer ? "Describe what you need *" : "How you'll complete the work *"}
        </Text>
        <TextInput
          style={[
            styles.textArea,
            {
              backgroundColor: colors.card,
              borderColor: error ? colors.danger : colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={description}
          onChangeText={(t) => {
            setDescription(t);
            if (error) setError("");
          }}
          placeholder={
            isMakeOffer
              ? "Explain the scope, any specifics, and expectations..."
              : "Describe your approach, deliverables, and any terms..."
          }
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={1000}
        />
        <Text style={[styles.helper, { color: colors.textTertiary }]}>
          {description.trim().length}/1000 · minimum 10 characters
        </Text>

        <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
          Preferred delivery date (optional)
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.card,
              borderColor: colors.inputBorder,
              color: colors.textPrimary,
            },
          ]}
          value={deliveryDate}
          onChangeText={setDeliveryDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.textTertiary}
        />

        {error ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: colors.danger + "12", borderColor: colors.danger + "40" },
            ]}
          >
            <Ionicons name="alert-circle" size={14} color={colors.danger} />
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          </View>
        ) : null}

        <Animated.View style={{ transform: [{ scale: btnScale }] }}>
          <TouchableOpacity
            style={[
              styles.submitBtn,
              { backgroundColor: colors.primary, opacity: submitting ? 0.7 : 1 },
            ]}
            onPress={handleSubmit}
            onPressIn={animatePressIn}
            onPressOut={animatePressOut}
            disabled={submitting}
            activeOpacity={0.9}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <>
                <Ionicons name="paper-plane-outline" size={18} color={colors.textInverse} />
                <Text style={[styles.submitText, { color: colors.textInverse }]}>
                  {isMakeOffer ? `Send Offer to ${otherPartyName}` : `Send Proposal`}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </Animated.View>

        <Text style={[styles.footnote, { color: colors.textTertiary }]}>
          {isMakeOffer
            ? "The provider can accept, reject, or counter. Once accepted, a booking is created and you'll be asked to pay via escrow."
            : "The buyer will review your proposal. If accepted, a booking is created and they'll pay via escrow."}
        </Text>
      </ScrollView>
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
    marginBottom: 12,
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
  scroll: { paddingHorizontal: 20 },
  contextCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  contextLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  contextTitle: { fontSize: 16, fontWeight: "800", marginBottom: 4 },
  contextDesc: { fontSize: 13, lineHeight: 18, marginBottom: 6 },
  contextHint: { fontSize: 12, fontWeight: "600", marginTop: 4 },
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
    minHeight: 110,
    textAlignVertical: "top",
  },
  helper: { fontSize: 11, fontWeight: "500", marginTop: 6, textAlign: "right" },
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 54,
    borderRadius: 14,
    marginTop: 24,
  },
  submitText: { fontSize: 15, fontWeight: "700" },
  footnote: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 14,
    paddingHorizontal: 8,
  },
});