import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Image, Animated, Easing, StatusBar, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/auth";
import { radius, spacing } from "@/src/theme";
import { MaterialCommunityIcons } from "@expo/vector-icons";

const LOGO = require("../assets/images/e3logo-transparent.png");

export default function Index() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [minSplashDone, setMinSplashDone] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 650,
        useNativeDriver: Platform.OS !== "web",
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 42,
        useNativeDriver: Platform.OS !== "web",
      }),
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: 1200,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: false,
      }),
    ]).start();

    const minTimer = setTimeout(() => {
      setMinSplashDone(true);
    }, 1300);
    return () => clearTimeout(minTimer);
  }, [fadeAnim, scaleAnim, progressAnim]);

  useEffect(() => {
    if (loading || !minSplashDone) return;
    if (user) {
      router.replace("/(tabs)/dashboard");
    } else {
      router.replace("/login");
    }
  }, [user, loading, minSplashDone, router]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <LinearGradient
      colors={["#F7FBF8", "#F5F9F6", "#EDF5F0"]}
      locations={[0, 0.55, 1]}
      style={styles.container}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#F7FBF8" />

      {/* Center Brand Emblem & Title */}
      <Animated.View style={[styles.content, { opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
        <Image source={LOGO} style={styles.logoImg} resizeMode="contain" />

        <Text style={styles.brandTitle}>E3 Agro</Text>
        <Text style={styles.brandSub}>SOLUTIONS</Text>

        <View style={styles.taglineRow}>
          <Text style={styles.taglineText}>ENERGY</Text>
          <View style={styles.taglineDot} />
          <Text style={styles.taglineText}>EFFICIENT</Text>
          <View style={styles.taglineDot} />
          <Text style={styles.taglineText}>ENVIRONMENT</Text>
        </View>

        <View style={styles.progressContainer}>
          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressBar, { width: progressWidth }]} />
          </View>
        </View>
      </Animated.View>

      {/* Subtle Minimal Footer */}
      <View style={styles.footer}>
        <View style={styles.badgeRow}>
          <MaterialCommunityIcons name="leaf" size={13} color="#2E7D32" />
          <Text style={styles.badgeText}>Post Harvest Processing Unit</Text>
        </View>
        <Text style={styles.copyrightText}>E3 Smart Drying Plant Manager</Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.xxl || 48,
    paddingHorizontal: spacing.xl,
  },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  logoImg: {
    width: 156,
    height: 156,
    marginBottom: 20,
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: "800",
    color: "#1F5124",
    letterSpacing: 2.2,
    textAlign: "center",
  },
  brandSub: {
    fontSize: 12,
    fontWeight: "700",
    color: "#4B7A50",
    letterSpacing: 4.5,
    marginTop: 4,
    marginBottom: 18,
  },
  taglineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 34,
  },
  taglineText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#527958",
    letterSpacing: 1.3,
  },
  taglineDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#5BB8F5",
  },
  progressContainer: {
    width: "48%",
    maxWidth: 180,
    alignItems: "center",
  },
  progressTrack: {
    width: "100%",
    height: 3.5,
    backgroundColor: "#DDECE1",
    borderRadius: 2,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    backgroundColor: "#2E7D32",
    borderRadius: 2,
  },
  footer: {
    alignItems: "center",
    gap: 4,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E8F4EC",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#235B27",
    letterSpacing: 0.3,
  },
  copyrightText: {
    fontSize: 11,
    color: "#7A9480",
    fontWeight: "500",
    marginTop: 2,
  },
});
