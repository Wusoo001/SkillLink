import React, { useState, useContext, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
  Animated,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import { Ionicons } from "@expo/vector-icons";
import { AuthContext } from "../../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { createPost } from "../services/api";
import { PostContext } from "../../context/PostContext";

// Lazy-load native video compressor (same as CreatePostScreen)
let VideoCompressor = null;
if (Platform.OS !== "web") {
  try {
    VideoCompressor = require("react-native-compressor").Video;
  } catch (err) {
    console.log("Video compressor unavailable:", err.message);
  }
}

const CLOUD_NAME = "dz2te6uth";
const UPLOAD_PRESET = "SkillLink";

const IMAGE_MAX_WIDTH = 1920;
const IMAGE_QUALITY = 0.8;
const VIDEO_MAX_BYTES = 25 * 1024 * 1024;

export default function CreateServiceRequestScreen() {
  const navigation = useNavigation();
  const { user } = useContext(AuthContext);
  const { triggerRefresh } = useContext(PostContext);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [skill, setSkill] = useState("");
  const [description, setDescription] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [preferredDate, setPreferredDate] = useState("");

  const [mediaUri, setMediaUri] = useState(null);
  const [mediaType, setMediaType] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [compressionProgress, setCompressionProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const pickScale = useRef(new Animated.Value(1)).current;

  const city = user?.locationDetails?.city || "";
  const state = user?.locationDetails?.state || "";

  // ===== File size =====
  const getFileSize = async (uri) => {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      return info?.size || 0;
    } catch {
      return 0;
    }
  };

  // ===== Image compression (same as CreatePostScreen) =====
  const compressImage = async (uri) => {
    try {
      const { width, height } = await new Promise((resolve, reject) => {
        Image.getSize(uri, (w, h) => resolve({ width: w, height: h }), reject);
      });

      const actions = [];
      if (width > IMAGE_MAX_WIDTH || height > IMAGE_MAX_WIDTH) {
        if (width >= height) actions.push({ resize: { width: IMAGE_MAX_WIDTH } });
        else actions.push({ resize: { height: IMAGE_MAX_WIDTH } });
      }

      const result = await ImageManipulator.manipulateAsync(uri, actions, {
        compress: IMAGE_QUALITY,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      return result.uri;
    } catch (error) {
      console.log("Image compression failed:", error);
      return uri;
    }
  };

  // ===== Video compression =====
  const compressVideo = async (uri, onProgress) => {
    if (!VideoCompressor) return uri;
    try {
      const compressedUri = await VideoCompressor.compress(
        uri,
        { compressionMethod: "auto", minimumFileSizeForCompress: 1 },
        (progress) => onProgress && onProgress(progress)
      );
      return compressedUri;
    } catch (error) {
      console.log("Video compression failed:", error);
      return uri;
    }
  };

  // ===== Pick + compress =====
  const pickMedia = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsEditing: true,
      quality: 1,
      base64: false,
    });

    if (result.canceled) return;

    const asset = result.assets[0];
    let type = asset.type;
    if (!type) {
      if (asset.mimeType?.startsWith("video/")) type = "video";
      else if (asset.mimeType?.startsWith("image/")) type = "image";
      else if (asset.uri.match(/\.(mp4|mov|avi|mkv)$/i)) type = "video";
      else type = "image";
    }

    setCompressing(true);
    setCompressionProgress(0);

    try {
      let finalUri = asset.uri;
      if (type === "image") {
        finalUri = await compressImage(asset.uri);
      } else if (type === "video" && Platform.OS !== "web") {
        finalUri = await compressVideo(asset.uri, (p) => setCompressionProgress(p));
      }
      setMediaUri(finalUri);
      setMediaType(type);
    } catch (error) {
      setMediaUri(asset.uri);
      setMediaType(type);
    } finally {
      setCompressing(false);
      setCompressionProgress(0);
    }
  };

  const removeMedia = () => {
    setMediaUri(null);
    setMediaType(null);
  };

  // ===== Cloudinary upload =====
  const uploadMedia = async (uri, type) => {
    const endpoint =
      type === "video"
        ? `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/video/upload`
        : `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;

    const uploadResult = await FileSystem.uploadAsync(endpoint, uri, {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      parameters: { upload_preset: UPLOAD_PRESET },
      headers: { Accept: "application/json" },
    });
    if (uploadResult.status !== 200) {
      throw new Error(`Upload failed (${uploadResult.status})`);
    }
    const data = JSON.parse(uploadResult.body);
    if (!data.secure_url) throw new Error(data.error?.message || "Upload failed");
    return data.secure_url;
  };

  const handleSubmit = async () => {
    if (!skill.trim() || !description.trim()) {
      return Alert.alert("Error", "Category and description are required.");
    }
    if (budgetMin && budgetMax && Number(budgetMin) > Number(budgetMax)) {
      return Alert.alert("Error", "Minimum budget cannot exceed maximum.");
    }

    setSubmitting(true);
    let mediaUrl = null;

    try {
      if (mediaUri) {
        mediaUrl = await uploadMedia(mediaUri, mediaType);
      }

      const payload = {
        type: "request",
        skill: skill.trim(),
        description: description.trim(),
        budgetMin: budgetMin ? Number(budgetMin) : null,
        budgetMax: budgetMax ? Number(budgetMax) : null,
        preferredDate: preferredDate || null,
        location: [city, state].filter(Boolean).join(", "),
        locationCity: city,
        locationState: state,
        locationCountry: "Nigeria",
        media: mediaUrl,
        mediaType: mediaType || "image",
      };

      const res = await createPost(payload);
      if (res.success) {
        triggerRefresh();
        Alert.alert("Request posted", "Your request is now live in the feed.", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert("Error", res.message || "Failed to post request");
      }
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to post request");
    } finally {
      setSubmitting(false);
    }
  };

  const animatePressIn = () =>
    Animated.spring(pickScale, { toValue: 0.96, useNativeDriver: true }).start();
  const animatePressOut = () =>
    Animated.spring(pickScale, { toValue: 1, useNativeDriver: true }).start();

  return (
    <KeyboardAvoidingView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Request a Service</Text>
          <View style={{ width: 40 }} />
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Service category *</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.inputBorder, color: colors.textPrimary }]}
          value={skill}
          onChangeText={setSkill}
          placeholder="e.g., Photographer, Plumber, Tailor"
          placeholderTextColor={colors.textTertiary}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>What do you need? *</Text>
        <TextInput
          style={[styles.input, styles.textArea, { backgroundColor: colors.card, borderColor: colors.inputBorder, color: colors.textPrimary }]}
          value={description}
          onChangeText={setDescription}
          placeholder="Describe the work required, timing, and any specifics..."
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={1000}
        />

        {/* ===== MEDIA PICKER ===== */}
        <Text style={[styles.label, { color: colors.textSecondary }]}>
          Reference image or video (optional)
        </Text>

        {compressing && (
          <View
            style={[
              styles.compressingBox,
              { backgroundColor: colors.primaryLight, borderColor: colors.primary + "40" },
            ]}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[styles.compressingTitle, { color: colors.primary }]}>
                Optimizing your media...
              </Text>
              {compressionProgress > 0 && (
                <Text style={[styles.compressingText, { color: colors.textTertiary }]}>
                  {Math.round(compressionProgress * 100)}% complete
                </Text>
              )}
            </View>
          </View>
        )}

        {mediaUri && !compressing && (
          <View style={styles.mediaPreviewContainer}>
            {mediaType === "image" ? (
              <Image source={{ uri: mediaUri }} style={styles.mediaPreview} resizeMode="cover" />
            ) : (
              <View
                style={[
                  styles.videoPreview,
                  { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder },
                ]}
              >
                <Ionicons name="videocam" size={36} color={colors.primary} />
                <Text style={[styles.videoText, { color: colors.textTertiary }]}>
                  Video ready to upload
                </Text>
              </View>
            )}
            <TouchableOpacity
              style={[styles.removeMediaButton, { backgroundColor: colors.card, borderColor: colors.inputBorder }]}
              onPress={removeMedia}
              activeOpacity={0.8}
            >
              <Ionicons name="close" size={16} color={colors.danger} />
            </TouchableOpacity>
          </View>
        )}

        <Animated.View style={{ transform: [{ scale: pickScale }] }}>
          <TouchableOpacity
            style={[
              styles.pickButton,
              {
                backgroundColor: colors.primaryLight,
                borderColor: colors.primary + "40",
                opacity: compressing ? 0.5 : 1,
              },
            ]}
            onPress={pickMedia}
            onPressIn={animatePressIn}
            onPressOut={animatePressOut}
            activeOpacity={0.85}
            disabled={compressing}
          >
            <Ionicons name="image-outline" size={18} color={colors.primary} />
            <Text style={[styles.pickButtonText, { color: colors.primary }]}>
              {mediaUri ? "Change media" : "Add a reference image"}
            </Text>
          </TouchableOpacity>
        </Animated.View>

        {/* ===== BUDGET ===== */}
        <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
          Budget (optional)
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput
            style={[styles.input, { flex: 1, backgroundColor: colors.card, borderColor: colors.inputBorder, color: colors.textPrimary }]}
            value={budgetMin}
            onChangeText={setBudgetMin}
            placeholder="Min ₦"
            placeholderTextColor={colors.textTertiary}
            keyboardType="numeric"
          />
          <TextInput
            style={[styles.input, { flex: 1, backgroundColor: colors.card, borderColor: colors.inputBorder, color: colors.textPrimary }]}
            value={budgetMax}
            onChangeText={setBudgetMax}
            placeholder="Max ₦"
            placeholderTextColor={colors.textTertiary}
            keyboardType="numeric"
          />
        </View>
        <View style={{ flexDirection: "row", gap: 6, marginTop: 8, alignItems: "flex-start" }}>
          <Ionicons
            name="information-circle-outline"
            size={14}
            color={colors.textTertiary}
            style={{ marginTop: 1 }}
          />
          <Text style={{ fontSize: 11.5, color: colors.textTertiary, flex: 1, lineHeight: 16 }}>
            Budgets are suggestions. Actual bookings on Street must be at least ₦5,000 due to escrow minimums.
          </Text>
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Preferred date (optional)</Text>
        <TextInput
          style={[styles.input, { backgroundColor: colors.card, borderColor: colors.inputBorder, color: colors.textPrimary }]}
          value={preferredDate}
          onChangeText={setPreferredDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={colors.textTertiary}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Location</Text>
        <View style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder }]}>
          <Text style={{ color: colors.textPrimary, fontSize: 14 }}>
            {[city, state].filter(Boolean).join(", ") || "Set your LGA in your profile"}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: colors.primary, opacity: submitting || compressing ? 0.7 : 1 }]}
          onPress={handleSubmit}
          disabled={submitting || compressing}
          activeOpacity={0.9}
        >
          {submitting ? (
            <ActivityIndicator color={colors.textInverse} />
          ) : (
            <Text style={[styles.submitText, { color: colors.textInverse }]}>Post Request</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scroll: { paddingHorizontal: 20 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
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
  label: { fontSize: 12.5, fontWeight: "600", marginBottom: 6, marginTop: 14 },
  input: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14.5,
    fontWeight: "500",
    borderWidth: 1,
    minHeight: 48,
  },
  textArea: { minHeight: 110, textAlignVertical: "top" },

  compressingBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  compressingTitle: { fontSize: 13, fontWeight: "700" },
  compressingText: { fontSize: 11.5, fontWeight: "500", marginTop: 2 },

  mediaPreviewContainer: { position: "relative", marginBottom: 10 },
  mediaPreview: {
    width: "100%",
    aspectRatio: 1.5,
    borderRadius: 14,
    backgroundColor: "#E2E8F0",
  },
  videoPreview: {
    width: "100%",
    aspectRatio: 1.5,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderStyle: "dashed",
  },
  videoText: { marginTop: 6, fontSize: 13, fontWeight: "500" },
  removeMediaButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },

  pickButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 14,
    gap: 8,
    borderWidth: 1,
    minHeight: 48,
  },
  pickButtonText: { fontSize: 14, fontWeight: "700" },

  submitBtn: {
    height: 54,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 24,
  },
  submitText: { fontSize: 15.5, fontWeight: "700" },
});