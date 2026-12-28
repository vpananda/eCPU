import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput, Platform, KeyboardAvoidingView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";
import { Button } from "@/src/components/Button";
import { colors, radius, shadow, spacing } from "@/src/theme";
import { StatusPill } from "@/src/components/ui";
import { storage } from "@/src/utils/storage";
import Loader from "@/src/components/Loader";

const FLOW = ["Received", "Loaded", "Drying", "Completed", "Delivered"];

function fmtDate(iso?: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function fmtDateTime(iso?: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  const dateStr = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const timeStr = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  return `${dateStr}, ${timeStr}`;
}

export default function BatchDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [machines, setMachines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [sendWhatsApp, setSendWhatsApp] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleting, setDeleting] = useState(false);
  const DELETE_REASONS = ["Duplicate Entry", "Wrong Weight", "Wrong Customer", "Test Entry", "Other"];
  const [newDate, setNewDate] = useState("");
  const [newWeight, setNewWeight] = useState("");
  const [newRate, setNewRate] = useState("");
  const [newBags, setNewBags] = useState("");
  const [newReceivedFrom, setNewReceivedFrom] = useState("");
  const [newRemarks, setNewRemarks] = useState("");
  const [newMachineId, setNewMachineId] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [newDryWeight, setNewDryWeight] = useState("");
  const [newPadiWeight, setNewPadiWeight] = useState("");
  const [newProcessedBags, setNewProcessedBags] = useState("");

  const [compDryWeight, setCompDryWeight] = useState("");
  const [compPadiWeight, setCompPadiWeight] = useState("");
  const [compBags, setCompBags] = useState("");

  const openCompleteModal = () => {
    setCompDryWeight(data?.actual_dry_weight ? String(data.actual_dry_weight) : "");
    setCompPadiWeight(data?.padi_weight ? String(data.padi_weight) : "");
    setCompBags(data?.processed_bags ? String(data.processed_bags) : (data?.bags ? String(data.bags) : ""));
    setCompleteOpen(true);
  };

  const handleCompleteSubmit = async () => {
    const dry = parseFloat(compDryWeight);
    if (!dry || dry <= 0) {
      return toast.show("Please enter a valid dry weight", "error");
    }
    const padi = parseFloat(compPadiWeight || "0");
    const bagsNum = parseInt(compBags || "0", 10);
    setUpdating(true);
    try {
      await api(`/batches/${id}/status`, {
        method: "PUT",
        body: {
          status: "Completed",
          actual_dry_weight: dry,
          padi_weight: isNaN(padi) ? 0 : padi,
          processed_bags: isNaN(bagsNum) ? 0 : bagsNum,
        },
      });
      // Invalidate arrivals dashboard cache
      await storage.removeItem("cached_arrivals_dashboard");
      toast.show("Processing completed & customer notified!");
      setCompleteOpen(false);
      setLoading(true);
      await load();
    } catch (e: any) {
      toast.show(e.message || "Failed to complete processing", "error");
    } finally {
      setUpdating(false);
      setLoading(false);
    }
  };

  const openEditModal = () => {
    if (data) {
      setNewDate(data.arrival_date ? data.arrival_date.slice(0, 10) : "");
      setNewWeight(data.raw_weight != null ? String(data.raw_weight) : "");
      setNewRate(data.rate_per_kg != null ? String(data.rate_per_kg) : "10");
      setNewBags(data.bags != null ? String(data.bags) : "1");
      setNewReceivedFrom(data.received_from || "");
      setNewRemarks(data.remarks || "");
      setNewMachineId(data.machine_id || "");
      setNewStatus(data.status || "Received");
      setNewDryWeight(data.actual_dry_weight != null && Number(data.actual_dry_weight) > 0 ? String(data.actual_dry_weight) : "");
      setNewPadiWeight(data.padi_weight != null && Number(data.padi_weight) > 0 ? String(data.padi_weight) : "");
      setNewProcessedBags(data.processed_bags != null && Number(data.processed_bags) > 0 ? String(data.processed_bags) : "");
      const isAlreadyProcessed = data.status === "Completed" || data.status === "Delivered";
      setSendWhatsApp(!isAlreadyProcessed && data.customer?.whatsapp_enabled !== false);
    }
    setEditOpen(true);
  };

  React.useEffect(() => {
    if (data?.arrival_date) {
      setNewDate(data.arrival_date.slice(0, 10));
    }
  }, [data]);

  const load = useCallback(async () => {
    if (!id || id === "[id]") return;
    try {
      const [d, mList] = await Promise.all([
        api<any>(`/batches/${id}`),
        api<any[]>(`/machines`).catch(() => []),
      ]);
      setData(d);
      setMachines(mList || []);
    } catch (e: any) {
      toast.show(e.message || "Failed to load batch detail", "error");
    } finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openDeleteModal = () => {
    setDeleteReason("");
    setDeleteModalOpen(true);
  };

  const handleSoftDelete = async () => {
    const r = deleteReason.trim();
    if (r.length < 3) {
      return toast.show("Please enter a reason (at least 3 characters)", "error");
    }
    setDeleting(true);
    try {
      await api(`/batches/${id}?reason=${encodeURIComponent(r)}`, {
        method: "DELETE",
        body: { reason: r },
      });
      await storage.removeItem("cached_arrivals_dashboard");
      setDeleteModalOpen(false);
      toast.show("Entry moved to Deleted Entries (Trash)");
      router.back();
    } catch (e: any) {
      toast.show(e.message || "Failed to delete entry", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleRestoreFromDetail = async () => {
    setUpdating(true);
    try {
      await api(`/batches/${id}/restore`, { method: "POST" });
      await storage.removeItem("cached_arrivals_dashboard");
      toast.show("Entry restored successfully!");
      await load();
    } catch (e: any) {
      toast.show(e.message || "Failed to restore entry", "error");
    } finally {
      setUpdating(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!data?.customer) return;
    if (data.customer.whatsapp_enabled === false) {
      toast.show(`${data.customer.name || "Customer"} has opted out of WhatsApp notifications`, "error");
      return;
    }
    const phone = data.customer.mobile || data.customer.phone;
    if (!phone) {
      toast.show("Customer has no mobile number registered", "error");
      return;
    }
    setSendingWa(true);
    try {
      try {
        await api<any>(`/batches/${id}/send-arrival-whatsapp`, { method: "POST" });
      } catch {
        // Fallback to active endpoint on current server
        await api<any>(`/whatsapp/send-arrival`, {
          method: "POST",
          body: {
            phone,
            customer_name: data.customer.name || "Customer",
            branch_name: data.branch?.name || "Main Plant",
            batch_no: data.batch_no,
            weight: parseFloat(data.raw_weight || 0),
            bags: parseInt(data.bags || 1, 10),
          }
        });
      }
      toast.show(`WhatsApp receipt sent to ${data.customer.name} (${phone})!`);
    } catch (e: any) {
      toast.show(e.message || "Failed to send WhatsApp receipt", "error");
    } finally {
      setSendingWa(false);
    }
  };

  const handleSave = async (withWhatsApp: boolean = false) => {
    const reg = /^\d{4}-\d{2}-\d{2}$/;
    if (!reg.test(newDate)) {
      toast.show("Arrival date format must be YYYY-MM-DD", "error");
      return;
    }
    const weightNum = parseFloat(newWeight);
    if (!newWeight || isNaN(weightNum) || weightNum <= 0) {
      toast.show("Please enter a valid raw weight (KG)", "error");
      return;
    }
    const rateNum = parseFloat(newRate);
    if (!newRate || isNaN(rateNum) || rateNum <= 0) {
      toast.show("Please enter a valid rate per KG", "error");
      return;
    }

    if (withWhatsApp && data?.customer?.whatsapp_enabled === false) {
      toast.show(`${data.customer.name || "Customer"} has opted out of WhatsApp notifications`, "error");
      return;
    }

    const dryTrim = newDryWeight.trim();
    const dryNum = dryTrim ? parseFloat(dryTrim) : undefined;
    if (dryTrim && (isNaN(dryNum!) || dryNum! <= 0)) {
      toast.show("Please enter a valid processed dry weight (KG)", "error");
      return;
    }
    const padiTrim = newPadiWeight.trim();
    const padiNum = padiTrim ? parseFloat(padiTrim) : undefined;
    if (padiTrim && (isNaN(padiNum!) || padiNum! < 0)) {
      toast.show("Please enter a valid Padi weight", "error");
      return;
    }
    const procBagsTrim = newProcessedBags.trim();
    const procBagsNum = procBagsTrim ? parseInt(procBagsTrim, 10) : undefined;
    if (procBagsTrim && (isNaN(procBagsNum!) || procBagsNum! < 0)) {
      toast.show("Please enter a valid dry bags count", "error");
      return;
    }

    setUpdating(true);
    try {
      const payload: Record<string, any> = {
        arrival_date: newDate,
        raw_weight: weightNum,
        rate_per_kg: rateNum,
        bags: newBags ? parseInt(newBags, 10) : 1,
        received_from: newReceivedFrom,
        remarks: newRemarks,
        machine_id: newMachineId || null,
        status: newStatus || undefined,
        send_whatsapp: withWhatsApp,
      };
      if (dryNum !== undefined) payload.actual_dry_weight = dryNum;
      if (padiNum !== undefined) payload.padi_weight = padiNum;
      if (procBagsNum !== undefined) payload.processed_bags = procBagsNum;

      const res = await api<any>(`/batches/${id}`, {
        method: "PUT",
        body: payload
      });
      await storage.removeItem("cached_arrivals_dashboard");

      if (withWhatsApp) {
        if (res?.whatsapp_sent) {
          toast.show("Arrival updated & WhatsApp receipt sent!");
        } else {
          // If server hasn't finished new deploy, dispatch directly via active /whatsapp/send-arrival
          const phone = data?.customer?.mobile || data?.customer?.phone;
          if (phone) {
            try {
              const waRes = await api<any>(`/whatsapp/send-arrival`, {
                method: "POST",
                body: {
                  phone,
                  customer_name: data.customer?.name || "Customer",
                  branch_name: data.branch?.name || "Main Plant",
                  batch_no: data.batch_no,
                  weight: weightNum,
                  bags: newBags ? parseInt(newBags, 10) : 1,
                }
              });
              if (waRes?.success) {
                toast.show("Arrival updated & WhatsApp receipt sent!");
              } else {
                toast.show(waRes?.error || "Arrival updated, but WhatsApp message failed to deliver", "error");
              }
            } catch (err: any) {
              toast.show(err.message || "Arrival updated, but WhatsApp message failed to deliver", "error");
            }
          } else {
            toast.show("Arrival updated (no customer phone registered)", "info");
          }
        }
      } else {
        toast.show("Arrival & dryer details updated successfully");
      }
      setEditOpen(false);
      await load();
    } catch (e: any) {
      toast.show(e.message || "Failed to update arrival", "error");
    } finally {
      setUpdating(false);
    }
  };

  const advance = async () => {
    if (!data) return;
    const idx = FLOW.indexOf(data.status);
    if (idx < 0 || idx >= FLOW.length - 1) return;
    const next = FLOW[idx + 1];
    if (next === "Completed") {
      openCompleteModal();
      return;
    }
    if (next === "Delivered") {
      router.push(`/delivery/${id}`);
      return;
    }
    setUpdating(true);
    try {
      await api(`/batches/${id}/status`, { method: "PUT", body: { status: next } });
      toast.show(`Batch marked ${next}`);
      await load();
    } catch (e: any) { toast.show(e.message, "error"); }
    finally { setUpdating(false); }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: "center", alignItems: "center" }]}>
        <Loader size={76} />
        <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text, marginTop: 12 }}>
          Loading Batch Details...
        </Text>
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Batch details not found.</Text>
          <TouchableOpacity style={styles.errorBtn} onPress={() => router.back()}>
            <Text style={styles.errorBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const currentIdx = FLOW.indexOf(data.status);
  const canSoftDelete =
    !data?.is_deleted &&
    (user?.role === "Admin" ||
      ((user?.role === "Manager" || user?.role === "Store Incharge") && data?.status !== "Delivered"));

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} testID="batch-back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>Batch {data.batch_no}</Text>
        <View style={styles.headerActions}>
          {!data?.is_deleted && (
            <>
              <TouchableOpacity
                onPress={handleSendWhatsApp}
                testID="batch-whatsapp"
                style={[
                  styles.headerWhatsAppBtn,
                  data?.customer?.whatsapp_enabled === false && { opacity: 0.5, backgroundColor: colors.textLight }
                ]}
                disabled={sendingWa}
              >
                {sendingWa ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="whatsapp" size={15} color="#fff" />
                    <Text style={styles.headerWhatsAppText}>WhatsApp</Text>
                  </>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={openEditModal} testID="batch-edit" style={styles.headerEditBtn}>
                <MaterialCommunityIcons name="pencil-outline" size={16} color={colors.primary} />
                <Text style={styles.headerEditText}>Edit</Text>
              </TouchableOpacity>
            </>
          )}
          {canSoftDelete && (
            <TouchableOpacity onPress={openDeleteModal} testID="batch-delete">
              <MaterialCommunityIcons name="trash-can-outline" size={22} color={colors.danger} />
            </TouchableOpacity>
          )}
          <StatusPill status={data?.is_deleted ? "Deleted" : data.status} />
        </View>
      </View>

      {data?.is_deleted && (
        <View style={styles.deletedBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.deletedBannerTitle}>Deleted Entry (In Trash)</Text>
            <Text style={styles.deletedBannerSub}>
              Reason: {data.delete_reason || "—"} · By {data.deleted_by_name || "Staff"}
            </Text>
          </View>
          {(user?.role === "Admin" || user?.role === "Manager") && (
            <TouchableOpacity
              style={styles.deletedRestoreBtn}
              onPress={handleRestoreFromDetail}
              disabled={updating}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="restore" size={15} color="#fff" />
              <Text style={styles.deletedRestoreBtnText}>Restore</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Soft Delete with Mandatory Reason Modal */}
      <Modal visible={deleteModalOpen} transparent animationType="fade" onRequestClose={() => setDeleteModalOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.danger} />
                <Text style={styles.modalTitle}>Delete Entry ({data.batch_no})</Text>
              </View>
              <TouchableOpacity onPress={() => setDeleteModalOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <Text style={styles.deleteHintText}>
              This moves the arrival to Deleted Entries (Trash). Admin & Manager can retrieve it later if needed.
            </Text>

            <Text style={styles.modalLabel}>Select Quick Reason</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.md }}>
              {DELETE_REASONS.map((r) => {
                const active = deleteReason === r;
                return (
                  <TouchableOpacity
                    key={r}
                    style={[styles.pillOption, active && { backgroundColor: colors.danger, borderColor: colors.danger }]}
                    onPress={() => setDeleteReason(r === "Other" ? "" : r)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.pillOptionText, active && { color: "#fff" }]}>{r}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.modalLabel}>Reason for Deletion *</Text>
            <TextInput
              testID="batch-delete-reason-input"
              style={[styles.modalInput, { height: 74, textAlignVertical: "top" }]}
              value={deleteReason}
              onChangeText={setDeleteReason}
              multiline
              placeholder="Explain why this entry is being deleted (e.g. Duplicate entry of B01891)..."
              placeholderTextColor={colors.textLight}
            />

            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
              <TouchableOpacity
                style={[styles.deleteModalCancelBtn, { flex: 1 }]}
                onPress={() => setDeleteModalOpen(false)}
                disabled={deleting}
              >
                <Text style={styles.deleteModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="batch-delete-confirm-btn"
                style={[styles.deleteModalConfirmBtn, { flex: 1.5, opacity: deleting ? 0.6 : 1 }]}
                onPress={handleSoftDelete}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="trash-can-outline" size={16} color="#fff" />
                    <Text style={styles.deleteModalConfirmText}>Move to Trash</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Batch / Processed Yield Modal */}
      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
              <Text style={styles.modalTitle}>Edit Batch Details</Text>
              <TouchableOpacity onPress={() => setEditOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
              style={{ maxHeight: 420 }}
            >
              <Text style={styles.modalLabel}>Arrival Date (YYYY-MM-DD)</Text>
              <TextInput
                testID="batch-new-date-input"
                style={styles.modalInput}
                value={newDate}
                onChangeText={setNewDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textLight}
              />

              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Raw Weight (KG)</Text>
                  <TextInput
                    testID="batch-new-weight-input"
                    style={styles.modalInput}
                    value={newWeight}
                    onChangeText={setNewWeight}
                    keyboardType="numeric"
                    placeholder="e.g. 120"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Rate / KG (₹)</Text>
                  <TextInput
                    testID="batch-new-rate-input"
                    style={styles.modalInput}
                    value={newRate}
                    onChangeText={setNewRate}
                    keyboardType="numeric"
                    placeholder="e.g. 10"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
              </View>

              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Bags Count</Text>
                  <TextInput
                    testID="batch-new-bags-input"
                    style={styles.modalInput}
                    value={newBags}
                    onChangeText={setNewBags}
                    keyboardType="numeric"
                    placeholder="e.g. 1"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Est. Bill Amount</Text>
                  <View style={[styles.modalInput, { justifyContent: "center", backgroundColor: `${colors.primary}0D` }]}>
                    <Text style={{ fontWeight: "700", color: colors.primary }}>
                      ₹{((parseFloat(newWeight) || 0) * (parseFloat(newRate) || 0)).toLocaleString("en-IN")}
                    </Text>
                  </View>
                </View>
              </View>

              {(newStatus === "Completed" || newStatus === "Delivered" || data?.status === "Completed" || data?.status === "Delivered" || (data?.actual_dry_weight != null && Number(data.actual_dry_weight) > 0)) && (
                <View style={styles.yieldEditSection}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.sm }}>
                    <MaterialCommunityIcons name="scale-balance" size={16} color={colors.primary} />
                    <Text style={styles.yieldEditTitle}>Processed / Dry Yield Details</Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalLabel}>Dry Weight (KG)</Text>
                      <TextInput
                        testID="batch-new-dry-weight-input"
                        style={styles.modalInput}
                        value={newDryWeight}
                        onChangeText={setNewDryWeight}
                        keyboardType="decimal-pad"
                        placeholder="e.g. 44.5"
                        placeholderTextColor={colors.textLight}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalLabel}>Padi Weight (g/L)</Text>
                      <TextInput
                        testID="batch-new-padi-weight-input"
                        style={styles.modalInput}
                        value={newPadiWeight}
                        onChangeText={setNewPadiWeight}
                        keyboardType="decimal-pad"
                        placeholder="e.g. 720"
                        placeholderTextColor={colors.textLight}
                      />
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalLabel}>Dry Bags</Text>
                      <TextInput
                        testID="batch-new-processed-bags-input"
                        style={styles.modalInput}
                        value={newProcessedBags}
                        onChangeText={setNewProcessedBags}
                        keyboardType="numeric"
                        placeholder="e.g. 2"
                        placeholderTextColor={colors.textLight}
                      />
                    </View>
                    <View style={{ flex: 1.4 }}>
                      <Text style={styles.modalLabel}>Wet : Dry Ratio</Text>
                      <View style={[styles.modalInput, { justifyContent: "center", backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
                        <Text style={{ fontWeight: "800", color: "#065F46", fontSize: 13 }}>
                          {parseFloat(newWeight) > 0 && parseFloat(newDryWeight) > 0
                            ? `${(parseFloat(newWeight) / parseFloat(newDryWeight)).toFixed(2)} : 1  (${((parseFloat(newDryWeight) / parseFloat(newWeight)) * 100).toFixed(1)}%)`
                            : "—"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>
              )}

              <Text style={styles.modalLabel}>Received From</Text>
              <TextInput
                testID="batch-new-received-from-input"
                style={styles.modalInput}
                value={newReceivedFrom}
                onChangeText={setNewReceivedFrom}
                placeholder="Driver / Agent Name"
                placeholderTextColor={colors.textLight}
              />

              <Text style={styles.modalLabel}>Remarks</Text>
              <TextInput
                testID="batch-new-remarks-input"
                style={[styles.modalInput, { height: 60 }]}
                value={newRemarks}
                onChangeText={setNewRemarks}
                multiline
                placeholder="Optional notes..."
                placeholderTextColor={colors.textLight}
              />

              <Text style={styles.modalLabel}>Assigned Dryer Machine</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: spacing.md }}>
                <TouchableOpacity
                  onPress={() => setNewMachineId("")}
                  style={[styles.pillOption, !newMachineId && styles.pillOptionActive]}
                >
                  <Text style={[styles.pillOptionText, !newMachineId && styles.pillOptionTextActive]}>
                    Unassigned (Floor)
                  </Text>
                </TouchableOpacity>
                {machines.map(m => (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => {
                      setNewMachineId(m.id);
                      if (newStatus === "Received") setNewStatus("Drying");
                    }}
                    style={[styles.pillOption, newMachineId === m.id && styles.pillOptionActive]}
                  >
                    <Text style={[styles.pillOptionText, newMachineId === m.id && styles.pillOptionTextActive]}>
                      {m.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.modalLabel}>Processing Status</Text>
              <View style={{ flexDirection: "row", gap: 6, marginBottom: spacing.md, flexWrap: "wrap" }}>
                {["Received", "Drying", "Completed", "Delivered"].map(st => (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setNewStatus(st)}
                    style={[styles.pillOption, newStatus === st && styles.pillOptionActive]}
                  >
                    <Text style={[styles.pillOptionText, newStatus === st && styles.pillOptionTextActive]}>
                      {st}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* WhatsApp Opt-in Toggle */}
            {data?.customer?.whatsapp_enabled !== false ? (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSendWhatsApp(!sendWhatsApp)}
                style={styles.waCheckboxCard}
              >
                <MaterialCommunityIcons
                  name={sendWhatsApp ? "checkbox-marked" : "checkbox-blank-outline"}
                  size={22}
                  color={sendWhatsApp ? "#25D366" : colors.textMuted}
                />
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <MaterialCommunityIcons name="whatsapp" size={14} color="#25D366" />
                    <Text style={styles.waCheckboxTitle}>Send receipt on WhatsApp</Text>
                  </View>
                  <Text style={styles.waCheckboxSub}>
                    {data?.customer?.mobile ? `Deliver updated details to +91 ${data.customer.mobile}` : "Notify customer on WhatsApp"}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={styles.waOptOutBox}>
                <MaterialCommunityIcons name="information-outline" size={16} color={colors.textLight} />
                <Text style={styles.waOptOutNotice}>Customer has opted out of WhatsApp receipts</Text>
              </View>
            )}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                testID="batch-edit-cancel"
                style={[styles.modalBtn, { borderColor: colors.border, borderWidth: 1 }]}
                onPress={() => setEditOpen(false)}
              >
                <Text style={{ color: colors.textMuted, fontWeight: "700" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="batch-edit-submit"
                style={[
                  styles.modalBtn,
                  { backgroundColor: sendWhatsApp && data?.customer?.whatsapp_enabled !== false ? "#25D366" : colors.primary }
                ]}
                onPress={() => handleSave(sendWhatsApp && data?.customer?.whatsapp_enabled !== false)}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {sendWhatsApp && data?.customer?.whatsapp_enabled !== false && (
                      <MaterialCommunityIcons name="whatsapp" size={16} color="#fff" />
                    )}
                    <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>
                      {sendWhatsApp && data?.customer?.whatsapp_enabled !== false ? "Save & Send" : "Save Changes"}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Complete Processing Modal */}
      <Modal visible={completeOpen} transparent animationType="fade" onRequestClose={() => setCompleteOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md }}>
              <View>
                <Text style={styles.modalTitle}>Complete Processing</Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  {data?.batch_no} • {data?.customer?.name}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setCompleteOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Arrival Reference Info */}
            <View style={styles.completeRefBox}>
              <View style={{ flex: 1 }}>
                <Text style={styles.completeRefLabel}>ARRIVAL WET WEIGHT</Text>
                <Text style={styles.completeRefVal}>{data?.raw_weight || 0} kg</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.completeRefLabel}>ARRIVAL BAGS</Text>
                <Text style={styles.completeRefVal}>{data?.bags || 0} Bags</Text>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 320 }}>
              <Text style={styles.modalLabel}>Processed Dry Weight (KG) *</Text>
              <TextInput
                testID="complete-dry-weight"
                style={styles.modalInput}
                value={compDryWeight}
                onChangeText={setCompDryWeight}
                keyboardType="decimal-pad"
                placeholder="e.g. 112.5"
                placeholderTextColor={colors.textLight}
              />

              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Padi Weight (1L Wt)</Text>
                  <TextInput
                    testID="complete-padi-weight"
                    style={styles.modalInput}
                    value={compPadiWeight}
                    onChangeText={setCompPadiWeight}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 5.2"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalLabel}>Dry Bags</Text>
                  <TextInput
                    testID="complete-bags"
                    style={styles.modalInput}
                    value={compBags}
                    onChangeText={setCompBags}
                    keyboardType="number-pad"
                    placeholder="e.g. 2"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
              </View>

              {/* Live Calculation Preview */}
              {parseFloat(compDryWeight || "0") > 0 && (() => {
                const wet = data?.raw_weight || 0;
                const dry = parseFloat(compDryWeight || "0");
                const loss = Math.max(0, wet - dry);
                const lossPct = wet > 0 ? ((loss / wet) * 100).toFixed(1) : "0.0";
                const ratio = dry > 0 ? (wet / dry).toFixed(1) : "0.0";
                const padiVal = parseFloat(compPadiWeight || "0");
                return (
                  <View style={styles.completeCalcBox}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                      <Text style={styles.completeCalcLabel}>Processed Dry Output:</Text>
                      <Text style={styles.completeCalcVal}>{dry.toFixed(2)} kg</Text>
                    </View>
                    {padiVal > 0 && (
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                        <Text style={styles.completeCalcLabel}>Padi Weight (1L Density):</Text>
                        <Text style={[styles.completeCalcVal, { color: colors.textMuted }]}>{padiVal.toFixed(2)} (Ref)</Text>
                      </View>
                    )}
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                      <Text style={styles.completeCalcLabel}>Weight Loss (Moisture):</Text>
                      <Text style={[styles.completeCalcVal, { color: colors.warning }]}>
                        {loss.toFixed(2)} kg ({lossPct}%)
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={styles.completeCalcLabel}>Wet to Dry Ratio:</Text>
                      <Text style={[styles.completeCalcVal, { color: "#2E7D32" }]}>{ratio}</Text>
                    </View>
                  </View>
                );
              })()}
            </ScrollView>

            <View style={[styles.modalButtons, { marginTop: spacing.md }]}>
              <TouchableOpacity
                style={[styles.modalBtn, { borderColor: colors.border, borderWidth: 1 }]}
                onPress={() => setCompleteOpen(false)}
              >
                <Text style={{ color: colors.textMuted, fontWeight: "700" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: colors.primary }]}
                onPress={handleCompleteSubmit}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>Complete & Notify</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* View QR Code Modal */}
      <Modal visible={qrModalOpen} transparent animationType="fade" onRequestClose={() => setQrModalOpen(false)}>
        <View style={styles.modalBg}>
          <View style={[styles.modalContent, { alignItems: "center", paddingVertical: 24 }]}>
            <View style={styles.qrModalHeader}>
              <Text style={styles.qrModalTitle}>Batch QR Tag</Text>
              <TouchableOpacity onPress={() => setQrModalOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <View style={styles.qrBox}>
              <QRCode value={data.qr_code || data.id} size={180} color={colors.text} backgroundColor="#fff" />
            </View>

            <Text style={styles.batchNo}>{data.batch_no}</Text>
            <Text style={styles.receipt}>Receipt: {data.receipt_no}</Text>

            <TouchableOpacity
              style={styles.qrCloseBtn}
              onPress={() => setQrModalOpen(false)}
            >
              <Text style={styles.qrCloseBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {/* Compact Batch Header with View QR Code Button */}
        <View style={styles.compactHero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.batchNoLarge}>{data.batch_no}</Text>
            <Text style={styles.receiptSmall}>Receipt: {data.receipt_no}</Text>
          </View>

          <TouchableOpacity
            style={styles.qrPillBtn}
            onPress={() => setQrModalOpen(true)}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons name="qrcode-scan" size={16} color={colors.primary} />
            <Text style={styles.qrPillBtnText}>View QR Code</Text>
          </TouchableOpacity>
        </View>

        {/* Multi-Dryer Split Batches */}
        {data.sibling_batches && data.sibling_batches.length > 1 && (
          <View style={styles.siblingCard}>
            <View style={styles.siblingHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <MaterialCommunityIcons name="call-split" size={18} color={colors.primary} />
                <Text style={styles.siblingTitle}>Multi-Dryer Split Arrival</Text>
              </View>
              <Text style={styles.siblingTotalWeight}>Arrival Total: {data.total_arrival_weight} KG</Text>
            </View>
            <Text style={styles.siblingSubtitle}>
              This arrival is split across {data.sibling_batches.length} dryer loads. Tap any lot to view or edit:
            </Text>
            <View style={styles.siblingList}>
              {data.sibling_batches.map((sb: any) => {
                const isCurrent = sb.id === data.id;
                return (
                  <TouchableOpacity
                    key={sb.id}
                    disabled={isCurrent}
                    onPress={() => router.push(`/batch/${sb.id}`)}
                    style={[styles.siblingItem, isCurrent && styles.siblingItemActive]}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Text style={[styles.siblingBatchNo, isCurrent && { color: colors.primary }]}>{sb.batch_no}</Text>
                        {isCurrent && (
                          <View style={styles.currentBadge}>
                            <Text style={styles.currentBadgeText}>THIS LOT</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.siblingMeta}>
                        {sb.machine_name || "Unassigned"} • {sb.status}
                      </Text>
                    </View>
                    <Text style={[styles.siblingWeight, isCurrent && { color: colors.primary }]}>
                      {sb.raw_weight} kg
                    </Text>
                    {!isCurrent && (
                      <MaterialCommunityIcons name="chevron-right" size={16} color={colors.textLight} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Timeline */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Progress</Text>
          {FLOW.map((s, i) => (
            <View key={s} style={styles.timelineRow}>
              <View style={styles.timelineCol}>
                <View style={[styles.tlDot, i <= currentIdx && { backgroundColor: colors.primary }]}>
                  {i <= currentIdx ? <MaterialCommunityIcons name="check" size={12} color="#fff" /> : null}
                </View>
                {i < FLOW.length - 1 ? <View style={[styles.tlLine, i < currentIdx && { backgroundColor: colors.primary }]} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: i < FLOW.length - 1 ? spacing.md : 0 }}>
                <Text style={[styles.tlText, i === currentIdx && { color: colors.primary, fontWeight: "800" }]}>{s}</Text>
                {data.status_history?.filter((h: any) => h.status === s)[0] ? (
                  <Text style={styles.tlTime}>
                    {new Date(data.status_history.filter((h: any) => h.status === s)[0].at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>

        {/* Details */}
        <View style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm }}>
            <Text style={styles.sectionTitle}>Details</Text>
            <View style={styles.arrivalBadge}>
              <MaterialCommunityIcons name="calendar-month-outline" size={13} color="#166534" />
              <Text style={styles.arrivalBadgeText}>{fmtDate(data.arrival_date || data.created_at)}</Text>
            </View>
          </View>
          <Row
            label="Customer"
            value={data.customer?.name || "-"}
            sub={data.customer?.mobile}
            onPress={() => (data.customer_id || data.customer?.id) ? router.push(`/customer/${data.customer_id || data.customer?.id}`) : undefined}
          />
          {data.received_from && data.received_from !== data.customer?.name ? (
            <Row label="Received From" value={data.received_from} />
          ) : null}
          <Row label="Arrival Date" value={fmtDate(data.arrival_date || data.created_at)} bold />
          <Row label="Product" value={data.product?.name || "-"} />
          <Row label="Machine" value={data.machine?.name || "-"} />
          {data.processing_started_at ? (
            <Row label="Processing Started" value={fmtDateTime(data.processing_started_at)} />
          ) : null}
          {data.processing_ended_at ? (
            <Row label="Processing Completed" value={fmtDateTime(data.processing_ended_at)} />
          ) : null}
          {(data.delivered_at || data.delivery?.delivery_date) ? (
            <Row label="Delivered At" value={fmtDateTime(data.delivered_at || data.delivery?.delivery_date)} />
          ) : null}
          <Row label="Raw Weight" value={`${data.raw_weight} kg`} />
          {data.actual_dry_weight ? (
            <>
              <Row label="Actual Dry Weight" value={`${data.actual_dry_weight} kg`} />
              {data.padi_weight != null && Number(data.padi_weight) > 0 ? (
                <Row label="Padi Weight (1L Wt)" value={`${data.padi_weight}`} />
              ) : null}
              <Row
                label="Weight Loss"
                value={`${data.weight_loss != null ? data.weight_loss : Math.max(0, data.raw_weight - Number(data.actual_dry_weight))} kg (${data.raw_weight > 0 ? (((data.raw_weight - Number(data.actual_dry_weight)) / data.raw_weight) * 100).toFixed(1) : "0"}%)`}
              />
            </>
          ) : null}
          {data.moisture && data.moisture > 0 ? (
            <Row label="Moisture" value={`${data.moisture}%`} />
          ) : null}
          <Row
            label="Bags"
            value={
              data.bags
                ? data.bag_weight && data.bag_weight > 0
                  ? `${data.bags} Bags (${data.bag_weight} kg/bag)`
                  : `${data.bags} Bags`
                : "-"
            }
          />
          {data.processed_bags != null && Number(data.processed_bags) > 0 ? (
            <Row label="Processed Dry Bags" value={`${data.processed_bags} Bags`} />
          ) : null}
        </View>

        {/* Bill */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Billing</Text>
          <Row label="Rate per kg" value={`₹${data.rate_per_kg}`} />
          <Row label="Loading" value={`₹${data.loading_charges || 0}`} />
          <Row label="Discount" value={`₹${data.discount || 0}`} />
          <View style={styles.hr} />
          <Row label="Bill Amount" value={`₹${(data.bill_amount || 0).toFixed(2)}`} bold />
          <Row label="Paid" value={`₹${(data.total_paid || 0).toFixed(2)}`} />
          <Row label="Balance" value={`₹${(data.balance_amount || 0).toFixed(2)}`} accent bold />

          <TouchableOpacity testID="batch-collect-payment" style={styles.payBtn} onPress={() => router.push(`/payment/${id}`)}>
            <MaterialCommunityIcons name="cash-plus" size={18} color="#fff" />
            <Text style={styles.payBtnText}>Collect Payment</Text>
          </TouchableOpacity>
        </View>

        {/* Payments */}
        {(data.payments || []).length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Payment History</Text>
            {data.payments.map((p: any) => (
              <View key={p.id} style={styles.payRow}>
                <View style={[styles.payIcon, { backgroundColor: colors.primary50 }]}>
                  <MaterialCommunityIcons name="cash" size={16} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.payAmount}>₹{p.amount.toFixed(2)}</Text>
                  <Text style={styles.payMeta}>{p.mode} · {new Date(p.created_at).toLocaleDateString("en-IN")} {p.remarks ? `· ${p.remarks}` : ""}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {data.remarks ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Remarks</Text>
            <Text style={styles.remarks}>{data.remarks}</Text>
          </View>
        ) : null}

        {/* User Activity & Audit History */}
        <View style={styles.card}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.md }}>
            <MaterialCommunityIcons name="history" size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>User Activity</Text>
          </View>
          
          <View style={{ gap: 12 }}>
            {/* Created */}
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <View style={[styles.activityDot, { backgroundColor: "#2E7D32" }]}>
                <MaterialCommunityIcons name="plus" size={12} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Created Arrival</Text>
                <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                  By <Text style={{ fontWeight: "700", color: colors.text }}>{data.created_by_user?.name || "System User"}</Text>
                  {data.created_by_user?.role ? ` (${data.created_by_user.role})` : ""}
                </Text>
                <Text style={{ fontSize: 11, color: colors.textLight, marginTop: 2 }}>
                  {formatActivityDate(data.created_at)}
                </Text>
              </View>
            </View>

            {/* Modified */}
            {data.updated_at && data.updated_at !== data.created_at && (
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                <View style={[styles.activityDot, { backgroundColor: "#1565C0" }]}>
                  <MaterialCommunityIcons name="pencil" size={12} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Last Modified</Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                    By <Text style={{ fontWeight: "700", color: colors.text }}>{data.updated_by_user?.name || data.created_by_user?.name || "User"}</Text>
                    {data.updated_by_user?.role ? ` (${data.updated_by_user.role})` : ""}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textLight, marginTop: 2 }}>
                    {formatActivityDate(data.updated_at)}
                  </Text>
                </View>
              </View>
            )}

            {/* Delivered */}
            {data.delivered_at && (
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                <View style={[styles.activityDot, { backgroundColor: "#7B1FA2" }]}>
                  <MaterialCommunityIcons name="truck-check" size={12} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>Delivered</Text>
                  <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                    Received by: <Text style={{ fontWeight: "700", color: colors.text }}>{data.received_by || data.delivery?.received_by_phone || data.customer?.name || "Customer"}</Text>
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.textLight, marginTop: 2 }}>
                    {formatActivityDate(data.delivered_at)}
                  </Text>
                </View>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {data.status !== "Delivered" ? (
        <View style={styles.footer}>
          <Button
            testID="batch-advance-status"
            title={data.status === "Completed" ? "Mark Delivered" : `Mark ${FLOW[currentIdx + 1]}`}
            onPress={advance}
            loading={updating}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function formatActivityDate(dtStr?: string) {
  if (!dtStr) return "";
  try {
    const d = new Date(dtStr);
    return d.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    });
  } catch {
    return dtStr;
  }
}

function Row({ label, value, sub, bold, accent, onPress }: { label: string; value: string; sub?: string; bold?: boolean; accent?: boolean; onPress?: () => void }) {
  const content = (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.rowValue, bold && { fontWeight: "800", fontSize: 15 }, accent && { color: colors.accent }, onPress && { color: colors.primary, textDecorationLine: "underline" }]}>{value}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
    </View>
  );
  if (onPress) {
    return <TouchableOpacity onPress={onPress} activeOpacity={0.7}>{content}</TouchableOpacity>;
  }
  return content;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.md },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  headerWhatsAppBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#25D366",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  headerWhatsAppText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#fff",
  },
  headerEditBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: `${colors.primary}18`,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  headerEditText: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.primary,
  },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.text, textAlign: "center" },
  compactHero: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    backgroundColor: colors.card,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    borderRadius: radius.xl,
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  batchNoLarge: {
    fontSize: 18,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
  },
  receiptSmall: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  qrPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: `${colors.primary}12`,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: `${colors.primary}30`,
  },
  qrPillBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primary,
  },
  qrModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    marginBottom: spacing.lg,
  },
  qrModalTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  qrCloseBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  qrCloseBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  hero: { alignItems: "center", padding: spacing.xl, gap: 4 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center", padding: spacing.xl },
  modalContent: { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.xl, width: "100%", ...shadow.card },
  modalTitle: { fontSize: 18, fontWeight: "800", color: colors.text, marginBottom: spacing.md },
  completeRefBox: {
    flexDirection: "row",
    backgroundColor: `${colors.primary}12`,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: `${colors.primary}25`,
    marginBottom: spacing.md,
  },
  completeRefLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: colors.primaryDark,
    letterSpacing: 0.5,
  },
  completeRefVal: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
    marginTop: 2,
  },
  completeCalcBox: {
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: spacing.md,
  },
  completeCalcLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textMuted,
  },
  completeCalcVal: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
  },
  modalLabel: { fontSize: 11, fontWeight: "800", color: colors.textMuted, marginBottom: 6, letterSpacing: 0.3, textTransform: "uppercase" },
  modalInput: { backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.text, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg },
  waCheckboxCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0FDF4",
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  waCheckboxTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#166534",
  },
  waCheckboxSub: {
    fontSize: 11,
    color: "#15803D",
    marginTop: 2,
  },
  waOptOutBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: `${colors.border}40`,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: spacing.md,
  },
  waOptOutNotice: {
    fontSize: 12,
    color: colors.textLight,
  },
  modalButtons: { flexDirection: "row", gap: spacing.md },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  qrBox: { padding: spacing.md, backgroundColor: "#fff", borderRadius: radius.xl, ...shadow.card },
  batchNo: { fontSize: 20, fontWeight: "800", color: colors.text, marginTop: spacing.md, letterSpacing: -0.3 },
  receipt: { fontSize: 12, color: colors.textMuted },
  card: { marginHorizontal: spacing.xl, backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, marginBottom: spacing.md, ...shadow.card },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: colors.text, marginBottom: spacing.md },
  timelineRow: { flexDirection: "row", gap: spacing.md },
  timelineCol: { alignItems: "center", width: 20 },
  tlDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.border, alignItems: "center", justifyContent: "center" },
  tlLine: { width: 2, flex: 1, backgroundColor: colors.border, marginVertical: 2 },
  tlText: { fontSize: 14, color: colors.text, fontWeight: "600" },
  tlTime: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  rowLabel: { fontSize: 13, color: colors.textMuted, fontWeight: "500" },
  rowValue: { fontSize: 14, color: colors.text, fontWeight: "600" },
  rowSub: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  payBtn: { marginTop: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 10 },
  payBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  payRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.sm },
  payIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  payAmount: { fontSize: 15, fontWeight: "800", color: colors.text },
  payMeta: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  remarks: { fontSize: 14, color: colors.text, lineHeight: 20 },
  footer: { padding: spacing.lg, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border },
  errorContainer: { flex: 1, justifyContent: "center", alignItems: "center", padding: spacing.xl, gap: spacing.md },
  errorText: { fontSize: 16, color: colors.textMuted, textAlign: "center", fontWeight: "600" },
  errorBtn: { paddingHorizontal: 20, paddingVertical: 10, backgroundColor: colors.primary, borderRadius: radius.pill },
  errorBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  siblingCard: {
    marginHorizontal: spacing.xl,
    backgroundColor: "#F0FDF4",
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    ...shadow.sm,
  },
  siblingHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  siblingTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#166534",
  },
  siblingTotalWeight: {
    fontSize: 13,
    fontWeight: "900",
    color: "#166534",
  },
  siblingSubtitle: {
    fontSize: 11,
    color: "#15803D",
    marginBottom: spacing.sm,
  },
  siblingList: {
    gap: 6,
  },
  siblingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  siblingItemActive: {
    backgroundColor: "#DCFCE7",
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  siblingBatchNo: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
  },
  currentBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  currentBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#fff",
  },
  siblingMeta: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  siblingWeight: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    marginRight: 4,
  },
  pillOption: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pillOptionText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text,
  },
  pillOptionTextActive: {
    color: "#fff",
  },
  arrivalBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "#86EFAC",
  },
  arrivalBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#166534",
  },
  activityDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  yieldEditSection: {
    backgroundColor: "#F4FBF6",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  yieldEditTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#166534",
  },
  deletedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FEF2F2",
    borderBottomWidth: 1,
    borderBottomColor: "#FECACA",
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  deletedBannerTitle: { fontSize: 13, fontWeight: "800", color: "#991B1B" },
  deletedBannerSub: { fontSize: 11.5, color: "#B91C1C", marginTop: 2 },
  deletedRestoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.md,
  },
  deletedRestoreBtnText: { fontSize: 12, fontWeight: "800", color: "#fff" },
  deleteHintText: {
    fontSize: 12.5,
    color: colors.textMuted,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  deleteModalCancelBtn: {
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteModalCancelText: { fontSize: 13.5, fontWeight: "700", color: colors.textMuted },
  deleteModalConfirmBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.danger,
  },
  deleteModalConfirmText: { fontSize: 13.5, fontWeight: "800", color: "#fff" },
});
