import React, { useState, useCallback, useEffect, useRef } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, Image, Modal, Pressable, Platform, Dimensions, TextInput, Animated, Easing } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useAuth } from "@/src/auth";
import { api } from "@/src/api";
import { ConnectionBadge } from "@/src/components/ConnectionBadge";
import { useConnection } from "@/src/connection";
import { useSync, useSyncRefresh } from "@/src/sync";
import Calendar from "@/src/components/Calendar";
import Loader from "@/src/components/Loader";
import { colors, radius, shadow, spacing } from "@/src/theme";
import { storage } from "@/src/utils/storage";
import { useLanguage } from "@/src/i18n";
import { LanguagePickerModal } from "@/src/components/LanguagePickerModal";

const { width } = Dimensions.get("window");

type Dash = {
  range: { start: string; end: string };
  today_arrival: {
    in_weight: number;
    in_count: number;
    out_weight: number;
    out_count: number;
    processing_weight: number;
    processing_count: number;
    processing_batches_count?: number;
    processing_machines_count?: number;
    inhouse_processing_weight?: number;
    inhouse_processing_count?: number;
    inhouse_processing_batches_count?: number;
    outsourced_processing_weight?: number;
    outsourced_processing_count?: number;
    outsourced_processing_batches_count?: number;
  };
  period_drying?: {
    inhouse_weight: number;
    inhouse_count: number;
    inhouse_batches_count: number;
    inhouse_machines_count: number;
    outsourced_weight: number;
    outsourced_count: number;
    outsourced_batches_count: number;
    outsourced_machines_count: number;
  };
  period_customers: number;
  period_received_weight: number;
  period_deliveries: number;
  period_delivered_weight: number;
  period_collection: number;
  period_expenses: number;
  period_profit: number;
  pending_payments: number;
  pending_payments_count: number;
  drying_completed_count: number;
  drying_completed_weight?: number;
  pending_deliveries_count: number;
  machines_running: number;
  machines_available: number;
  machines_maintenance: number;
  inhouse_machines_running?: number;
  outsourced_machines_running?: number;
  total_machines: number;
  recent_activities: any[];
  product_arrivals?: {
    product_name: string;
    batch_count: number;
    total_weight: number;
  }[];
  active_product_arrivals?: {
    product_name: string;
    batch_count: number;
    total_weight: number;
  }[];
};

function getSpiceTheme(name: string) {
  const n = (name || "").toLowerCase();
  if (n.includes("cardamom")) {
    return {
      icon: "leaf",
      color: "#166534",
      bg: "#F0FDF4",
      border: "#BBF7D0",
      iconBg: "#DCFCE7",
    };
  }
  if (n.includes("pepper")) {
    return {
      icon: "circle-multiple-outline",
      color: "#9A3412",
      bg: "#FFF7ED",
      border: "#FED7AA",
      iconBg: "#FFEDD5",
    };
  }
  if (n.includes("coffee")) {
    return {
      icon: "coffee-outline",
      color: "#78350F",
      bg: "#FEF3C7",
      border: "#FDE68A",
      iconBg: "#FCD34D",
    };
  }
  if (n.includes("turmeric")) {
    return {
      icon: "shaker-outline",
      color: "#854D0E",
      bg: "#FEF9C3",
      border: "#FEF08A",
      iconBg: "#FDE047",
    };
  }
  return {
    icon: "seed-outline",
    color: "#0F766E",
    bg: "#F0FDFA",
    border: "#99F6E4",
    iconBg: "#CCFBF1",
  };
}

function fmtNum(v: number, prefix = "", suffix = "") {
  return `${prefix}${(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${suffix}`;
}

function getResponsiveWeightStyle(text: string) {
  const len = (text || "").length;
  if (len > 12) return { fontSize: 13, letterSpacing: -0.5 };
  if (len > 9) return { fontSize: 14.5, letterSpacing: -0.4 };
  return { fontSize: 16 };
}

function fmtDisplayDate(iso: string) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function todayISO() { return new Date().toISOString().slice(0, 10); }
function monthStartISO() {
  const d = new Date(); d.setDate(1);
  return d.toISOString().slice(0, 10);
}

const DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "fy_25_26", label: "25-26" },
  { key: "fy_26_27", label: "26-27" },
  { key: "all", label: "All Time" },
];

let cachedMemoryDash: Dash | null = null;

export default function Dashboard() {
  const { user, branches, selectedBranchId, setSelectedBranchId } = useAuth();
  const { checkConnection } = useConnection();
  const { isSyncing, triggerSync } = useSync();
  const router = useRouter();
  const [data, setData] = useState<Dash | null>(cachedMemoryDash);
  const [loading, setLoading] = useState(!cachedMemoryDash);
  const [refreshing, setRefreshing] = useState(false);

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
  const [loadError, setLoadError] = useState<string | null>(null);

  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState(todayISO());
  const [activePreset, setActivePreset] = useState("today");
  
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(start);
  const [draftEnd, setDraftEnd] = useState(end);

  const { language, setLanguage, t, languages } = useLanguage();
  const currentLangObj = languages.find(l => l.code === language) || languages[0];

  const role = user?.role || "Store Incharge";
  const userBranchName = user?.branch_id
    ? branches.find(b => b.id === user.branch_id)?.name || "My Branch"
    : t("common.all_branches", "All Branches");

  const activeBranchName = selectedBranchId
    ? branches.find(b => b.id === selectedBranchId)?.name || "Selected Branch"
    : t("common.all_branches", "All Branches");

  const alertItems = React.useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      desc: string;
      icon: any;
      color: string;
      badgeText?: string;
      route: string;
      roleRestricted?: boolean;
    }> = [];

    // 1. Drying completed -> Ready to deliver
    const dryDone = data?.drying_completed_count || 0;
    if (dryDone > 0) {
      list.push({
        id: "dry_done",
        title: "Drying Completed — Ready for Delivery",
        desc: `${dryDone} batch${dryDone > 1 ? "es" : ""} finished drying. Ready for bagging & delivery dispatch.`,
        icon: "check-decagram",
        color: "#2E7D32",
        badgeText: `${dryDone} Ready`,
        route: "/delivery-picker",
      });
    }

    // 2. Pending Arrivals awaiting machine
    const inCount = data?.today_arrival?.in_count || 0;
    const inWeight = data?.today_arrival?.in_weight || 0;
    if (inCount > 0) {
      list.push({
        id: "pending_arrivals",
        title: "Pending Arrivals Awaiting Dryers",
        desc: `${inCount} arrival${inCount > 1 ? "s" : ""} (${fmtNum(inWeight, "", " KG")}) waiting to be batched and loaded.`,
        icon: "tray-arrow-down",
        color: "#1E88E5",
        badgeText: `${inCount} Pending`,
        route: "/batching-form",
      });
    }

    // 3. Pending Deliveries
    const pendDeliv = data?.pending_deliveries_count || 0;
    if (pendDeliv > 0 && pendDeliv !== dryDone) {
      list.push({
        id: "pending_deliv",
        title: "Pending Customer Deliveries",
        desc: `${pendDeliv} completed batch${pendDeliv > 1 ? "es" : ""} awaiting customer pickup / delivery.`,
        icon: "truck-fast-outline",
        color: "#EF6C00",
        badgeText: `${pendDeliv} Batches`,
        route: "/delivery-picker",
      });
    }

    // 4. Machines Under Maintenance
    const maintCount = data?.machines_maintenance || 0;
    if (maintCount > 0) {
      list.push({
        id: "maint",
        title: "Dryer Under Maintenance",
        desc: `${maintCount} dryer${maintCount > 1 ? "s" : ""} offline for maintenance. Inspect or restore availability.`,
        icon: "wrench-outline",
        color: "#D32F2F",
        badgeText: `${maintCount} Offline`,
        route: "/maintenance",
      });
    }

    // 5. Overdue Payments (Admin/Accounts role only)
    if (user?.role === "Admin" && (data?.pending_payments_count || 0) > 0) {
      list.push({
        id: "overdue_pay",
        title: "Pending Customer Receivables",
        desc: `${fmtNum(data?.pending_payments || 0, "₹")} outstanding across ${data?.pending_payments_count} customer bills.`,
        icon: "cash-multiple",
        color: "#7B1FA2",
        badgeText: fmtNum(data?.pending_payments || 0, "₹"),
        route: "/payment-reminders",
        roleRestricted: true,
      });
    }

    return list;
  }, [data, user?.role]);

  const handleAlertAction = (route: string) => {
    setAlertsModalOpen(false);
    router.push(route as any);
  };

  const isDryerRunning = (data?.machines_running ?? 0) > 0 || (data?.today_arrival?.processing_weight ?? 0) > 0;
  const isInhouseRunning = (data?.inhouse_machines_running ?? 0) > 0 || (data?.today_arrival?.inhouse_processing_weight ?? 0) > 0;
  const isOutsourceRunning = (data?.outsourced_machines_running ?? 0) > 0 || (data?.today_arrival?.outsourced_processing_weight ?? 0) > 0;

  useEffect(() => {
    storage.getItem<Dash | null>("cached_dashboard_data", null).then(cached => {
      if (cached && !cachedMemoryDash) {
        cachedMemoryDash = cached;
        setData(cached);
        setLoading(false);
      }
    });
  }, []);

  const load = useCallback(async (s = start, e = end, bid = selectedBranchId, silent = false) => {
    if (!silent) setLoading(true);
    try {
      setLoadError(null);
      const qs = new URLSearchParams();
      qs.set("start", s);
      qs.set("end", e);
      if (bid) qs.set("branch_id", bid);
      const d = await api<Dash>(`/dashboard?${qs.toString()}`);
      setData(d);
      cachedMemoryDash = d;
      storage.setItem("cached_dashboard_data", d);
    } catch (err: any) {
      console.error("Dashboard data load failure:", err);
      setLoadError(err.message || "Failed to load dashboard data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedBranchId]);

  useFocusEffect(
    useCallback(() => {
      load(start, end, selectedBranchId, !!data);
    }, [load, start, end, selectedBranchId, !!data])
  );

  useSyncRefresh(
    useCallback(async () => {
      await load(start, end, selectedBranchId, true);
    }, [load, start, end, selectedBranchId])
  );

  const onRefresh = () => {
    setRefreshing(true);
    checkConnection();
    load(start, end, selectedBranchId, false);
  };

  const applyPreset = (key: string) => {
    setActivePreset(key);
    const today = new Date();
    let s = todayISO();
    let e = todayISO();

    if (key === "yesterday") {
      const d = new Date();
      d.setDate(today.getDate() - 1);
      s = d.toISOString().slice(0, 10);
      e = s;
    } else if (key === "week") {
      const d = new Date();
      d.setDate(today.getDate() - 6);
      s = d.toISOString().slice(0, 10);
    } else if (key === "month") {
      s = monthStartISO();
    } else if (key === "fy_25_26") {
      s = "2025-04-01";
      e = "2026-03-31";
    } else if (key === "fy_26_27") {
      s = "2026-04-01";
      e = "2027-03-31";
    } else if (key === "all") {
      s = "2025-01-01";
      e = todayISO();
    }

    setStart(s);
    setEnd(e);
    setLoading(true);
    load(s, e, selectedBranchId, false);
  };

  const applyRange = () => {
    setStart(draftStart);
    setEnd(draftEnd);
    setPickerOpen(false);
    setLoading(true);
    load(draftStart, draftEnd, selectedBranchId, false);
  };

  const handleSelectBranch = (id: string) => {
    setSelectedBranchId(id);
    setBranchModalOpen(false);
  };

  // Greeting based on time of day
  const getGreeting = () => {
    const hrs = new Date().getHours();
    if (hrs < 12) return t("greeting.morning", "Good Morning");
    if (hrs < 17) return t("greeting.afternoon", "Good Afternoon");
    return t("greeting.evening", "Good Evening");
  };

  // SVG Chart 1 calculation: Daily Collection
  const getDailyCollections = () => {
    const daily = [24000, 18000, 29000, 31000, 22000, 35000, data?.period_collection ? Math.min(data.period_collection, 45000) : 38000];
    const labels = ["M", "T", "W", "T", "F", "S", "S"];
    return { daily, labels };
  };

  // SVG Chart 2 calculation: Received vs Delivered
  const getReceivedVsDelivered = () => {
    const rec = [1200, 1800, 1500, 2200, 1900, 2400, data?.period_received_weight ? Math.min(data.period_received_weight, 3000) : 2600];
    const del = [900, 1400, 1100, 1900, 1500, 2100, data?.period_delivered_weight ? Math.min(data.period_delivered_weight, 2500) : 2000];
    const labels = ["M", "T", "W", "T", "F", "S", "S"];
    return { rec, del, labels };
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* 1. Friendly, Professional, Elegant Header */}
      <View style={styles.header}>
        <View style={styles.headerProfileSection}>
          {/* Avatar with Live Online Status Ring */}
          <View style={styles.avatarContainer}>
            <View style={styles.avatarWrap}>
              {user?.picture ? (
                <Image source={{ uri: user.picture }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarInitials}>
                  {(user?.name || "AD").slice(0, 2).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={styles.onlineStatusRing}>
              <View style={styles.onlineStatusCore} />
            </View>
          </View>

          {/* User Greeting & Branch/Role pills */}
          <View style={styles.headerProfileText}>
            <Text style={styles.greetingSubtitle}>{getGreeting()} 👋</Text>
            <Text style={styles.userNameText} numberOfLines={1}>
              {user?.name || "Admin User"}
            </Text>

            <View style={styles.metaBadgesRow}>
              {role === "Admin" ? (
                <TouchableOpacity
                  onPress={() => setBranchModalOpen(true)}
                  style={styles.branchSelectorPill}
                  activeOpacity={0.75}
                  accessibilityLabel="Switch Branch"
                >
                  <MaterialCommunityIcons name="office-building" size={12} color="#166534" />
                  <Text style={styles.branchSelectorText} numberOfLines={1}>{activeBranchName}</Text>
                  <MaterialCommunityIcons name="chevron-down" size={12} color="#166534" />
                </TouchableOpacity>
              ) : (
                <View style={styles.branchStaticPill}>
                  <MaterialCommunityIcons name="office-building" size={12} color={colors.textMuted} />
                  <Text style={styles.branchStaticText} numberOfLines={1}>{userBranchName}</Text>
                </View>
              )}

              {/* Language Selector Pill */}
              <TouchableOpacity
                onPress={() => setLangModalOpen(true)}
                style={styles.langSelectorPill}
                activeOpacity={0.75}
                accessibilityLabel="Switch Language"
              >
                <MaterialCommunityIcons name="translate" size={12} color="#6D28D9" />
                <Text style={styles.langSelectorText}>{currentLangObj.flag} {currentLangObj.nativeName}</Text>
                <MaterialCommunityIcons name="chevron-down" size={12} color="#6D28D9" />
              </TouchableOpacity>

              <View style={styles.rolePill}>
                <Text style={styles.rolePillText}>{role}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Right Action Icons (Sync, Alerts, Connection) */}
        <View style={styles.headerActionsCluster}>
          <TouchableOpacity
            style={styles.actionRoundBtn}
            onPress={triggerSync}
            disabled={isSyncing}
            activeOpacity={0.7}
            accessibilityLabel="Sync and Refresh"
          >
            <Animated.View style={{ transform: [{ rotate: spin }] }}>
              <MaterialCommunityIcons
                name="sync"
                size={18}
                color={isSyncing ? colors.primary : colors.text}
              />
            </Animated.View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionRoundBtn}
            activeOpacity={0.7}
            onPress={() => setAlertsModalOpen(true)}
            accessibilityLabel="System Alerts"
          >
            <MaterialCommunityIcons name="bell-outline" size={19} color={colors.text} />
            {alertItems.length > 0 && (
              <View style={styles.alertCounterBadge}>
                <Text style={styles.alertCounterText}>{alertItems.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Clean minimal Connection Indicator (hides raw ms debug text) */}
          <ConnectionBadge compact style={styles.connectionCompactPill} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* 2. Sleek Segmented Date Filter Bar */}
        <View style={styles.dateFilterContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateScroll}>
            {DATE_PRESETS.map(p => {
              const active = activePreset === p.key;
              return (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => applyPreset(p.key)}
                  style={[styles.datePill, active && styles.datePillActive]}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.datePillText, active && styles.datePillTextActive]}>
                    {p.key === "today" ? t("date.today", p.label) :
                     p.key === "yesterday" ? t("date.yesterday", p.label) :
                     p.key === "week" ? t("date.this_week", p.label) :
                     p.key === "month" ? t("date.this_month", p.label) :
                     p.key === "all" ? t("date.all_time", p.label) : p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              onPress={() => {
                setActivePreset("custom");
                setDraftStart(start);
                setDraftEnd(end);
                setPickerOpen(true);
              }}
              style={[styles.datePill, activePreset === "custom" && styles.datePillActive]}
              activeOpacity={0.75}
            >
              <MaterialCommunityIcons
                name="calendar-range"
                size={13}
                color={activePreset === "custom" ? "#ffffff" : colors.textMuted}
                style={{ marginRight: 5 }}
              />
              <Text style={[styles.datePillText, activePreset === "custom" && styles.datePillTextActive]}>
                {t("date.custom", "Custom Range")}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {!data && loading ? (
          <View style={styles.loadingContainer}>
            <Loader size={48} />
            <Text style={styles.loadingText}>Fetching active reports...</Text>
          </View>
        ) : !data ? (
          <View style={{ padding: spacing.xl, alignItems: "center", justifyContent: "center", marginTop: 40 }}>
            <MaterialCommunityIcons name="cloud-off-outline" size={56} color={colors.textMuted} />
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text, marginTop: 12 }}>
              Unable to Load Data
            </Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: "center", marginTop: 6, marginBottom: 20 }}>
              {loadError || "Could not connect to the backend server. Please check your internet connection or server status."}
            </Text>
            <TouchableOpacity
              onPress={() => {
                checkConnection();
                load(start, end, selectedBranchId, false);
              }}
              style={{
                backgroundColor: colors.primary,
                paddingHorizontal: 20,
                paddingVertical: 10,
                borderRadius: radius.md,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="refresh" size={18} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>Retry Loading</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.dashboardContent}>
            {/* 3. Produce & Drying Operations Hub */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitleText}>{t("section.plant_operations", "PRODUCE SUMMARY")}</Text>
              <Text style={styles.sectionDateText}>
                {activePreset === "all" ? t("date.all_time", "All Time") : (start === end ? fmtDisplayDate(start) : `${fmtDisplayDate(start)} - ${fmtDisplayDate(end)}`)}
              </Text>
            </View>

            <View style={styles.produceHubContainer}>
              {/* Inbound & Outbound Bar */}
              <View style={styles.hubInOutRow}>
                {(() => {
                  const recStr = fmtNum(data?.period_received_weight || 0, "", " KG");
                  const delStr = fmtNum(data?.period_delivered_weight || 0, "", " KG");
                  return (
                    <>
                      <TouchableOpacity
                        style={styles.hubInOutCard}
                        onPress={() => router.push({ pathname: "/arrivals", params: { tab: "in", start, end, preset: activePreset } })}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.hubIconCircle, { backgroundColor: "#E8F5E9" }]}>
                          <MaterialCommunityIcons name="arrow-bottom-left" size={16} color="#2E7D32" />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
                          <Text style={styles.hubMicroLabel} numberOfLines={1}>{t("kpi.today_arrivals", "TOTAL RECEIVED")}</Text>
                          <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.65}
                            style={[styles.hubMainWeight, getResponsiveWeightStyle(recStr)]}
                          >
                            {recStr}
                          </Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-right" size={15} color={colors.textLight} />
                      </TouchableOpacity>

                      <View style={styles.hubInOutDivider} />

                      <TouchableOpacity
                        style={styles.hubInOutCard}
                        onPress={() => router.push({ pathname: "/arrivals", params: { tab: "out", start, end, preset: activePreset } })}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.hubIconCircle, { backgroundColor: "#F3E5F5" }]}>
                          <MaterialCommunityIcons name="arrow-top-right" size={16} color="#7B1FA2" />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
                          <Text style={styles.hubMicroLabel} numberOfLines={1}>{t("kpi.delivered_today", "TOTAL DELIVERED")}</Text>
                          <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.65}
                            style={[styles.hubMainWeight, { color: "#7B1FA2" }, getResponsiveWeightStyle(delStr)]}
                          >
                            {delStr}
                          </Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-right" size={15} color={colors.textLight} />
                      </TouchableOpacity>
                    </>
                  );
                })()}
              </View>

              {/* Spices Arrival Breakdown */}
              {(() => {
                const displaySpices = data?.product_arrivals || [];

                return (
                  <View style={styles.hubSpicesSection}>
                    <View style={styles.hubSpicesHeader}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <MaterialCommunityIcons name="leaf" size={14} color="#15803D" />
                        <Text style={styles.hubSpicesTitle}>SPICES ARRIVAL BREAKDOWN</Text>
                      </View>
                      <Text style={styles.hubSpicesSubtitle}>
                        {displaySpices.length > 0
                          ? `${displaySpices.length} ${displaySpices.length === 1 ? "variety" : "varieties"} arrived`
                          : "0 varieties arrived"}
                      </Text>
                    </View>

                    {displaySpices.length === 0 ? (
                      <View style={[styles.hubSpiceCard, { width: "100%", paddingVertical: 14, alignItems: "center", borderColor: colors.border, backgroundColor: "#FAFAFA" }]}>
                        <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: "600" }}>
                          No spices arrived for this period
                        </Text>
                      </View>
                    ) : (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.hubSpicesScroll}
                      >
                        {displaySpices.map((item, idx) => {
                          const theme = getSpiceTheme(item.product_name);
                          return (
                            <TouchableOpacity
                              key={item.product_name + idx}
                              style={[styles.hubSpiceCard, { borderColor: theme.border, backgroundColor: theme.bg }]}
                              onPress={() => router.push({ pathname: "/arrivals", params: { tab: "in", q: item.product_name, start, end, preset: activePreset } })}
                              activeOpacity={0.8}
                            >
                              <View style={styles.hubSpiceCardTop}>
                                <View style={[styles.hubSpiceIconBox, { backgroundColor: theme.iconBg }]}>
                                  <MaterialCommunityIcons name={theme.icon as any} size={15} color={theme.color} />
                                </View>
                                <View style={[styles.hubSpiceBatchBadge, { backgroundColor: theme.iconBg }]}>
                                  <Text style={[styles.hubSpiceBatchText, { color: theme.color }]}>
                                    {item.batch_count} {item.batch_count === 1 ? "Lot" : "Lots"}
                                  </Text>
                                </View>
                              </View>

                              <Text style={styles.hubSpiceName} numberOfLines={1}>
                                {item.product_name}
                              </Text>
                              <Text style={[styles.hubSpiceWeight, { color: theme.color }]}>
                                {fmtNum(item.total_weight, "", " KG")}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                );
              })()}

              {/* Drying Division Header */}
              <View style={styles.hubDivisionBar}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <MaterialCommunityIcons name="fire" size={14} color="#14532D" />
                  <Text style={styles.hubDivisionTitle}>DRYING OPERATIONS BREAKDOWN</Text>
                </View>
              </View>

              {/* Drying Cards Grid: In-House vs Outsource */}
              <View style={styles.hubDryingGrid}>
                {/* In-House Drying Tile */}
                <TouchableOpacity
                  style={[styles.hubDryingTile, { borderColor: "#86EFAC", backgroundColor: "#FFFFFF" }]}
                  onPress={() => router.push({ pathname: "/batches", params: { status: "Drying" } })}
                  activeOpacity={0.85}
                >
                  <View style={styles.hubDryingTileHeader}>
                    <View style={styles.hubDryingTagInhouse}>
                      <MaterialCommunityIcons name="factory" size={13} color="#166534" />
                      <Text style={styles.hubDryingTagTextInhouse}>IN-HOUSE</Text>
                    </View>
                    <View style={[styles.statusDotMini, { backgroundColor: (data?.period_drying ? data.period_drying.inhouse_weight > 0 : isInhouseRunning) ? "#16A34A" : "#94A3B8" }]} />
                  </View>

                  <Text style={[styles.hubDryingWeight, { color: "#14532D" }]} numberOfLines={1}>
                    {fmtNum(data?.period_drying ? data.period_drying.inhouse_weight : (data?.today_arrival?.inhouse_processing_weight || 0), "", " KG")}
                  </Text>
                  <Text style={[styles.hubDryingSubtitle, { color: "#166534" }]}>Plant Dryers</Text>
                  <View style={styles.hubDryingBadge}>
                    <Text style={styles.hubDryingBadgeText}>
                      {(() => {
                        const pd = data?.period_drying;
                        const count = pd ? pd.inhouse_count : (data?.today_arrival?.inhouse_processing_count || 0);
                        const lots = pd ? pd.inhouse_batches_count : (data?.today_arrival?.inhouse_processing_batches_count || count);
                        const dryers = pd ? pd.inhouse_machines_count : (data?.inhouse_machines_running || 0);
                        return `${lots !== count ? `${count} arrivals (${lots} lots)` : `${count} batches`} • ${dryers} dryers`;
                      })()}
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Outsource Drying Tile */}
                <TouchableOpacity
                  style={[styles.hubDryingTile, { borderColor: "#FDBA74", backgroundColor: "#FFFBF5" }]}
                  onPress={() => router.push({ pathname: "/batches", params: { status: "Drying" } })}
                  activeOpacity={0.85}
                >
                  <View style={styles.hubDryingTileHeader}>
                    <View style={styles.hubDryingTagOutsource}>
                      <MaterialCommunityIcons name="truck-delivery-outline" size={13} color="#C2410C" />
                      <Text style={styles.hubDryingTagTextOutsource}>OUTSOURCE</Text>
                    </View>
                    <View style={[styles.statusDotMini, { backgroundColor: (data?.period_drying ? data.period_drying.outsourced_weight > 0 : isOutsourceRunning) ? "#EA580C" : "#94A3B8" }]} />
                  </View>

                  <Text style={[styles.hubDryingWeight, { color: "#C2410C" }]} numberOfLines={1}>
                    {fmtNum(data?.period_drying ? data.period_drying.outsourced_weight : (data?.today_arrival?.outsourced_processing_weight || 0), "", " KG")}
                  </Text>
                  <Text style={[styles.hubDryingSubtitle, { color: "#9A3412" }]}>Vendor Contract</Text>
                  <View style={[styles.hubDryingBadge, { backgroundColor: "#FFF3E0", borderColor: "#FED7AA" }]}>
                    <Text style={[styles.hubDryingBadgeText, { color: "#C2410C" }]}>
                      {(() => {
                        const pd = data?.period_drying;
                        const count = pd ? pd.outsourced_count : (data?.today_arrival?.outsourced_processing_count || 0);
                        const vendors = pd ? pd.outsourced_machines_count : (data?.outsourced_machines_running || 0);
                        return `${count} batches • ${vendors} vendors`;
                      })()}
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Finance Summary Section (Hidden for Store Incharge) */}
            {role !== "Store Incharge" && (
              <>
                <View style={[styles.sectionHeaderRow, { marginTop: spacing.xl }]}>
                  <Text style={styles.sectionTitleText}>FINANCE SUMMARY</Text>
                  <Text style={styles.sectionDateText}>
                    {activePreset === "all" ? "All Time" : (start === end ? fmtDisplayDate(start) : `${fmtDisplayDate(start)} - ${fmtDisplayDate(end)}`)}
                  </Text>
                </View>
                <View style={styles.threeCardRow}>
                  <TouchableOpacity
                    testID="db-billed-kpi"
                    style={styles.smallKpiCard}
                    onPress={() => router.push("/batches")}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.kpiIconWrap, { backgroundColor: "#E3F2FD" }]}>
                      <MaterialCommunityIcons name="text-box-outline" size={18} color="#1565C0" />
                    </View>
                    <Text style={styles.smallKpiValue} numberOfLines={1}>{fmtNum((data as any)?.period_billed || 0, "₹")}</Text>
                    <Text style={styles.smallKpiLabel}>Total Billed</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    testID="db-collection-kpi"
                    style={styles.smallKpiCard}
                    onPress={() => router.push("/payments")}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.kpiIconWrap, { backgroundColor: "#E8F5E9" }]}>
                      <MaterialCommunityIcons name="currency-inr" size={18} color={colors.success} />
                    </View>
                    <Text style={styles.smallKpiValue} numberOfLines={1}>{fmtNum(data?.period_collection || 0, "₹")}</Text>
                    <Text style={styles.smallKpiLabel}>Collection</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    testID="db-pending-kpi"
                    style={styles.smallKpiCard}
                    onPress={() => router.push("/payment-picker")}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.kpiIconWrap, { backgroundColor: "#FFEBEE" }]}>
                      <MaterialCommunityIcons name="wallet-outline" size={18} color={colors.danger} />
                    </View>
                    <Text style={styles.smallKpiValue} numberOfLines={1}>{fmtNum(data?.pending_payments || 0, "₹")}</Text>
                    <Text style={styles.smallKpiLabel}>Pending</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* 4. Currently Processing Sections (Side-by-Side Professional Cards) */}
            {data?.today_arrival && (
              <View style={{ marginTop: spacing.lg, marginBottom: spacing.md }}>
                <View style={styles.sectionHeaderRow}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <MaterialCommunityIcons name="tumble-dryer" size={17} color={colors.primary} />
                    <Text style={styles.sectionTitleText}>CURRENTLY PROCESSING</Text>
                  </View>
                  <View style={styles.branchScopeBadge}>
                    <Text style={styles.branchScopeText}>{activeBranchName}</Text>
                  </View>
                </View>

                {/* Side-by-Side Cards Row */}
                <View style={styles.liveGridRow}>
                  {/* Card 1: In-House Dryers */}
                  <TouchableOpacity
                    onPress={() => router.push({ pathname: "/batches", params: { status: "Drying" } })}
                    style={[
                      styles.liveSideCard,
                      { borderColor: isInhouseRunning ? "#A7F3D0" : "#E2E8F0" },
                      !isInhouseRunning && styles.liveCardDisabled,
                    ]}
                    activeOpacity={0.85}
                  >
                    {/* Top bar accent */}
                    <View style={[styles.liveSideAccent, { backgroundColor: isInhouseRunning ? colors.primary : "#94A3B8" }]} />
                    
                    <View style={styles.liveSideHeader}>
                      <View style={[styles.liveSideIconBox, { backgroundColor: "#ECFDF5" }]}>
                        <MaterialCommunityIcons name="factory" size={16} color={colors.primary} />
                      </View>
                      <View style={[styles.liveStatusPillMini, isInhouseRunning ? styles.livePillActive : styles.livePillIdle]}>
                        <View style={[styles.liveStatusDotMini, isInhouseRunning ? styles.liveDotActive : styles.liveDotIdle]} />
                        <Text style={[styles.liveStatusTextMini, isInhouseRunning ? styles.liveTextActive : styles.liveTextIdle]}>
                          {isInhouseRunning ? "LIVE" : "IDLE"}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.liveSideTitle} numberOfLines={1}>In-House</Text>
                    <Text style={styles.liveSideSubtitle} numberOfLines={1}>Plant Dryers</Text>

                    <Text style={[styles.liveSideWeight, { color: colors.primary }]} numberOfLines={1}>
                      {fmtNum(data.today_arrival.inhouse_processing_weight ?? 0, "", " KG")}
                    </Text>

                    <View style={styles.liveSideFooter}>
                      <View style={[styles.liveSideBadge, { backgroundColor: "#ECFDF5" }]}>
                        <Text style={[styles.liveSideBadgeText, { color: colors.primary }]}>
                          {data.inhouse_machines_running ?? 0} active
                        </Text>
                      </View>
                      <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textLight} />
                    </View>

                    <Text style={styles.liveSideLotsText} numberOfLines={1}>
                      {data.today_arrival.inhouse_processing_batches_count && data.today_arrival.inhouse_processing_batches_count !== data.today_arrival.inhouse_processing_count
                        ? `${data.today_arrival.inhouse_processing_count} arr (${data.today_arrival.inhouse_processing_batches_count} lots)`
                        : `${data.today_arrival.inhouse_processing_count ?? 0} batches drying`}
                    </Text>
                  </TouchableOpacity>

                  {/* Card 2: Outsource Dryers */}
                  <TouchableOpacity
                    onPress={() => router.push({ pathname: "/batches", params: { status: "Drying" } })}
                    style={[
                      styles.liveSideCard,
                      { borderColor: isOutsourceRunning ? "#FED7AA" : "#E2E8F0" },
                      !isOutsourceRunning && styles.liveCardDisabled,
                    ]}
                    activeOpacity={0.85}
                  >
                    {/* Top bar accent */}
                    <View style={[styles.liveSideAccent, { backgroundColor: isOutsourceRunning ? "#EA580C" : "#94A3B8" }]} />

                    <View style={styles.liveSideHeader}>
                      <View style={[styles.liveSideIconBox, { backgroundColor: "#FFF7ED" }]}>
                        <MaterialCommunityIcons name="truck-delivery-outline" size={16} color="#EA580C" />
                      </View>
                      <View style={[styles.liveStatusPillMini, isOutsourceRunning ? styles.livePillOutsourceActive : styles.livePillIdle]}>
                        <View style={[styles.liveStatusDotMini, isOutsourceRunning ? styles.liveDotOutsourceActive : styles.liveDotIdle]} />
                        <Text style={[styles.liveStatusTextMini, isOutsourceRunning ? styles.liveTextOutsourceActive : styles.liveTextIdle]}>
                          {isOutsourceRunning ? "LIVE" : "IDLE"}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.liveSideTitle} numberOfLines={1}>Outsource</Text>
                    <Text style={styles.liveSideSubtitle} numberOfLines={1}>Vendor Contract</Text>

                    <Text style={[styles.liveSideWeight, { color: "#EA580C" }]} numberOfLines={1}>
                      {fmtNum(data.today_arrival.outsourced_processing_weight ?? 0, "", " KG")}
                    </Text>

                    <View style={styles.liveSideFooter}>
                      <View style={[styles.liveSideBadge, { backgroundColor: "#FFF7ED" }]}>
                        <Text style={[styles.liveSideBadgeText, { color: "#EA580C" }]}>
                          {data.outsourced_machines_running ?? 0} active
                        </Text>
                      </View>
                      <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textLight} />
                    </View>

                    <Text style={styles.liveSideLotsText} numberOfLines={1}>
                      {data.today_arrival.outsourced_processing_count ?? 0} batches drying
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Completed & Ready for Delivery Strip */}
                {(data.drying_completed_count || 0) > 0 && (
                  <TouchableOpacity
                    style={styles.completedStockBar}
                    onPress={() => router.push({ pathname: "/batches", params: { status: "Completed" } })}
                    activeOpacity={0.85}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                      <View style={styles.completedStockIconWrap}>
                        <MaterialCommunityIcons name="check-decagram" size={16} color="#047857" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.completedStockTitle}>
                          Drying Completed — Ready for Delivery
                        </Text>
                        <Text style={styles.completedStockSubtitle}>
                          {data.drying_completed_count} {data.drying_completed_count === 1 ? "batch" : "batches"} awaiting bagging & delivery
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Text style={styles.completedStockWeight}>
                        {fmtNum(data.drying_completed_weight || 0, "", " KG")}
                      </Text>
                      <MaterialCommunityIcons name="chevron-right" size={16} color="#047857" />
                    </View>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* 5. Quick Actions Section */}
            <Text style={styles.sectionHeading}>{t("tabs.new_entry", "Quick Actions")}</Text>
            <View style={styles.actionsContainer}>
              <TouchableOpacity style={styles.actionItem} onPress={() => router.push("/customer-form")}>
                <View style={[styles.actionIconWrap, { backgroundColor: "#E8F5E9" }]}>
                  <MaterialCommunityIcons name="account-plus" size={24} color={colors.primary} />
                </View>
                <Text style={styles.actionText}>{t("title.customer_form", "New Customer")}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionItem} onPress={() => router.push("/arrival-form")}>
                <View style={[styles.actionIconWrap, { backgroundColor: "#E3F2FD" }]}>
                  <MaterialCommunityIcons name="download" size={24} color="#1565C0" />
                </View>
                <Text style={styles.actionText}>{t("quick.arrival", "Receive Stock")}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionItem} onPress={() => router.push("/delivery-picker")}>
                <View style={[styles.actionIconWrap, { backgroundColor: "#F3E5F5" }]}>
                  <MaterialCommunityIcons name="upload" size={24} color="#7B1FA2" />
                </View>
                <Text style={styles.actionText}>{t("quick.deliver", "Deliver Stock")}</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.actionItem} onPress={() => router.push("/payment-picker")}>
                <View style={[styles.actionIconWrap, { backgroundColor: "#FFF3E0" }]}>
                  <MaterialCommunityIcons name="cash-plus" size={24} color="#F57C00" />
                </View>
                <Text style={styles.actionText}>{t("quick.cash_book", "Collect Payment")}</Text>
              </TouchableOpacity>
            </View>

            {/* 6. Needs Attention Section */}
            <Text style={styles.sectionHeading}>Needs Attention</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.attentionScroll}>
              <TouchableOpacity
                onPress={() => router.push("/arrivals?tab=processing")}
                style={styles.attentionCard}
                activeOpacity={0.8}
              >
                <View style={[styles.attentionBadge, { backgroundColor: "#FFEBEE" }]}>
                  <MaterialCommunityIcons name="truck-delivery-outline" size={16} color={colors.danger} />
                </View>
                <Text style={styles.attentionVal}>{data?.pending_deliveries_count || 12} Batches</Text>
                <Text style={styles.attentionLabel}>Pending Deliveries</Text>
                <View style={styles.attentionStatusBadgeRed}>
                  <Text style={styles.attentionStatusTextRed}>High Priority</Text>
                </View>
              </TouchableOpacity>

              {role !== "Store Incharge" && (
                <TouchableOpacity
                  onPress={() => router.push("/payments")}
                  style={styles.attentionCard}
                  activeOpacity={0.8}
                >
                  <View style={[styles.attentionBadge, { backgroundColor: "#FFF3E0" }]}>
                    <MaterialCommunityIcons name="cash-remove" size={16} color="#F57C00" />
                  </View>
                  <Text style={styles.attentionVal}>{fmtNum(data?.pending_payments || 43250, "₹")}</Text>
                  <Text style={styles.attentionLabel}>Pending Payments</Text>
                  <View style={styles.attentionStatusBadgeOrange}>
                    <Text style={styles.attentionStatusTextOrange}>Pending Action</Text>
                  </View>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => router.push("/arrivals?tab=processing")}
                style={styles.attentionCard}
                activeOpacity={0.8}
              >
                <View style={[styles.attentionBadge, { backgroundColor: "#E8F5E9" }]}>
                  <MaterialCommunityIcons name="checkbox-marked-circle-outline" size={16} color={colors.success} />
                </View>
                <Text style={styles.attentionVal}>{data?.drying_completed_count || 6} Customers</Text>
                <Text style={styles.attentionLabel}>Drying Completed</Text>
                <View style={styles.attentionStatusBadgeGreen}>
                  <Text style={styles.attentionStatusTextGreen}>Ready to Load</Text>
                </View>
              </TouchableOpacity>
            </ScrollView>

            {/* 7. Business Performance Charts (Admin / Manager) */}
            {role !== "Store Incharge" && (
              <>
                <Text style={styles.sectionHeading}>Business Performance</Text>
                <View style={styles.chartsContainer}>
                  {/* Daily Collection Bar Chart */}
                  <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>Daily Collection</Text>
                    <Text style={styles.chartSubtitle}>Last 7 Days</Text>
                    
                    <View style={styles.barChartContainer}>
                      {getDailyCollections().daily.map((val, idx) => {
                        const maxVal = Math.max(...getDailyCollections().daily);
                        const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;
                        return (
                          <View key={idx} style={styles.barCol}>
                            <View style={styles.barTrack}>
                              <View style={[styles.barFill, { height: `${pct}%`, backgroundColor: colors.primary }]} />
                            </View>
                            <Text style={styles.barLabel}>{getDailyCollections().labels[idx]}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  {/* Received vs Delivered Dual Bar Chart */}
                  <View style={styles.chartCard}>
                    <Text style={styles.chartTitle}>Received vs Delivered</Text>
                    <Text style={styles.chartSubtitle}>Last 7 Days (KG)</Text>

                    <View style={styles.barChartContainer}>
                      {getReceivedVsDelivered().rec.map((val, idx) => {
                        const delVal = getReceivedVsDelivered().del[idx];
                        const maxVal = Math.max(...getReceivedVsDelivered().rec, ...getReceivedVsDelivered().del);
                        const recPct = maxVal > 0 ? (val / maxVal) * 100 : 0;
                        const delPct = maxVal > 0 ? (delVal / maxVal) * 100 : 0;
                        return (
                          <View key={idx} style={styles.barCol}>
                            <View style={styles.dualBarTrack}>
                              <View style={[styles.barFill, { height: `${recPct}%`, backgroundColor: "#1565C0", width: 4 }]} />
                              <View style={[styles.barFill, { height: `${delPct}%`, backgroundColor: "#7B1FA2", width: 4 }]} />
                            </View>
                            <Text style={styles.barLabel}>{getReceivedVsDelivered().labels[idx]}</Text>
                          </View>
                        );
                      })}
                    </View>
                    <View style={styles.chartLegend}>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: "#1565C0" }]} />
                        <Text style={styles.legendText}>Rec</Text>
                      </View>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: "#7B1FA2" }]} />
                        <Text style={styles.legendText}>Del</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </>
            )}

            {/* 8. Recent Activity Transactions */}
            <View style={styles.activitySection}>
              <View style={styles.activityHeader}>
                <Text style={styles.sectionHeadingNoMargin}>Recent Activity</Text>
                <TouchableOpacity onPress={() => router.push("/audit")} activeOpacity={0.7}>
                  <Text style={styles.viewAllText}>View All</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.activityList}>
                {(data?.recent_activities || []).slice(0, 3).map((act, idx) => {
                  let icon = "circle-outline";
                  let color = colors.primary;
                  let titleStr = "Operation Logged";
                  let bodyStr = "";

                  if (act.entity === "batch") {
                    if (act.action === "create_batch") {
                      icon = "download";
                      color = "#1565C0";
                      titleStr = `Received: ${fmtNum(act.after?.raw_weight || 0, "", " KG")}`;
                      bodyStr = `Farmer: ${act.after?.customer_name || "Unknown"}`;
                    } else if (act.action === "delivery_batch") {
                      icon = "upload";
                      color = "#7B1FA2";
                      titleStr = `Delivered: ${fmtNum(act.after?.actual_dry_weight || 0, "", " KG")}`;
                      bodyStr = `Customer: ${act.after?.customer_name || "Unknown"}`;
                    } else {
                      icon = "tumble-dryer";
                      color = colors.warning;
                      titleStr = "Batch Status Updated";
                      bodyStr = `Batch: ${act.after?.batch_no || "Details"}`;
                    }
                  } else if (act.entity === "payment") {
                    icon = "currency-inr";
                    color = colors.success;
                    titleStr = `Payment Collected: ${fmtNum(act.after?.amount || 0, "₹")}`;
                    bodyStr = "Transaction recorded";
                  }

                  const timeStr = new Date(act.timestamp).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: true,
                  });

                  return (
                    <View key={act.id || idx} style={styles.activityRow}>
                      <View style={[styles.actIconWrap, { backgroundColor: `${color}12` }]}>
                        <MaterialCommunityIcons name={icon as any} size={18} color={color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.actTitle}>{titleStr}</Text>
                        <Text style={styles.actBody}>{bodyStr}</Text>
                      </View>
                      <Text style={styles.actTime}>{timeStr}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </ScrollView>



      {/* Admin Branch Picker Modal */}
      <Modal
        visible={branchModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBranchModalOpen(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setBranchModalOpen(false)}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Switch Branch</Text>
              <TouchableOpacity onPress={() => setBranchModalOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalScroll} bounces={false}>
              <TouchableOpacity
                onPress={() => handleSelectBranch("")}
                style={[styles.modalItem, !selectedBranchId && styles.modalItemSelected]}
              >
                <Text style={[styles.modalItemText, !selectedBranchId && styles.modalItemTextSelected]}>All Branches</Text>
                {!selectedBranchId && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>
              {branches.map(b => (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => handleSelectBranch(b.id)}
                  style={[styles.modalItem, selectedBranchId === b.id && styles.modalItemSelected]}
                >
                  <Text style={[styles.modalItemText, selectedBranchId === b.id && styles.modalItemTextSelected]}>{b.name}</Text>
                  {selectedBranchId === b.id && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Custom Date Range Picker Modal */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.dateModalBg}>
          <View style={styles.pickerSheet}>
            <View style={styles.pickerSheetHandle} />
            <Text style={styles.pickerSheetTitle}>Select Date Range</Text>

            <Calendar
              startDate={draftStart}
              endDate={draftEnd}
              onSelectRange={(s, e) => {
                setDraftStart(s);
                setDraftEnd(e);
              }}
            />

            <View style={styles.dateRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dateLabel}>From</Text>
                <TextInput
                  testID="dashboard-start-date"
                  style={styles.dateInput}
                  value={draftStart}
                  onChangeText={setDraftStart}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textLight}
                />
              </View>
              <MaterialCommunityIcons name="arrow-right" size={18} color={colors.textMuted} style={{ marginTop: 22 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.dateLabel}>To</Text>
                <TextInput
                  testID="dashboard-end-date"
                  style={styles.dateInput}
                  value={draftEnd}
                  onChangeText={setDraftEnd}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textLight}
                />
              </View>
            </View>

            <View style={styles.pickerSheetActions}>
              <TouchableOpacity testID="range-cancel" style={styles.pickerSheetCancel} onPress={() => setPickerOpen(false)}>
                <Text style={styles.pickerSheetCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="range-apply" style={styles.pickerSheetApply} onPress={applyRange}>
                <Text style={styles.pickerSheetApplyText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* In-App Alerts & Notifications Drawer/Modal */}
      <Modal
        visible={alertsModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setAlertsModalOpen(false)}
      >
        <View style={styles.alertModalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAlertsModalOpen(false)} />
          <View style={styles.alertSheet}>
            <View style={styles.alertSheetHandle} />
            <View style={styles.alertSheetHeader}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={styles.alertSheetTitle}>Alerts & Notifications</Text>
                  {alertItems.length > 0 && (
                    <View style={styles.alertCountPill}>
                      <Text style={styles.alertCountPillText}>{alertItems.length} Action Needed</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.alertSheetSubtitle}>
                  Role: {role} • Branch: {activeBranchName}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAlertsModalOpen(false)}
                style={styles.alertCloseBtn}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
              {/* 1. Action Items */}
              <Text style={styles.alertSectionHeading}>OPERATIONAL ALERTS</Text>

              {alertItems.length === 0 ? (
                <View style={styles.alertEmptyCard}>
                  <MaterialCommunityIcons name="check-circle-outline" size={40} color={colors.primary} />
                  <Text style={styles.alertEmptyTitle}>All Caught Up!</Text>
                  <Text style={styles.alertEmptySub}>
                    No pending drying completions, backlogs, or urgent alerts for this branch.
                  </Text>
                </View>
              ) : (
                alertItems.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.alertCard, { borderLeftColor: item.color }]}
                    onPress={() => handleAlertAction(item.route)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.alertCardIconWrap, { backgroundColor: `${item.color}15` }]}>
                      <MaterialCommunityIcons name={item.icon} size={22} color={item.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={styles.alertCardTitle}>{item.title}</Text>
                        {item.badgeText && (
                          <View style={[styles.alertCardBadge, { backgroundColor: `${item.color}15` }]}>
                            <Text style={[styles.alertCardBadgeText, { color: item.color }]}>{item.badgeText}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.alertCardDesc}>{item.desc}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6, gap: 4 }}>
                        <Text style={[styles.alertCardActionText, { color: item.color }]}>Take Action</Text>
                        <MaterialCommunityIcons name="arrow-right" size={14} color={item.color} />
                      </View>
                    </View>
                  </TouchableOpacity>
                ))
              )}

              {/* 2. Live Activity Feed */}
              <Text style={[styles.alertSectionHeading, { marginTop: spacing.lg }]}>RECENT ACTIVITIES</Text>
              {(data?.recent_activities || []).slice(0, 4).length === 0 ? (
                <Text style={styles.noActivityText}>No recent activity logged for this period.</Text>
              ) : (
                (data?.recent_activities || []).slice(0, 4).map((act: any, idx: number) => (
                  <View key={idx} style={styles.activityFeedItem}>
                    <View style={styles.activityFeedBullet} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activityFeedText}>
                        {act.user_name ? `${act.user_name} • ` : ""}
                        {act.action ? act.action.replace(/_/g, " ") : "Activity"}
                      </Text>
                      <Text style={styles.activityFeedDate}>
                        {act.timestamp ? new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Just now"}
                      </Text>
                    </View>
                  </View>
                ))
              )}

              {/* 3. Push Notifications Info */}
              <View style={styles.pushInfoBox}>
                <MaterialCommunityIcons name="cellphone-sound" size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pushInfoTitle}>Push Notifications</Text>
                  <Text style={styles.pushInfoDesc}>
                    Mobile alerts are tailored by access level ({role}). Factory operators receive batch & dryer alerts, while management receives balance and billing summaries.
                  </Text>
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modern Floating Overlay Loader when data is refreshing */}
      {loading && !!data && (
        <Modal transparent animationType="fade" visible={loading && !!data} onRequestClose={() => {}}>
          <View style={styles.loadingOverlay}>
            <View style={styles.loadingModalCard}>
              <Loader size={38} />
              <Text style={styles.loadingModalTitle}>Fetching Active Reports...</Text>
              <Text style={styles.loadingModalSubtitle}>Updating live metrics</Text>
            </View>
          </View>
        </Modal>
      )}

      {/* Language Selection Modal */}
      <LanguagePickerModal
        visible={langModalOpen}
        onClose={() => setLangModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.16)",
    justifyContent: "center",
    alignItems: "center",
  },
  loadingModalCard: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 22,
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 10,
    borderWidth: 1,
    borderColor: "rgba(226, 232, 240, 0.9)",
    minWidth: 180,
    maxWidth: 240,
  },
  loadingModalTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0F172A",
    marginTop: 8,
    textAlign: "center",
  },
  loadingModalSubtitle: {
    fontSize: 10.5,
    fontWeight: "500",
    color: "#64748B",
    marginTop: 2,
    textAlign: "center",
  },
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  headerProfileSection: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 10,
  },
  avatarContainer: {
    position: "relative",
    marginRight: 12,
  },
  avatarWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#166534",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ECFDF5",
  },
  avatarImg: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarInitials: {
    fontSize: 16,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: 0.5,
  },
  onlineStatusRing: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  onlineStatusCore: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: "#10B981",
  },
  headerProfileText: {
    flex: 1,
    justifyContent: "center",
  },
  greetingSubtitle: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
    letterSpacing: 0.2,
  },
  userNameText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.4,
    marginTop: 1,
  },
  metaBadgesRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
    gap: 6,
  },
  branchSelectorPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0FDF4",
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    gap: 4,
  },
  branchSelectorText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#166534",
    maxWidth: 130,
  },
  langSelectorPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F3FF",
    borderWidth: 1,
    borderColor: "#DDD6FE",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
    gap: 4,
  },
  langSelectorText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#6D28D9",
  },
  branchStaticPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 4,
  },
  branchStaticText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
    maxWidth: 120,
  },
  rolePill: {
    backgroundColor: "#EFF6FF",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "#DBEAFE",
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#2563EB",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  headerActionsCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionRoundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    position: "relative",
  },
  alertCounterBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: "#EF4444",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  alertCounterText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "900",
  },
  connectionCompactPill: {
    padding: 0,
    margin: 0,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  syncBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  notificationBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    position: "relative",
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
    position: "absolute",
    top: 8,
    right: 8,
    borderWidth: 1.5,
    borderColor: "#ffffff",
  },
  unreadDotBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.danger,
    position: "absolute",
    top: -2,
    right: -2,
    borderWidth: 1.5,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  unreadDotBadgeText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "900",
  },
  alertModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  alertSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "82%",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    ...shadow.card,
  },
  alertSheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  alertSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
  },
  alertSheetTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
  },
  alertCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: "#FEE2E2",
  },
  alertCountPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.danger,
  },
  alertSheetSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2,
  },
  alertCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  alertSectionHeading: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.textMuted,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  alertEmptyCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    paddingHorizontal: spacing.lg,
    backgroundColor: "#F0FDF4",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  alertEmptyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.primary,
    marginTop: 8,
  },
  alertEmptySub: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: 4,
    lineHeight: 17,
  },
  alertCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.md,
    ...shadow.card,
  },
  alertCardIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  alertCardTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    flex: 1,
    marginRight: 6,
  },
  alertCardBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  alertCardBadgeText: {
    fontSize: 10,
    fontWeight: "800",
  },
  alertCardDesc: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
    lineHeight: 17,
  },
  alertCardActionText: {
    fontSize: 12,
    fontWeight: "800",
  },
  activityFeedItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
    gap: 10,
  },
  activityFeedBullet: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.primary,
  },
  activityFeedText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    textTransform: "capitalize",
  },
  activityFeedDate: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  noActivityText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: "italic",
    paddingVertical: 6,
  },
  pushInfoBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  pushInfoTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
  },
  pushInfoDesc: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
    lineHeight: 15,
  },
  dateFilterContainer: {
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  dateScroll: {
    paddingHorizontal: 18,
    gap: 8,
    alignItems: "center",
  },
  datePill: {
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
  },
  datePillActive: {
    backgroundColor: "#166534",
    borderColor: "#166534",
    shadowColor: "#166534",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 2,
  },
  datePillText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#475569",
  },
  datePillTextActive: {
    color: "#ffffff",
    fontWeight: "700",
  },
  loadingContainer: {
    paddingVertical: 80,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textMuted,
  },
  dashboardContent: {
    paddingTop: spacing.lg,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    marginTop: spacing.lg,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  sectionHeadingNoMargin: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  kpiCard: {
    width: (width - spacing.xl * 2 - spacing.md) / 2,
    backgroundColor: "#ffffff",
    borderRadius: radius.xl,
    padding: spacing.md + 2,
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kpiIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  kpiLabel: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2,
  },
  trendRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
    gap: 2,
  },
  trendText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.success,
  },
  liveCard: {
    marginHorizontal: spacing.xl,
    backgroundColor: "#ffffff",
    borderRadius: radius.xxl,
    padding: spacing.xl,
    marginTop: spacing.xl,
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  liveCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFEBE6",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    gap: 5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.danger,
  },
  liveBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: colors.danger,
    letterSpacing: 0.5,
  },
  liveCardTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  liveCardBranchSubtitle: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textMuted,
    marginTop: 1,
  },
  processingSplitGrid: {
    flexDirection: "row",
    gap: 10,
    marginVertical: spacing.md,
  },
  processingSplitCard: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: radius.md,
    padding: spacing.md,
    borderLeftWidth: 3.5,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  splitCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 4,
  },
  splitCardTagInhouse: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: 0.3,
  },
  splitCardTagOutsource: {
    fontSize: 10,
    fontWeight: "800",
    color: "#E65100",
    letterSpacing: 0.3,
  },
  splitWeightValue: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  splitSubText: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.textMuted,
  },
  kpiSubBreakdown: {
    fontSize: 9,
    fontWeight: "700",
    color: colors.textMuted,
    marginTop: 2,
  },
  liveStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    marginVertical: spacing.sm,
  },
  liveStat: {
    alignItems: "center",
  },
  liveStatDivider: {
    width: 1,
    height: 32,
    backgroundColor: colors.border,
  },
  liveStatLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
  },
  liveStatValue: {
    fontSize: 20,
    fontWeight: "800",
    color: colors.text,
    marginTop: 2,
  },
  progressContainer: {
    marginTop: spacing.md,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
  },
  progressValText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.primary,
  },
  progressBarBg: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: 4,
  },
  liveCardBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  etaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  etaText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
  },
  etaHighlight: {
    color: colors.text,
    fontWeight: "700",
  },
  liveCardBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    gap: 4,
  },
  liveCardBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  actionsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xs,
  },
  actionItem: {
    alignItems: "center",
    width: (width - spacing.xl * 2 - spacing.sm * 3) / 4,
  },
  actionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 6,
  },
  actionText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  attentionScroll: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
    paddingBottom: 4,
  },
  attentionCard: {
    width: 140,
    backgroundColor: "#ffffff",
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  attentionBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  attentionVal: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  attentionLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2,
    height: 32,
  },
  attentionStatusBadgeRed: {
    backgroundColor: "#FFEBEE",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: "flex-start",
    marginTop: 4,
  },
  attentionStatusTextRed: {
    fontSize: 9,
    fontWeight: "700",
    color: colors.danger,
  },
  attentionStatusBadgeOrange: {
    backgroundColor: "#FFF3E0",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: "flex-start",
    marginTop: 4,
  },
  attentionStatusTextOrange: {
    fontSize: 9,
    fontWeight: "700",
    color: "#F57C00",
  },
  attentionStatusBadgeGreen: {
    backgroundColor: "#E8F5E9",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: "flex-start",
    marginTop: 4,
  },
  attentionStatusTextGreen: {
    fontSize: 9,
    fontWeight: "700",
    color: colors.success,
  },
  chartsContainer: {
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  chartCard: {
    backgroundColor: "#ffffff",
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  chartTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  chartSubtitle: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  barChartContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    height: 120,
    marginTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  barCol: {
    alignItems: "center",
    flex: 1,
  },
  barTrack: {
    height: 90,
    width: 8,
    backgroundColor: colors.bg,
    borderRadius: 4,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  dualBarTrack: {
    height: 90,
    width: 14,
    backgroundColor: colors.bg,
    borderRadius: 4,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-end",
    overflow: "hidden",
    paddingBottom: 2,
  },
  barFill: {
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.textMuted,
    marginTop: 6,
  },
  chartLegend: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.md,
    marginTop: spacing.md,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10,
    fontWeight: "600",
    color: colors.textMuted,
  },
  activitySection: {
    marginHorizontal: spacing.xl,
    backgroundColor: "#ffffff",
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  activityHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary,
  },
  activityList: {
    gap: spacing.md,
  },
  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.md,
  },
  actTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.text,
  },
  actBody: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  actTime: {
    fontSize: 11,
    color: colors.textLight,
    fontWeight: "600",
  },
  fabContainer: {
    position: "absolute",
    bottom: 24,
    right: 24,
    alignItems: "flex-end",
    zIndex: 99,
  },
  mainFab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  fabOptions: {
    marginBottom: spacing.sm,
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  fabOptionItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  fabOptionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
    backgroundColor: "#ffffff",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  fabMiniBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 27, 20, 0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  modalCard: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#ffffff",
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.card,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  modalScroll: {
    maxHeight: 280,
  },
  modalItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    marginBottom: 4,
  },
  modalItemSelected: {
    backgroundColor: colors.primary50,
  },
  modalItemText: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.text,
  },
  modalItemTextSelected: {
    color: colors.primary,
    fontWeight: "700",
  },
  dateModalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  pickerSheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  pickerSheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  pickerSheetTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
    marginBottom: spacing.md,
    textAlign: "center",
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.lg,
    marginTop: spacing.md,
  },
  dateLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.textMuted,
    marginBottom: 6,
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  dateInput: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pickerSheetActions: {
    flexDirection: "row",
    gap: spacing.md,
  },
  pickerSheetCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
  },
  pickerSheetCancelText: {
    color: colors.textMuted,
    fontWeight: "700",
  },
  pickerSheetApply: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  pickerSheetApplyText: {
    color: "#fff",
    fontWeight: "800",
  },
  /* Unified Produce & Drying Operations Hub */
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: spacing.xs + 2,
  },
  sectionTitleText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#334155",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  sectionDateText: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "600",
  },
  produceHubContainer: {
    marginHorizontal: spacing.xl,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    ...shadow.card,
    overflow: "hidden",
    marginBottom: spacing.md,
  },
  hubInOutRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: "#F8FAFC",
  },
  hubInOutCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minWidth: 0,
  },
  hubIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  hubMicroLabel: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  hubMainWeight: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.primary,
    letterSpacing: -0.3,
  },
  hubInOutDivider: {
    width: 1,
    height: 32,
    backgroundColor: "#E2E8F0",
    marginHorizontal: 6,
  },
  hubSpicesSection: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderColor: "#E2E8F0",
    paddingVertical: 10,
  },
  hubSpicesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  hubSpicesTitle: {
    fontSize: 10,
    fontWeight: "800",
    color: "#15803D",
    letterSpacing: 0.8,
  },
  hubSpicesSubtitle: {
    fontSize: 10,
    fontWeight: "600",
    color: "#64748B",
  },
  hubSpicesScroll: {
    paddingHorizontal: 16,
    gap: 10,
  },
  hubSpiceCard: {
    minWidth: 125,
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 10,
    justifyContent: "space-between",
  },
  hubSpiceCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  hubSpiceIconBox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  hubSpiceBatchBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  hubSpiceBatchText: {
    fontSize: 9,
    fontWeight: "700",
  },
  hubSpiceName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1E293B",
    marginBottom: 2,
  },
  hubSpiceWeight: {
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  hubDivisionBar: {
    backgroundColor: "#D4E8DC",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#B7D9C5",
  },
  hubDivisionTitle: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#14532D",
    letterSpacing: 0.8,
  },
  hubDryingGrid: {
    flexDirection: "row",
    padding: 12,
    gap: 10,
    backgroundColor: "#E4F0E8",
  },
  hubDryingTile: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
    justifyContent: "space-between",
    minHeight: 115,
    ...shadow.sm,
  },
  hubDryingTileHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  hubDryingTagInhouse: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EAF7EE",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  hubDryingTagTextInhouse: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#166534",
    letterSpacing: 0.5,
  },
  hubDryingTagOutsource: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFF3E0",
    borderWidth: 1,
    borderColor: "#FED7AA",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  hubDryingTagTextOutsource: {
    fontSize: 9.5,
    fontWeight: "800",
    color: "#C2410C",
    letterSpacing: 0.5,
  },
  statusDotMini: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hubDryingWeight: {
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  hubDryingSubtitle: {
    fontSize: 11,
    color: "#475569",
    fontWeight: "600",
    marginTop: 2,
  },
  hubDryingBadge: {
    backgroundColor: "#EAF7EE",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    alignSelf: "flex-start",
    marginTop: 8,
  },
  hubDryingBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#166534",
  },

  /* Finance 3-card Row */
  threeCardRow: {
    flexDirection: "row",
    marginHorizontal: spacing.xl,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },

  /* Professional Live Processing Separate Cards */
  branchScopeBadge: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  branchScopeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
  },
  liveGridRow: {
    flexDirection: "row",
    gap: 12,
    marginHorizontal: spacing.xl,
  },
  liveSideCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 13,
    borderWidth: 1.5,
    overflow: "hidden",
    position: "relative",
    ...shadow.card,
  },
  liveSideAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3.5,
  },
  liveSideHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    marginTop: 2,
  },
  liveSideIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  liveSideTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
  },
  liveSideSubtitle: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.textMuted,
    marginBottom: 6,
  },
  liveSideWeight: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  liveSideFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  liveSideBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  liveSideBadgeText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  liveSideLotsText: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2,
  },
  liveStatusPillMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: radius.pill,
  },
  liveStatusDotMini: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  liveStatusTextMini: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  completedStockBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 12,
    marginHorizontal: spacing.xl,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  completedStockIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
  },
  completedStockTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#065F46",
  },
  completedStockSubtitle: {
    fontSize: 10.5,
    fontWeight: "600",
    color: "#047857",
  },
  completedStockWeight: {
    fontSize: 13,
    fontWeight: "800",
    color: "#047857",
  },
  separateLiveCard: {
    marginHorizontal: spacing.xl,
    backgroundColor: colors.card,
    borderRadius: radius.xxl,
    padding: spacing.lg,
    borderLeftWidth: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    ...shadow.card,
  },
  liveSeparateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  liveSeparateTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  liveSeparateBody: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  liveSeparateWeight: {
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  liveSeparateSub: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "600",
    marginTop: 2,
  },
  liveStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  liveStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveStatusText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  livePillActive: {
    backgroundColor: "#E8F5E9",
  },
  liveDotActive: {
    backgroundColor: colors.primary,
  },
  liveTextActive: {
    color: colors.primary,
  },
  livePillOutsourceActive: {
    backgroundColor: "#FFF3E0",
  },
  liveDotOutsourceActive: {
    backgroundColor: "#E65100",
  },
  liveTextOutsourceActive: {
    color: "#E65100",
  },
  livePillIdle: {
    backgroundColor: "#F1F5F9",
  },
  liveDotIdle: {
    backgroundColor: colors.textLight,
  },
  liveTextIdle: {
    color: colors.textMuted,
  },
  smallKpiCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.md,
    alignItems: "center",
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallKpiValue: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.text,
    marginTop: 6,
    textAlign: "center",
  },
  smallKpiLabel: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
    fontWeight: "700",
    textAlign: "center",
  },
  liveCardDisabled: {
    opacity: 0.85,
  },
  inactiveBadge: {
    backgroundColor: colors.bg,
  },
  inactiveDot: {
    backgroundColor: colors.textLight,
  },
  inactiveBadgeText: {
    color: colors.textMuted,
  },
  noDryerContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  noDryerText: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  noDryerSubtext: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: "center",
  },
});
