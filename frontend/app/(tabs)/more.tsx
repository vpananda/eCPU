import React, { useRef, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Animated, Easing, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";
import { useSync } from "@/src/sync";
import { ConnectionBadge } from "@/src/components/ConnectionBadge";
import { colors, radius, shadow, spacing } from "@/src/theme";
import { BASE } from "@/src/api";

const LOGO = require("../../assets/images/e3logo.png");

const ITEMS_BASE = [
  { key: "arrivals", label: "Arrivals", icon: "arrow-down-bold-circle", route: "/arrivals", color: "#2E7D32" },
  { key: "batches", label: "All Batches", icon: "package-variant-closed", route: "/batches", color: "#388E3C" },
  { key: "payments", label: "Cash Book (Inflows & Outflows)", icon: "book-open-page-variant", route: "/payments", color: "#1E88E5" },
  { key: "sales", label: "Sales Logs", icon: "tag-multiple", route: "/sales", color: "#EF6C00" },
  { key: "reports", label: "Reports", icon: "chart-bar", route: "/reports", color: "#1565C0" },
  { key: "maintenance", label: "Maintenance", icon: "wrench", route: "/maintenance", color: "#7B1FA2" },
  { key: "search", label: "Global Search", icon: "magnify", route: "/search", color: "#455A64" },
];

const ADMIN_ITEMS = [
  { key: "users", label: "Users", icon: "account-multiple", route: "/users-admin" as const, color: "#0288D1" },
  { key: "branches", label: "Branches", icon: "office-building", route: "/branches-admin" as const, color: "#6A1B9A" },
  { key: "products", label: "Spices", icon: "leaf", route: "/products-admin" as const, color: "#2E7D32" },
  { key: "expense-categories", label: "Expense Ledgers", icon: "playlist-edit", route: "/expense-categories-admin" as const, color: "#E65100" },
  { key: "reminders", label: "Payment Reminders & Schedule", icon: "clock-check-outline", route: "/payment-reminders" as const, color: "#00897B" },
  { key: "settings", label: "Settings", icon: "cog", route: "/settings" as const, color: "#607D8B" },
];

const AUDIT_ITEMS = [
  { key: "audit", label: "Audit Trail", icon: "history", route: "/audit", color: "#5D4037" },
];

export default function MoreScreen() {
  const { user, logout } = useAuth();
  const { isSyncing, triggerSync } = useSync();
  const router = useRouter();
  const toast = useToast();

  const spinVal = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isSyncing) {
      Animated.loop(
        Animated.timing(spinVal, {
          toValue: 1,
          duration: 900,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== "web",
        })
      ).start();
    } else {
      spinVal.setValue(0);
    }
  }, [isSyncing, spinVal]);

  const spin = spinVal.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const onLogout = async () => {
    await logout();
    toast.show("Signed out");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={styles.header}>
          <Text style={styles.title}>More</Text>
          <TouchableOpacity
            testID="more-sync-button"
            style={styles.syncBtn}
            onPress={triggerSync}
            disabled={isSyncing}
            activeOpacity={0.7}
            accessibilityLabel="Sync and Refresh"
          >
            <Animated.View style={{ transform: [{ rotate: spin }] }}>
              <MaterialCommunityIcons name="sync" size={20} color={isSyncing ? colors.primary : colors.text} />
            </Animated.View>
          </TouchableOpacity>
        </View>

        <View style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Image source={LOGO} style={{ width: 36, height: 36 }} resizeMode="contain" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{user?.name}</Text>
            <Text style={styles.profileMobile}>{user?.mobile}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>{user?.role}</Text>
            </View>
          </View>
        </View>

        <View style={styles.grid}>
          {ITEMS_BASE.map(item => (
            <TouchableOpacity
              key={item.key}
              testID={`more-${item.key}`}
              style={styles.item}
              onPress={() => router.push(item.route as any)}
              activeOpacity={0.85}
            >
              <View style={[styles.itemIcon, { backgroundColor: `${item.color}18` }]}>
                <MaterialCommunityIcons name={item.icon as any} size={22} color={item.color} />
              </View>
              <Text style={styles.itemLabel}>{item.label}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
            </TouchableOpacity>
          ))}

          {(user?.role === "Admin" || user?.role === "Manager") && (
            <>
              <TouchableOpacity
                testID="more-drying-rates"
                style={styles.item}
                onPress={() => router.push("/branch-rates")}
                activeOpacity={0.85}
              >
                <View style={[styles.itemIcon, { backgroundColor: "#FFEBEE" }]}>
                  <MaterialCommunityIcons name="currency-inr" size={22} color="#D32F2F" />
                </View>
                <Text style={styles.itemLabel}>Drying Rates</Text>
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
              </TouchableOpacity>

              <TouchableOpacity
                testID="more-deleted-batches"
                style={styles.item}
                onPress={() => router.push("/deleted-batches" as any)}
                activeOpacity={0.85}
              >
                <View style={[styles.itemIcon, { backgroundColor: "#FEF2F2" }]}>
                  <MaterialCommunityIcons name="trash-can-outline" size={22} color="#DC2626" />
                </View>
                <Text style={styles.itemLabel}>Deleted Entries (Trash)</Text>
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
              </TouchableOpacity>
            </>
          )}

          {user?.role === "Admin" && (
            <>
              <Text style={styles.groupLabel}>Administration</Text>
              {ADMIN_ITEMS.map(item => (
                <TouchableOpacity
                  key={item.key}
                  testID={`more-${item.key}`}
                  style={styles.item}
                  onPress={() => router.push(item.route as any)}
                  activeOpacity={0.85}
                >
                  <View style={[styles.itemIcon, { backgroundColor: `${item.color}18` }]}>
                    <MaterialCommunityIcons name={item.icon as any} size={22} color={item.color} />
                  </View>
                  <Text style={styles.itemLabel}>{item.label}</Text>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
                </TouchableOpacity>
              ))}
            </>
          )}

          {AUDIT_ITEMS.map(item => (
            <TouchableOpacity
              key={item.key}
              testID={`more-${item.key}`}
              style={styles.item}
              onPress={() => router.push(item.route as any)}
              activeOpacity={0.85}
            >
              <View style={[styles.itemIcon, { backgroundColor: `${item.color}18` }]}>
                <MaterialCommunityIcons name={item.icon as any} size={22} color={item.color} />
              </View>
              <Text style={styles.itemLabel}>{item.label}</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ paddingHorizontal: spacing.xl, marginTop: spacing.lg }}>
          <View style={{
            backgroundColor: colors.card,
            borderRadius: radius.lg,
            padding: spacing.md,
            borderWidth: 1,
            borderColor: colors.border,
            ...shadow.card,
          }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, marginRight: 8 }}>
                <View style={{
                  width: 38, height: 38, borderRadius: 12,
                  backgroundColor: `${colors.primary}15`,
                  alignItems: "center", justifyContent: "center"
                }}>
                  <MaterialCommunityIcons name="server-network" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>Server Connection</Text>
                  <Text style={{ fontSize: 11, color: colors.textMuted }} numberOfLines={1}>{BASE}</Text>
                </View>
              </View>
              <ConnectionBadge />
            </View>
          </View>
        </View>

        <TouchableOpacity testID="more-logout" style={styles.logoutBtn} onPress={onLogout}>
          <MaterialCommunityIcons name="logout" size={20} color={colors.danger} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.footer}>E3 · Post Harvest Processing Unit · v1.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    padding: spacing.xl,
    paddingBottom: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  syncBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 26, fontWeight: "800", color: colors.text, letterSpacing: -0.5 },
  profileCard: { flexDirection: "row", alignItems: "center", marginHorizontal: spacing.xl, backgroundColor: colors.card, padding: spacing.lg, borderRadius: radius.xl, gap: spacing.md, marginBottom: spacing.lg, ...shadow.card },
  profileAvatar: { width: 56, height: 56, borderRadius: 20, backgroundColor: colors.primary50, alignItems: "center", justifyContent: "center" },
  profileName: { fontSize: 17, fontWeight: "800", color: colors.text },
  profileMobile: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  roleBadge: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: colors.primary, borderRadius: radius.pill },
  roleText: { fontSize: 11, color: "#fff", fontWeight: "700", letterSpacing: 0.3 },
  grid: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  item: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card, padding: spacing.md, borderRadius: radius.lg, gap: spacing.md, ...shadow.card },
  itemIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  itemLabel: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: spacing.xl, marginHorizontal: spacing.xl, paddingVertical: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.danger + "40", backgroundColor: colors.danger + "10" },
  logoutText: { fontSize: 15, fontWeight: "700", color: colors.danger },
  groupLabel: { fontSize: 11, fontWeight: "800", color: colors.textMuted, letterSpacing: 0.6, textTransform: "uppercase", marginTop: spacing.lg, marginBottom: 4, paddingHorizontal: 4 },
  footer: { textAlign: "center", fontSize: 11, color: colors.textLight, marginTop: spacing.xl },
});
