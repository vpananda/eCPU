import React, { useCallback, useState, useRef, useEffect } from "react";
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, ActivityIndicator, ScrollView, Modal, Animated, Easing, Platform } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useSync, useSyncRefresh } from "@/src/sync";
import Loader from "@/src/components/Loader";
import { colors, radius, shadow, spacing } from "@/src/theme";

type Customer = { id: string; code: string; name: string; mobile: string; village?: string; taluk?: string; district?: string; branch_id?: string; branch_name?: string; total_arrivals?: number; total_amount?: number; amount_received?: number; is_deleted?: boolean; merged_into?: string; remarks?: string };

const STATUSES = ["All", "Active", "Inactive"];

type PaymentFilterKey = "All" | "FullyPaid" | "PartialPaid" | "NoPayment";
type SortByKey = "name" | "arrivals" | "billed" | "pending";

const PAYMENT_OPTIONS: { key: PaymentFilterKey; label: string; icon: string; color?: string }[] = [
  { key: "All", label: "All Payments", icon: "credit-card-outline" },
  { key: "FullyPaid", label: "Fully Paid", icon: "check-circle-outline", color: colors.success },
  { key: "PartialPaid", label: "Partially Paid", icon: "alert-circle-outline", color: colors.accent },
  { key: "NoPayment", label: "No Payment", icon: "close-circle-outline", color: colors.danger },
];

const SORT_OPTIONS: { key: SortByKey; label: string; icon: string }[] = [
  { key: "name", label: "Name (A–Z)", icon: "sort-alphabetical-ascending" },
  { key: "arrivals", label: "Most Arrivals", icon: "history" },
  { key: "billed", label: "Total Billed", icon: "cash" },
  { key: "pending", label: "Highest Pending", icon: "cash-minus" },
];

export default function CustomersScreen() {
  const { user, branches, selectedBranchId, setSelectedBranchId } = useAuth();
  const { isSyncing, triggerSync } = useSync();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [list, setList] = useState<Customer[]>([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("Active");
  const [loading, setLoading] = useState(true);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilterKey>("All");
  const [sortBy, setSortBy] = useState<SortByKey>("name");
  const [draftPaymentFilter, setDraftPaymentFilter] = useState<PaymentFilterKey>("All");
  const [draftSortBy, setDraftSortBy] = useState<SortByKey>("name");

  const activeFilterCount = (paymentFilter !== "All" ? 1 : 0) + (sortBy !== "name" ? 1 : 0);

  const openFilterModal = () => {
    setDraftPaymentFilter(paymentFilter);
    setDraftSortBy(sortBy);
    setFilterModalOpen(true);
  };

  const applyFilterModal = () => {
    setPaymentFilter(draftPaymentFilter);
    setSortBy(draftSortBy);
    setFilterModalOpen(false);
  };

  const resetAllFilters = () => {
    setPaymentFilter("All");
    setSortBy("name");
    setDraftPaymentFilter("All");
    setDraftSortBy("name");
    setFilterModalOpen(false);
  };

  const handleSelectBranch = (bid: string) => {
    setSelectedBranchId(bid);
    setBranchModalOpen(false);
    if (q) {
      setQ("");
      load("", filter);
    }
  };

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

  const load = useCallback(async (search = "", currentFilter = filter) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("q", search);
      qs.set("status", currentFilter.toLowerCase());
      const path = `/customers?${qs.toString()}`;
      const data = await api<Customer[]>(path);
      setList(data);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => {
    load(q, filter);
  }, [load, q, filter]));

  useSyncRefresh(useCallback(async () => {
    await load(q, filter);
  }, [load, q, filter]));

  const processedList = React.useMemo(() => {
    let result = list.filter(item => {
      if (selectedBranchId && item.branch_id !== selectedBranchId) return false;
      if (filter === "Active" && item.is_deleted) return false;
      if (filter === "Inactive" && !item.is_deleted) return false;
      return true;
    });

    if (paymentFilter === "FullyPaid") {
      result = result.filter(item => {
        const billed = item.total_amount || 0;
        const rec = item.amount_received || 0;
        return billed > 0 && billed === rec;
      });
    } else if (paymentFilter === "PartialPaid") {
      result = result.filter(item => {
        const billed = item.total_amount || 0;
        const rec = item.amount_received || 0;
        return rec > 0 && rec < billed;
      });
    } else if (paymentFilter === "NoPayment") {
      result = result.filter(item => {
        const billed = item.total_amount || 0;
        const rec = item.amount_received || 0;
        return billed > 0 && rec === 0;
      });
    }

    if (sortBy === "name") {
      result.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    } else if (sortBy === "arrivals") {
      result.sort((a, b) => (b.total_arrivals || 0) - (a.total_arrivals || 0));
    } else if (sortBy === "billed") {
      result.sort((a, b) => (b.total_amount || 0) - (a.total_amount || 0));
    } else if (sortBy === "pending") {
      result.sort((a, b) => {
        const pendA = (a.total_amount || 0) - (a.amount_received || 0);
        const pendB = (b.total_amount || 0) - (b.amount_received || 0);
        return pendB - pendA;
      });
    }

    return result;
  }, [list, selectedBranchId, paymentFilter, sortBy]);

  return (
    <View style={styles.safe}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Customers</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
            <Text style={styles.subtitle}>
              {processedList.length} {filter === "All" ? "total" : filter.toLowerCase()}
            </Text>
            {user?.role === "Admin" && (
              <TouchableOpacity
                onPress={() => setBranchModalOpen(true)}
                style={styles.inlineBranchSelector}
                activeOpacity={0.7}
              >
                <Text style={styles.inlineBranchText}>
                  {selectedBranchId ? (branches.find(b => b.id === selectedBranchId)?.name || "Selected") : "All Branches"}
                </Text>
                <MaterialCommunityIcons name="chevron-down" size={12} color={colors.primary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <TouchableOpacity
            testID="refresh-customer-button"
            style={styles.refreshBtn}
            onPress={triggerSync}
            disabled={isSyncing}
            activeOpacity={0.7}
            accessibilityLabel="Sync and Refresh"
          >
            <Animated.View style={{ transform: [{ rotate: spin }] }}>
              <MaterialCommunityIcons name="sync" size={20} color={isSyncing ? colors.primary : colors.text} />
            </Animated.View>
          </TouchableOpacity>
          <TouchableOpacity
            testID="add-customer-button"
            style={styles.addBtn}
            onPress={() => router.push("/customer-form")}
          >
            <MaterialCommunityIcons name="plus" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Status Filter Row + Compact Filter & Sort Button */}
      <View style={styles.statusFilterRow}>
        <View style={styles.statusPillsWrap}>
          {STATUSES.map(s => (
            <TouchableOpacity
              key={s}
              testID={`customers-filter-${s.toLowerCase()}`}
              style={[styles.chip, filter === s && styles.chipSelected]}
              onPress={() => setFilter(s)}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, filter === s && styles.chipTextSelected]}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          testID="customers-open-filter-modal"
          style={[styles.filterTriggerBtn, activeFilterCount > 0 && styles.filterTriggerBtnActive]}
          onPress={openFilterModal}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons
            name="tune-variant"
            size={15}
            color={activeFilterCount > 0 ? "#FFFFFF" : colors.primary}
          />
          <Text style={[styles.filterTriggerText, activeFilterCount > 0 && styles.filterTriggerTextActive]}>
            Filter
          </Text>
          {activeFilterCount > 0 && (
            <View style={styles.filterCountBadge}>
              <Text style={styles.filterCountBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrap}>
        <MaterialCommunityIcons name="magnify" size={20} color={colors.textMuted} />
        <TextInput
          testID="customer-search-input"
          style={styles.searchInput}
          placeholder="Search by name, mobile or code..."
          placeholderTextColor={colors.textLight}
          value={q}
          onChangeText={setQ}
          returnKeyType="search"
          onSubmitEditing={() => load(q)}
        />
        {q ? (
          <TouchableOpacity onPress={() => { setQ(""); load(""); }}>
            <MaterialCommunityIcons name="close-circle" size={18} color={colors.textLight} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Active Filter Summary Strip (only visible when non-default filter/sort is active) */}
      {activeFilterCount > 0 && (
        <View style={styles.activeSummaryRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.activeSummaryScroll}>
            {paymentFilter !== "All" && (
              <TouchableOpacity
                style={styles.activeSummaryPill}
                onPress={() => setPaymentFilter("All")}
                activeOpacity={0.75}
              >
                <Text style={styles.activeSummaryPillText}>
                  {PAYMENT_OPTIONS.find(o => o.key === paymentFilter)?.label}
                </Text>
                <MaterialCommunityIcons name="close" size={13} color={colors.primaryDark} />
              </TouchableOpacity>
            )}
            {sortBy !== "name" && (
              <TouchableOpacity
                style={styles.activeSummaryPill}
                onPress={() => setSortBy("name")}
                activeOpacity={0.75}
              >
                <Text style={styles.activeSummaryPillText}>
                  Sort: {SORT_OPTIONS.find(o => o.key === sortBy)?.label}
                </Text>
                <MaterialCommunityIcons name="close" size={13} color={colors.primaryDark} />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={resetAllFilters} style={styles.activeResetBtn} activeOpacity={0.7}>
              <Text style={styles.activeResetText}>Reset</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}



      {loading ? (
        <View style={{ paddingVertical: 40, alignItems: "center" }}><Loader size={60} /></View>
      ) : (
        <FlatList
          data={processedList}
          keyExtractor={i => i.id}
          refreshing={loading}
          onRefresh={() => load(q, filter)}
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: 120, gap: spacing.md }}
          ListEmptyComponent={() => {
            const hasActiveSearchOrFilter = Boolean(q.trim()) || paymentFilter !== "All";
            return (
              <View style={styles.empty}>
                <MaterialCommunityIcons name="account-search-outline" size={48} color={colors.textLight} />
                <Text style={styles.emptyText}>
                  {hasActiveSearchOrFilter ? "No matching customers" : "No customers yet"}
                </Text>
                <Text style={styles.emptySub}>
                  {q.trim()
                    ? `No results for "${q.trim()}"`
                    : paymentFilter !== "All"
                    ? "Try clearing your payment filter"
                    : "Tap + to add your first customer"}
                </Text>
                {hasActiveSearchOrFilter && (
                  <TouchableOpacity
                    style={styles.emptyClearBtn}
                    onPress={() => {
                      setQ("");
                      setPaymentFilter("All");
                      setSortBy("name");
                      load("", filter);
                    }}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="filter-remove-outline" size={15} color="#fff" />
                    <Text style={styles.emptyClearBtnText}>Clear Filters</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          }}
          renderItem={({ item }) => (
            <TouchableOpacity
              testID={`customer-${item.id}`}
              style={[styles.item, item.is_deleted && { opacity: 0.6, backgroundColor: colors.bg }]}
              onPress={() => router.push(`/customer/${item.id}`)}
              activeOpacity={0.85}
            >
              <View style={[styles.avatar, item.is_deleted && { backgroundColor: colors.border }]}>
                <Text style={[styles.avatarText, item.is_deleted && { color: colors.textMuted }]}>{(item.name || "?").slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={[styles.name, item.is_deleted && { textDecorationLine: "line-through", color: colors.textMuted }]}>{item.name}</Text>
                  <View style={styles.codeChip}><Text style={styles.codeText}>{item.code}</Text></View>
                  {item.merged_into ? (
                    <View style={styles.mergedChip}><Text style={styles.mergedText}>MERGED</Text></View>
                  ) : item.is_deleted ? (
                    <View style={styles.deletedChip}><Text style={styles.deletedText}>DELETED</Text></View>
                  ) : null}
                </View>
                <View style={styles.metaRow}>
                  <MaterialCommunityIcons name="phone" size={12} color={colors.textMuted} />
                  <Text style={styles.meta}>{item.mobile}</Text>
                  {item.village ? (
                    <>
                      <View style={styles.metaDot} />
                      <MaterialCommunityIcons name="map-marker" size={12} color={colors.textMuted} />
                      <Text style={styles.meta} numberOfLines={1}>{item.village}</Text>
                    </>
                  ) : null}
                  {item.branch_name && item.branch_name !== "-" ? (
                    <>
                      <View style={styles.metaDot} />
                      <MaterialCommunityIcons name="storefront" size={12} color={colors.primary} />
                      <Text style={[styles.meta, { color: colors.primary, fontWeight: "700" }]} numberOfLines={1}>
                        {item.branch_name}
                      </Text>
                    </>
                  ) : null}
                </View>
                <View style={styles.statsRow}>
                  <View style={styles.statItem}>
                    <MaterialCommunityIcons name="history" size={12} color={colors.textMuted} />
                    <Text style={styles.statText}>{item.total_arrivals || 0} arrivals</Text>
                  </View>
                  <View style={styles.statItem}>
                    <MaterialCommunityIcons name="cash" size={12} color={colors.textMuted} />
                    <Text style={styles.statText}>₹{(item.total_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                  </View>
                  <View style={styles.statItem}>
                    <MaterialCommunityIcons name="cash-check" size={12} color={colors.primary} />
                    <Text style={[styles.statText, { color: colors.primary, fontWeight: "700" }]}>₹{(item.amount_received || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                  </View>
                </View>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textLight} />
            </TouchableOpacity>
          )}
        />
      )}
      {/* Branch Selector Modal */}
      <Modal
        visible={branchModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setBranchModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} onPress={() => setBranchModalOpen(false)} />
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Select Branch</Text>
            <ScrollView style={styles.modalScroll}>
              <TouchableOpacity
                style={[styles.modalItem, !selectedBranchId && styles.modalItemSelected]}
                onPress={() => handleSelectBranch("")}
              >
                <Text style={[styles.modalItemText, !selectedBranchId && styles.modalItemTextSelected]}>
                  All Branches
                </Text>
                {!selectedBranchId && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>

              {branches.map(b => (
                <TouchableOpacity
                  key={b.id}
                  style={[styles.modalItem, selectedBranchId === b.id && styles.modalItemSelected]}
                  onPress={() => handleSelectBranch(b.id)}
                >
                  <Text style={[styles.modalItemText, selectedBranchId === b.id && styles.modalItemTextSelected]}>
                    {b.name}
                  </Text>
                  {selectedBranchId === b.id && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setBranchModalOpen(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Filter & Sort Bottom Sheet Modal */}
      <Modal
        visible={filterModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalBackdrop} onPress={() => setFilterModalOpen(false)} />
          <View style={[styles.modalSheet, { paddingBottom: Math.max(spacing.xl, (insets.bottom || 0) + 16) }]}>
            <View style={styles.modalHandle} />
            <View style={styles.filterModalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MaterialCommunityIcons name="tune-variant" size={20} color={colors.primary} />
                <Text style={styles.filterModalTitle}>Filter & Sort Customers</Text>
              </View>
              <TouchableOpacity onPress={() => setFilterModalOpen(false)} style={styles.filterModalCloseIcon}>
                <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <Text style={styles.filterSectionLabel}>PAYMENT STATUS</Text>
              <View style={styles.filterOptionsGrid}>
                {PAYMENT_OPTIONS.map(opt => {
                  const selected = draftPaymentFilter === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      testID={`customers-pay-filter-${opt.key.toLowerCase()}`}
                      style={[styles.filterOptionPill, selected && styles.filterOptionPillSelected]}
                      onPress={() => setDraftPaymentFilter(opt.key)}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons
                        name={opt.icon as any}
                        size={16}
                        color={selected ? "#FFFFFF" : (opt.color || colors.textMuted)}
                      />
                      <Text style={[styles.filterOptionText, selected && styles.filterOptionTextSelected]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.filterSectionLabel, { marginTop: spacing.lg }]}>SORT BY</Text>
              <View style={styles.filterOptionsGrid}>
                {SORT_OPTIONS.map(opt => {
                  const selected = draftSortBy === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      testID={`customers-sort-${opt.key}`}
                      style={[styles.filterOptionPill, selected && styles.filterOptionPillSelected]}
                      onPress={() => setDraftSortBy(opt.key)}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons
                        name={opt.icon as any}
                        size={16}
                        color={selected ? "#FFFFFF" : colors.textMuted}
                      />
                      <Text style={[styles.filterOptionText, selected && styles.filterOptionTextSelected]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            <View style={styles.filterModalFooter}>
              <TouchableOpacity
                style={styles.filterResetBtn}
                onPress={resetAllFilters}
                activeOpacity={0.8}
              >
                <Text style={styles.filterResetBtnText}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.filterApplyBtn}
                onPress={applyFilterModal}
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons name="check" size={16} color="#FFFFFF" />
                <Text style={styles.filterApplyBtnText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  title: { fontSize: 26, fontWeight: "800", color: colors.text, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  addBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", ...shadow.fab },
  refreshBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, ...shadow.card },
  mergedChip: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.purple + "18", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.purple + "30" },
  mergedText: { fontSize: 10, fontWeight: "800", color: colors.purple, letterSpacing: 0.4 },
  deletedChip: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.danger + "18", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.danger + "30" },
  deletedText: { fontSize: 10, fontWeight: "800", color: colors.danger, letterSpacing: 0.4 },
  searchWrap: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    marginHorizontal: spacing.xl, marginTop: spacing.sm, marginBottom: spacing.xs,
    backgroundColor: colors.card,
    borderRadius: radius.lg, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 14, color: colors.text },
  item: { flexDirection: "row", alignItems: "center", backgroundColor: colors.card, padding: spacing.md, borderRadius: radius.xl, gap: spacing.md, ...shadow.card },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary50, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "800", color: colors.primary },
  name: { fontSize: 15, fontWeight: "700", color: colors.text },
  codeChip: { paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.accent + "20", borderRadius: 6 },
  codeText: { fontSize: 10, fontWeight: "800", color: colors.accent, letterSpacing: 0.3 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  meta: { fontSize: 12, color: colors.textMuted, fontWeight: "500" },
  metaDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: colors.textLight, marginHorizontal: 4 },
  statsRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 },
  statItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  statText: { fontSize: 11, fontWeight: "600", color: colors.textMuted },
  empty: { alignItems: "center", paddingVertical: 60, gap: 6 },
  emptyText: { fontSize: 16, color: colors.text, fontWeight: "700", marginTop: 12 },
  emptySub: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  emptyClearBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  emptyClearBtnText: { fontSize: 13, fontWeight: "700", color: "#FFFFFF" },
  statusFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  statusPillsWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: colors.textMuted,
  },
  chipTextSelected: {
    color: "#FFFFFF",
  },
  filterTriggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: colors.primary + "40",
  },
  filterTriggerBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterTriggerText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  filterTriggerTextActive: {
    color: "#FFFFFF",
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterCountBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: colors.primary,
  },
  activeSummaryRow: {
    marginBottom: spacing.xs,
  },
  activeSummaryScroll: {
    paddingHorizontal: spacing.xl,
    gap: 6,
    alignItems: "center",
  },
  activeSummaryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: colors.primary + "35",
  },
  activeSummaryPillText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  activeResetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  activeResetText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.danger,
  },
  filterModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  filterModalTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
  },
  filterModalCloseIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  filterSectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.textMuted,
    letterSpacing: 0.7,
    marginBottom: spacing.sm,
  },
  filterOptionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterOptionPill: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: radius.lg,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterOptionPillSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterOptionText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: colors.text,
    flex: 1,
  },
  filterOptionTextSelected: {
    color: "#FFFFFF",
  },
  filterModalFooter: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  filterResetBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  filterResetBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textMuted,
  },
  filterApplyBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  filterApplyBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  inlineBranchSelector: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: `${colors.primary}12`,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    gap: 4,
  },
  inlineBranchText: {
    fontSize: 11,
    fontWeight: "800",
    color: colors.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  modalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.xl,
    maxHeight: "80%",
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  modalScroll: {
    marginBottom: spacing.lg,
  },
  modalItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalItemSelected: {
    borderColor: colors.primary,
  },
  modalItemText: {
    fontSize: 15,
    color: colors.text,
    fontWeight: "600",
  },
  modalItemTextSelected: {
    color: colors.primary,
    fontWeight: "700",
  },
  modalCloseBtn: {
    paddingVertical: 14,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
  },
  modalCloseText: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textMuted,
  },
  smallChip: { 
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12, 
    height: 28, 
    borderRadius: radius.pill, 
    backgroundColor: colors.card, 
    borderWidth: 1, 
    borderColor: colors.border, 
    justifyContent: "center", 
    flexShrink: 0 
  },
  smallChipText: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
});

