const STORAGE_KEYS = {
  vehicles: "speedrent_vehicles_v1",
  reservations: "speedrent_reservations_v1",
  policy: "speedrent_policy_v1",
  lang: "speedrent_lang_v1"
};

let state = {
  vehicles: [],
  reservations: [],
  policy: { vat_rate: 0.14, minimum_driver_age: 21, free_cancellation_hours: 24, late_cancellation_fee_days: 1 },
  lang: localStorage.getItem(STORAGE_KEYS.lang) || "en",
  activeReceiptId: null
};

const I18N = {
  en: {
    brandSub: "Fleet & Reservation System",
    navFleet: "Browse Fleet",
    navBookings: "Bookings & Receipts",
    navAdmin: "Staff & Admin",
    langBtn: "عربي",
    heroTitle: "Reserve Your Vehicle in Minutes",
    heroDesc: "Real-time availability, automatic 14% VAT calculation, refundable security deposit, and instant receipts.",
    reserve: "Reserve",
    unavailable: "Unavailable for Selected Dates",
    cancelBtn: "Cancel Booking",
    receiptBtn: "View Receipt",
    printBtn: "Print Receipt"
  },
  ar: {
    brandSub: "نظام إدارة الأسطول والحجوزات",
    navFleet: "تصفح السيارات",
    navBookings: "الحجوزات والإيصالات",
    navAdmin: "الموظفون والإدارة",
    langBtn: "EN",
    heroTitle: "احجز سيارتك في دقائق",
    heroDesc: "توافر فوري، حساب تلقائي لضريبة القيمة المضافة 14%، تأمين مسترد، وإيصالات فورية.",
    reserve: "احجز الآن",
    unavailable: "غير متاحة للتواريخ المحددة",
    cancelBtn: "إلغاء الحجز",
    receiptBtn: "عرض الإيصال",
    printBtn: "طباعة الإيصال"
  }
};

function saveState() {
  localStorage.setItem(STORAGE_KEYS.vehicles, JSON.stringify(state.vehicles));
  localStorage.setItem(STORAGE_KEYS.reservations, JSON.stringify(state.reservations));
  localStorage.setItem(STORAGE_KEYS.policy, JSON.stringify(state.policy));
  localStorage.setItem(STORAGE_KEYS.lang, state.lang);
}

async function initApp() {
  const savedVehicles = localStorage.getItem(STORAGE_KEYS.vehicles);
  const savedReservations = localStorage.getItem(STORAGE_KEYS.reservations);
  const savedPolicy = localStorage.getItem(STORAGE_KEYS.policy);

  if (savedVehicles && savedReservations && savedPolicy) {
    state.vehicles = JSON.parse(savedVehicles);
    state.reservations = JSON.parse(savedReservations);
    state.policy = JSON.parse(savedPolicy);
  } else {
    const [vRes, rRes, pRes] = await Promise.all([
      fetch("data/vehicles.json"),
      fetch("data/reservations.json"),
      fetch("data/rate_policy.json")
    ]);
    state.vehicles = await vRes.json();
    state.reservations = await rRes.json();
    state.policy = await pRes.json();
    saveState();
  }

  setDefaultDates();
  bindEvents();
  applyLanguage();
  renderAll();
}

function setDefaultDates() {
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400000);
  const after3Days = new Date(today.getTime() + 4 * 86400000);

  const pickupInput = document.getElementById("pickup-date");
  const returnInput = document.getElementById("return-date");
  if (!pickupInput.value) pickupInput.value = tomorrow.toISOString().slice(0, 10);
  if (!returnInput.value) returnInput.value = after3Days.toISOString().slice(0, 10);
}

function getRentalDays(pickupStr, returnStr) {
  const start = new Date(pickupStr);
  const end = new Date(returnStr);
  const diffDays = Math.ceil((end - start) / 86400000);
  return Math.max(1, diffDays);
}

function hasDateOverlap(vehicleId, pickupStr, returnStr, ignoreResId = null) {
  const newStart = new Date(pickupStr).getTime();
  const newEnd = new Date(returnStr).getTime();

  return state.reservations.some((res) => {
    if (res.vehicle_id !== vehicleId) return false;
    if (ignoreResId && res.reservation_id === ignoreResId) return false;
    if (res.status === "Cancelled") return false;

    const existingStart = new Date(res.pickup_date).getTime();
    const existingEnd = new Date(res.return_date).getTime();
    return newStart < existingEnd && newEnd > existingStart;
  });
}

function getSelectedExtrasDaily() {
  return Array.from(document.querySelectorAll(".extra-cb:checked")).reduce(
    (sum, el) => sum + Number(el.value || 0),
    0
  );
}

function calculateQuote(vehicle, pickupStr, returnStr, extrasDaily) {
  const days = getRentalDays(pickupStr, returnStr);
  const extrasTotal = extrasDaily * days;
  const subtotal = vehicle.daily_rate_egp * days + extrasTotal;
  const vatRate = state.policy.vat_rate ?? 0.14;
  const vat = Number((subtotal * vatRate).toFixed(2));
  const total = Number((subtotal + vat).toFixed(2));
  const deposit = Number(vehicle.deposit_egp || 3000);

  return { days, extrasTotal, subtotal, vat, total, deposit };
}

function renderFleet() {
  const grid = document.getElementById("fleet-grid");
  const pickupStr = document.getElementById("pickup-date").value;
  const returnStr = document.getElementById("return-date").value;
  const category = document.getElementById("category-filter").value;
  const transmission = document.getElementById("transmission-filter").value;
  const maxRate = Number(document.getElementById("max-rate").value);
  document.getElementById("max-rate-val").textContent = maxRate;

  const t = I18N[state.lang];
  const filtered = state.vehicles.filter((v) => {
    const matchCat = category === "ALL" || v.category === category;
    const matchTrans = transmission === "ALL" || v.transmission === transmission;
    const matchPrice = v.daily_rate_egp <= maxRate;
    return matchCat && matchTrans && matchPrice;
  });

  grid.innerHTML = filtered
    .map((v) => {
      const isOperational = v.status === "Available";
      const overlap = pickupStr && returnStr ? hasDateOverlap(v.vehicle_id, pickupStr, returnStr) : false;
      const canBook = isOperational && !overlap;

      const badgeClass = isOperational ? "badge-available" : "badge-maintenance";
      const statusText = overlap && isOperational ? t.unavailable : v.status;

      return `
        <article class="car-card">
          <img src="${v.photo_url}" alt="${v.brand} ${v.model}" />
          <div class="car-body">
            <div class="car-meta">
              <span>${v.category} • ${v.transmission}</span>
              <span class="badge ${badgeClass}">${statusText}</span>
            </div>
            <h3>${v.brand} ${v.model} (${v.year})</h3>
            <div class="car-meta">
              <span>${v.plate_number}</span>
              <span>${t.depositLabel || "Deposit"}: ${v.deposit_egp} EGP</span>
            </div>
            <div class="car-price">${v.daily_rate_egp} EGP / day</div>
            <button type="button" class="btn-primary" ${canBook ? "" : "disabled"} onclick="openBooking('${v.vehicle_id}')">
              ${canBook ? t.reserve : t.unavailable}
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

window.openBooking = function (vehicleId) {
  const vehicle = state.vehicles.find((v) => v.vehicle_id === vehicleId);
  if (!vehicle) return;

  document.getElementById("selected-vehicle-id").value = vehicle.vehicle_id;
  document.getElementById("selected-car-summary").textContent =
    `${vehicle.brand} ${vehicle.model} (${vehicle.plate_number}) — ${vehicle.daily_rate_egp} EGP/day`;
  document.getElementById("booking-error").textContent = "";
  document.getElementById("booking-panel").classList.remove("hidden");
  updateCostBreakdown();
  document.getElementById("booking-panel").scrollIntoView({ behavior: "smooth" });
};

function updateCostBreakdown() {
  const vehicleId = document.getElementById("selected-vehicle-id").value;
  const vehicle = state.vehicles.find((v) => v.vehicle_id === vehicleId);
  if (!vehicle) return;

  const pickupStr = document.getElementById("pickup-date").value;
  const returnStr = document.getElementById("return-date").value;
  const q = calculateQuote(vehicle, pickupStr, returnStr, getSelectedExtrasDaily());

  document.getElementById("cost-breakdown").innerHTML = `
    <div>Days: <strong>${q.days}</strong></div>
    <div>Extras Total: <strong>${q.extrasTotal} EGP</strong></div>
    <div>Subtotal: <strong>${q.subtotal} EGP</strong></div>
    <div>VAT (14%): <strong>${q.vat} EGP</strong></div>
    <div>Total Rental Payable: <strong>${q.total} EGP</strong></div>
    <div>Refundable Security Deposit: <strong>${q.deposit} EGP</strong></div>
  `;
}

function handleBookingSubmit(e) {
  e.preventDefault();
  const errorEl = document.getElementById("booking-error");
  errorEl.textContent = "";

  const vehicleId = document.getElementById("selected-vehicle-id").value;
  const vehicle = state.vehicles.find((v) => v.vehicle_id === vehicleId);
  const pickupStr = document.getElementById("pickup-date").value;
  const returnStr = document.getElementById("return-date").value;
  const age = Number(document.getElementById("cust-age").value);

  if (!vehicle || !pickupStr || !returnStr) return;
  if (new Date(returnStr) <= new Date(pickupStr)) {
    errorEl.textContent = "Return date must be after pickup date.";
    return;
  }
  if (age < (state.policy.minimum_driver_age || 21)) {
    errorEl.textContent = `Minimum driver age is ${state.policy.minimum_driver_age || 21}.`;
    return;
  }
  if (hasDateOverlap(vehicle.vehicle_id, pickupStr, returnStr)) {
    errorEl.textContent = "This car is already booked for overlapping dates.";
    return;
  }

  const q = calculateQuote(vehicle, pickupStr, returnStr, getSelectedExtrasDaily());
  const nextNum = 1001 + state.reservations.length;
  const newRes = {
    reservation_id: `SR-${nextNum}`,
    vehicle_id: vehicle.vehicle_id,
    customer_name: document.getElementById("cust-name").value.trim(),
    customer_phone: document.getElementById("cust-phone").value.trim(),
    customer_email: document.getElementById("cust-email").value.trim(),
    license_number: document.getElementById("cust-license").value.trim(),
    pickup_date: pickupStr,
    return_date: returnStr,
    rental_days: q.days,
    extras_egp: q.extrasTotal,
    subtotal_egp: q.subtotal,
    vat_egp: q.vat,
    total_egp: q.total,
    deposit_egp: q.deposit,
    payment_method: document.getElementById("payment-method").value,
    status: "Confirmed"
  };

  state.reservations.unshift(newRes);
  saveState();
  document.getElementById("booking-form").reset();
  document.getElementById("booking-panel").classList.add("hidden");
  switchView("bookings-view");
  renderBookings();
  openReceipt(newRes.reservation_id);
  renderFleet();
  renderAdmin();
}

function renderBookings() {
  const list = document.getElementById("bookings-list");
  const t = I18N[state.lang];

  list.innerHTML = state.reservations
    .map((r) => {
      const car = state.vehicles.find((v) => v.vehicle_id === r.vehicle_id);
      const carName = car ? `${car.brand} ${car.model} (${car.plate_number})` : r.vehicle_id;
      const badgeClass = r.status === "Cancelled" ? "badge-cancelled" : "badge-available";

      return `
        <div class="booking-item">
          <div>
            <strong>${r.reservation_id}</strong> — ${r.customer_name}
            <div class="muted">${carName} | ${r.pickup_date} → ${r.return_date} (${r.rental_days}d)</div>
            <div>Total: <strong>${r.total_egp} EGP</strong> (+ ${r.deposit_egp} EGP deposit)</div>
          </div>
          <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
            <span class="badge ${badgeClass}">${r.status}</span>
            <button type="button" class="btn-secondary" onclick="openReceipt('${r.reservation_id}')">${t.receiptBtn}</button>
            ${
              r.status !== "Cancelled" && r.status !== "Completed"
                ? `<button type="button" class="btn-secondary" onclick="cancelReservation('${r.reservation_id}')">${t.cancelBtn}</button>`
                : ""
            }
          </div>
        </div>
      `;
    })
    .join("");
}

window.cancelReservation = function (resId) {
  const res = state.reservations.find((r) => r.reservation_id === resId);
  if (!res) return;

  const hoursUntilPickup = (new Date(res.pickup_date).getTime() - Date.now()) / (1000 * 60 * 60);
  const car = state.vehicles.find((v) => v.vehicle_id === res.vehicle_id);
  const fee = hoursUntilPickup >= 24 ? 0 : (car ? car.daily_rate_egp : 1000);

  alert(
    fee === 0
      ? `Free cancellation applied (24+ hours before pickup). Booking ${res.reservation_id} is now Cancelled.`
      : `Within 24 hours of pickup: 1-day cancellation fee of ${fee} EGP applies to ${res.reservation_id}.`
  );

  res.status = "Cancelled";
  res.cancellation_fee_egp = fee;
  saveState();
  renderBookings();
  renderFleet();
  renderAdmin();
};

window.openReceipt = function (resId) {
  const r = state.reservations.find((item) => item.reservation_id === resId);
  if (!r) return;

  const car = state.vehicles.find((v) => v.vehicle_id === r.vehicle_id);
  document.getElementById("receipt-content").innerHTML = `
    <h3>SpeedRent — Official Rental Receipt</h3>
    <p><strong>Receipt / Booking ID:</strong> ${r.reservation_id} | <strong>Status:</strong> ${r.status}</p>
    <p><strong>Customer:</strong> ${r.customer_name} (${r.customer_phone})</p>
    <p><strong>Vehicle:</strong> ${car ? `${car.brand} ${car.model} — ${car.plate_number}` : r.vehicle_id}</p>
    <p><strong>Rental Period:</strong> ${r.pickup_date} to ${r.return_date} (${r.rental_days} days)</p>
    <hr style="margin:0.75rem 0;border-color:rgba(148,163,184,0.2);" />
    <p>Extras: ${r.extras_egp} EGP</p>
    <p>Subtotal: ${r.subtotal_egp} EGP</p>
    <p>VAT (14%): ${r.vat_egp} EGP</p>
    <p><strong>Total Paid: ${r.total_egp} EGP</strong> (${r.payment_method})</p>
    <p>Refundable Deposit: ${r.deposit_egp} EGP</p>
    ${r.cancellation_fee_egp ? `<p>Cancellation Fee: ${r.cancellation_fee_egp} EGP</p>` : ""}
  `;
  document.getElementById("receipt-card").classList.remove("hidden");
};

function renderAdmin() {
  const activeBookings = state.reservations.filter((r) => r.status !== "Cancelled");
  const totalRevenue = activeBookings.reduce((sum, r) => sum + Number(r.total_egp || 0), 0);
  const availableCount = state.vehicles.filter((v) => v.status === "Available").length;

  document.getElementById("admin-stats").innerHTML = `
    <div class="stat-card"><div class="muted">Total Fleet</div><div class="stat-value">${state.vehicles.length}</div></div>
    <div class="stat-card"><div class="muted">Available Cars</div><div class="stat-value">${availableCount}</div></div>
    <div class="stat-card"><div class="muted">Active Bookings</div><div class="stat-value">${activeBookings.length}</div></div>
    <div class="stat-card"><div class="muted">Gross Revenue</div><div class="stat-value">${totalRevenue.toLocaleString()} EGP</div></div>
  `;

  document.getElementById("admin-fleet-table").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Vehicle</th>
          <th>Plate</th>
          <th>Category</th>
          <th>Daily Rate</th>
          <th>Status</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
        ${state.vehicles
          .map(
            (v) => `
          <tr>
            <td>${v.vehicle_id}</td>
            <td>${v.brand} ${v.model}</td>
            <td>${v.plate_number}</td>
            <td>${v.category}</td>
            <td>${v.daily_rate_egp} EGP</td>
            <td>
              <select onchange="updateVehicleStatus('${v.vehicle_id}', this.value)">
                <option value="Available" ${v.status === "Available" ? "selected" : ""}>Available</option>
                <option value="Maintenance" ${v.status === "Maintenance" ? "selected" : ""}>Maintenance</option>
                <option value="Out of service" ${v.status === "Out of service" ? "selected" : ""}>Out of service</option>
              </select>
            </td>
            <td>
              <button type="button" class="btn-secondary" onclick="removeVehicle('${v.vehicle_id}')">Remove</button>
            </td>
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

window.updateVehicleStatus = function (vehicleId, newStatus) {
  const car = state.vehicles.find((v) => v.vehicle_id === vehicleId);
  if (!car) return;
  car.status = newStatus;
  saveState();
  renderFleet();
  renderAdmin();
};

window.removeVehicle = function (vehicleId) {
  const hasFuture = state.reservations.some(
    (r) => r.vehicle_id === vehicleId && r.status !== "Cancelled" && r.status !== "Completed"
  );
  if (hasFuture) {
    alert("Cannot remove vehicle while active or upcoming reservations exist.");
    return;
  }
  state.vehicles = state.vehicles.filter((v) => v.vehicle_id !== vehicleId);
  saveState();
  renderFleet();
  renderAdmin();
};

function handleAddVehicle(e) {
  e.preventDefault();
  const newCar = {
    vehicle_id: `VEH-${String(state.vehicles.length + 1).padStart(3, "0")}`,
    plate_number: document.getElementById("new-plate").value.trim(),
    brand: document.getElementById("new-brand").value.trim(),
    model: document.getElementById("new-model").value.trim(),
    year: 2025,
    category: document.getElementById("new-category").value,
    transmission: document.getElementById("new-transmission").value,
    seats: 5,
    daily_rate_egp: Number(document.getElementById("new-rate").value),
    deposit_egp: Number(document.getElementById("new-deposit").value),
    mileage_km: 100,
    status: "Available",
    photo_url: document.getElementById("new-photo").value.trim()
  };
  state.vehicles.push(newCar);
  saveState();
  e.target.reset();
  renderFleet();
  renderAdmin();
}

function applyLanguage() {
  const isAr = state.lang === "ar";
  document.documentElement.lang = isAr ? "ar" : "en";
  document.documentElement.dir = isAr ? "rtl" : "ltr";

  const t = I18N[state.lang];
  document.getElementById("brand-sub").textContent = t.brandSub;
  document.getElementById("nav-fleet").textContent = t.navFleet;
  document.getElementById("nav-bookings").textContent = t.navBookings;
  document.getElementById("nav-admin").textContent = t.navAdmin;
  document.getElementById("lang-toggle").textContent = t.langBtn;
  document.getElementById("hero-title").textContent = t.heroTitle;
  document.getElementById("hero-desc").textContent = t.heroDesc;
}

function switchView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(viewId).classList.add("active");

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewId);
  });
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("lang-toggle").addEventListener("click", () => {
    state.lang = state.lang === "en" ? "ar" : "en";
    saveState();
    applyLanguage();
    renderFleet();
    renderBookings();
  });

  ["pickup-date", "return-date", "category-filter", "transmission-filter", "max-rate"].forEach((id) => {
    document.getElementById(id).addEventListener("input", () => {
      renderFleet();
      updateCostBreakdown();
    });
  });

  document.querySelectorAll(".extra-cb").forEach((cb) => {
    cb.addEventListener("change", updateCostBreakdown);
  });

  document.getElementById("close-booking").addEventListener("click", () => {
    document.getElementById("booking-panel").classList.add("hidden");
  });

  document.getElementById("booking-form").addEventListener("submit", handleBookingSubmit);
  document.getElementById("add-vehicle-form").addEventListener("submit", handleAddVehicle);

  document.getElementById("print-receipt-btn").addEventListener("click", () => window.print());
  document.getElementById("close-receipt-btn").addEventListener("click", () => {
    document.getElementById("receipt-card").classList.add("hidden");
  });
}

function renderAll() {
  renderFleet();
  renderBookings();
  renderAdmin();
}

initApp();