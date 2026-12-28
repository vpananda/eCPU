import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { api } from "@/src/api";
import { useToast } from "@/src/components/Toast";
import Calendar from "@/src/components/Calendar";
import { colors, radius, shadow, spacing } from "@/src/theme";
import { openWhatsApp } from "@/src/utils/notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type StatementFilterMode = "weekly" | "all" | "custom" | "pending";

function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getLastNDaysRange(days: number): { start: string; end: string } {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - Math.max(0, days - 1));
  return { start: toLocalISO(start), end: toLocalISO(end) };
}

function getMonthRange(offsetMonths: number): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end =
    offsetMonths === 0
      ? now
      : new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  return { start: toLocalISO(start), end: toLocalISO(end) };
}

function fmtRangeDate(iso: string): string {
  if (!iso || iso.length < 10) return iso || "-";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "2-digit" });
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface BatchItem {
  sl_no: number;
  batch_id: string;
  batch_no: string;
  date_str: string;
  arrival_date?: string;
  raw_weight: number;
  actual_dry_weight?: number | null;
  ratio?: number | null;
  padi_weight?: number | null;
  rate_per_kg: number;
  bill_amount: number;
  status: string;
}

interface StatementSummary {
  total_lots: number;
  total_wet_arrival: number;
  total_processed_dry: number;
  processed_wet?: number;
  overall_ratio?: number;
  avg_padi_weight: number;
  drying_count: number;
  ready_count: number;
  delivered_count: number;
  total_billed: number;
  total_paid: number;
  balance_due: number;
}

interface CustomerWeeklyStatementModalProps {
  visible: boolean;
  onClose: () => void;
  customerId: string | null;
  customerName?: string;
  customerMobile?: string;
  branchId?: string | null;
  branchName?: string;
}

export default function CustomerWeeklyStatementModal({
  visible,
  onClose,
  customerId,
  customerName,
  customerMobile,
  branchId,
  branchName,
}: CustomerWeeklyStatementModalProps) {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendingServer, setSendingServer] = useState(false);
  const [filterMode, setFilterMode] = useState<StatementFilterMode>("weekly");
  const [startDate, setStartDate] = useState<string>(() => getLastNDaysRange(7).start);
  const [endDate, setEndDate] = useState<string>(() => getLastNDaysRange(7).end);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<string>(() => getLastNDaysRange(7).start);
  const [draftEnd, setDraftEnd] = useState<string>(() => getLastNDaysRange(7).end);
  const [data, setData] = useState<{
    customer: any;
    period?: { start_date?: string | null; end_date?: string | null; label?: string | null };
    batches: BatchItem[];
    summary: StatementSummary;
    whatsapp_message: string;
  } | null>(null);

  // Reset to Weekly (7 Days) default whenever modal closes so next open starts fresh without double-fetching
  useEffect(() => {
    if (!visible) {
      const wk = getLastNDaysRange(7);
      setFilterMode("weekly");
      setStartDate(wk.start);
      setEndDate(wk.end);
      setDraftStart(wk.start);
      setDraftEnd(wk.end);
      setData(null);
      setPickerOpen(false);
    }
  }, [visible]);

  const loadStatement = useCallback(async () => {
    if (!customerId) return;
    try {
      setLoading(true);
      setError(null);
      const qs = new URLSearchParams();
      if (branchId) qs.set("branch_id", branchId);
      if (filterMode === "pending") {
        qs.set("only_pending", "true");
      } else if (filterMode === "all") {
        qs.set("only_pending", "false");
        qs.set("days", "0");
      } else {
        qs.set("only_pending", "false");
        if (startDate) qs.set("start_date", startDate);
        if (endDate) qs.set("end_date", endDate);
      }

      const res = await api<any>(`/customers/${customerId}/weekly-statement?${qs.toString()}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || "Failed to load customer statement");
      toast.show(e?.message || "Failed to load statement", "error");
    } finally {
      setLoading(false);
    }
  }, [customerId, branchId, filterMode, startDate, endDate, toast]);

  useEffect(() => {
    if (visible && customerId) {
      loadStatement();
    }
  }, [visible, customerId, loadStatement]);

  const handleSelectWeekly = () => {
    const wk = getLastNDaysRange(7);
    setFilterMode("weekly");
    setStartDate(wk.start);
    setEndDate(wk.end);
  };

  const handleOpenCustomPicker = () => {
    setDraftStart(startDate || getLastNDaysRange(7).start);
    setDraftEnd(endDate || getLastNDaysRange(7).end);
    setPickerOpen(true);
  };

  const handleApplyCustomRange = () => {
    const s = draftStart.trim();
    const e = (draftEnd.trim() || s);
    if (!ISO_DATE_RE.test(s) || !ISO_DATE_RE.test(e)) {
      return toast.show("Please pick or enter valid dates (YYYY-MM-DD)", "error");
    }
    const [finalStart, finalEnd] = s <= e ? [s, e] : [e, s];
    setStartDate(finalStart);
    setEndDate(finalEnd);
    setFilterMode("custom");
    setPickerOpen(false);
  };

  const applyQuickPreset = (start: string, end: string, mode: StatementFilterMode = "custom") => {
    setDraftStart(start);
    setDraftEnd(end);
    setStartDate(start);
    setEndDate(end);
    setFilterMode(mode);
    setPickerOpen(false);
  };

  const handleSendWhatsApp = async () => {
    if (!data?.whatsapp_message) return;
    const phone = data.customer?.mobile || customerMobile;
    if (!phone) {
      return toast.show("Customer has no phone number", "error");
    }
    const ok = await openWhatsApp(phone, data.whatsapp_message);
    if (ok) {
      toast.show("WhatsApp opened with weekly statement!");
    } else {
      toast.show("Could not open WhatsApp", "error");
    }
  };

  const handleSendServer = async () => {
    if (!customerId) return;
    try {
      setSendingServer(true);
      const res = await api<any>(`/customers/${customerId}/send-weekly-statement`, {
        method: "POST",
      });
      if (res?.sent_via === "whatsapp_cloud_api") {
        toast.show("Weekly statement sent directly via WhatsApp Cloud API!");
      } else {
        toast.show("Statement prepared. Tap 'Send via WhatsApp' to deliver.", "info");
      }
    } catch (e: any) {
      toast.show(e?.message || "Could not dispatch statement from server", "error");
    } finally {
      setSendingServer(false);
    }
  };

  const handleCopyText = async () => {
    if (!data?.whatsapp_message) return;
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(data.whatsapp_message);
      toast.show("Statement copied to clipboard!");
    } else {
      toast.show("Table message ready to share!");
    }
  };

  if (!visible) return null;

  const batches = data?.batches || [];
  const summary = data?.summary;
  const custName = data?.customer?.name || customerName || "Customer";
  const custPhone = data?.customer?.mobile || customerMobile || "";
  const bName = data?.customer?.branch_name || branchName || "Factory";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => (pickerOpen ? setPickerOpen(false) : onClose())}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <MaterialCommunityIcons name="table-large" size={20} color={colors.primary} />
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {filterMode === "weekly" ? "Weekly Customer Statement" : "Customer Statement"}
                </Text>
              </View>
              <Text style={styles.headerSub}>
                {custName} · {custPhone || "No Mobile"} · {bName}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {data && (
                <TouchableOpacity
                  onPress={handleSendWhatsApp}
                  style={styles.headerWaBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="whatsapp" size={16} color="#fff" />
                  <Text style={styles.headerWaBtnText}>Send</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Scope Filter Tabs */}
          <View style={styles.filterBar}>
            <TouchableOpacity
              style={[styles.filterChip, filterMode === "weekly" && styles.filterChipActive]}
              onPress={handleSelectWeekly}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterChipText, filterMode === "weekly" && styles.filterChipTextActive]} numberOfLines={1}>
                Weekly (7D)
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterChip, filterMode === "all" && styles.filterChipActive]}
              onPress={() => setFilterMode("all")}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterChipText, filterMode === "all" && styles.filterChipTextActive]} numberOfLines={1}>
                All Arrivals
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterChip, filterMode === "custom" && styles.filterChipActive]}
              onPress={handleOpenCustomPicker}
              activeOpacity={0.8}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <MaterialCommunityIcons
                  name="calendar-range"
                  size={12}
                  color={filterMode === "custom" ? "#fff" : colors.textMuted}
                />
                <Text style={[styles.filterChipText, filterMode === "custom" && styles.filterChipTextActive]} numberOfLines={1}>
                  Custom
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterChip, filterMode === "pending" && styles.filterChipActive]}
              onPress={() => setFilterMode("pending")}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterChipText, filterMode === "pending" && styles.filterChipTextActive]} numberOfLines={1}>
                Pending
              </Text>
            </TouchableOpacity>
          </View>

          {/* Active Date Range Bar */}
          {filterMode !== "pending" && (
            <TouchableOpacity
              style={styles.dateStrip}
              onPress={handleOpenCustomPicker}
              activeOpacity={0.75}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                <MaterialCommunityIcons name="calendar-month-outline" size={16} color={colors.primary} />
                <Text style={styles.dateStripText} numberOfLines={1}>
                  {filterMode === "all"
                    ? "All Arrivals (From Day 1)"
                    : `${fmtRangeDate(startDate)}  →  ${fmtRangeDate(endDate)}`}
                </Text>
              </View>
              <View style={styles.changeDateBtn}>
                <MaterialCommunityIcons name="pencil-outline" size={12} color={colors.primaryDark} />
                <Text style={styles.changeDateBtnText}>
                  {filterMode === "all" ? "Custom Range" : "Change"}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>Generating customer ledger statement...</Text>
            </View>
          ) : error ? (
            <View style={styles.errorWrap}>
              <MaterialCommunityIcons name="alert-circle-outline" size={42} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={loadStatement}>
                <MaterialCommunityIcons name="refresh" size={16} color="#fff" />
                <Text style={styles.retryBtnText}>Retry Loading</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView style={styles.bodyScroll} contentContainerStyle={{ paddingBottom: 24 }}>
              {/* Tabular Column Table */}
              <View style={styles.tableCard}>
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { width: 28 }]}>Sl</Text>
                  <Text style={[styles.th, { width: 62 }]}>Date</Text>
                  <Text style={[styles.th, { width: 54, textAlign: "right" }]}>Arrival</Text>
                  <Text style={[styles.th, { width: 54, textAlign: "right" }]}>Process</Text>
                  <Text style={[styles.th, { width: 44, textAlign: "right" }]}>Ratio</Text>
                  <Text style={[styles.th, { width: 40, textAlign: "right" }]}>Padi</Text>
                  <Text style={[styles.th, { flex: 1, textAlign: "right" }]}>Amount</Text>
                </View>

                {batches.length === 0 ? (
                  <View style={styles.emptyTable}>
                    <Text style={styles.emptyTableText}>No batches found for this filter criteria.</Text>
                  </View>
                ) : (
                  batches.map((b, idx) => {
                    const isEven = idx % 2 === 0;
                    const isDrying = b.status === "In Queue" || b.status === "Drying" || b.status === "Received" || b.status === "Loaded";
                    const isDelivered = b.status === "Delivered";
                    const calcRatio =
                      b.ratio != null
                        ? Number(b.ratio).toFixed(2)
                        : b.actual_dry_weight && b.actual_dry_weight > 0 && b.raw_weight > 0
                        ? (b.raw_weight / b.actual_dry_weight).toFixed(2)
                        : null;

                    return (
                      <View key={b.batch_id || idx} style={[styles.tr, isEven && styles.trEven]}>
                        <Text style={[styles.td, { width: 28, fontWeight: "700" }]}>
                          {String(idx + 1).padStart(2, "0")}
                        </Text>
                        <Text style={[styles.td, { width: 62, fontSize: 11 }]}>
                          {b.date_str || " - "}
                        </Text>
                        <Text style={[styles.td, { width: 54, textAlign: "right", fontWeight: "700" }]}>
                          {b.raw_weight} <Text style={styles.unit}>kg</Text>
                        </Text>
                        <Text
                          style={[
                            styles.td,
                            {
                              width: 54,
                              textAlign: "right",
                              color: isDrying ? "#D97706" : colors.primary,
                              fontWeight: "700",
                            },
                          ]}
                        >
                          {isDrying ? "Drying" : b.actual_dry_weight ? `${b.actual_dry_weight} kg` : "-"}
                        </Text>
                        <Text
                          style={[
                            styles.td,
                            {
                              width: 44,
                              textAlign: "right",
                              color: calcRatio ? colors.primaryDark : colors.textMuted,
                              fontWeight: "700",
                            },
                          ]}
                        >
                          {calcRatio ? calcRatio : "-"}
                        </Text>
                        <Text style={[styles.td, { width: 40, textAlign: "right", color: colors.textMuted }]}>
                          {b.padi_weight ? Math.round(b.padi_weight) : "-"}
                        </Text>
                        <Text style={[styles.td, { flex: 1, textAlign: "right", fontWeight: "700" }]}>
                          {b.bill_amount > 0 ? `₹${Math.round(b.bill_amount).toLocaleString("en-IN")}` : "-"}
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>

              {/* Summary Stats Grid */}
              {summary && (
                <View style={styles.summaryCard}>
                  <View style={styles.summaryRow}>
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Total Wet Arrival</Text>
                      <Text style={styles.summaryVal}>
                        {summary.total_wet_arrival.toLocaleString("en-IN", { maximumFractionDigits: 1 })} kg
                      </Text>
                      <Text style={styles.summarySub}>{summary.total_lots} Lots Received</Text>
                    </View>
                    <View style={styles.summaryDivider} />
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Processed Dry</Text>
                      <Text style={[styles.summaryVal, { color: colors.primary }]}>
                        {summary.total_processed_dry.toLocaleString("en-IN", { maximumFractionDigits: 1 })} kg
                      </Text>
                      <Text style={styles.summarySub}>
                        {summary.ready_count} Ready · {summary.drying_count} Drying
                        {summary.delivered_count > 0 ? ` · ${summary.delivered_count} Deliv` : ""}
                      </Text>
                    </View>
                  </View>

                  {/* Ratio & Quality Metric Row */}
                  <View style={[styles.summaryRow, { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: "#BBF7D0" }]}>
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Overall Ratio (Wet:Dry)</Text>
                      <Text style={[styles.summaryVal, { color: colors.primaryDark }]}>
                        {(summary.overall_ratio != null && summary.overall_ratio > 0)
                          ? `${Number(summary.overall_ratio).toFixed(2)} : 1`
                          : summary.total_processed_dry > 0
                          ? `${((summary.processed_wet || summary.total_wet_arrival) / summary.total_processed_dry).toFixed(2)} : 1`
                          : "-"}
                      </Text>
                      <Text style={styles.summarySub}>
                        {summary.processed_wet
                          ? `${summary.processed_wet.toLocaleString("en-IN", { maximumFractionDigits: 1 })} kg processed`
                          : `${summary.ready_count} lots dried`}
                      </Text>
                    </View>
                    <View style={styles.summaryDivider} />
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Avg Padi Weight</Text>
                      <Text style={styles.summaryVal}>
                        {summary.avg_padi_weight ? `${Math.round(summary.avg_padi_weight)} g/L` : "-"}
                      </Text>
                      <Text style={styles.summarySub}>Bulk Density</Text>
                    </View>
                  </View>

                  <View style={[styles.summaryRow, { marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: "#BBF7D0" }]}>
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Total Charges</Text>
                      <Text style={styles.summaryVal}>₹{summary.total_billed.toLocaleString("en-IN")}</Text>
                      <Text style={styles.summarySub}>Paid: ₹{summary.total_paid.toLocaleString("en-IN")}</Text>
                    </View>
                    <View style={styles.summaryDivider} />
                    <View style={styles.summaryCol}>
                      <Text style={styles.summaryLabel}>Pending Balance</Text>
                      <Text
                        style={[
                          styles.summaryVal,
                          { color: summary.balance_due > 0 ? colors.danger : colors.primary },
                        ]}
                      >
                        ₹{summary.balance_due.toLocaleString("en-IN")}
                      </Text>
                      <Text style={styles.summarySub}>
                        {summary.balance_due > 0 ? "Payment Outstanding" : "Fully Settled ✓"}
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {/* WhatsApp Monospace Message Preview */}
              <View style={styles.previewBox}>
                <View style={styles.previewHeader}>
                  <MaterialCommunityIcons name="whatsapp" size={16} color="#25D366" />
                  <Text style={styles.previewTitle}>WhatsApp Formatted Table Preview</Text>
                </View>
                <Text style={styles.previewText} selectable>
                  {data?.whatsapp_message || "No preview available"}
                </Text>
              </View>
            </ScrollView>
          )}

          {/* Action Footer */}
          <View
            style={[
              styles.footer,
              {
                paddingBottom: Math.max(
                  Platform.OS === "android" ? 36 : 16,
                  (insets.bottom || 0) + 16
                ),
              },
            ]}
          >
            <TouchableOpacity
              style={styles.whatsAppBtn}
              onPress={handleSendWhatsApp}
              disabled={loading || !data}
              activeOpacity={0.85}
            >
              <MaterialCommunityIcons name="whatsapp" size={18} color="#fff" />
              <Text style={styles.whatsAppBtnText}>Send on WhatsApp</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.copyBtn}
              onPress={handleCopyText}
              disabled={loading || !data}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="content-copy" size={16} color={colors.primary} />
              <Text style={styles.copyBtnText}>Copy</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Custom Date Range Picker Overlay (non-nested inside Modal for Android/iOS reliability) */}
      {pickerOpen && (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.dateModalOverlay}
        >
          <View style={styles.dateModalSheet}>
            <View style={styles.pickerHandle} />
            <View style={styles.dateModalHeader}>
              <Text style={styles.dateModalTitle}>Select Arrival Date Range</Text>
              <TouchableOpacity onPress={() => setPickerOpen(false)} style={styles.closeBtn}>
                <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              {/* Quick Presets */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.presetRow}
              >
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    setFilterMode("all");
                    setPickerOpen(false);
                  }}
                >
                  <Text style={styles.presetChipText}>All Arrivals (Day 1)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    const r = getLastNDaysRange(7);
                    applyQuickPreset(r.start, r.end, "weekly");
                  }}
                >
                  <Text style={styles.presetChipText}>Last 7 Days</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    const r = getLastNDaysRange(14);
                    applyQuickPreset(r.start, r.end, "custom");
                  }}
                >
                  <Text style={styles.presetChipText}>Last 14 Days</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    const r = getLastNDaysRange(30);
                    applyQuickPreset(r.start, r.end, "custom");
                  }}
                >
                  <Text style={styles.presetChipText}>Last 30 Days</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    const r = getMonthRange(0);
                    applyQuickPreset(r.start, r.end, "custom");
                  }}
                >
                  <Text style={styles.presetChipText}>This Month</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => {
                    const r = getMonthRange(-1);
                    applyQuickPreset(r.start, r.end, "custom");
                  }}
                >
                  <Text style={styles.presetChipText}>Last Month</Text>
                </TouchableOpacity>
              </ScrollView>

              <Calendar
                startDate={draftStart}
                endDate={draftEnd}
                onSelectRange={(s, e) => {
                  setDraftStart(s);
                  setDraftEnd(e);
                }}
              />

              <View style={styles.dateInputRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.dateInputLabel}>From Date</Text>
                  <TextInput
                    style={styles.dateInput}
                    value={draftStart}
                    onChangeText={setDraftStart}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
                <MaterialCommunityIcons
                  name="arrow-right"
                  size={18}
                  color={colors.textMuted}
                  style={{ marginTop: 20 }}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.dateInputLabel}>To Date</Text>
                  <TextInput
                    style={styles.dateInput}
                    value={draftEnd}
                    onChangeText={setDraftEnd}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textLight}
                  />
                </View>
              </View>
            </ScrollView>

            <View
              style={[
                styles.dateModalActions,
                { paddingBottom: Math.max(Platform.OS === "android" ? 20 : 8, insets.bottom || 0) },
              ]}
            >
              <TouchableOpacity
                style={styles.dateCancelBtn}
                onPress={() => setPickerOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.dateCancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dateApplyBtn}
                onPress={handleApplyCustomRange}
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons name="check" size={16} color="#fff" />
                <Text style={styles.dateApplyBtnText}>Apply Date Range</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: "92%",
    minHeight: "75%",
    paddingTop: spacing.md,
    ...shadow.card,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  headerSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  headerWaBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#25D366",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  headerWaBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#fff",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },

  filterBar: {
    flexDirection: "row",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 6,
    backgroundColor: "#F9FAFB",
  },
  filterChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: radius.md,
    backgroundColor: "#E5E7EB",
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipActive: { backgroundColor: colors.primary },
  filterChipText: { fontSize: 10.5, fontWeight: "700", color: colors.textMuted },
  filterChipTextActive: { color: "#fff" },

  dateStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    backgroundColor: "#F0FDF4",
    borderBottomWidth: 1,
    borderBottomColor: "#DCFCE7",
    gap: 8,
  },
  dateStripText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  allArrivalsPill: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  allArrivalsPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#166534",
  },
  changeDateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  changeDateBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.primaryDark,
  },

  dateModalOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "flex-end",
    zIndex: 50,
  },
  dateModalSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: "88%",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...shadow.card,
  },
  pickerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#D1D5DB",
    alignSelf: "center",
    marginBottom: spacing.sm,
  },
  dateModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  dateModalTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: colors.text,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  presetChip: {
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  presetChipText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.primaryDark,
  },
  dateInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: spacing.md,
  },
  dateInputLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.textMuted,
    marginBottom: 4,
  },
  dateInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    backgroundColor: "#F9FAFB",
  },
  dateModalActions: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dateCancelBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: "#F3F4F6",
  },
  dateCancelBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textMuted,
  },
  dateApplyBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
  dateApplyBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#fff",
  },

  loadingWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  loadingText: { fontSize: 13, color: colors.textMuted, marginTop: 10, fontWeight: "600" },

  errorWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 50, paddingHorizontal: 20 },
  errorText: { fontSize: 13, color: colors.danger, marginTop: 10, textAlign: "center", fontWeight: "600" },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.md,
    marginTop: 14,
  },
  retryBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },

  bodyScroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },

  tableCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: spacing.md,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#065F46",
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  th: { fontSize: 11, fontWeight: "800", color: "#ECFDF5", textTransform: "uppercase" },
  tr: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  trEven: { backgroundColor: "#F9FAFB" },
  td: { fontSize: 12, color: colors.text },
  unit: { fontSize: 10, color: colors.textMuted, fontWeight: "400" },
  emptyTable: { padding: 20, alignItems: "center" },
  emptyTableText: { fontSize: 12, color: colors.textMuted },

  summaryCard: {
    backgroundColor: "#F0FDF4",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  summaryCol: { flex: 1, alignItems: "center" },
  summaryLabel: { fontSize: 11, fontWeight: "700", color: "#065F46" },
  summaryVal: { fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 2 },
  summarySub: { fontSize: 10.5, color: colors.textMuted, marginTop: 2 },
  summaryDivider: { width: 1, height: "100%", backgroundColor: "#BBF7D0" },

  previewBox: {
    backgroundColor: "#1E293B",
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  previewHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  previewTitle: { fontSize: 12, fontWeight: "800", color: "#A7F3D0" },
  previewText: {
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    fontSize: 11,
    color: "#E2E8F0",
    lineHeight: 16,
  },

  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: "#fff",
  },
  whatsAppBtn: {
    flex: 3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#25D366",
    paddingVertical: 12,
    borderRadius: radius.lg,
    ...shadow.sm,
  },
  whatsAppBtnText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  copyBtn: {
    flex: 1.2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: colors.primary50,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    paddingVertical: 12,
    borderRadius: radius.lg,
  },
  copyBtnText: { color: colors.primaryDark, fontSize: 12, fontWeight: "700" },
  cancelBtn: {
    flex: 1.2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F4F6",
    paddingVertical: 12,
    borderRadius: radius.lg,
  },
  cancelBtnText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
});
