import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, TouchableOpacity, Image, ActivityIndicator, Modal, TextInput, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { api } from "@/src/api";
import { storage } from "@/src/utils/storage";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";
import { useConfirm } from "@/src/components/ConfirmModal";
import { Input } from "@/src/components/Input";
import { Button } from "@/src/components/Button";
import { Picker } from "@/src/components/Picker";
import { colors, radius, shadow, spacing } from "@/src/theme";
import { openWhatsApp, openSMS, buildArrivalMessage } from "@/src/utils/notifications";


type Customer = { id: string; code: string; name: string; mobile: string; branch_id?: string };
type Product = { id: string; name: string; default_rate: number; branch_rates?: Record<string, number> };
type Branch = { id: string; name: string };

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function makeClientRequestId(): string {
  return `arr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function pickFromLibrary(): Promise<string | null> {
  try {
    // @ts-ignore
    const ImagePicker = await import("expo-image-picker");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") return null;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.55,
      allowsMultipleSelection: false,
    });
    if (res.canceled || !res.assets?.[0]?.base64) return null;
    const a = res.assets[0];
    return `data:${a.mimeType || "image/jpeg"};base64,${a.base64}`;
  } catch { return null; }
}

async function takeWithCamera(): Promise<string | null> {
  try {
    // @ts-ignore
    const ImagePicker = await import("expo-image-picker");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== "granted") return null;
    const res = await ImagePicker.launchCameraAsync({
      base64: true,
      quality: 0.55,
    });
    if (res.canceled || !res.assets?.[0]?.base64) return null;
    const a = res.assets[0];
    return `data:${a.mimeType || "image/jpeg"};base64,${a.base64}`;
  } catch { return null; }
}

export default function ArrivalForm() {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const { user, branches } = useAuth();

  const isAdmin = user?.role === "Admin";

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [branchId, setBranchId] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [arrivalDate, setArrivalDate] = useState(todayISO());
  const [rawWeight, setRawWeight] = useState("");
  const [bags, setBags] = useState("");
  const [receivedFrom, setReceivedFrom] = useState("");
  const [receivedFromEdited, setReceivedFromEdited] = useState(false);
  const [rate, setRate] = useState("12");
  const [remarks, setRemarks] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const requestIdRef = useRef<string>(makeClientRequestId());
  const [existingOnDate, setExistingOnDate] = useState<Array<{
    id: string;
    batch_no: string;
    product_name?: string;
    raw_weight: number;
    bags?: number;
    status: string;
    created_at?: string;
  }>>([]);
  const [successData, setSuccessData] = useState<{
    batchNo: string;
    receiptNo: string;
    customerName: string;
    mobile: string;
    productName: string;
    rawWeight: number;
    bags: number;
    rate: number;
    receivedFrom: string;
    branchName: string;
    date: string;
    batchId?: string;
  } | null>(null);
  const [targetPhone, setTargetPhone] = useState("");


  const displayBranches = isAdmin
    ? branches
    : branches.filter(b => b.id === user?.branch_id);

  useEffect(() => {
    async function loadFromCache() {
      const [cachedC, cachedP] = await Promise.all([
        storage.getItem<Customer[]>("cached_customers", []),
        storage.getItem<Product[]>("cached_products", []),
      ]);
      if (cachedC && cachedC.length > 0) setCustomers(cachedC);
      if (cachedP && cachedP.length > 0) {
        setProducts(cachedP);
        const cardamom = cachedP.find(prod => prod.name.toLowerCase() === "cardamom");
        if (cardamom) setProductId((prev) => prev || cardamom.id);
      }
      if ((cachedC && cachedC.length > 0) || (cachedP && cachedP.length > 0)) {
        setLoadingData(false);
      }
    }
    loadFromCache();
  }, []);

  const load = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([
        api<Customer[]>("/customers?lite=true"),
        api<Product[]>("/products"),
      ]);
      setCustomers(c);
      setProducts(p);
      storage.setItem("cached_customers", c);
      storage.setItem("cached_products", p);

      if (user?.role === "Admin") {
        setBranchId((prev) => prev || branches[0]?.id || null);
      } else {
        setBranchId(user?.branch_id || branches[0]?.id || null);
      }
      const cardamom = p.find(prod => prod.name.toLowerCase() === "cardamom");
      if (cardamom) {
        setProductId((prev) => prev || cardamom.id);
      }
    } finally { setLoadingData(false); }
  }, [user, branches]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filteredCustomers = React.useMemo(() => {
    if (!branchId) return customers;
    return customers.filter(c => !c.branch_id || c.branch_id === branchId);
  }, [customers, branchId]);

  useEffect(() => {
    if (branchId && customerId) {
      const exists = filteredCustomers.some(c => c.id === customerId);
      if (!exists) {
        setCustomerId(null);
        setReceivedFrom("");
        setReceivedFromEdited(false);
      }
    }
  }, [branchId, customerId, filteredCustomers]);

  const selectedProduct = products.find(p => p.id === productId);
  const selectedCustomer = customers.find(c => c.id === customerId);
  const selectedBranch = branches.find(b => b.id === branchId);

  useEffect(() => {
    if (selectedProduct) {
      const branchRate = (selectedProduct.branch_rates && branchId)
        ? selectedProduct.branch_rates[branchId]
        : undefined;
      const finalRate = branchRate !== undefined ? branchRate : selectedProduct.default_rate;
      setRate(String(finalRate));
    }
  }, [selectedProduct, branchId]);

  // Auto-fill "Received From" with customer name unless user has edited it
  useEffect(() => {
    if (selectedCustomer && !receivedFromEdited) {
      setReceivedFrom(selectedCustomer.name);
    }
  }, [selectedCustomer, receivedFromEdited]);

  // Regenerate idempotency key whenever key form inputs change
  useEffect(() => {
    requestIdRef.current = makeClientRequestId();
  }, [customerId, productId, branchId, arrivalDate, rawWeight, bags]);

  // Layer 1 Duplicate Prevention: Fetch any existing arrivals for this customer on the selected date
  useEffect(() => {
    let cancelled = false;
    if (!customerId || !branchId || !/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)) {
      setExistingOnDate([]);
      return;
    }
    const qs = new URLSearchParams({
      customer_id: customerId,
      branch_id: branchId,
      arrival_date: arrivalDate,
    });
    api<{ arrivals: any[] }>(`/arrivals/today-by-customer?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setExistingOnDate(res?.arrivals || []);
      })
      .catch(() => {
        if (!cancelled) setExistingOnDate([]);
      });
    return () => { cancelled = true; };
  }, [customerId, branchId, arrivalDate]);

  const submit = async (allowDuplicate: any = false) => {
    const isDuplicateAllowed = allowDuplicate === true;
    // Layer 2 Duplicate Prevention: Synchronous double-tap lock
    if (submittingRef.current) return;
    if (!customerId) return toast.show("Select customer", "error");
    if (!productId) return toast.show("Select product (type of spice)", "error");
    const w = parseFloat(rawWeight);
    if (!w || w <= 0) return toast.show("Enter valid weight", "error");
    if (!branchId) return toast.show("Branch required", "error");
    submittingRef.current = true;
    setSaving(true);
    try {
      // Pre-check for duplicate if not already confirmed
      if (!isDuplicateAllowed) {
        try {
          const qs = new URLSearchParams({
            customer_id: customerId,
            product_id: productId,
            raw_weight: String(w),
            branch_id: branchId,
            arrival_date: arrivalDate,
          });
          const check = await api<{ is_duplicate: boolean; existing_batch?: any; message?: string }>(
            `/arrivals/check-duplicate?${qs.toString()}`
          );
          if (check.is_duplicate && check.existing_batch) {
            submittingRef.current = false;
            setSaving(false);
            const proceed = await confirm({
              title: "Duplicate Entry Alert",
              message: `An arrival with identical details already exists:\n\n• Batch: ${check.existing_batch.batch_no}\n• Receipt: ${check.existing_batch.receipt_no}\n• Customer: ${check.existing_batch.customer_name}\n• Spice: ${check.existing_batch.product_name}\n• Weight: ${check.existing_batch.raw_weight} KG\n• Date: ${check.existing_batch.arrival_date}\n\nDo you want to record this as a 2nd lot?`,
              confirmText: "Yes, Save as 2nd Lot",
              cancelText: "Cancel (Avoid Duplicate)",
              variant: "warning",
              icon: "alert-outline",
            });
            if (proceed) {
              requestIdRef.current = makeClientRequestId();
              await submit(true);
            }
            return;
          }
        } catch {
          // Backend POST /arrivals enforces duplicate check too
        }
      }

      const b = await api<any>("/arrivals", {
        method: "POST",
        body: {
          customer_id: customerId,
          product_id: productId,
          arrival_date: arrivalDate,
          raw_weight: w,
          bags: parseInt(bags || "0", 10),
          rate_per_kg: parseFloat(rate || "12"),
          received_from: receivedFrom.trim(),
          branch_id: branchId,
          remarks,
          photos,
          allow_duplicate: isDuplicateAllowed,
          client_request_id: requestIdRef.current,
        },
      });

      toast.show(`Arrival ${b.batch_no || ""} recorded & WhatsApp sent!`);
      // Reset form fields and generate a fresh idempotency key for the next arrival
      requestIdRef.current = makeClientRequestId();
      setCustomerId(null);
      setExistingOnDate([]);
      setRawWeight("");
      setBags("");
      setReceivedFrom("");
      setReceivedFromEdited(false);
      setRemarks("");
      setPhotos([]);
    } catch (e: any) {
      const errMsg = e?.message || "";
      if (errMsg.toLowerCase().includes("duplicate arrival detected")) {
        submittingRef.current = false;
        setSaving(false);
        const proceed = await confirm({
          title: "Duplicate Arrival Detected",
          message: `${errMsg}\n\nDo you want to save this as a 2nd lot?`,
          confirmText: "Yes, Save as 2nd Lot",
          cancelText: "Cancel (Avoid Duplicate)",
          variant: "warning",
          icon: "alert-outline",
        });
        if (proceed) {
          requestIdRef.current = makeClientRequestId();
          await submit(true);
        }
        return;
      } else {
        toast.show(errMsg || "Failed to record arrival", "error");
      }
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const addPhoto = (mode: "camera" | "library") => async () => {
    setPhotoSheet(false);
    const fn = mode === "camera" ? takeWithCamera : pickFromLibrary;
    const b64 = await fn();
    if (b64) setPhotos(prev => [...prev, b64]);
    else toast.show(mode === "camera" ? "Camera permission needed" : "Could not open gallery", "error");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {loadingData ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
        ) : (
          <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <View style={styles.hint}>
              <MaterialCommunityIcons name="information-outline" size={16} color={colors.primary} />
              <Text style={styles.hintText}>Record wet produce received. Machine will be assigned when loading.</Text>
            </View>

            {/* Branch — Admin can select; others locked */}
            {isAdmin ? (
              <Picker
                testID="arrival-branch"
                label="Branch / Store"
                placeholder="Select branch"
                value={branchId}
                onChange={setBranchId}
                options={displayBranches.map(b => ({ id: b.id, name: b.name }))}
              />
            ) : (
              <View style={styles.readonlyField}>
                <Text style={styles.readonlyLabel}>Branch / Store</Text>
                <View style={styles.readonlyBox}>
                  <MaterialCommunityIcons name="office-building" size={16} color={colors.primary} />
                  <Text style={styles.readonlyValue}>{selectedBranch?.name || "—"}</Text>
                  <View style={styles.lockChip}>
                    <MaterialCommunityIcons name="lock-outline" size={12} color={colors.textMuted} />
                    <Text style={styles.lockChipText}>Assigned</Text>
                  </View>
                </View>
              </View>
            )}

            <Picker
              testID="arrival-customer"
              label="Customer"
              placeholder="Select customer"
              value={customerId}
              onChange={(id) => { setCustomerId(id); setReceivedFromEdited(false); }}
              options={filteredCustomers.map(c => ({ id: c.id, name: c.name, sub: `${c.code} · ${c.mobile}` }))}
            />

            {existingOnDate.length > 0 && (
              <View style={styles.dupWarnBanner}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <MaterialCommunityIcons name="alert-outline" size={16} color="#B45309" />
                  <Text style={styles.dupWarnTitle}>
                    Already Recorded on {arrivalDate} ({existingOnDate.length} {existingOnDate.length === 1 ? "lot" : "lots"})
                  </Text>
                </View>
                {existingOnDate.slice(0, 3).map((ex) => (
                  <TouchableOpacity
                    key={ex.id}
                    style={styles.dupWarnItem}
                    onPress={() => router.push(`/batch/${ex.id}` as any)}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.dupWarnItemText} numberOfLines={1}>
                      • {ex.batch_no} — {ex.raw_weight} kg {ex.product_name || ""} ({ex.status})
                    </Text>
                    <MaterialCommunityIcons name="open-in-new" size={13} color="#B45309" />
                  </TouchableOpacity>
                ))}
                <Text style={styles.dupWarnFoot}>
                  Check above to avoid duplicate entry before saving.
                </Text>
              </View>
            )}

            <Input
              testID="arrival-received-from"
              label="Received From"
              value={receivedFrom}
              onChangeText={(v) => { setReceivedFrom(v); setReceivedFromEdited(true); }}
              placeholder="Person delivering the produce"
              leftIcon={<MaterialCommunityIcons name="account-arrow-right" size={16} color={colors.textMuted} />}
            />
            <Text style={styles.helper}>
              Defaults to customer name. Change it if a helper or driver brings the produce.
            </Text>

            <Picker
              testID="arrival-product"
              label="Type of Spices"
              placeholder="Select product"
              value={productId}
              onChange={setProductId}
              options={products.map(p => ({ id: p.id, name: p.name, meta: `₹${p.default_rate}/kg` }))}
            />

            <Input testID="arrival-date" label="Arrival Date" value={arrivalDate} onChangeText={setArrivalDate} placeholder="YYYY-MM-DD" />

            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <View style={{ flex: 2 }}>
                <Input testID="arrival-weight" label="Weight (kg) *" keyboardType="decimal-pad" value={rawWeight} onChangeText={setRawWeight} placeholder="e.g. 200" />
              </View>
              <View style={{ flex: 1 }}>
                <Input testID="arrival-bags" label="Bags" keyboardType="number-pad" value={bags} onChangeText={setBags} />
              </View>
            </View>

            <Input testID="arrival-rate" label="Rate per kg (₹)" keyboardType="decimal-pad" value={rate} onChangeText={setRate} />

            {/* Photos */}
            <Text style={styles.label}>Photos</Text>
            <View style={styles.photoRow}>
              {photos.map((p, i) => (
                <View key={i} style={styles.photoWrap}>
                  <Image source={{ uri: p }} style={styles.photo} />
                  <TouchableOpacity
                    testID={`arrival-photo-remove-${i}`}
                    style={styles.photoRemove}
                    onPress={() => setPhotos(prev => prev.filter((_, idx) => idx !== i))}
                  >
                    <MaterialCommunityIcons name="close" size={12} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}
              <TouchableOpacity testID="arrival-photo-add" style={styles.photoAdd} onPress={() => setPhotoSheet(true)}>
                <MaterialCommunityIcons name="camera-plus" size={26} color={colors.primary} />
                <Text style={styles.photoAddText}>Add Photo</Text>
              </TouchableOpacity>
            </View>

            <Input testID="arrival-remarks" label="Remarks" value={remarks} onChangeText={setRemarks} multiline placeholder="Optional notes" />

            <View style={{ height: spacing.md }} />
            <Button testID="arrival-submit" title="Record Arrival" onPress={() => submit(false)} loading={saving} />
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      {/* Photo source bottom sheet */}
      <Modal transparent visible={photoSheet} animationType="fade" onRequestClose={() => setPhotoSheet(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setPhotoSheet(false)} />
        <View style={styles.sheetWrap}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Add photo</Text>
            <TouchableOpacity testID="photo-camera" style={styles.sheetOption} onPress={addPhoto("camera")}>
              <View style={[styles.sheetIcon, { backgroundColor: colors.primary + "18" }]}>
                <MaterialCommunityIcons name="camera" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetLabel}>Take Photo</Text>
                <Text style={styles.sheetSub}>Use your device camera</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
            </TouchableOpacity>
            <TouchableOpacity testID="photo-gallery" style={styles.sheetOption} onPress={addPhoto("library")}>
              <View style={[styles.sheetIcon, { backgroundColor: colors.info + "18" }]}>
                <MaterialCommunityIcons name="image-multiple" size={22} color={colors.info} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetLabel}>Choose from Gallery</Text>
                <Text style={styles.sheetSub}>Pick from photos on this device</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textLight} />
            </TouchableOpacity>
            <TouchableOpacity testID="photo-cancel" style={styles.sheetCancel} onPress={() => setPhotoSheet(false)}>
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    
      

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  hint: { flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: colors.primary50, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.lg },
  hintText: { flex: 1, fontSize: 12, color: colors.primaryDark, fontWeight: "500", lineHeight: 16 },
  label: { fontSize: 12, fontWeight: "700", color: colors.textMuted, marginBottom: 6, letterSpacing: 0.3, textTransform: "uppercase" },
  helper: { fontSize: 11, color: colors.textMuted, marginTop: -8, marginBottom: spacing.md, marginLeft: 2, fontStyle: "italic" },

  readonlyField: { marginBottom: spacing.md },
  readonlyLabel: { fontSize: 12, fontWeight: "700", color: colors.textMuted, marginBottom: 6, letterSpacing: 0.3, textTransform: "uppercase" },
  readonlyBox: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.primary50, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLight + "60", paddingHorizontal: spacing.md, paddingVertical: 12 },
  readonlyValue: { flex: 1, fontSize: 15, fontWeight: "800", color: colors.primaryDark },
  lockChip: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: "#ffffffb0" },
  lockChipText: { fontSize: 10, fontWeight: "800", color: colors.textMuted, letterSpacing: 0.4, textTransform: "uppercase" },

  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md },
  photoWrap: { position: "relative" },
  photo: { width: 82, height: 82, borderRadius: radius.md, backgroundColor: colors.border },
  photoRemove: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center" },
  photoAdd: { width: 82, height: 82, borderRadius: radius.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.primary, alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: colors.primary50 },
  photoAddText: { fontSize: 11, color: colors.primary, fontWeight: "700" },

  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(0,0,0,0.5)" },
  sheetWrap: { flex: 1, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, padding: spacing.xl, paddingBottom: spacing.xxl, ...shadow.card },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.md },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: colors.text, marginBottom: spacing.md },
  sheetOption: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  sheetIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sheetLabel: { fontSize: 15, fontWeight: "800", color: colors.text },
  sheetSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  sheetCancel: { marginTop: spacing.md, paddingVertical: 12, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: "center" },
  sheetCancelText: { fontSize: 14, fontWeight: "700", color: colors.textMuted },

  successBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center", padding: spacing.xl },
  successCard: { width: "100%", maxWidth: 420, backgroundColor: "#fff", borderRadius: radius.xl, padding: spacing.xl, alignItems: "center", ...shadow.card },
  successIconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: "#2E7D32", alignItems: "center", justifyContent: "center", marginBottom: spacing.md, ...shadow.card },
  successTitle: { fontSize: 20, fontWeight: "800", color: colors.text, marginBottom: 4 },
  batchBadge: { backgroundColor: colors.primary50, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill, marginBottom: spacing.lg, borderWidth: 1, borderColor: colors.primaryLight + "40" },
  batchBadgeText: { fontSize: 13, fontWeight: "800", color: colors.primaryDark },
  summaryBox: { width: "100%", backgroundColor: "#f9fbf9", borderRadius: radius.lg, borderWidth: 1, borderColor: "#e8efe8", padding: spacing.md, gap: 8, marginBottom: spacing.lg },
  summaryItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryLabel: { fontSize: 12, color: colors.textMuted, fontWeight: "600" },
  summaryValue: { fontSize: 13, fontWeight: "700", color: colors.text, maxWidth: "65%" },
  phoneInputWrap: { width: "100%", marginBottom: spacing.lg },
  phoneLabel: { fontSize: 11, fontWeight: "700", color: colors.textMuted, textTransform: "uppercase", marginBottom: 6, letterSpacing: 0.3 },
  phoneInputBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.md, height: 46, backgroundColor: "#fcfdfc" },
  phoneInput: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
  whatsAppActionBtn: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#25D366", paddingVertical: 14, borderRadius: radius.lg, marginBottom: spacing.sm, ...shadow.card },
  whatsAppActionBtnText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  smsActionBtn: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#E3F2FD", paddingVertical: 12, borderRadius: radius.lg, marginBottom: spacing.md },
  smsActionBtnText: { color: "#1565C0", fontSize: 14, fontWeight: "700" },
  dismissBtn: { paddingVertical: 8, paddingHorizontal: spacing.md },
  dismissBtnText: { fontSize: 14, fontWeight: "700", color: colors.primary },
  dupWarnBanner: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  dupWarnTitle: { fontSize: 12.5, fontWeight: "800", color: "#92400E" },
  dupWarnItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 3,
    gap: 8,
  },
  dupWarnItemText: { fontSize: 12, fontWeight: "700", color: "#78350F", flex: 1 },
  dupWarnFoot: { fontSize: 11, color: "#B45309", marginTop: 4, fontWeight: "500" },
});
