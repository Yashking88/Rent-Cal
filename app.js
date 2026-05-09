/* eslint-disable no-undef */
(() => {
  "use strict";

  const TENANT_COUNT = 11;
  const ELECTRICITY_RATE_INR = 12;

  const TENANT_NAMES = [
    "Arjun Agarhare",      // Room 1 (index 0)
    "Room 2",              // Room 2 (index 1)
    "Dhaneshwar Deka",     // Room 3 (index 2)
    "Deepak",              // Room 4 (index 3)
    "Room 5",              // Room 5 (index 4)
    "Room 6",              // Room 6 (index 5)
    "Room 7",              // Room 7 (index 6)
    "Room 8",              // Room 8 (index 7)
    "Mahesh",              // Room 9 (index 8)
    "Surash",              // Room 10 (index 9)
    "Room 11",             // Room 11 (index 10)
  ];

  const LS = {
    calculationsHistory: "cRent.calculationsHistory.v1",
    activeCalcByMonth: "cRent.activeCalcByMonth.v1",
    paymentsByMonth: "cRent.paymentsByMonth.v1",
    lastMonthKey: "cRent.lastMonthKey.v1",
  };

  // ========== FIREBASE CONFIG ==========
  const firebaseConfig = {
  apiKey: "AIzaSyAyZjWNXAV4iXR2RLiLyCJ2xPiFi5ifJAo",
  authDomain: "c-rent-sync.firebaseapp.com",
  databaseURL: "https://c-rent-sync-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "c-rent-sync",
  storageBucket: "c-rent-sync.firebasestorage.app",
  messagingSenderId: "995172337203",
  appId: "1:995172337203:web:56e720db9216ff0de38546"
};

  let fb = {
    app: null,
    db: null,
    auth: null,
    user: null,
    isCloudEnabled: false,
  };

  // Initialize Firebase only after SDK is loaded
  function initFirebase() {
    if (typeof firebase === "undefined") {
      console.warn("Firebase SDK not loaded. Make sure Firebase scripts are in HTML.");
      return false;
    }
    
    try {
      // Log Firebase config for debugging
      console.log("Firebase Config:");
      console.log("  Project ID:", firebaseConfig.projectId);
      console.log("  Auth Domain:", firebaseConfig.authDomain);
      console.log("  API Key:", firebaseConfig.apiKey.substring(0, 10) + "...");
      
      // Check if already initialized
      if (firebase.apps.length > 0) {
        fb.app = firebase.apps[0];
        console.log("✓ Firebase app already initialized");
      } else {
        fb.app = firebase.initializeApp(firebaseConfig);
        console.log("✓ Firebase app initialized with config");
      }
      
      // Initialize database - optional, may fail if not enabled in console
      try {
        fb.db = firebase.database(fb.app);
        console.log("✓ Realtime Database initialized");
      } catch (e) {
        console.warn("⚠ Database not available:", e.message);
        console.warn("  → Create a Realtime Database in Firebase Console");
        fb.db = null;
      }
      
      // Initialize auth - optional but important
      try {
        fb.auth = firebase.auth(fb.app);
        console.log("✓ Authentication initialized");
      } catch (e) {
        console.warn("⚠ Auth not available:", e.message);
        console.warn("  → Enable Email/Password auth in Firebase Console");
        fb.auth = null;
      }
      
      // Check if we have at least one working service
      if (fb.auth || fb.db) {
        console.log("✓ Firebase initialized successfully");
        return true;
      } else {
        console.error("✗ No Firebase services available - check config");
        return false;
      }
    } catch (e) {
      console.error("✗ Firebase init failed:", e.message);
      console.error("  Code:", e.code);
      console.error("  Details:", e);
      return false;
    }
  }

  // Wait for Firebase SDK to load before initializing
  async function waitForFirebase(maxAttempts = 20) {
    for (let i = 0; i < maxAttempts; i++) {
      if (typeof firebase !== "undefined") {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 100)); // Wait 100ms
    }
    console.warn("Firebase SDK did not load after", maxAttempts * 100, "ms");
    return false;
  }

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function safeParseJSON(raw, fallback) {
    try {
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  // ========== FIREBASE CLOUD FUNCTIONS ==========
  async function cloudLoad(key) {
    if (!fb.isCloudEnabled || !fb.user || !fb.db) return null;
    try {
      const ref = fb.db.ref(`users/${fb.user.uid}/${key}`);
      const snapshot = await ref.get();
      return snapshot.val();
    } catch (e) {
      if (e.code === "PERMISSION_DENIED") {
        console.warn(`Permission denied loading ${key}. Check Firebase database rules.`);
      } else {
        console.warn(`Cloud load failed for ${key}:`, e.code, e.message);
      }
      return null;
    }
  }

  async function cloudSave(key, value) {
    if (!fb.isCloudEnabled || !fb.user || !fb.db) return false;
    try {
      const ref = fb.db.ref(`users/${fb.user.uid}/${key}`);
      await ref.set(value);
      updateSyncStatus("Synced", "emerald");
      return true;
    } catch (e) {
      if (e.code === "PERMISSION_DENIED") {
        console.warn(`Permission denied saving ${key}. Check Firebase database rules.`);
        updateSyncStatus("Permission Error", "red");
      } else {
        console.warn(`Cloud save failed for ${key}:`, e.code, e.message);
        updateSyncStatus("Offline", "slate");
      }
      return false;
    }
  }

  function updateSyncStatus(text, color = "slate") {
    const statusEl = $("#syncStatusText");
    const statusDot = $("#syncStatus > .w-2");
    if (statusEl) statusEl.textContent = text;
    if (statusDot) {
      statusDot.className = `w-2 h-2 rounded-full ${
        color === "emerald" ? "bg-emerald-500" : color === "red" ? "bg-red-500" : "bg-slate-400"
      } animate-pulse`;
    }
  }

  function uid() {
    if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  }

  function monthKeyFromDate(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${yyyy}-${mm}`;
  }

  function formatMonthKey(monthKey) {
    // monthKey: YYYY-MM
    const [y, m] = monthKey.split("-");
    const date = new Date(Number(y), Number(m) - 1, 1);
    return date.toLocaleString(undefined, { year: "numeric", month: "long" });
  }

  function fmtINR(amount) {
    const n = Number(amount || 0);
    // Keep it clean for dashboards; integer INR amounts
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(n);
  }

  function fmtDate(dateStr) {
    if (!dateStr) return '';
    // Convert YYYY-MM-DD to DD/MM/YYYY
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  }

  function toNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function getTenantName(tenantId) {
    // Returns the tenant name for the given ID (0-indexed)
    return TENANT_NAMES[tenantId] || `Room ${tenantId + 1}`;
  }

  function makeDefaultTenantInputs() {
    // Allows user to enter each tenant's components.
    return Array.from({ length: TENANT_COUNT }, () => ({
      baseRent: 0,
      previousElectricityReading: 0,
      previousElectricityDate: '',
      currentElectricityReading: 0,
      currentElectricityDate: '',
      notes: '',
    }));
  }

  function makeDefaultOccupiedFlags() {
    // Default: all occupied (common bill sharing makes UX more realistic).
    return Array.from({ length: TENANT_COUNT }, () => true);
  }

  function loadCalculationsHistory() {
    const data = safeParseJSON(localStorage.getItem(LS.calculationsHistory), { entries: [] });
    if (!data || typeof data !== "object") return { entries: [] };
    if (!Array.isArray(data.entries)) data.entries = [];
    return data;
  }

  function saveCalculationsHistory(history) {
    localStorage.setItem(LS.calculationsHistory, JSON.stringify(history));
    // Async cloud save
    if (fb.isCloudEnabled && fb.user) {
      cloudSave("calculationsHistory", history).catch(() => {});
    }
  }

  function loadActiveCalcByMonth() {
    const data = safeParseJSON(localStorage.getItem(LS.activeCalcByMonth), {});
    if (!data || typeof data !== "object") return {};
    return data;
  }

  function saveActiveCalcByMonth(map) {
    localStorage.setItem(LS.activeCalcByMonth, JSON.stringify(map));
    // Async cloud save
    if (fb.isCloudEnabled && fb.user) {
      cloudSave("activeCalcByMonth", map).catch(() => {});
    }
  }

  function loadPaymentsByMonth() {
    const data = safeParseJSON(localStorage.getItem(LS.paymentsByMonth), {});
    if (!data || typeof data !== "object") return {};
    return data;
  }

  function savePaymentsByMonth(map) {
    localStorage.setItem(LS.paymentsByMonth, JSON.stringify(map));
    // Async cloud save
    if (fb.isCloudEnabled && fb.user) {
      cloudSave("paymentsByMonth", map).catch(() => {});
    }
  }

  function defaultPaymentFlags() {
    return {
      roomRentPaid: false,
      electricityPaid: false,
      waterPaid: false,
    };
  }

  function computeBills({ tenantInputs, occupiedFlags, totalCommonBill }) {
    const occupiedCount = occupiedFlags.reduce((acc, v) => acc + (v ? 1 : 0), 0);
    const perOccupiedWaterShare = occupiedCount > 0 ? totalCommonBill / occupiedCount : 0;

    const bills = tenantInputs.map((t, idx) => {
      const rent = toNumber(t.baseRent);
      const previousReading = toNumber(t.previousElectricityReading);
      const currentReading = toNumber(t.currentElectricityReading);
      const electricityUnits = Math.max(0, currentReading - previousReading);
      const electricityAmount = electricityUnits * ELECTRICITY_RATE_INR;
      const sharedWaterAmount = occupiedFlags[idx] ? perOccupiedWaterShare : 0;
      const total = rent + electricityAmount + sharedWaterAmount;

      return {
        tenantId: idx,
        electricityRateInr: ELECTRICITY_RATE_INR,
        rentAmount: rent,
        previousElectricityReading: previousReading,
        previousElectricityDate: t.previousElectricityDate || '',
        currentElectricityReading: currentReading,
        currentElectricityDate: t.currentElectricityDate || '',
        electricityUnits,
        electricityAmount,
        sharedWaterAmount,
        notes: t.notes || '',
        total,
      };
    });

    return {
      occupiedCount,
      perOccupiedWaterShare,
      bills,
    };
  }

  function computeRemaining(bill, paymentFlags) {
    const p = paymentFlags || defaultPaymentFlags();
    const rentPaid = p.roomRentPaid ? bill.rentAmount : 0;
    const electricityPaid = p.electricityPaid ? bill.electricityAmount : 0;
    const waterPaid = p.waterPaid ? bill.sharedWaterAmount : 0;
    const paid = rentPaid + electricityPaid + waterPaid;
    const remaining = bill.total - paid;
    // Avoid negative due to floating-point quirks.
    return Math.max(0, remaining);
  }

  function isFullyPaid(bill, paymentFlags) {
    const remaining = computeRemaining(bill, paymentFlags);
    return remaining <= 0.00001;
  }

  function isPending(bill, paymentFlags) {
    const remaining = computeRemaining(bill, paymentFlags);
    return remaining >= bill.total - 0.00001 && bill.total > 0;
  }

  function isPartial(bill, paymentFlags) {
    const remaining = computeRemaining(bill, paymentFlags);
    return bill.total > 0 && remaining > 0.00001 && remaining < bill.total - 0.00001;
  }

  function ensurePaymentsForMonth(monthKey) {
    const all = loadPaymentsByMonth();
    if (!all[monthKey]) all[monthKey] = {};
    for (let i = 0; i < TENANT_COUNT; i++) {
      if (!all[monthKey][i]) all[monthKey][i] = defaultPaymentFlags();
    }
    savePaymentsByMonth(all);
    return all;
  }

  function getActiveCalculationEntry(monthKey) {
    const activeMap = loadActiveCalcByMonth();
    const activeId = activeMap[monthKey];
    if (!activeId) return null;
    const history = loadCalculationsHistory();
    return history.entries.find((e) => e.id === activeId) || null;
  }

  function getHistoryEntriesForMonth(monthKey) {
    const history = loadCalculationsHistory();
    const list = history.entries
      .filter((e) => e.monthKey === monthKey)
      .sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }

  function setToast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.classList.remove("hidden");
    window.clearTimeout(setToast._t);
    setToast._t = window.setTimeout(() => {
      el.classList.add("hidden");
    }, 1400);
  }

  function safeClipboardWrite(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    // Fallback
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand("copy");
      document.body.removeChild(ta);
      return Promise.resolve();
    } catch (e) {
      document.body.removeChild(ta);
      return Promise.reject(e);
    }
  }

  // ---------- App State ----------
  const state = {
    monthKey: "",
    draftTenantInputs: makeDefaultTenantInputs(),
    draftOccupiedFlags: makeDefaultOccupiedFlags(),
    draftTotalCommonBill: 0,
    computedBills: null,
    activeCalculation: null,
    dashboardTab: "all", // all | pending | partial
  };

  // ---------- Rendering: shared ----------
  function setNavActive(page) {
    const pages = ["calculator", "dashboard", "reset"];
    pages.forEach(p => {
      const navBtn = $(`#nav${p.charAt(0).toUpperCase() + p.slice(1)}`);
      const pageEl = $(`#page-${p}`);
      const isActive = p === page;
      
      // Techy Active: Glowing Cyan
      navBtn.classList.toggle("bg-cyan-500", isActive);
      navBtn.classList.toggle("text-slate-950", isActive);
      navBtn.classList.toggle("neon-glow", isActive);
      navBtn.classList.toggle("font-bold", isActive);
      
      // Techy Inactive: Dark, translucent with subtle hover
      navBtn.classList.toggle("bg-slate-900/50", !isActive);
      navBtn.classList.toggle("text-slate-400", !isActive);
      navBtn.classList.toggle("border", !isActive);
      navBtn.classList.toggle("border-slate-800", !isActive);
      navBtn.classList.toggle("hover:border-cyan-800", !isActive);
      navBtn.classList.toggle("hover:text-cyan-400", !isActive);
      navBtn.setAttribute("aria-pressed", isActive ? "true" : "false");
      
      pageEl.classList.toggle("hidden", !isActive);
    });
  }

  function renderOccupiedCheckboxes() {
    const container = $("#occupiedCheckboxes");
    container.innerHTML = "";
    for (let i = 0; i < TENANT_COUNT; i++) {
      const idx = i;
      const checked = !!state.draftOccupiedFlags[idx];
      const label = getTenantName(idx);
      const wrapper = document.createElement("label");
      wrapper.className = "flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 cursor-pointer hover:bg-slate-50";

      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "accent-slate-900";
      input.checked = checked;
      input.addEventListener("change", () => {
        state.draftOccupiedFlags[idx] = input.checked;
        renderOccupiedCount();
        // Update calculator preview on occupancy changes.
        recomputeDraftBills();
      });

      const span = document.createElement("span");
      span.className = "text-sm text-slate-700";
      span.textContent = label;

      const dot = document.createElement("span");
      dot.className = `w-2.5 h-2.5 rounded-full ${checked ? "bg-emerald-500" : "bg-slate-400"}`;

      input.addEventListener("change", () => {
        dot.className = `w-2.5 h-2.5 rounded-full ${input.checked ? "bg-emerald-500" : "bg-slate-400"}`;
      });

      wrapper.appendChild(input);
      wrapper.appendChild(dot);
      wrapper.appendChild(span);
      container.appendChild(wrapper);
    }
    renderOccupiedCount();
  }

  function renderOccupiedCount() {
    const occupiedCount = state.draftOccupiedFlags.reduce((acc, v) => acc + (v ? 1 : 0), 0);
    $("#occupiedCount").textContent = String(occupiedCount);
  }

  function renderCalculatorHistory() {
    const list = getHistoryEntriesForMonth(state.monthKey).slice(0, 5);
    const container = $("#calcHistory");

    if (list.length === 0) {
      container.innerHTML = `<div class="text-sm text-slate-600">No previous calculations found for this month.</div>`;
      return;
    }

    const itemsHtml = list
      .map((e) => {
        const d = new Date(e.createdAt);
        const time = d.toLocaleString(undefined, {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
        return `
          <div class="flex items-center justify-between gap-3 w-full sm:w-auto p-3 rounded-xl border border-slate-200 bg-white">
            <div class="min-w-0">
              <div class="text-sm font-semibold text-slate-900">Calculated</div>
              <div class="text-xs text-slate-600 truncate">${time}</div>
            </div>
            <button
              class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
              type="button"
              data-load-calc="${e.id}"
            >
              Load
            </button>
          </div>
        `;
      })
      .join("");

    container.innerHTML = `<div class="flex flex-col sm:flex-row gap-2 sm:items-center w-full">${itemsHtml}</div>`;

    $$("[data-load-calc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-load-calc");
        const entry = loadCalculationsHistory().entries.find((x) => x.id === id);
        if (!entry) return;

        // Load into draft
        state.draftTotalCommonBill = entry.totalCommonBill || 0;
        state.draftOccupiedFlags = Array.isArray(entry.occupiedFlags)
          ? entry.occupiedFlags.slice(0, TENANT_COUNT)
          : makeDefaultOccupiedFlags();
        state.draftTenantInputs = Array.isArray(entry.tenantInputs) ? entry.tenantInputs : makeDefaultTenantInputs();

        // Update input elements
        $("#commonBillInput").value = String(state.draftTotalCommonBill);
        renderOccupiedCheckboxes();
        recomputeDraftBills();

        // Make this the active calculation for dashboard
        const activeMap = loadActiveCalcByMonth();
        activeMap[state.monthKey] = entry.id;
        saveActiveCalcByMonth(activeMap);
        state.activeCalculation = entry;
        setToast("Loaded previous calculation");
      });
    });
  }

  function renderCalculatorTenants() {
    const container = $("#calculator-tenants");
    container.innerHTML = "";
    const computed = state.computedBills?.bills || [];
    const template = document.getElementById("calculator-card-template");

    for (let i = 0; i < TENANT_COUNT; i++) {
      const tenant = state.draftTenantInputs[i];
      const bill = computed[i] || null;
      const calculatedUnits = Math.max(0, toNumber(tenant.currentElectricityReading) - toNumber(tenant.previousElectricityReading));
      
      // Clone template
      const clone = template.content.cloneNode(true);
      
      // Set static text
      clone.querySelector(".tenant-name").textContent = getTenantName(i);
      clone.querySelector(".tenant-total").textContent = fmtINR(bill ? bill.total : 0);
      clone.querySelector(".rent-display").textContent = fmtINR(bill ? bill.rentAmount : 0);
      clone.querySelector(".elec-display").textContent = fmtINR(bill ? bill.electricityAmount : 0);
      clone.querySelector(".water-display").textContent = fmtINR(bill ? bill.sharedWaterAmount : 0);
      clone.querySelector(".units-display").textContent = `Units Used: ${calculatedUnits.toFixed(1)} × ${ELECTRICITY_RATE_INR} INR = ${fmtINR(bill ? bill.electricityAmount : 0)}`;

      // Set input values and data attributes for delegated event listener
      const inputs = [
        { selector: ".rent-input", type: "rent", value: tenant.baseRent },
        { selector: ".prev-elec-input", type: "prev-elec", value: tenant.previousElectricityReading },
        { selector: ".prev-elec-date-input", type: "prev-elec-date", value: tenant.previousElectricityDate },
        { selector: ".curr-elec-input", type: "curr-elec", value: tenant.currentElectricityReading },
        { selector: ".curr-elec-date-input", type: "curr-elec-date", value: tenant.currentElectricityDate },
        { selector: ".notes-input", type: "notes", value: tenant.notes }
      ];

      inputs.forEach(inputData => {
        const el = clone.querySelector(inputData.selector);
        el.value = inputData.value;
        el.setAttribute("data-tenant-index", i);
        el.setAttribute("data-field-type", inputData.type);
      });

      container.appendChild(clone);
    }
  }

  // ---------- Rendering: Dashboard ----------
  function renderDashboardMeta() {
    const container = $("#dashboardMeta");
    const calc = state.activeCalculation;
    if (!calc) {
      container.innerHTML = `
        <div>
          No bills saved for this month yet. Go to <span class="font-semibold">Calculator</span> to compute and save bills.
        </div>
      `;
      return;
    }

    const d = new Date(calc.createdAt);
    const created = d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const occupiedCount = calc.occupiedFlags?.reduce((acc, v) => acc + (v ? 1 : 0), 0) || 0;

    container.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          Active calculation: <span class="font-semibold">${created}</span>
        </div>
        <div class="text-xs text-slate-600">
          Water Bill: <span class="font-semibold">${fmtINR(calc.totalCommonBill || 0)}</span> • Occupied Rooms: <span class="font-semibold">${occupiedCount}</span>
        </div>
      </div>
    `;
  }

  function renderDashboardTenants() {
    const container = $("#dashboard-tenants");
    container.innerHTML = "";
    const calc = state.activeCalculation;

    if (!calc || !Array.isArray(calc.bills)) {
      container.innerHTML = `
        <div class="col-span-full">
          <div class="p-5 rounded-2xl border border-slate-200 bg-slate-50 text-slate-700">
            <div class="font-semibold">Nothing to show yet</div>
            <div class="text-sm mt-1">Save bills from the Calculator for this month.</div>
          </div>
        </div>
      `;
      return;
    }

    const paymentsByMonth = loadPaymentsByMonth();
    const monthPayments = paymentsByMonth[state.monthKey] || {};
    const bills = calc.bills;
    const template = document.getElementById("dashboard-card-template");

    const listWithStatus = bills
      .map((bill) => {
        const paymentFlags = monthPayments[bill.tenantId] || defaultPaymentFlags();
        const remaining = computeRemaining(bill, paymentFlags);
        const fullyPaid = isFullyPaid(bill, paymentFlags);
        const pending = isPending(bill, paymentFlags);
        const partial = isPartial(bill, paymentFlags);
        return {
          bill,
          paymentFlags,
          remaining,
          status: fullyPaid ? "paid" : pending ? "pending" : partial ? "partial" : "other",
        };
      })
      .filter((x) => {
        if (state.dashboardTab === "all") return true;
        if (state.dashboardTab === "pending") return x.status === "pending";
        if (state.dashboardTab === "partial") return x.status !== "paid";
        return true;
      });

    if (listWithStatus.length === 0) {
      container.innerHTML = `<div class="p-5 text-sm text-slate-600">No tenants match this filter.</div>`;
      return;
    }

    for (const item of listWithStatus) {
      const { bill, paymentFlags, remaining, status } = item;
      const tenantName = getTenantName(bill.tenantId);

      const tone =
        status === "paid"
          ? {
              border: "border-emerald-500/30",
              headerBg: "bg-emerald-500/10",
              headerText: "text-emerald-400",
              badge: "PAID",
              progressColor: "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]",
              remainingText: "text-emerald-400",
            }
          : status === "pending"
            ? {
              border: "border-rose-500/30",
              headerBg: "bg-rose-500/10",
              headerText: "text-rose-400",
              badge: "PENDING",
              progressColor: "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]",
              remainingText: "text-rose-400",
              }
            : {
              border: "border-amber-500/30",
              headerBg: "bg-amber-500/10",
              headerText: "text-amber-400",
              badge: "PARTIAL",
              progressColor: "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]",
              remainingText: "text-amber-400",
              };

      const paidAmount = Math.max(0, bill.total - remaining);
      const paidPercent = bill.total > 0 ? Math.min(100, (paidAmount / bill.total) * 100) : 0;
      const shareText = [
        `Monthly Rent & Utilities - ${state.monthKey}`,
        `${tenantName}`,
        `Rent: ${Math.round(bill.rentAmount)}`,
        `Electricity: ${Math.round(bill.electricityAmount)}`,
        `Total: ${Math.round(bill.total)}`,
      ].join("\n");
      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

      const clone = template.content.cloneNode(true);

      // Apply tone colors
      const headerDiv = clone.querySelector(".h-2");
      headerDiv.className = `h-2 -mx-4 -mt-4 rounded-t-2xl ${tone.headerBg}`;
      
      const cardDiv = clone.querySelector(".group");
      cardDiv.className = `group rounded-2xl border ${tone.border} bg-white p-4 shadow-sm hover:shadow-soft transition`;

      // Populate basic info
      clone.querySelector(".tenant-name").textContent = tenantName;
      clone.querySelector(".status-badge").className = `inline-flex items-center rounded-full px-3 py-1 text-xs border ${tone.border} ${tone.headerBg} ${tone.headerText}`;
      clone.querySelector(".status-badge").textContent = tone.badge;

      clone.querySelector(".tenant-name").setAttribute("data-tenant-id", bill.tenantId);

      // Total and remaining  
      clone.querySelector(".total-due").textContent = fmtINR(bill.total);
      clone.querySelector(".remaining-amount").textContent = fmtINR(remaining);
      clone.querySelector(".remaining-amount").className = `font-semibold ${tone.remainingText}`;

      // Progress bar
      clone.querySelector(".paid-percent").textContent = `${Math.round(paidPercent)}%`;
      const progressBar = clone.querySelector(".progress-bar");
      progressBar.className = `h-2.5 ${tone.progressColor}`;
      progressBar.style.width = `${paidPercent}%`;
      clone.querySelector(".paid-amount").textContent = fmtINR(paidAmount);

      // Total (right side)
      clone.querySelector(".total-large").textContent = fmtINR(bill.total);

      // Bill breakdown
      clone.querySelector(".rent-amount").textContent = fmtINR(bill.rentAmount);
      clone.querySelector(".elec-amount").textContent = fmtINR(bill.electricityAmount);
      clone.querySelector(".water-amount").textContent = fmtINR(bill.sharedWaterAmount);
      clone.querySelector(".total-amount").textContent = fmtINR(bill.total);

      // Reading dates
      const readingDatesDiv = clone.querySelector(".reading-dates");
      const readingParts = [];
      if (bill.previousElectricityDate) {
        readingParts.push(`Last Reading: <span class="font-semibold text-slate-800">${bill.previousElectricityReading}</span> on <span class="font-semibold">${fmtDate(bill.previousElectricityDate)}</span>`);
      }
      if (bill.currentElectricityDate) {
        readingParts.push(`Current Reading: <span class="font-semibold text-slate-800">${bill.currentElectricityReading}</span> on <span class="font-semibold">${fmtDate(bill.currentElectricityDate)}</span>`);
      }
      if (readingParts.length > 0) {
        readingDatesDiv.innerHTML = readingParts.map(p => `<div class="text-slate-600">${p}</div>`).join("");
      }

      // Notes
      if (bill.notes) {
        const notesSection = clone.querySelector(".notes-section");
        notesSection.classList.remove("hidden");
        clone.querySelector(".notes-text").textContent = bill.notes;
      }

      // Share buttons
      clone.querySelector(".shareBtn").setAttribute("data-tenant", bill.tenantId);
      const whatsappLink = clone.querySelector(".whatsappBtn");
      whatsappLink.href = whatsappUrl;

      // Mark fully paid button visibility
      if (status !== "paid" && state.dashboardTab === "all") {
        clone.querySelector(".markPaidBtn").classList.remove("hidden");
        clone.querySelector(".markPaidBtn").setAttribute("data-tenant", bill.tenantId);
      }

      // Partial payment section
      if (state.dashboardTab === "partial") {
        const partialSection = clone.querySelector(".partial-section");
        partialSection.classList.remove("hidden");

        // Update checked states
        const rentCheckbox = clone.querySelector(".rent-paid-cb");
        const elecCheckbox = clone.querySelector(".elec-paid-cb");
        const waterCheckbox = clone.querySelector(".water-paid-cb");

        rentCheckbox.checked = paymentFlags.roomRentPaid;
        elecCheckbox.checked = paymentFlags.electricityPaid;
        waterCheckbox.checked = paymentFlags.waterPaid;

        rentCheckbox.setAttribute("data-tenant", bill.tenantId);
        elecCheckbox.setAttribute("data-tenant", bill.tenantId);
        waterCheckbox.setAttribute("data-tenant", bill.tenantId);
      }

      container.appendChild(clone);
    }
  }

  // ---------- Reset payments ----------
  function renderResetMeta() {
    const container = $("#resetMeta");
    const calc = state.activeCalculation;
    if (!calc || !Array.isArray(calc.bills)) {
      container.textContent = `No saved bills for this month. Save bills from Calculator first.`;
      return;
    }

    const paymentsByMonth = loadPaymentsByMonth();
    const monthPayments = paymentsByMonth[state.monthKey] || {};
    const bills = calc.bills;

    let fullyPaid = 0;
    let pending = 0;
    let partial = 0;
    for (const bill of bills) {
      const paymentFlags = monthPayments[bill.tenantId] || defaultPaymentFlags();
      if (isFullyPaid(bill, paymentFlags)) fullyPaid += 1;
      else if (isPending(bill, paymentFlags)) pending += 1;
      else if (isPartial(bill, paymentFlags)) partial += 1;
    }

    container.innerHTML = `Month: <span class="font-semibold">${state.monthKey}</span> • Fully Paid: <span class="font-semibold text-emerald-700">${fullyPaid}</span> • Pending: <span class="font-semibold text-red-700">${pending}</span> • Partially Paid: <span class="font-semibold text-amber-800">${partial}</span>`;
  }

  function resetPaymentsForActiveMonth() {
    const map = loadPaymentsByMonth();
    map[state.monthKey] = {};
    savePaymentsByMonth(map);
  }

  function resetAllDataForActiveMonth() {
    // 1) Clear payment statuses for month
    const paymentsMap = loadPaymentsByMonth();
    if (paymentsMap && typeof paymentsMap === "object") delete paymentsMap[state.monthKey];
    savePaymentsByMonth(paymentsMap);

    // 2) Remove active calculation mapping for month
    const activeMap = loadActiveCalcByMonth();
    if (activeMap && typeof activeMap === "object") delete activeMap[state.monthKey];
    saveActiveCalcByMonth(activeMap);

    // 3) Remove calculation history entries for month
    const history = loadCalculationsHistory();
    history.entries = Array.isArray(history.entries) ? history.entries.filter((e) => e.monthKey !== state.monthKey) : [];
    saveCalculationsHistory(history);

    // 4) Reset in-memory state for current view
    state.activeCalculation = null;
    state.computedBills = null;
    state.draftTenantInputs = makeDefaultTenantInputs();
    state.draftOccupiedFlags = makeDefaultOccupiedFlags();
    state.draftTotalCommonBill = 0;
  }

  // ---------- Backup / Restore ----------
  function buildBackupObject() {
    return {
      version: 1,
      exportedAt: Date.now(),
      data: {
        // Includes all calculations with notes for each tenant
        calculationsHistory: loadCalculationsHistory(),
        activeCalcByMonth: loadActiveCalcByMonth(),
        paymentsByMonth: loadPaymentsByMonth(),
        lastMonthKey: localStorage.getItem(LS.lastMonthKey) || null,
      },
    };
  }

  function applyBackupObject(obj) {
    if (!obj || typeof obj !== "object" || !obj.data) throw new Error("Invalid backup file");
    const { calculationsHistory, activeCalcByMonth, paymentsByMonth, lastMonthKey } = obj.data;
    if (calculationsHistory) saveCalculationsHistory(calculationsHistory);
    if (activeCalcByMonth) saveActiveCalcByMonth(activeCalcByMonth);
    if (paymentsByMonth) savePaymentsByMonth(paymentsByMonth);
    if (lastMonthKey) localStorage.setItem(LS.lastMonthKey, lastMonthKey);
  }

  async function downloadBackupFile() {
    const backup = buildBackupObject();
    
    // Save to Firebase if logged in
    if (fb.isCloudEnabled && fb.user) {
      await saveBackupToCloud(backup);
    }
    
    // Also download locally
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const now = new Date();
    const fname = `c-rent-backup-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}.txt`;
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    setToast("Backup saved locally and to cloud");
  }

  async function restoreFromFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    applyBackupObject(parsed);
  }

  // ---------- Calculator logic ----------
  let recomputeTimer = null;
  function queueRecompute() {
    window.clearTimeout(recomputeTimer);
    recomputeTimer = window.setTimeout(() => {
      recomputeDraftBills();
    }, 180);
  }

  function recomputeDraftBills() {
    const bills = computeBills({
      tenantInputs: state.draftTenantInputs,
      occupiedFlags: state.draftOccupiedFlags,
      totalCommonBill: state.draftTotalCommonBill,
    });
    state.computedBills = bills;
    renderCalculatorTenants();
  }

  function hydrateDraftFromActiveCalculation(entry) {
    if (!entry) return;
    state.draftTotalCommonBill = toNumber(entry.totalCommonBill);
    state.draftOccupiedFlags = Array.isArray(entry.occupiedFlags)
      ? entry.occupiedFlags.slice(0, TENANT_COUNT).map((v) => !!v)
      : makeDefaultOccupiedFlags();
    state.draftTenantInputs = Array.isArray(entry.tenantInputs)
      ? entry.tenantInputs.slice(0, TENANT_COUNT)
      : makeDefaultTenantInputs();
  }

  function hydrateUIFromDraft() {
    $("#commonBillInput").value = String(state.draftTotalCommonBill);
    renderOccupiedCheckboxes();
    recomputeDraftBills();
    renderCalculatorHistory();
  }

  function resetDraftInputs() {
    state.draftTenantInputs = makeDefaultTenantInputs();
    state.draftOccupiedFlags = makeDefaultOccupiedFlags();
    state.draftTotalCommonBill = 0;
    hydrateUIFromDraft();
  }

  function readDraftInputsFromUI() {
    // Common bill
    state.draftTotalCommonBill = toNumber($("#commonBillInput").value);

    // Tenant fields
    for (let i = 0; i < TENANT_COUNT; i++) {
      const rentEl = $(`#t-${i}-rent`);
      const prevElecEl = $(`#t-${i}-prev-elec`);
      const prevElecDateEl = $(`#t-${i}-prev-elec-date`);
      const currElecEl = $(`#t-${i}-curr-elec`);
      const currElecDateEl = $(`#t-${i}-curr-elec-date`);
      const notesEl = $(`#t-${i}-notes`);
      if (rentEl) state.draftTenantInputs[i].baseRent = toNumber(rentEl.value);
      if (prevElecEl) state.draftTenantInputs[i].previousElectricityReading = toNumber(prevElecEl.value);
      if (prevElecDateEl) state.draftTenantInputs[i].previousElectricityDate = prevElecDateEl.value;
      if (currElecEl) state.draftTenantInputs[i].currentElectricityReading = toNumber(currElecEl.value);
      if (currElecDateEl) state.draftTenantInputs[i].currentElectricityDate = currElecDateEl.value;
      if (notesEl) state.draftTenantInputs[i].notes = notesEl.value;
    }
  }

  function saveDraftToHistoryAndActivate() {
    // Make sure state is current.
    readDraftInputsFromUI();
    recomputeDraftBills();

    const entry = {
      id: uid(),
      monthKey: state.monthKey,
      createdAt: Date.now(),
      totalCommonBill: state.draftTotalCommonBill,
      occupiedFlags: state.draftOccupiedFlags.slice(0, TENANT_COUNT),
      tenantInputs: state.draftTenantInputs.map((t) => ({
        baseRent: toNumber(t.baseRent),
        previousElectricityReading: toNumber(t.previousElectricityReading),
        previousElectricityDate: t.previousElectricityDate || '',
        currentElectricityReading: toNumber(t.currentElectricityReading),
        currentElectricityDate: t.currentElectricityDate || '',
        notes: t.notes || '',
      })),
      bills: state.computedBills.bills,
    };

    const history = loadCalculationsHistory();
    history.entries.push(entry);
    // Trim to keep storage reasonable.
    history.entries = history.entries.sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
    saveCalculationsHistory(history);

    const activeMap = loadActiveCalcByMonth();
    activeMap[state.monthKey] = entry.id;
    saveActiveCalcByMonth(activeMap);
    state.activeCalculation = entry;

    ensurePaymentsForMonth(state.monthKey);
  }

  // ---------- Wiring ----------
  function renderActivePage() {
    // Calculator always uses draft + computedBills.
    if (state.activeCalculation) {
      // Dashboard uses active calculation
      renderDashboardMeta();
      renderDashboardTenants();
    }
  }

  function setTab(tab) {
    state.dashboardTab = tab;
    $("#tabAll").className =
      tab === "all"
        ? "px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
        : "px-4 py-2 rounded-lg text-sm font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 transition";
    $("#tabPending").className =
      tab === "pending"
        ? "px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
        : "px-4 py-2 rounded-lg text-sm font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 transition";
    $("#tabPartial").className =
      tab === "partial"
        ? "px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
        : "px-4 py-2 rounded-lg text-sm font-medium bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 transition";

    renderDashboardTenants();
  }

  // ========== AUTH FUNCTIONS ==========
  // Show signup modal
  function showSignupModal() {
    $("#signupModal").classList.remove("hidden");
    $("#signinModal").classList.add("hidden");
    $("#signupEmail").value = "";
    $("#signupPassword").value = "";
    $("#signupError").classList.add("hidden");
  }

  // Show signin modal
  function showSigninModal() {
    $("#signinModal").classList.remove("hidden");
    $("#signupModal").classList.add("hidden");
    $("#signinEmail").value = "";
    $("#signinPassword").value = "";
    $("#signinError").classList.add("hidden");
  }

  async function handleSignup(email, password) {
    if (!fb.auth) {
      console.error("Firebase auth not initialized");
      $("#signupError").textContent = "Cloud sync is not available. Using guest mode only.";
      $("#signupError").classList.remove("hidden");
      return false;
    }

    const signupContent = $("#signupContent");
    const signupLoading = $("#signupLoading");
    const signupError = $("#signupError");

    if (!email || !email.includes("@")) {
      signupError.textContent = "Please enter a valid email address";
      signupError.classList.remove("hidden");
      return false;
    }

    if (password.length < 6) {
      signupError.textContent = "Password must be at least 6 characters";
      signupError.classList.remove("hidden");
      return false;
    }

    try {
      signupContent.classList.add("hidden");
      signupLoading.classList.remove("hidden");
      signupError.classList.add("hidden");

      // Create user account
      const userCred = await fb.auth.createUserWithEmailAndPassword(email, password);
      console.log("Signup successful:", email);
      
      // Save basic user info to Firebase
      if (fb.db) {
        try {
          await fb.db.ref(`users/${userCred.user.uid}/profile`).set({
            email: email,
            createdAt: Date.now(),
          });
        } catch (dbError) {
          console.warn("Could not save profile to database:", dbError.message);
          // Don't fail signup if database write fails
        }
      }

      setToast("Account created! Please sign in now.");
      // Switch to signin modal
      setTimeout(() => {
        showSigninModal();
      }, 1000);

      return true;
    } catch (e) {
      console.error("Signup error:", e.code, e.message);
      console.error("Full error:", e);
      
      // Log network error details
      if (e.message && e.message.includes("400")) {
        console.error("⚠ 400 Bad Request from Google API");
        console.error("  Likely causes:");
        console.error("  1. Firebase project doesn't exist");
        console.error("  2. Invalid API key in Firebase config");
        console.error("  3. Email/Password auth not enabled in Firebase Console");
        console.error("  4. identitytoolkit API not enabled in Google Cloud");
      }
      
      let errorMsg = "Signup failed. Please try again.";
      
      if (e.code === "auth/email-already-in-use") {
        errorMsg = "This email is already registered. Please sign in instead.";
      } else if (e.code === "auth/invalid-email") {
        errorMsg = "Invalid email address format";
      } else if (e.code === "auth/weak-password") {
        errorMsg = "Password is too weak (min 6 characters)";
      } else if (e.code === "auth/operation-not-allowed") {
        errorMsg = "⚠ Email/password auth is NOT enabled in Firebase Console";
      } else if (e.code === "auth/network-request-failed") {
        errorMsg = "Network error. Check your internet connection.";
      } else if (e.message && e.message.includes("400")) {
        errorMsg = "⚠ Firebase configuration error (400 Bad Request).\nCheck the console and FIREBASE_TROUBLESHOOTING.md.";
      } else {
        errorMsg = `Error: ${e.code || e.message}`;
      }
      
      signupError.textContent = errorMsg;
      signupError.classList.remove("hidden");
      return false;
    } finally {
      signupLoading.classList.add("hidden");
      signupContent.classList.remove("hidden");
    }
  }

  async function handleSignin(email, password) {
    if (!fb.auth) {
      console.error("Firebase auth not initialized");
      $("#signinError").textContent = "Cloud sync is not available. Use guest mode instead.";
      $("#signinError").classList.remove("hidden");
      return false;
    }

    const signinContent = $("#signinContent");
    const signinLoading = $("#signinLoading");
    const signinError = $("#signinError");

    if (!email || !email.includes("@")) {
      signinError.textContent = "Please enter a valid email address";
      signinError.classList.remove("hidden");
      return false;
    }

    if (!password) {
      signinError.textContent = "Please enter your password";
      signinError.classList.remove("hidden");
      return false;
    }

    try {
      signinContent.classList.add("hidden");
      signinLoading.classList.remove("hidden");
      signinError.classList.add("hidden");

      const userCred = await fb.auth.signInWithEmailAndPassword(email, password);
      console.log("Signin successful:", email);
      
      fb.user = userCred.user;
      fb.isCloudEnabled = true;
      updateSyncStatus("Synced", "emerald");
      
      // Load cloud data - async, don't block
      syncFromCloud().catch((e) => {
        console.warn("Cloud load failed:", e.message);
      });
      
      $("#signinModal").classList.add("hidden");
      $("#signupModal").classList.add("hidden");
      $("#syncStatus").classList.remove("hidden");
      
      // Update user email in menu
      const userEmailEl = $("#userEmail");
      if (userEmailEl) userEmailEl.textContent = email;

      return true;
    } catch (e) {
      console.error("Signin error:", e.code, e.message);
      console.error("Full error:", e);
      
      // Log network error details
      if (e.message && e.message.includes("400")) {
        console.error("⚠ 400 Bad Request from Google API");
        console.error("  Likely causes:");
        console.error("  1. Firebase project doesn't exist");
        console.error("  2. Invalid API key in Firebase config");
        console.error("  3. Email/Password auth not enabled in Firebase Console");
        console.error("  4. identitytoolkit API not enabled in Google Cloud");
      }
      
      let errorMsg = "Sign in failed. Please try again.";
      
      if (e.code === "auth/user-not-found") {
        errorMsg = "No account found with this email. Please sign up first.";
      } else if (e.code === "auth/invalid-credential" || e.code === "auth/invalid-password") {
        errorMsg = "Invalid email or password. Please check and try again.";
      } else if (e.code === "auth/invalid-email") {
        errorMsg = "Invalid email address format";
      } else if (e.code === "auth/user-disabled") {
        errorMsg = "This account has been disabled";
      } else if (e.code === "auth/operation-not-allowed") {
        errorMsg = "⚠ Email/password auth is NOT enabled in Firebase Console";
      } else if (e.code === "auth/network-request-failed") {
        errorMsg = "Network error. Check your internet connection.";
      } else if (e.code === "auth/too-many-requests") {
        errorMsg = "Too many failed attempts. Please try again later.";
      } else if (e.message && e.message.includes("400")) {
        errorMsg = "⚠ Firebase configuration error (400 Bad Request).\nCheck the console and FIREBASE_TROUBLESHOOTING.md.";
      } else {
        errorMsg = `Error: ${e.code || e.message}`;
      }
      
      signinError.textContent = errorMsg;
      signinError.classList.remove("hidden");
      return false;
    } finally {
      signinLoading.classList.add("hidden");
      signinContent.classList.remove("hidden");
    }
  }

  async function handleGuestContinue() {
    fb.user = null;
    fb.isCloudEnabled = false;
    $("#signinModal").classList.add("hidden");
    $("#signupModal").classList.add("hidden");
    $("#syncStatus").classList.add("hidden");
    setToast("Using local storage (guest mode)");
  }

  async function cloudLogout() {
    if (!fb.auth) return;
    try {
      await fb.auth.signOut();
      fb.user = null;
      fb.isCloudEnabled = false;
      updateSyncStatus("Offline", "slate");
      showSigninModal();
    } catch (e) {
      console.error("Logout error:", e);
    }
  }

  async function saveBackupToCloud(backupData) {
    if (!fb.isCloudEnabled || !fb.user || !fb.db) {
      console.warn("Cloud backup not available");
      return false;
    }
    try {
      const timestamp = Date.now();
      const ref = fb.db.ref(`users/${fb.user.uid}/backups/${timestamp}`);
      await ref.set(backupData);
      updateSyncStatus("Backup saved", "emerald");
      return true;
    } catch (e) {
      console.error("Cloud backup save failed:", e);
      updateSyncStatus("Backup failed", "red");
      return false;
    }
  }

  async function downloadBackupFromCloud(timestamp) {
    if (!fb.isCloudEnabled || !fb.user || !fb.db) {
      console.warn("Cloud backup not available");
      return null;
    }
    try {
      const snapshot = await fb.db.ref(`users/${fb.user.uid}/backups/${timestamp}`).get();
      return snapshot.val();
    } catch (e) {
      console.error("Cloud backup load failed:", e);
      return null;
    }
  }

  async function setupAuth() {
    if (!fb.auth) {
      console.warn("Firebase auth not available, using guest mode");
      fb.user = null;
      fb.isCloudEnabled = false;
      updateSyncStatus("Offline (No Auth)", "slate");
      showSignupModal();
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      const unsubscribe = fb.auth.onAuthStateChanged(async (user) => {
        if (user) {
          fb.user = user;
          fb.isCloudEnabled = true;
          updateSyncStatus("Synced", "emerald");
          $("#signinModal").classList.add("hidden");
          $("#signupModal").classList.add("hidden");
          $("#syncStatus").classList.remove("hidden");
          
          // Show user email in menu
          const userEmailEl = $("#userEmail");
          if (userEmailEl) userEmailEl.textContent = user.email || "Cloud User";
          
          console.log("User authenticated:", user.email);
          
          // Load cloud data into localStorage - async, don't block init
          syncFromCloud().catch((e) => {
            console.warn("Initial cloud load failed:", e.message);
          });
          
          resolve(true);
        } else {
          fb.user = null;
          fb.isCloudEnabled = false;
          updateSyncStatus("Offline", "slate");
          showSignupModal();
          console.log("No user logged in, showing signup modal");
          resolve(false);
        }
        
        // Unsubscribe after first call - we only need initial auth state
        unsubscribe();
      }, (error) => {
        console.error("Auth state listener error:", error);
        fb.user = null;
        fb.isCloudEnabled = false;
        showSignupModal();
        resolve(false);
      });
    });
  }

  async function syncToCloud() {
    if (!fb.isCloudEnabled || !fb.user) return;
    try {
      const history = loadCalculationsHistory();
      const active = loadActiveCalcByMonth();
      const payments = loadPaymentsByMonth();
      
      await Promise.all([
        cloudSave("calculationsHistory", history),
        cloudSave("activeCalcByMonth", active),
        cloudSave("paymentsByMonth", payments),
      ]);
    } catch (e) {
      console.error("Sync to cloud failed:", e);
    }
  }

  async function syncFromCloud() {
    if (!fb.isCloudEnabled || !fb.user || !fb.db) {
      console.warn("Cloud sync not enabled or user not authenticated");
      return;
    }
    try {
      const cloudHistory = await cloudLoad("calculationsHistory");
      const cloudActive = await cloudLoad("activeCalcByMonth");
      const cloudPayments = await cloudLoad("paymentsByMonth");
      
      if (cloudHistory) {
        localStorage.setItem(LS.calculationsHistory, JSON.stringify(cloudHistory));
        console.log("Synced calculations history from cloud");
      }
      if (cloudActive) {
        localStorage.setItem(LS.activeCalcByMonth, JSON.stringify(cloudActive));
        console.log("Synced active calculations from cloud");
      }
      if (cloudPayments) {
        localStorage.setItem(LS.paymentsByMonth, JSON.stringify(cloudPayments));
        console.log("Synced payments from cloud");
      }
      
      if (cloudHistory || cloudActive || cloudPayments) {
        console.log("Cloud sync completed successfully");
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error("Sync from cloud failed:", e.code, e.message);
      // Don't throw - allow app to continue with local data
    }
  }

  function initEvents() {
    // ========== AUTH EVENTS ==========
    // Signup modal events
    const signupBtn = $("#signupBtn");
    const signupEmail = $("#signupEmail");
    const signupPassword = $("#signupPassword");
    const signupToSigninBtn = $("#signupToSigninBtn");

    if (signupBtn) {
      signupBtn.addEventListener("click", async () => {
        const email = signupEmail.value.trim();
        const password = signupPassword.value.trim();
        if (!email || !password) {
          $("#signupError").textContent = "Please enter email and password";
          $("#signupError").classList.remove("hidden");
          return;
        }
        await handleSignup(email, password);
      });
    }

    if (signupToSigninBtn) {
      signupToSigninBtn.addEventListener("click", () => {
        showSigninModal();
      });
    }

    //Signin modal events
    const signinBtn = $("#signinBtn");
    const signinEmail = $("#signinEmail");
    const signinPassword = $("#signinPassword");
    const signinGuestBtn = $("#signinGuestBtn");
    const signinToSignupBtn = $("#signinToSignupBtn");

    if (signinBtn) {
      signinBtn.addEventListener("click", async () => {
        const email = signinEmail.value.trim();
        const password = signinPassword.value.trim();
        if (!email || !password) {
          $("#signinError").textContent = "Please enter email and password";
          $("#signinError").classList.remove("hidden");
          return;
        }
        await handleSignin(email, password);
      });
    }

    if (signinGuestBtn) {
      signinGuestBtn.addEventListener("click", () => {
        handleGuestContinue();
      });
    }

    if (signinToSignupBtn) {
      signinToSignupBtn.addEventListener("click", () => {
        showSignupModal();
      });
    }

    const userMenuBtn = $("#userMenuBtn");
    const userMenu = $("#userMenu");
    const logoutBtn = $("#logoutBtn");

    if (userMenuBtn) {
      userMenuBtn.addEventListener("click", () => {
        const isHidden = userMenu.classList.contains("hidden");
        userMenu.classList.toggle("hidden");
        userMenuBtn.setAttribute("aria-expanded", isHidden ? "true" : "false");
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        await cloudLogout();
        userMenu.classList.add("hidden");
      });
    }

    // Close menu when clicking outside
    document.addEventListener("click", (e) => {
      if (!userMenuBtn.contains(e.target) && !userMenu.contains(e.target)) {
        userMenu.classList.add("hidden");
        userMenuBtn.setAttribute("aria-expanded", "false");
      }
    });

    $("#navCalculator").addEventListener("click", () => {
      setNavActive("calculator");
    });
    $("#navDashboard").addEventListener("click", () => {
      setNavActive("dashboard");
      renderDashboardMeta();
      renderDashboardTenants();
    });
    $("#navReset").addEventListener("click", () => {
      setNavActive("reset");
      renderResetMeta();
    });

    $("#recalcBtn").addEventListener("click", () => {
      readDraftInputsFromUI();
      recomputeDraftBills();
      setToast("Bills calculated");
    });

    // EVENT DELEGATION: Single listener for all tenant input fields using data attributes
    const calculatorContainer = $("#calculator-tenants");
    calculatorContainer.addEventListener("input", (e) => {
      const target = e.target;
      const tenantIndex = Number(target.getAttribute("data-tenant-index"));
      const fieldType = target.getAttribute("data-field-type");
      if (!Number.isFinite(tenantIndex) || !fieldType) return;
      
      if (fieldType === "rent") {
        state.draftTenantInputs[tenantIndex].baseRent = toNumber(target.value);
        queueRecompute();
      } else if (fieldType === "prev-elec") {
        state.draftTenantInputs[tenantIndex].previousElectricityReading = toNumber(target.value);
        queueRecompute();
      } else if (fieldType === "prev-elec-date") {
        state.draftTenantInputs[tenantIndex].previousElectricityDate = target.value;
        queueRecompute();
      } else if (fieldType === "curr-elec") {
        state.draftTenantInputs[tenantIndex].currentElectricityReading = toNumber(target.value);
        queueRecompute();
      } else if (fieldType === "curr-elec-date") {
        state.draftTenantInputs[tenantIndex].currentElectricityDate = target.value;
        queueRecompute();
      } else if (fieldType === "notes") {
        state.draftTenantInputs[tenantIndex].notes = target.value; // Notes don't recompute
      }
    });

    // EVENT DELEGATION: Dashboard buttons and checkboxes (share, mark paid, payment components)
    const dashboardContainer = $("#dashboard-tenants");
    dashboardContainer.addEventListener("click", async (e) => {
      // Share button
      if (e.target.closest(".shareBtn")) {
        const card = e.target.closest(".group");
        const shareText = card?.querySelector("[data-share-text]")?.getAttribute("data-share-text");
        if (shareText) {
          try {
            await safeClipboardWrite(shareText);
            setToast("Share text copied");
          } catch {
            setToast("Copy failed. You can use WhatsApp instead.");
          }
        }
      }
      // Mark Fully Paid button
      else if (e.target.closest(".markPaidBtn")) {
        const btn = e.target.closest(".markPaidBtn");
        const tenantId = Number(btn.getAttribute("data-tenant"));
        const payments = ensurePaymentsForMonth(state.monthKey);
        payments[state.monthKey][tenantId] = {
          roomRentPaid: true,
          electricityPaid: true,
          waterPaid: true,
        };
        savePaymentsByMonth(payments);
        btn.closest(".group").classList.add("paid-transition");
        setTimeout(() => {
          renderDashboardMeta();
          renderDashboardTenants();
        }, 500);
        setToast("Marked fully paid");
      }
    });
    
    // Event delegation for payment component checkboxes
    dashboardContainer.addEventListener("change", (e) => {
      if (e.target.classList.contains("componentCb")) {
        const checkbox = e.target;
        const label = checkbox.closest("label");
        const card = checkbox.closest(".group");
        const paymentRow = card?.querySelector("[data-bill-tenantid]");
        const tenantId = Number(paymentRow?.getAttribute("data-bill-tenantid"));
        const kind = checkbox.getAttribute("data-kind");
        
        if (!isNaN(tenantId)) {
          const payments = ensurePaymentsForMonth(state.monthKey);
          const current = payments[state.monthKey][tenantId] || defaultPaymentFlags();
          current[kind] = checkbox.checked;
          payments[state.monthKey][tenantId] = current;
          savePaymentsByMonth(payments);
          renderDashboardTenants();
        }
      }
    });

    $("#calcResetBtn").addEventListener("click", () => {
      resetDraftInputs();
      setToast("Inputs reset");
    });

    $("#saveBillsBtn").addEventListener("click", () => {
      try {
        saveDraftToHistoryAndActivate();
        setNavActive("dashboard");
        state.dashboardTab = "all";
        setTab("all");
        renderDashboardMeta();
        renderDashboardTenants();
        setToast("Bills saved");
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(e);
        alert("Could not save bills. Please check inputs and try again.");
      }
    });

    $("#resetPaymentsBtn").addEventListener("click", () => {
      const calc = state.activeCalculation;
      if (!calc || !Array.isArray(calc.bills)) {
        setToast("Save bills first, then you can reset payments.");
        return;
      }

      const ok = window.confirm(
        `Reset all payment status for ${state.monthKey}? This will clear the paid/pending/partial component checkboxes, but keep the bills saved.`
      );
      if (!ok) return;

      resetPaymentsForActiveMonth();
      renderResetMeta();
      renderDashboardMeta();
      renderDashboardTenants();
      setToast("Payment statuses reset");
    });

    $("#resetAllBtn").addEventListener("click", () => {
      const ok = window.confirm(
        `Reset EVERYTHING for ${state.monthKey}? This will delete saved bills + all payment statuses for the month.`
      );
      if (!ok) return;

      resetAllDataForActiveMonth();
      // Refresh UI
      hydrateUIFromDraft();
      renderResetMeta();
      renderDashboardMeta();
      renderDashboardTenants();
      setToast("Month data reset");
    });

    // Backup / restore
    const downloadBackupBtn = $("#downloadBackupBtn");
    const restoreBackupBtn = $("#restoreBackupBtn");
    const restoreFileInput = $("#restoreFileInput");

    if (downloadBackupBtn) {
      downloadBackupBtn.addEventListener("click", () => {
        try {
          downloadBackupFile();
          setToast("Backup downloaded");
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error(e);
          alert("Could not create backup file.");
        }
      });
    }

    if (restoreBackupBtn && restoreFileInput) {
      restoreBackupBtn.addEventListener("click", () => {
        restoreFileInput.value = "";
        restoreFileInput.click();
      });

      restoreFileInput.addEventListener("change", async () => {
        const file = restoreFileInput.files?.[0];
        if (!file) return;
        try {
          await restoreFromFile(file);
          // Reload in-memory state from restored storage
          const savedMonth = localStorage.getItem(LS.lastMonthKey);
          const today = monthKeyFromDate(new Date());
          state.monthKey = savedMonth || today;
          $("#monthSelect").value = state.monthKey;

          const active = getActiveCalculationEntry(state.monthKey);
          state.activeCalculation = active;
          if (active) hydrateDraftFromActiveCalculation(active);
          else {
            state.draftTenantInputs = makeDefaultTenantInputs();
            state.draftOccupiedFlags = makeDefaultOccupiedFlags();
            state.draftTotalCommonBill = 0;
          }

          hydrateUIFromDraft();
          renderCalculatorTenants();
          renderDashboardMeta();
          renderDashboardTenants();
          renderResetMeta();
          setToast("Backup restored");
        } catch (e) {
          // eslint-disable-next-line no-console
          console.error(e);
          alert("Invalid or corrupted backup file.");
        }
      });
    }

    $("#tabAll").addEventListener("click", () => setTab("all"));
    $("#tabPending").addEventListener("click", () => setTab("pending"));
    $("#tabPartial").addEventListener("click", () => setTab("partial"));

    $("#monthSelect").addEventListener("change", () => {
      const mk = $("#monthSelect").value;
      if (!mk) return;
      state.monthKey = mk;
      localStorage.setItem(LS.lastMonthKey, mk);
      // Hydrate for selected month.
      const active = getActiveCalculationEntry(mk);
      state.activeCalculation = active;
      state.dashboardTab = "all";
      setNavActive("calculator");

      // Load draft from active calc if it exists; else default.
      if (active) hydrateDraftFromActiveCalculation(active);
      else {
        state.draftTenantInputs = makeDefaultTenantInputs();
        state.draftOccupiedFlags = makeDefaultOccupiedFlags();
        state.draftTotalCommonBill = 0;
      }
      hydrateUIFromDraft();

      // Also update dashboard (if user is there).
      renderDashboardMeta();
      renderDashboardTenants();
    });

    // Logo maximize/minimize modal
    // (Removed - using simplified text-based logo)
  }

  function init() {
    initEvents();
  }

  async function initApp() {
    // Wait for Firebase SDK to load first
    await waitForFirebase();
    
    // Initialize Firebase
    const firebaseReady = initFirebase();
    if (!firebaseReady) {
      console.warn("Firebase SDK not available. App will work in guest-only mode.");
      // Show signup modal but user can continue as guest
      // Don't block app initialization
    }
    
    // Setup Firebase auth (if Firebase is ready)
    if (firebaseReady && fb.auth) {
      try {
        await setupAuth();
      } catch (authError) {
        console.error("Auth setup failed:", authError);
        // Continue with guest mode
        fb.user = null;
        fb.isCloudEnabled = false;
      }
    } else if (!firebaseReady) {
      // Firebase not available - show signup modal but allow guest mode
      showSignupModal();
      updateSyncStatus("No Firebase", "slate");
    }

    const savedMonth = localStorage.getItem(LS.lastMonthKey);
    const today = monthKeyFromDate(new Date());
    state.monthKey = savedMonth || today;
    $("#monthSelect").value = state.monthKey;

    const active = getActiveCalculationEntry(state.monthKey);
    state.activeCalculation = active;

    // Default draft:
    if (active) hydrateDraftFromActiveCalculation(active);
    else {
      state.draftTenantInputs = makeDefaultTenantInputs();
      state.draftOccupiedFlags = makeDefaultOccupiedFlags();
      state.draftTotalCommonBill = 0;
    }

    // Initial UI
    hydrateUIFromDraft();
    renderDashboardMeta();
    renderDashboardTenants();
    renderResetMeta();

    // Handle PWA shortcuts and URL parameters
    const urlParams = new URLSearchParams(window.location.search);
    const pageParam = urlParams.get('page');
    
    // Start on specified page or default to calculator
    if (pageParam === 'dashboard') {
      setNavActive("dashboard");
      renderDashboardMeta();
      renderDashboardTenants();
    } else if (pageParam === 'reset') {
      setNavActive("reset");
      renderResetMeta();
    } else {
      setNavActive("calculator");
    }
  }

  init();
  initApp().catch((e) => {
    // eslint-disable-next-line no-console
    console.error("App init error:", e);
  });

  // ========== FIREBASE DIAGNOSTICS (For troubleshooting) ==========
  // Type: firebaseDiagnostics() in browser console
  window.firebaseDiagnostics = function() {
    console.clear();
    console.log("=== FIREBASE DIAGNOSTICS ===\n");
    
    console.log("1. SDK LOADED:");
    console.log("   Firebase:", typeof firebase !== "undefined" ? "✓ YES" : "✗ NO");
    if (typeof firebase !== "undefined") {
      console.log("   Version:", firebase.SDK_VERSION || "unknown");
      console.log("   Apps initialized:", firebase.apps.length);
    }
    
    console.log("\n2. FIREBASE SERVICES:");
    console.log("   App:", fb.app ? "✓ YES" : "✗ NO");
    console.log("   Auth:", fb.auth ? "✓ YES" : "✗ NO");
    console.log("   Database:", fb.db ? "✓ YES" : "✗ NO");
    
    console.log("\n3. FIREBASE CONFIG:");
    console.log("   Project ID:", firebaseConfig.projectId);
    console.log("   Auth Domain:", firebaseConfig.authDomain);
    console.log("   API Key:", firebaseConfig.apiKey.substring(0, 15) + "...");
    
    console.log("\n4. AUTHENTICATION STATE:");
    if (fb.auth) {
      fb.auth.currentUser ? 
        console.log("   User:", fb.auth.currentUser.email, "✓ LOGGED IN") :
        console.log("   User: None (not logged in)");
    } else {
      console.log("   Auth not initialized");
    }
    
    console.log("\n5. CLOUD SYNC:");
    console.log("   Enabled:", fb.isCloudEnabled ? "✓ YES" : "✗ NO");
    console.log("   User:", fb.user ? fb.user.email : "None");
    
    console.log("\n6. TROUBLESHOOTING TIPS:");
    if (!fb.auth) {
      console.log("   ⚠ Auth not available - check Firebase Console");
      console.log("     → Enable Email/Password authentication");
      console.log("     → Verify API key in app.js config");
    }
    if (!fb.db) {
      console.log("   ⚠ Database not available - optional but recommended");
      console.log("     → Create Realtime Database in Firebase Console");
    }
    if (!fb.auth && !fb.db) {
      console.log("   ✗ NO Firebase services working!");
      console.log("     → Check Firebase config in app.js");
      console.log("     → Verify project exists on https://console.firebase.google.com/");
    }
    
    console.log("\n7. NEXT STEPS:");
    console.log("   • Try: firebaseTestSignup() for test signup");
    console.log("   • Try: firebaseTestSignin() for test signin");
    console.log("   • Read: FIREBASE_TROUBLESHOOTING.md");
  };
  
  window.firebaseTestSignup = async function() {
    if (!fb.auth) {
      console.error("Auth not available");
      return;
    }
    const testEmail = `test${Date.now()}@example.com`;
    const testPassword = "test123456";
    console.log("Testing signup with:", testEmail);
    try {
      const cred = await fb.auth.createUserWithEmailAndPassword(testEmail, testPassword);
      console.log("✓ Signup successful! Email:", cred.user.email);
      return cred;
    } catch (e) {
      console.error("✗ Signup failed:", e.code, e.message);
      return null;
    }
  };
  
  window.firebaseTestSignin = async function(email = "test@example.com", password = "test123456") {
    if (!fb.auth) {
      console.error("Auth not available");
      return;
    }
    console.log("Testing signin with:", email);
    try {
      const cred = await fb.auth.signInWithEmailAndPassword(email, password);
      console.log("✓ Signin successful! Email:", cred.user.email);
      return cred;
    } catch (e) {
      console.error("✗ Signin failed:", e.code, e.message);
      if (e.message && e.message.includes("400")) {
        console.error("\n⚠ 400 Error - Firebase project misconfiguration:");
        console.error("  1. Check that project 'c-rent-sync' exists");
        console.error("  2. Verify Email/Password auth is enabled");
        console.error("  3. Check Firebase config matches your project");
        console.error("  4. Try: firebaseDiagnostics()");
      }
      return null;
    }
  };

  // Register service worker for PWA support
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Service worker registration failed, continue without it
      });
    });
  }
})();

