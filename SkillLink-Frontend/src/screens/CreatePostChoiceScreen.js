import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../context/ThemeContext";

export default function CreatePostChoiceScreen({ visible, onClose }) {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const handleChoice = (routeName) => {
    onClose?.();
    navigation.navigate(routeName);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 20 }]}>
        <View style={[styles.handle, { backgroundColor: colors.inputBorder }]} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          What would you like to post?
        </Text>

        <TouchableOpacity
          style={[styles.option, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
          onPress={() => handleChoice("CreatePostScreen")}
          activeOpacity={0.85}
        >
          <View style={[styles.iconWrap, { backgroundColor: colors.primary }]}>
            <Ionicons name="briefcase" size={22} color={colors.textInverse} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>Offer a Service</Text>
            <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
              I have a skill or service I want to offer to others.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.primary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.option, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
          onPress={() => handleChoice("CreateServiceRequest")}
          activeOpacity={0.85}
        >
          <View style={[styles.iconWrap, { backgroundColor: colors.primaryAccent || colors.primary }]}>
            <Ionicons name="search" size={22} color={colors.textInverse} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.optionTitle, { color: colors.textPrimary }]}>Request a Service</Text>
            <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
              I need someone to provide a service for me.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
        </TouchableOpacity>

        <TouchableOpacity onPress={onClose} style={styles.cancel}>
          <Text style={[styles.cancelText, { color: colors.textTertiary }]}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: { width: 42, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 16 },
  title: { fontSize: 19, fontWeight: "800", marginBottom: 16, letterSpacing: -0.3 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
  optionTitle: { fontSize: 15, fontWeight: "700", marginBottom: 3 },
  optionSub: { fontSize: 12.5, lineHeight: 17 },
  cancel: { alignItems: "center", paddingVertical: 14, marginTop: 4 },
  cancelText: { fontSize: 13.5, fontWeight: "600" },
});