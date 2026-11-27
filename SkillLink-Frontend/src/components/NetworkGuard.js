import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";

export default function NetworkGuard({ children }) {
  const { colors } = useTheme();
  // null = unknown (initial check), true = online, false = offline
  const [isOnline, setIsOnline] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const connected =
        state.isConnected === true &&
        (state.isInternetReachable === null || state.isInternetReachable === true);
      setIsOnline(connected);
    });

    NetInfo.fetch().then((state) => {
      const connected =
        state.isConnected === true &&
        (state.isInternetReachable === null || state.isInternetReachable === true);
      setIsOnline(connected);
    });

    return () => unsubscribe();
  }, []);

  const handleRetry = async () => {
    setChecking(true);
    try {
      const state = await NetInfo.fetch();
      const connected =
        state.isConnected === true &&
        (state.isInternetReachable === null || state.isInternetReachable === true);
      setIsOnline(connected);
    } finally {
      setChecking(false);
    }
  };

  // During initial check (null) or when online, render the app normally.
  // Avoids flashing the offline screen on cold start.
  if (isOnline === null || isOnline === true) {
    return children;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <View style={[styles.iconCircle, { backgroundColor: colors.primaryLight }]}>
          <Ionicons name="cloud-offline-outline" size={56} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          No Network Connection
        </Text>
        <Text style={[styles.subtitle, { color: colors.textTertiary }]}>
          Street needs an active internet connection. Check your Wi-Fi or mobile data and try again.
        </Text>
        <TouchableOpacity
          style={[
            styles.retryButton,
            { backgroundColor: colors.primary, opacity: checking ? 0.7 : 1 },
          ]}
          onPress={handleRetry}
          disabled={checking}
          activeOpacity={0.9}
        >
          <Ionicons name="refresh-outline" size={18} color={colors.textInverse} />
          <Text style={[styles.retryText, { color: colors.textInverse }]}>
            {checking ? "Checking..." : "Try Again"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
  },
  iconCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
    textAlign: "center",
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 32,
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    paddingHorizontal: 28,
    borderRadius: 14,
  },
  retryText: {
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
});