import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";
import { useConfirm } from "@/src/components/ConfirmModal";
import { StatusPill } from "@/src/components/ui";
import { storage } from "@/src/utils/storage";
import Loader from "@/src/components/Loader";
import { colors, radius, shadow, spacing } from "@/src/theme";

interface DeletedBatchItem {
  id: string;
  batch_no: string;
  receipt_no?: string;
  customer_name?: string;
  customer_mobile?: string;
  customer_code?: string;
  product_name?: string;
  machine_name?: string;
  branch_id?: string;
  branch_name?: string;
  raw_weight: number;
  actual_dry_weight?: number;
  bags: number;
  bill_amount: number;
  status: string;
  arrival_date?: string;
  deleted_at?: string;
  deleted_by_name?: string;
  delete_reason?: string;
}

function fmtDate(iso?: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(iso?: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
  const timePart = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  return `${datePart}, ${timePart}`;
}

export default function DeletedBatchesScreen() {
  const { user, branches, selectedBranchId, setSelectedBranchId } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();

  const isAdmin = user?.role === "Admin";
  const canAccess = user?.role === "Admin" || user?.role === "Manager";

  const [items, setItems] = useState<DeletedBatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [branchModalOpen, setBranchModalOpen] = useState(false);

  const load = useCallback(async (searchText = q) => {
    if (!canAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (isAdmin && selectedBranchId) qs.set("branch_id", selectedBranchId);
      if (searchText.trim()) qs.set("q", searchText.trim());
      const path = `/batches/deleted${qs.toString() ? `?${qs.toString()}` : ""}`;
      const res = await api<DeletedBatchItem[]>(path);
      setItems(res || []);
    } catch (e: any) {
      toast.show(e?.message || "Failed to load deleted entries", "error");
    } finally {
      setLoading(false);
    }
  }, [canAccess, isAdmin, selectedBranchId, q, toast]);

  useFocusEffect(
    useCallback(() => {
      load(q);
    }, [load, q])
  );

  const handleRestore = async (item: DeletedBatchItem) => {
    const ok = await confirm({
      title: "Retrieve Deleted Entry",
      message: `Restore Batch ${item.batch_no} (${item.customer_name || "Customer"} · ${item.raw_weight} kg) back to active arrivals?`,
      confirmText: "Yes, Restore",
      cancelText: "Cancel",
      icon: "restore",
    });
    if (!ok) return;

    setBusyId(item.id);
    try {
      await api(`/batches/${item.id}/restore`, { method: "POST" });
      await storage.removeItem("cached_arrivals_dashboard");
      toast.show(`Batch ${item.batch_no} restored to active entries!`);
      await load(q);
    } catch (e: any) {
      toast.show(e?.message || "Failed to restore entry", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (item: DeletedBatchItem) => {
    if (!isAdmin) return;
    const ok = await confirm({
      title: "Permanently Delete Entry?",
      message: `Permanently erase Batch ${item.batch_no} (${item.customer_name || "Customer"} · ${item.raw_weight} kg)?\n\nThis action CANNOT be undone and the entry cannot be recovered.`,
      confirmText: "Delete Forever",
      cancelText: "Cancel",
      variant: "danger",
      icon: "delete-forever-outline",
    });
    if (!ok) return;

    setBusyId(item.id);
    try {
      await api(`/batches/${item.id}/permanent`, { method: "DELETE" });
      await storage.removeItem("cached_arrivals_dashboard");
      toast.show(`Batch ${item.batch_no} permanently deleted.`);
      await load(q);
    } catch (e: any) {
      toast.show(e?.message || "Failed to permanently delete entry", "error");
    } finally {
      setBusyId(null);
    }
  };

  if (!canAccess) {
    return (
      <SafeAreaView style={styles.safe} edges={["bottom"]}>
        <View style={styles.deniedWrap}>
          <MaterialCommunityIcons name="lock-outline" size={44} color={colors.textLight} />
          <Text style={styles.deniedTitle}>Access Restricted</Text>
          <Text style={styles.deniedSub}>Only Admin and Branch Managers can view or restore deleted entries.</Text>
          <TouchableOpacity style={styles.backPill} onPress={() => router.back()}>
            <Text style={styles.backPillText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={styles.title}>Deleted Entries</Text>
            <View style={styles.countChip}>
              <Text style={styles.countChipText}>{items.length}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
            <Text style={styles.subtitle}>Trash · Retained until permanently deleted</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => load(q)} style={styles.iconBtn} disabled={loading}>
          <MaterialCommunityIcons name="refresh" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Admin Branch Selector + Search */}
      <View style={styles.controlsWrap}>
        {isAdmin && (
          <TouchableOpacity
            style={styles.branchSelector}
            onPress={() => setBranchModalOpen(true)}
            activeOpacity={0.75}
          >
            <MaterialCommunityIcons name="storefront-outline" size={15} color={colors.primary} />
            <Text style={styles.branchSelectorText}>
              {selectedBranchId
                ? branches.find((b) => b.id === selectedBranchId)?.name || "Branch"
                : "All Branches"}
            </Text>
            <MaterialCommunityIcons name="chevron-down" size={15} color={colors.primary} />
          </TouchableOpacity>
        )}

        <View style={styles.searchWrap}>
          <MaterialCommunityIcons name="magnify" size={19} color={colors.textMuted} />
          <TextInput
            testID="deleted-batches-search"
            style={styles.searchInput}
            placeholder="Search batch, customer, reason, or staff..."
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
      </View>

      {loading ? (
        <View style={{ paddingVertical: 50, alignItems: "center" }}>
          <Loader size={56} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          refreshing={loading}
          onRefresh={() => load(q)}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60, gap: spacing.md }}
          ListEmptyComponent={() => (
            <View style={styles.emptyWrap}>
              <MaterialCommunityIcons name="delete-empty-outline" size={50} color={colors.textLight} />
              <Text style={styles.emptyTitle}>Trash is Empty</Text>
              <Text style={styles.emptySub}>
                {q.trim()
                  ? `No deleted entries matching "${q.trim()}"`
                  : "No deleted arrivals found for this branch."}
              </Text>
            </View>
          )}
          renderItem={({ item }) => {
            const isBusy = busyId === item.id;
            return (
              <View style={styles.card}>
                {/* Card Top Row */}
                <View style={styles.cardTop}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <View style={styles.batchBadge}>
                      <Text style={styles.batchBadgeText}>{item.batch_no}</Text>
                    </View>
                    <StatusPill status={item.status} />
                  </View>
                  <Text style={styles.branchTag} numberOfLines={1}>
                    {item.branch_name || ""}
                  </Text>
                </View>

                {/* Customer & Arrival Info */}
                <View style={styles.infoBlock}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    {item.customer_name || "Unknown Customer"}
                    {item.customer_code ? ` (${item.customer_code})` : ""}
                  </Text>
                  <View style={styles.metaRow}>
                    <MaterialCommunityIcons name="scale" size={13} color={colors.primary} />
                    <Text style={styles.metaStrong}>{item.raw_weight} kg</Text>
                    {item.product_name ? <Text style={styles.meta}>· {item.product_name}</Text> : null}
                    <Text style={styles.meta}>· Arrival: {fmtDate(item.arrival_date)}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <MaterialCommunityIcons name="cash" size={13} color={colors.textMuted} />
                    <Text style={styles.meta}>
                      Bill: ₹{Math.round(item.bill_amount || 0).toLocaleString("en-IN")}
                    </Text>
                    {item.bags > 0 ? <Text style={styles.meta}>· {item.bags} bags</Text> : null}
                    {item.customer_mobile ? <Text style={styles.meta}>· {item.customer_mobile}</Text> : null}
                  </View>
                </View>

                {/* Delete Reason & Audit Box */}
                <View style={styles.reasonBox}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <MaterialCommunityIcons name="alert-circle-outline" size={14} color="#B91C1C" />
                    <Text style={styles.reasonLabel}>Reason:</Text>
                    <Text style={styles.reasonValue} numberOfLines={2}>
                      {item.delete_reason || "No reason recorded"}
                    </Text>
                  </View>
                  <Text style={styles.deletedMeta}>
                    Deleted by {item.deleted_by_name || "Staff"} · {fmtDateTime(item.deleted_at)}
                  </Text>
                </View>

                {/* Action Footer */}
                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    testID={`restore-batch-${item.id}`}
                    style={[styles.restoreBtn, isBusy && { opacity: 0.6 }]}
                    onPress={() => handleRestore(item)}
                    disabled={isBusy}
                    activeOpacity={0.8}
                  >
                    {isBusy ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="restore" size={16} color="#fff" />
                        <Text style={styles.restoreBtnText}>Retrieve / Restore</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  {isAdmin && (
                    <TouchableOpacity
                      testID={`perm-delete-batch-${item.id}`}
                      style={[styles.permDeleteBtn, isBusy && { opacity: 0.6 }]}
                      onPress={() => handlePermanentDelete(item)}
                      disabled={isBusy}
                      activeOpacity={0.8}
                    >
                      <MaterialCommunityIcons name="delete-forever-outline" size={16} color={colors.danger} />
                      <Text style={styles.permDeleteBtnText}>Permanent Delete</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Admin Branch Picker Modal */}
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
            <Text style={styles.modalTitle}>Filter by Branch</Text>
            <ScrollView style={{ maxHeight: 300, marginBottom: spacing.md }}>
              <TouchableOpacity
                style={styles.modalItem}
                onPress={() => {
                  setSelectedBranchId("");
                  setBranchModalOpen(false);
                }}
              >
                <Text style={[styles.modalItemText, !selectedBranchId && styles.modalItemSelected]}>
                  All Branches
                </Text>
                {!selectedBranchId && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
              </TouchableOpacity>
              {branches.map((b) => (
                <TouchableOpacity
                  key={b.id}
                  style={styles.modalItem}
                  onPress={() => {
                    setSelectedBranchId(b.id);
                    setBranchModalOpen(false);
                  }}
                >
                  <Text style={[styles.modalItemText, selectedBranchId === b.id && styles.modalItemSelected]}>
                    {b.name}
                  </Text>
                  {selectedBranchId === b.id && <MaterialCommunityIcons name="check" size={18} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setBranchModalOpen(false)}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.card,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  subtitle: { fontSize: 11.5, color: colors.textMuted, fontWeight: "500" },
  countChip: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  countChipText: { fontSize: 11, fontWeight: "800", color: "#B91C1C" },
  controlsWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  branchSelector: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: colors.primary + "35",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  branchSelectorText: { fontSize: 12, fontWeight: "700", color: colors.primaryDark },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 13.5, color: colors.text },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "#FECACA",
    ...shadow.card,
    gap: spacing.sm,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  batchBadge: {
    backgroundColor: "#1E293B",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  batchBadgeText: { fontSize: 12, fontWeight: "800", color: "#fff" },
  branchTag: { fontSize: 11, fontWeight: "700", color: colors.primary, maxWidth: "42%" },
  infoBlock: { gap: 4 },
  customerName: { fontSize: 15, fontWeight: "800", color: colors.text },
  metaRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 5 },
  metaStrong: { fontSize: 13, fontWeight: "800", color: colors.primaryDark },
  meta: { fontSize: 12, color: colors.textMuted, fontWeight: "500" },
  reasonBox: {
    backgroundColor: "#FEF2F2",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: spacing.sm,
    gap: 3,
  },
  reasonLabel: { fontSize: 11.5, fontWeight: "800", color: "#991B1B" },
  reasonValue: { fontSize: 12, fontWeight: "700", color: "#7F1D1D", flex: 1 },
  deletedMeta: { fontSize: 11, color: "#B91C1C", marginTop: 2 },
  actionsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  restoreBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  restoreBtnText: { fontSize: 12.5, fontWeight: "800", color: "#fff" },
  permDeleteBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  permDeleteBtnText: { fontSize: 12.5, fontWeight: "800", color: colors.danger },
  emptyWrap: { alignItems: "center", paddingVertical: 70, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 6 },
  emptySub: { fontSize: 12.5, color: colors.textMuted, textAlign: "center" },
  deniedWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: 8 },
  deniedTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  deniedSub: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  backPill: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  backPillText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalBackdrop: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  modalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.xl,
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.md,
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: colors.text, textAlign: "center", marginBottom: spacing.md },
  modalItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  modalItemText: { fontSize: 15, fontWeight: "600", color: colors.text },
  modalItemSelected: { color: colors.primary, fontWeight: "800" },
  modalCancelBtn: {
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  modalCancelText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
});
