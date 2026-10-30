(function () {
  "use strict";

  const Api = window.DNBAdminApi;
  let state = null;
  let currentPage = "dashboard";
  let calendarDate = dateToString(new Date());
  let financePeriod = "month";
  let financeAnchor = new Date();
  let showCancelledAppointments = false;
  let reactivationFilter = "all";

  // V3.0: Supabase Realtime subscription for waitlist changes.
  // V3.2: Future appointments cannot be completed or marked no-show before their scheduled start.
  // V3.3: owner / manager / reception roles + a dedicated owner mobile dashboard.
  let waitlistRealtimeClient = null;
  let waitlistRealtimeChannel = null;
  let waitlistRealtimeStatus = "connecting";
  let waitlistRealtimeRefreshTimer = null;
  let waitlistRealtimeAuthTimer = null;

  // V3.5: keep calendar/dashboard in sync with booking changes without manual refresh.
  let appointmentsRealtimeClient = null;
  let appointmentsRealtimeChannel = null;
  let appointmentsRealtimeRefreshTimer = null;
  let appointmentsRealtimeAuthTimer = null;
  const pageMeta = {
    dashboard: ["Dashboard", "Overview of appointments, revenue and salon activity."],
    calendar: ["Calendar", "All staff schedules at a glance."],
    employees: ["Staff", "Manage staff treatments, pricing, schedules and time off."],
    services: ["Treatments", "Manage salon treatments, prices and durations."],
    clients: ["Clients", "Client visit and spending history."],
    waitlist: ["Waiting list", "Clients waiting for a suitable appointment."],
    reactivation: ["Client re-engagement", "Clients who have not returned and have no upcoming appointments."],
    loyalty: ["Loyalty", "Reward loyal clients and track their progress."],
    plans: ["Packages & memberships", "Package and membership sales and remaining visits."],
    finance: ["Finances", "Revenue and statistics by day, week, month and year."],
    notifications: ["Notifications", "Client notifications and re-engagement campaigns."],
    access: ["Access", "Manager and receptionist accounts."],
    settings: ["Settings", "Time zone and basic salon settings."]
  };

  const authScreen = document.querySelector("#auth-screen");
  const appLayout = document.querySelector("#admin-layout");
  const toast = document.querySelector("#toast");

  function currentRole() { return state?.role || state?.context?.membership?.role || "owner"; }
  function isOwner() { return currentRole() === "owner"; }
  function isOperator() { return ["owner","manager","reception"].includes(currentRole()); }
  function roleLabel(role = currentRole()) { return ({owner:"Owner",manager:"Manager",reception:"Reception"})[role] || role; }
  function allowedPages() {
    return isOwner()
      ? ["dashboard","calendar","employees","services","clients","waitlist","reactivation","loyalty","plans","finance","notifications","access","settings"]
      : ["dashboard","calendar","waitlist"];
  }
  function canAccessPage(page) { return allowedPages().includes(page); }

  function maybeRedirectOwnerMobile() {
    if (!isOwner()) return false;
    const params = new URLSearchParams(location.search);
    if (params.get("full") === "1") return false;
    if (false) {
      location.replace("owner-mobile.html");
      return true;
    }
    return false;
  }

  function applyRoleUi() {
    const role = currentRole();
    document.querySelector("#sidebar-role").textContent = roleLabel(role);
    document.querySelectorAll("#admin-nav [data-page]").forEach((button) => {
      button.hidden = !canAccessPage(button.dataset.page);
    });
    const customerLink = document.querySelector(".customer-link");
    if (customerLink) customerLink.hidden = !isOwner();
  }

  function dateToString(date) {
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
  }
  function businessNowParts() {
    const timeZone = state?.business?.timezone || "Europe/London";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone, year:"numeric", month:"2-digit", day:"2-digit",
      hour:"2-digit", minute:"2-digit", hourCycle:"h23"
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.filter((part)=>part.type!=="literal").map((part)=>[part.type,part.value]));
    return { date:`${map.year}-${map.month}-${map.day}`, time:`${map.hour}:${map.minute}` };
  }
  function appointmentHasStarted(appointment) {
    const now = businessNowParts();
    return appointment.date < now.date || (appointment.date === now.date && appointment.startTime <= now.time);
  }
  function showToast(message, isError) {
    toast.textContent = message; toast.hidden = false; toast.classList.toggle("error", Boolean(isError));
    clearTimeout(showToast.timer); showToast.timer = setTimeout(() => { toast.hidden = true; toast.classList.remove("error"); }, 3200);
  }
  function money(value) { return `£${new Intl.NumberFormat("en-GB", {maximumFractionDigits:2}).format(Number(value || 0))}`; }
  function formatDate(value) { return new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", year:"numeric" }).format(new Date(`${value}T12:00:00`)); }
  function initials(name) { return String(name || "").split(" ").filter(Boolean).map((x)=>x[0]).slice(0,2).join("").toUpperCase(); }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g,(ch)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[ch]); }
  function employeeAvatarMarkup(employee, className="employee-avatar") {
    if (employee?.photoUrl) return `<span class="${className} employee-avatar-photo"><img src="${escapeHtml(employee.photoUrl)}" alt="" loading="lazy" decoding="async"></span>`;
    return `<span class="${className}" style="background:${employee?.color || "#6d5a75"}">${initials(employee?.displayName)}</span>`;
  }
  function appointmentStatusLabel(status) { return ({ confirmed:"Booked", completed:"Completed", cancelled:"Cancelled", no_show:"No-show" })[status] || status; }
  function getService(id) { return state.services.find((x)=>x.id===id); }
  function getEmployee(id) { return state.employees.find((x)=>x.id===id); }
  function getClient(id) { return state.clients.find((x)=>x.id===id); }
  function serviceName(id) { return getService(id)?.name || "Treatment"; }
  function employeeName(id) { return getEmployee(id)?.displayName || "Staff"; }
  function clientName(id) { return getClient(id)?.fullName || "Client"; }
  function waitlistStatusLabel(status) { return ({waiting:"Waiting",notified:"Notified",booked:"Booked",cancelled:"Cancelled",expired:"Isteklo"})[status] || status; }
  function waitlistTimeLabel(item) {
    if (item.timeFrom && item.timeTo) return `${item.timeFrom}–${item.timeTo}`;
    if (item.timeFrom) return `posle ${item.timeFrom}`;
    if (item.timeTo) return `do ${item.timeTo}`;
    return "Bilo koje vreme";
  }

  function planTypeLabel(type) { return type === "membership" ? "Membership" : "Package"; }
  function planStatusLabel(status) { return ({active:"Active",completed:"Redeemed",expired:"Istekao",cancelled:"Cancelled"})[status] || status; }
  function effectivePlanStatus(plan) {
    if (plan.status === "active" && plan.expiresOn < dateToString(new Date())) return "expired";
    return plan.status;
  }
  function eligibleClientPlans(appointment, payment) {
    return (state.clientPlans || []).filter((plan) => {
      const status = effectivePlanStatus(plan);
      const alreadyApplied = payment?.clientPlanId === plan.id;
      return plan.clientId === appointment.clientId &&
        (status === "active" || alreadyApplied) &&
        (plan.remainingVisits > 0 || alreadyApplied) &&
        appointment.date >= plan.startsOn &&
        appointment.date <= plan.expiresOn &&
        (!plan.serviceId || plan.serviceId === appointment.serviceId);
    }).sort((a,b)=>a.expiresOn.localeCompare(b.expiresOn));
  }
  function clientHistory(clientId) { return state.appointments.filter((x)=>x.clientId===clientId).sort((a,b)=>`${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`)); }
  function daysSince(dateString) {
    if (!dateString) return null;
    const [y,m,d] = String(dateString).split("-").map(Number);
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const dateUtc = Date.UTC(y, (m || 1) - 1, d || 1);
    return Math.max(0, Math.floor((todayUtc - dateUtc) / 86400000));
  }

  function clientHasFutureAppointment(clientId) {
    const now = new Date();
    const today = dateToString(now);
    const currentTime = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
    return state.appointments.some((appointment) =>
      appointment.clientId === clientId &&
      appointment.status === "confirmed" &&
      (appointment.date > today || (appointment.date === today && appointment.endTime > currentTime))
    );
  }

  function reactivationCandidates() {
    const activePush = new Set((state.pushSubscriptions || []).filter((item)=>item.active).map((item)=>item.clientId));
    return state.clients.map((client) => {
      const completed = clientHistory(client.id).filter((item)=>item.status === "completed");
      const last = completed[0];
      if (!last || !client.marketingOptIn || clientHasFutureAppointment(client.id)) return null;
      const days = daysSince(last.date);
      if (days === null || days < 30) return null;
      const segment = days >= 90 ? "90" : days >= 60 ? "60" : "30";
      return {
        client,
        lastAppointment: last,
        lastVisit: last.date,
        lastService: serviceName(last.serviceId),
        days,
        segment,
        pushEnabled: activePush.has(client.id)
      };
    }).filter(Boolean).sort((a,b)=>b.days-a.days || a.client.fullName.localeCompare(b.client.fullName,"sr"));
  }

  function reactivationSegments() {
    const all = reactivationCandidates();
    return {
      all,
      d30: all.filter((item)=>item.segment === "30"),
      d60: all.filter((item)=>item.segment === "60"),
      d90: all.filter((item)=>item.segment === "90")
    };
  }

  function inactiveClients(days) {
    return reactivationCandidates().filter((item)=>item.days >= days).map((item)=>item.client);
  }

  async function refresh(page) {
    try {
      state = await Api.loadAdminState();
      document.querySelector("#business-name").textContent = state.business.name;
      document.querySelector("#sidebar-business").textContent = state.business.name;
      applyRoleUi();
      renderPage(canAccessPage(page || currentPage) ? (page || currentPage) : "dashboard");
    } catch (error) {
      if (/Niste prijavljeni|istekla/i.test(error.message)) return showLogin(error.message);
      showToast(error.message, true);
      throw error;
    }
  }

  function waitlistRealtimeMeta() {
    if (waitlistRealtimeStatus === "live") return { label: "● Live", className: "success" };
    if (waitlistRealtimeStatus === "connecting") return { label: "Povezivanje…", className: "warning" };
    return { label: "Manual refresh", className: "danger" };
  }

  function updateWaitlistRealtimeIndicator() {
    const badge = document.querySelector("#waitlist-realtime-status");
    if (!badge) return;
    const meta = waitlistRealtimeMeta();
    badge.textContent = meta.label;
    badge.className = `pill ${meta.className}`;
  }

  function scheduleWaitlistRealtimeRefresh() {
    clearTimeout(waitlistRealtimeRefreshTimer);
    waitlistRealtimeRefreshTimer = setTimeout(async () => {
      try {
        state = await Api.loadAdminState();
        document.querySelector("#business-name").textContent = state.business.name;
        document.querySelector("#sidebar-business").textContent = state.business.name;
        applyRoleUi();
        if (currentPage === "waitlist") renderWaitlist();
        else if (currentPage === "dashboard") renderDashboard();
      } catch (error) {
        console.warn("Waitlist realtime refresh failed", error);
      }
    }, 250);
  }

  async function cleanupWaitlistRealtime() {
    clearTimeout(waitlistRealtimeRefreshTimer);
    clearInterval(waitlistRealtimeAuthTimer);
    waitlistRealtimeRefreshTimer = null;
    waitlistRealtimeAuthTimer = null;
    if (waitlistRealtimeClient && waitlistRealtimeChannel) {
      try { await waitlistRealtimeClient.removeChannel(waitlistRealtimeChannel); } catch (_) {}
    }
    try { waitlistRealtimeClient?.realtime?.disconnect?.(); } catch (_) {}
    waitlistRealtimeChannel = null;
    waitlistRealtimeClient = null;
    waitlistRealtimeStatus = "offline";
    updateWaitlistRealtimeIndicator();
  }

  async function refreshWaitlistRealtimeAuth() {
    if (!waitlistRealtimeClient) return;
    const session = await Api.getSession();
    if (!session?.access_token) return;
    await Promise.resolve(waitlistRealtimeClient.realtime.setAuth(session.access_token));
  }

  async function setupWaitlistRealtime() {
    await cleanupWaitlistRealtime();
    waitlistRealtimeStatus = "connecting";
    updateWaitlistRealtimeIndicator();

    const config = window.DNB_CONFIG || {};
    if (!window.supabase?.createClient || !config.supabaseUrl || !config.supabasePublishableKey || !state?.business?.id) {
      waitlistRealtimeStatus = "offline";
      updateWaitlistRealtimeIndicator();
      return;
    }

    try {
      const session = await Api.getSession();
      if (!session?.access_token) throw new Error("No active admin session.");

      waitlistRealtimeClient = window.supabase.createClient(
        config.supabaseUrl,
        config.supabasePublishableKey,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
      );
      await Promise.resolve(waitlistRealtimeClient.realtime.setAuth(session.access_token));

      waitlistRealtimeChannel = waitlistRealtimeClient
        .channel(`dnb-waitlist-${state.business.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "waitlist_entries",
            filter: `business_id=eq.${state.business.id}`
          },
          () => scheduleWaitlistRealtimeRefresh()
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") waitlistRealtimeStatus = "live";
          else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) waitlistRealtimeStatus = "offline";
          else waitlistRealtimeStatus = "connecting";
          updateWaitlistRealtimeIndicator();
        });

      waitlistRealtimeAuthTimer = setInterval(() => {
        refreshWaitlistRealtimeAuth().catch((error) => console.warn("Realtime auth refresh failed", error));
      }, 10 * 60 * 1000);
    } catch (error) {
      console.warn("Waitlist realtime setup failed", error);
      waitlistRealtimeStatus = "offline";
      updateWaitlistRealtimeIndicator();
    }
  }


  function scheduleAppointmentsRealtimeRefresh() {
    clearTimeout(appointmentsRealtimeRefreshTimer);
    appointmentsRealtimeRefreshTimer = setTimeout(async () => {
      try {
        state = await Api.loadAdminState();
        document.querySelector("#business-name").textContent = state.business.name;
        document.querySelector("#sidebar-business").textContent = state.business.name;
        applyRoleUi();
        if (currentPage === "calendar") renderCalendar();
        else if (currentPage === "dashboard") renderDashboard();
      } catch (error) {
        console.warn("Appointments realtime refresh failed", error);
      }
    }, 180);
  }

  async function cleanupAppointmentsRealtime() {
    clearTimeout(appointmentsRealtimeRefreshTimer);
    clearInterval(appointmentsRealtimeAuthTimer);
    appointmentsRealtimeRefreshTimer = null;
    appointmentsRealtimeAuthTimer = null;
    if (appointmentsRealtimeClient && appointmentsRealtimeChannel) {
      try { await appointmentsRealtimeClient.removeChannel(appointmentsRealtimeChannel); } catch (_) {}
    }
    try { appointmentsRealtimeClient?.realtime?.disconnect?.(); } catch (_) {}
    appointmentsRealtimeChannel = null;
    appointmentsRealtimeClient = null;
  }

  async function refreshAppointmentsRealtimeAuth() {
    if (!appointmentsRealtimeClient) return;
    const session = await Api.getSession();
    if (!session?.access_token) return;
    await Promise.resolve(appointmentsRealtimeClient.realtime.setAuth(session.access_token));
  }

  async function setupAppointmentsRealtime() {
    await cleanupAppointmentsRealtime();
    const config = window.DNB_CONFIG || {};
    if (!window.supabase?.createClient || !config.supabaseUrl || !config.supabasePublishableKey || !state?.business?.id) return;

    try {
      const session = await Api.getSession();
      if (!session?.access_token) throw new Error("No active admin session.");

      appointmentsRealtimeClient = window.supabase.createClient(
        config.supabaseUrl,
        config.supabasePublishableKey,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
      );
      await Promise.resolve(appointmentsRealtimeClient.realtime.setAuth(session.access_token));

      appointmentsRealtimeChannel = appointmentsRealtimeClient
        .channel(`dnb-appointments-${state.business.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "appointments",
            filter: `business_id=eq.${state.business.id}`
          },
          () => scheduleAppointmentsRealtimeRefresh()
        )
        .subscribe((status) => {
          if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
            console.warn("Appointments realtime channel status", status);
          }
        });

      appointmentsRealtimeAuthTimer = setInterval(() => {
        refreshAppointmentsRealtimeAuth().catch((error) => console.warn("Appointments realtime auth refresh failed", error));
      }, 10 * 60 * 1000);
    } catch (error) {
      console.warn("Appointments realtime setup failed", error);
    }
  }

  function showLogin(message) {
    appLayout.hidden = true; authScreen.hidden = false;
    if (message) document.querySelector("#auth-message").textContent = message;
  }
  function showApp() { authScreen.hidden = true; appLayout.hidden = false; }

  function showPage(page) {
    if (!canAccessPage(page)) page = "dashboard";
    currentPage = page;
    document.querySelectorAll(".page").forEach((section)=>section.hidden = section.id !== `page-${page}`);
    document.querySelectorAll(".nav-button").forEach((button)=>button.classList.toggle("active", button.dataset.page===page));
    const meta = page === "dashboard" && !isOwner() ? ["Dashboard", "Today's appointments and salon activity."] : pageMeta[page];
    document.querySelector("#page-title").textContent = meta[0];
    document.querySelector("#page-subtitle").textContent = meta[1];
    closeMobileSidebar();
    renderPage(page);
  }

  function renderPage(page) {
    if (!state || !canAccessPage(page)) return;
    if (page === "dashboard") renderDashboard();
    if (page === "calendar") renderCalendar();
    if (page === "employees") renderEmployees();
    if (page === "services") renderServices();
    if (page === "clients") renderClients();
    if (page === "waitlist") renderWaitlist();
    if (page === "reactivation") renderReactivation();
    if (page === "loyalty") renderLoyalty();
    if (page === "plans") renderPlans();
    if (page === "finance") renderFinance();
    if (page === "notifications") renderNotifications();
    if (page === "access") renderAccess();
    if (page === "settings") renderSettings();
  }

  function localDate(value) {
    if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    return new Date(`${value}T12:00:00`);
  }

  function addDays(date, days) {
    const result = localDate(date); result.setDate(result.getDate() + days); return result;
  }

  function startOfWeek(date) {
    const d = localDate(date); const mondayOffset = (d.getDay() + 6) % 7; d.setDate(d.getDate() - mondayOffset); return d;
  }

  function periodRange(period, anchor) {
    const a = localDate(anchor);
    let start = localDate(a), end = localDate(a);
    if (period === "week") { start = startOfWeek(a); end = addDays(start, 6); }
    if (period === "month") { start = new Date(a.getFullYear(), a.getMonth(), 1); end = new Date(a.getFullYear(), a.getMonth() + 1, 0); }
    if (period === "year") { start = new Date(a.getFullYear(), 0, 1); end = new Date(a.getFullYear(), 11, 31); }
    return { start: dateToString(start), end: dateToString(end), startDate: start, endDate: end };
  }

  function dateInRange(date, range) { return date >= range.start && date <= range.end; }

  function paymentForAppointment(appointmentId) {
    return state.payments.filter((payment) => payment.appointmentId === appointmentId);
  }

  function currentCommissionRate(appointment) {
    const employee = getEmployee(appointment.employeeId);
    if (!employee) return 0;
    const link = employee.services.find((item) => item.serviceId === appointment.serviceId);
    const custom = link?.customCommission;
    return custom === null || custom === undefined || custom === "" ? Number(employee.commissionPercent || 0) : Number(custom || 0);
  }

  function financeEntries() {
    return state.appointments.flatMap((appointment) => {
      const payments = paymentForAppointment(appointment.id);
      if (payments.length) {
        const amount = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        const grossAmount = payments.reduce((sum, payment) => sum + Number(payment.grossAmount ?? payment.amount ?? 0), 0);
        const discountAmount = payments.reduce((sum, payment) => sum + Number(payment.discountAmount || 0), 0);
        const commissionAmount = payments.reduce((sum, payment) => sum + Number(payment.commissionAmount || 0), 0);
        const first = payments[0];
        return [{
          kind: "appointment",
          appointment,
          clientId: appointment.clientId,
          date: appointment.date,
          time: appointment.startTime || "00:00",
          amount,
          grossAmount,
          discountAmount,
          commissionAmount,
          paymentMethod: first.paymentMethod || "other",
          paymentRecorded: true,
          loyaltyRewardId: first.loyaltyRewardId || null,
          loyaltyRewardTitle: first.loyaltyRewardTitle || "",
          clientPlanId: first.clientPlanId || null,
          clientPlanName: first.clientPlanName || "",
          clientPlanType: first.clientPlanType || null
        }];
      }
      if (appointment.status === "completed") {
        const amount = Number(appointment.price || 0);
        const commissionAmount = amount * currentCommissionRate(appointment) / 100;
        return [{
          kind: "appointment",
          appointment,
          clientId: appointment.clientId,
          date: appointment.date,
          time: appointment.startTime || "00:00",
          amount,
          grossAmount: amount,
          discountAmount: 0,
          commissionAmount,
          paymentMethod: "unrecorded",
          paymentRecorded: false,
          loyaltyRewardId: null,
          loyaltyRewardTitle: "",
          clientPlanId: null,
          clientPlanName: "",
          clientPlanType: null
        }];
      }
      return [];
    });
  }

  function planPaymentEntries() {
    return (state.clientPlanPayments || []).map((payment) => {
      const plan = (state.clientPlans || []).find((item) => item.id === payment.clientPlanId);
      const paidDate = payment.paidAt ? new Date(payment.paidAt) : new Date();
      const validDate = Number.isNaN(paidDate.getTime()) ? new Date() : paidDate;
      const typeLabel = payment.paymentType === "renewal"
        ? "Membership renewal"
        : (plan?.type === "membership" ? "Membership activation" : "Prodaja paketa");
      return {
        kind: "plan",
        plan,
        planPayment: payment,
        clientId: plan?.clientId || null,
        date: dateToString(validDate),
        time: `${String(validDate.getHours()).padStart(2,"0")}:${String(validDate.getMinutes()).padStart(2,"0")}`,
        amount: Number(payment.amount || 0),
        grossAmount: Number(payment.amount || 0),
        discountAmount: 0,
        commissionAmount: 0,
        paymentMethod: payment.paymentMethod || "other",
        paymentRecorded: true,
        loyaltyRewardId: null,
        loyaltyRewardTitle: "",
        clientPlanId: plan?.id || payment.clientPlanId || null,
        clientPlanName: plan?.name || "Package / membership",
        clientPlanType: plan?.type || null,
        transactionLabel: typeLabel
      };
    });
  }

  function financeForRange(range) {
    const appointments = state.appointments.filter((appointment) => dateInRange(appointment.date, range));
    const entries = financeEntries().filter((entry) => dateInRange(entry.date, range));
    const planEntries = planPaymentEntries().filter((entry) => dateInRange(entry.date, range));
    const revenueEntries = [...entries, ...planEntries];
    const appointmentRevenue = entries.reduce((sum, entry) => sum + entry.amount, 0);
    const planRevenue = planEntries.reduce((sum, entry) => sum + entry.amount, 0);
    const revenue = appointmentRevenue + planRevenue;
    const commission = entries.reduce((sum, entry) => sum + Number(entry.commissionAmount || 0), 0);
    const completed = appointments.filter((appointment) => appointment.status === "completed");
    const clientIds = new Set([
      ...completed.map((appointment) => appointment.clientId).filter(Boolean),
      ...planEntries.map((entry) => entry.clientId).filter(Boolean)
    ]);
    return {
      appointments,
      entries,
      planEntries,
      revenueEntries,
      appointmentRevenue,
      planRevenue,
      revenue,
      commission,
      salonNet: revenue - commission,
      completed,
      clients: clientIds.size,
      average: completed.length ? appointmentRevenue / completed.length : 0
    };
  }

  function previousPeriodRange(period, anchor) {
    const d = localDate(anchor);
    if (period === "day") d.setDate(d.getDate() - 1);
    if (period === "week") d.setDate(d.getDate() - 7);
    if (period === "month") d.setMonth(d.getMonth() - 1);
    if (period === "year") d.setFullYear(d.getFullYear() - 1);
    return periodRange(period, d);
  }

  function comparisonMarkup(current, previous, noun) {
    current = Number(current || 0); previous = Number(previous || 0);
    if (previous === 0) return current > 0 ? `<small class="comparison neutral">Novo compared with the previous period</small>` : `<small class="comparison neutral">No change</small>`;
    const pct = ((current - previous) / previous) * 100;
    const rounded = Math.round(Math.abs(pct));
    const cls = pct > 0 ? "positive" : pct < 0 ? "negative" : "neutral";
    const arrow = pct > 0 ? "↑" : pct < 0 ? "↓" : "→";
    return `<small class="comparison ${cls}">${arrow} ${rounded}% ${noun || "compared with the previous period"}</small>`;
  }

  function periodLabel(period, anchor) {
    const a = localDate(anchor);
    if (period === "day") return new Intl.DateTimeFormat("en-GB", { weekday:"long", day:"numeric", month:"long", year:"numeric" }).format(a);
    if (period === "week") { const r = periodRange(period, a); return `${formatDate(r.start)} – ${formatDate(r.end)}`; }
    if (period === "month") return new Intl.DateTimeFormat("en-GB", { month:"long", year:"numeric" }).format(a);
    return String(a.getFullYear());
  }

  function moveFinanceAnchor(delta) {
    const d = localDate(financeAnchor);
    if (financePeriod === "day") d.setDate(d.getDate() + delta);
    if (financePeriod === "week") d.setDate(d.getDate() + (delta * 7));
    if (financePeriod === "month") d.setMonth(d.getMonth() + delta);
    if (financePeriod === "year") d.setFullYear(d.getFullYear() + delta);
    financeAnchor = d;
  }

  function financeTrend(period, anchor, entries) {
    const a = localDate(anchor);
    if (period === "day") {
      const buckets = Array.from({ length: 16 }, (_, i) => ({ key: String(i + 7).padStart(2,"0"), label: `${i + 7}h`, total: 0 }));
      entries.forEach((entry) => {
        const key = String(entry.time || "").slice(0,2);
        const bucket = buckets.find((item) => item.key === key);
        if (bucket) bucket.total += entry.amount;
      });
      return buckets;
    }
    if (period === "week") {
      const start = startOfWeek(a);
      return Array.from({ length: 7 }, (_, i) => {
        const d = addDays(start, i); const key = dateToString(d);
        return { key, label: new Intl.DateTimeFormat("en-GB", { weekday:"short" }).format(d), total: entries.filter((entry) => entry.date === key).reduce((sum, entry) => sum + entry.amount, 0) };
      });
    }
    if (period === "month") {
      const count = new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate();
      return Array.from({ length: count }, (_, i) => {
        const d = new Date(a.getFullYear(), a.getMonth(), i + 1); const key = dateToString(d);
        return { key, label: String(i + 1), total: entries.filter((entry) => entry.date === key).reduce((sum, entry) => sum + entry.amount, 0) };
      });
    }
    return Array.from({ length: 12 }, (_, i) => {
      const prefix = `${a.getFullYear()}-${String(i + 1).padStart(2,"0")}`;
      return { key: prefix, label: new Intl.DateTimeFormat("en-GB", { month:"short" }).format(new Date(a.getFullYear(), i, 1)), total: entries.filter((entry) => entry.date.startsWith(prefix)).reduce((sum, entry) => sum + entry.amount, 0) };
    });
  }

  function renderTrendChart(points) {
    const max = Math.max(1, ...points.map((point) => point.total));
    return `<div class="trend-scroll"><div class="trend-chart">${points.map((point) => `<div class="trend-item" title="${point.label}: ${money(point.total)}"><div class="trend-value">${point.total ? new Intl.NumberFormat("en-GB", { notation:"compact", maximumFractionDigits:1 }).format(point.total) : ""}</div><div class="trend-bar-shell"><i class="trend-bar" style="height:${Math.max(point.total ? 6 : 0, (point.total / max) * 100)}%"></i></div><span>${point.label}</span></div>`).join("")}</div></div>`;
  }

  function loyaltyPaidVisitCount(clientId) {
    // A visit where the client redeems a loyalty reward closes the previous
    // cycle and does NOT count as visit #1 of the next cycle.
    const qualifyingPaidAppointments = new Set(
      (state.payments || [])
        .filter((payment) => !payment.loyaltyRewardId)
        .map((payment) => payment.appointmentId)
    );
    return state.appointments.filter((appointment) =>
      appointment.clientId === clientId &&
      appointment.status === "completed" &&
      qualifyingPaidAppointments.has(appointment.id)
    ).length;
  }

  function loyaltyClientState(clientId) {
    const settings = state.loyaltySettings || { enabled:false, visitsRequired:10 };
    const visits = loyaltyPaidVisitCount(clientId);
    const rewards = (state.loyaltyRewards || []).filter((reward) => reward.clientId === clientId);
    const available = rewards.filter((reward) => reward.status === "available");
    const redeemed = rewards.filter((reward) => reward.status === "redeemed");
    const required = Math.max(2, Number(settings.visitsRequired || 10));
    const progress = visits % required;
    return {
      visits, rewards, available, redeemed, required, progress,
      untilReward: available.length ? 0 : (progress === 0 ? required : required - progress)
    };
  }

  function rewardValueLabel(rewardOrSettings) {
    const type = rewardOrSettings?.rewardType || "custom";
    const value = Number(rewardOrSettings?.rewardValue || 0);
    if (type === "fixed_discount") return `£${new Intl.NumberFormat("en-GB", {maximumFractionDigits:2}).format(value)} discount`;
    if (type === "percent_discount") return `${new Intl.NumberFormat("en-GB", { maximumFractionDigits:1 }).format(value)}% discount`;
    if (type === "free_service") return "Free treatment";
    return rewardOrSettings?.rewardTitle || "Loyalty reward";
  }

  function loyaltyDiscountAmount(reward, grossAmount) {
    const gross = Math.max(0, Number(grossAmount || 0));
    if (!reward) return 0;
    if (reward.rewardType === "fixed_discount") return Math.min(gross, Math.max(0, Number(reward.rewardValue || 0)));
    if (reward.rewardType === "percent_discount") return Math.min(gross, Math.round((gross * Math.max(0, Math.min(100, Number(reward.rewardValue || 0))) / 100) * 100) / 100);
    if (reward.rewardType === "free_service") return gross;
    return 0;
  }

  function renderDashboard() {
    if (!isOwner()) return renderOperatorDashboard();
    return renderOwnerDashboard();
  }

  function renderOperatorDashboard() {
    const now = new Date();
    const today = dateToString(now);
    const businessNow = businessNowParts();
    const todays = state.appointments
      .filter((item)=>item.date===today)
      .sort((a,b)=>a.startTime.localeCompare(b.startTime));
    const confirmed = todays.filter((item)=>item.status==="confirmed");
    const remaining = confirmed.filter((item)=>item.startTime>=businessNow.time);
    const completed = todays.filter((item)=>item.status==="completed");
    const cancelled = todays.filter((item)=>item.status==="cancelled");
    const noShow = todays.filter((item)=>item.status==="no_show");
    const waitlist = (state.waitlistEntries||[]).filter((item)=>["waiting","notified"].includes(item.status));
    const upcoming = confirmed.filter((item)=>item.startTime>=businessNow.time).slice(0,8);

    document.querySelector("#page-dashboard").innerHTML = `
      <div class="operator-welcome">
        <div><p class="eyebrow">${escapeHtml(roleLabel())}</p><h2>Today's operations</h2><p>Daily operations are shown here. Finance reports, client records, staff and settings are available to the owner.</p></div>
        <button class="primary-button" data-go="calendar" type="button">Open calendar</button>
      </div>
      <div class="stats-grid operator-stats-grid">
        <article class="stat-card"><span>Today's appointments</span><strong>${todays.filter(x=>x.status!=="cancelled").length}</strong><small>${remaining.length} still upcoming</small></article>
        <article class="stat-card"><span>Completed</span><strong>${completed.length}</strong><small>completed appointments</small></article>
        <article class="stat-card"><span>Cancelled / no-show</span><strong>${cancelled.length + noShow.length}</strong><small>${cancelled.length} cancelled · ${noShow.length} no-show</small></article>
        <article class="stat-card"><span>Waiting list</span><strong>${waitlist.length}</strong><small>active requests</small></article>
      </div>
      <div class="content-grid">
        <section class="panel"><div class="panel-header"><h2>Upcoming appointments today</h2><button class="ghost-button" data-go="calendar" type="button">Calendar</button></div><div class="panel-body">${upcoming.length ? `<div class="metric-list">${upcoming.map((item)=>`<div class="metric-row"><div><strong>${item.startTime} · ${escapeHtml(clientName(item.clientId))}</strong><div class="muted-small">${escapeHtml(serviceName(item.serviceId))} · ${escapeHtml(employeeName(item.employeeId))}</div></div><span class="pill success">Booked</span></div>`).join("")}</div>` : `<div class="empty-state">No more appointments scheduled today.</div>`}</div></section>
        <section class="panel"><div class="panel-header"><h2>Operational overview</h2></div><div class="panel-body"><div class="metric-list"><div class="metric-row"><span>Waiting</span><strong>${waitlist.filter(x=>x.status==="waiting").length}</strong></div><div class="metric-row"><span>Notified from waiting list</span><strong>${waitlist.filter(x=>x.status==="notified").length}</strong></div><div class="metric-row"><span>Cancelled dayss</span><strong>${cancelled.length}</strong></div><div class="metric-row"><span>No-show</span><strong>${noShow.length}</strong></div></div><button class="secondary-button operator-waitlist-button" data-go="waitlist" type="button">Open waiting list</button></div></section>
      </div>`;
    document.querySelectorAll("[data-go]").forEach((button)=>button.addEventListener("click",()=>showPage(button.dataset.go)));
  }

  function renderOwnerDashboard() {
    const now = new Date();
    const today = dateToString(now);
    const dayStats = financeForRange(periodRange("day", now));
    const weekStats = financeForRange(periodRange("week", now));
    const monthStats = financeForRange(periodRange("month", now));
    const yearStats = financeForRange(periodRange("year", now));
    const todays = state.appointments.filter((x)=>x.date===today && x.status!=="cancelled");
    const upcoming = state.appointments.filter((x)=>x.status==="confirmed" && x.date>=today).sort((a,b)=>`${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)).slice(0,6);
    const monthEntries = monthStats.entries;
    const byService = state.services.map((service)=>({ service, total: monthEntries.filter((entry)=>entry.appointment.serviceId===service.id).reduce((sum,entry)=>sum+entry.amount,0) })).sort((a,b)=>b.total-a.total).slice(0,6);
    const max = Math.max(1,...byService.map((x)=>x.total));
    const reactivation = reactivationSegments();
    const activeWaitlist = (state.waitlistEntries || []).filter((item)=>["waiting","notified"].includes(item.status));
    document.querySelector("#page-dashboard").innerHTML = `
      <div class="stats-grid dashboard-revenue-grid">
        <article class="stat-card"><span>Today's revenue</span><strong>${money(dayStats.revenue)}</strong><small>${todays.length} appointments today</small></article>
        <article class="stat-card"><span>This week's revenue</span><strong>${money(weekStats.revenue)}</strong><small>${weekStats.completed.length} completed</small></article>
        <article class="stat-card"><span>This month's revenue</span><strong>${money(monthStats.revenue)}</strong><small>${monthStats.clients} clients</small></article>
        <article class="stat-card"><span>This year's revenue</span><strong>${money(yearStats.revenue)}</strong><small>${yearStats.completed.length} completed appointments</small></article>
      </div>
      <div class="dashboard-mini-stats">
        <span><strong>${state.clients.length.toLocaleString("en-GB")}</strong> clients</span>
        <span><strong>${state.employees.filter((x)=>x.status==="active").length}</strong> active staff members</span>
        <span><strong>${(state.loyaltyRewards||[]).filter((x)=>x.status==="available").length}</strong> available loyalty rewards</span>
        <span><strong>${activeWaitlist.length}</strong> on the waiting list</span>
        <button class="ghost-button" data-go="waitlist" type="button">Waiting list →</button>
        <button class="ghost-button" data-go="finance" type="button">Detailed finances →</button>
      </div>
      <section class="reactivation-dashboard-card" data-go="reactivation">
        <div class="reactivation-dashboard-copy">
          <p class="eyebrow">CRM · ponovno aktiviranje</p>
          <h2>Clients to reconnect with</h2>
          <p>Only clients who have opted in to marketing, have not visited for 30+ days and have no future booking are shown.</p>
        </div>
        <div class="reactivation-dashboard-total"><strong>${reactivation.all.length}</strong><span>clients</span></div>
        <div class="reactivation-dashboard-buckets">
          <span><strong>${reactivation.d30.length}</strong> 30–59 days</span>
          <span><strong>${reactivation.d60.length}</strong> 60–89 days</span>
          <span><strong>${reactivation.d90.length}</strong> 90+ days</span>
        </div>
        <button class="primary-button" type="button">View clients →</button>
      </section>
      <div class="content-grid">
        <section class="panel"><div class="panel-header"><h2>Upcoming appointments</h2><button class="ghost-button" data-go="calendar" type="button">Calendar</button></div><div class="panel-body">${upcoming.length ? `<div class="metric-list">${upcoming.map((item)=>`<div class="metric-row"><div><strong>${item.startTime} · ${clientName(item.clientId)}</strong><div class="muted-small">${formatDate(item.date)} · ${serviceName(item.serviceId)} · ${employeeName(item.employeeId)}</div></div><span class="pill success">Booked</span></div>`).join("")}</div>` : `<div class="empty-state">No upcoming appointments.</div>`}</div></section>
        <section class="panel"><div class="panel-header"><h2>Revenue by treatment · this month</h2></div><div class="panel-body">${byService.length ? `<div class="metric-list">${byService.map((item)=>`<div class="metric-row"><span>${item.service.name}</span><strong>${money(item.total)}</strong><div class="bar"><i style="width:${(item.total/max)*100}%"></i></div></div>`).join("")}</div>` : `<div class="empty-state">There are no evidentiranog prihoda ovog meseca.</div>`}</div></section>
      </div>`;
    document.querySelectorAll("[data-go]").forEach((b)=>b.addEventListener("click",()=>showPage(b.dataset.go)));
  }

  function renderEmployees() {
    const active = state.employees.filter((x)=>x.status!=="former");
    const former = state.employees.filter((x)=>x.status==="former");
    const card = (employee) => {
      const enabled = employee.services.filter((x)=>x.enabled).length;
      const working = employee.workingHours.filter((x)=>x.isWorking).length;
      return `<article class="employee-admin-card"><div class="employee-card-head">${employeeAvatarMarkup(employee)}<div><h3>${employee.displayName}</h3><p>${employee.status==="active"?"Active":employee.status==="paused"?"Temporarily unavailable":"Former staff"}</p></div></div><span class="pill ${employee.status==="active"?"success":employee.status==="paused"?"warning":""}">${enabled} treatments</span><dl><dt>Schedule</dt><dd>${working} working days</dd><dt>Time off</dt><dd>${employee.timeOff.length}</dd><dt>Base commission</dt><dd>${Number(employee.commissionPercent || 0).toLocaleString("en-GB")}%</dd></dl><div class="card-actions"><button class="secondary-button" data-edit-employee="${employee.id}" type="button">Edit</button>${employee.status!=="former"?`<button class="ghost-button" data-toggle-employee="${employee.id}" type="button">${employee.status==="active"?"Pause":"Activate"}</button>`:""}</div></article>`;
    };
    document.querySelector("#page-employees").innerHTML = `<div class="section-toolbar"><div><h2>Salon team</h2><p>Changes are saved to local demo storage and affect online bookings.</p></div><button class="primary-button" id="add-employee" type="button">+ Add staff member</button></div><div class="employee-grid">${active.map(card).join("")}</div>${former.length?`<div class="section-toolbar former-title"><div><h2>Inactive staff</h2><p>Historical bookings and revenue are retained.</p></div></div><div class="employee-grid">${former.map(card).join("")}</div>`:""}`;
    const root = document.querySelector("#page-employees");
    root.querySelector("#add-employee").addEventListener("click",()=>openEmployeeModal());
    root.querySelectorAll("[data-edit-employee]").forEach((b)=>b.addEventListener("click",()=>openEmployeeModal(b.dataset.editEmployee)));
    root.querySelectorAll("[data-toggle-employee]").forEach((b)=>b.addEventListener("click",async()=>{
      const emp = getEmployee(b.dataset.toggleEmployee); const next = emp.status==="active"?"paused":"active";
      b.disabled = true;
      try { await Api.setEmployeeStatus(emp.id,next); showToast(next==="paused"?"Staff je pauziran.":"Staff je aktiviran."); await refresh("employees"); }
      catch(error){ showToast(error.message,true); b.disabled=false; }
    }));
  }

  function defaultWorkingHours() { return Array.from({length:7},(_,day)=>({dayOfWeek:day,isWorking:[1,2,3,4,5].includes(day),startTime:"09:00",endTime:"17:00"})); }

  function openEmployeeModal(employeeId) {
    const original = employeeId ? getEmployee(employeeId) : null;
    const employee = original ? JSON.parse(JSON.stringify(original)) : { id:"", firstName:"", lastName:"", displayName:"", phone:"", email:"", photoUrl:"", color:"#6d5a75", status:"active", visibleInBooking:true, commissionPercent:0, order:state.employees.length+1, workingHours:defaultWorkingHours(), timeOff:[], services:state.services.map((s)=>({serviceId:s.id,enabled:false,customPrice:null,customDuration:null,customCommission:null})) };
    const dayNames = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    const serviceRows = state.services.filter((s)=>s.active).map((service)=>{
      let link = employee.services.find((x)=>x.serviceId===service.id);
      if(!link){ link={serviceId:service.id,enabled:false,customPrice:null,customDuration:null,customCommission:null}; employee.services.push(link); }
      return `<div class="service-check-row"><input type="checkbox" data-service-enabled="${service.id}" ${link.enabled?"checked":""}><div class="service-title"><strong>${service.name}</strong><small>Base: ${money(service.price)} · ${service.duration} min · commission ${Number(employee.commissionPercent || 0).toLocaleString("en-GB")}%</small></div><input class="compact-input" data-service-price="${service.id}" type="number" min="0" step="50" placeholder="Base price" value="${link.customPrice??""}" ${link.enabled?"":"disabled"}><input class="compact-input" data-service-duration="${service.id}" type="number" min="5" step="5" placeholder="Base duration" value="${link.customDuration??""}" ${link.enabled?"":"disabled"}><input class="compact-input" data-service-commission="${service.id}" type="number" min="0" max="100" step="0.5" placeholder="Commission %" value="${link.customCommission??""}" ${link.enabled?"":"disabled"}></div>`;
    }).join("");
    const workRows = Array.from({length:7},(_,day)=>{
      let row = employee.workingHours.find((x)=>Number(x.dayOfWeek)===day);
      if(!row){row={dayOfWeek:day,isWorking:false,startTime:"09:00",endTime:"17:00"};employee.workingHours.push(row);}
      return `<div class="work-row"><strong>${dayNames[day]}</strong><label class="switch-label"><input type="checkbox" data-work-enabled="${day}" ${row.isWorking?"checked":""}> Working</label><input class="compact-input" type="time" data-work-start="${day}" value="${row.startTime}" ${row.isWorking?"":"disabled"}><input class="compact-input" type="time" data-work-end="${day}" value="${row.endTime}" ${row.isWorking?"":"disabled"}></div>`;
    }).join("");
    const root = document.querySelector("#modal-root");
    root.innerHTML = `<div class="modal-backdrop"><div class="modal employee-modal"><div class="modal-header"><div><p class="eyebrow">Employee Management</p><h2>${original?"Edit staff member":"Add staff member"}</h2></div><button class="icon-button" data-close type="button">×</button></div><form id="employee-form"><div class="modal-body"><section class="employee-form-section"><h3>Basic information</h3><div class="employee-photo-field"><div class="employee-photo-preview" id="emp-photo-preview">${employeeAvatarMarkup(employee,"employee-photo-avatar")}</div><div class="employee-photo-controls"><label class="secondary-button employee-photo-upload" for="emp-photo">Add photo</label><input id="emp-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden><button class="ghost-button" id="remove-emp-photo" type="button" ${employee.photoUrl?"":"hidden"}>Remove photo</button><p class="form-help">JPG, PNG or WebP · Maximum 5 MB. Initials are displayed if no photo is uploaded.</p></div></div><div class="form-grid"><label class="field"><span>First name</span><input id="emp-first" required value="${employee.firstName}"></label><label class="field"><span>Last name</span><input id="emp-last" value="${employee.lastName}"></label><label class="field"><span>Phone</span><input id="emp-phone" value="${employee.phone}"></label><label class="field"><span>Email</span><input id="emp-email" type="email" value="${employee.email}"></label><label class="field"><span>Calendar colour</span><input id="emp-color" type="color" value="${employee.color}"></label><label class="field"><span>Base commission (%)</span><input id="emp-commission" type="number" min="0" max="100" step="0.5" value="${employee.commissionPercent ?? 0}"></label><label class="checkbox-row"><input id="emp-visible" type="checkbox" ${employee.visibleInBooking?"checked":""}><span>Show in online booking</span></label></div></section><section class="employee-form-section"><h3>Staff member's treatments</h3><p class="form-help">Select only the treatments this staff member provides. Leave individual prices or durations blank to use the default treatment values. Leave commission blank to use the staff member's base commission rate.</p><div class="service-check-head" aria-hidden="true"><span></span><span>Treatment</span><span>Price (GBP)</span><span>Duration (min)</span><span>Commission (%)</span></div><div class="service-check-list">${serviceRows}</div></section><section class="employee-form-section"><h3>Working hours</h3><div class="working-hours">${workRows}</div></section><section class="employee-form-section"><h3>Time off and annual leave</h3><div class="form-grid"><label class="field"><span>From</span><input id="off-start" type="date"></label><label class="field"><span>To</span><input id="off-end" type="date"></label><label class="field"><span>Reason</span><input id="off-reason" placeholder="e.g. annual leave"></label><div class="field off-add"><button class="secondary-button" id="add-time-off" type="button">+ Add period</button></div></div><div class="time-off-list" id="time-off-list"></div></section></div><div class="modal-actions">${original&&original.status!=="former"?`<button class="danger-button" id="remove-employee" type="button">Remove staff member</button>`:""}<button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" id="save-employee" type="submit">Save staff member</button></div></form></div></div>`;

    let pendingPhotoFile = null;
    let removePhoto = false;
    let photoPreviewUrl = "";
    const photoInput = root.querySelector("#emp-photo");
    const removePhotoButton = root.querySelector("#remove-emp-photo");
    const photoPreview = root.querySelector("#emp-photo-preview");

    function renderPhotoPreview(src) {
      const displayName = `${root.querySelector("#emp-first")?.value || employee.firstName} ${root.querySelector("#emp-last")?.value || employee.lastName}`.trim() || employee.displayName || "Staff";
      if (src) {
        photoPreview.innerHTML = `<span class="employee-photo-avatar employee-avatar-photo"><img src="${escapeHtml(src)}" alt="" decoding="async"></span>`;
      } else {
        photoPreview.innerHTML = `<span class="employee-photo-avatar" style="background:${root.querySelector("#emp-color")?.value || employee.color || "#6d5a75"}">${initials(displayName)}</span>`;
      }
      removePhotoButton.hidden = !src && !pendingPhotoFile;
    }

    photoInput?.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) { showToast("Choose ispravnu fotografiju.", true); photoInput.value = ""; return; }
      if (file.size > 5 * 1024 * 1024) { showToast("Image size must not exceed 5 MB.", true); photoInput.value = ""; return; }
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      pendingPhotoFile = file; removePhoto = false;
      photoPreviewUrl = URL.createObjectURL(file);
      renderPhotoPreview(photoPreviewUrl);
    });
    removePhotoButton?.addEventListener("click", () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = ""; pendingPhotoFile = null; removePhoto = true; photoInput.value = "";
      renderPhotoPreview("");
    });
    root.querySelector("#emp-first")?.addEventListener("input", () => { if (!employee.photoUrl && !pendingPhotoFile) renderPhotoPreview(""); });
    root.querySelector("#emp-last")?.addEventListener("input", () => { if (!employee.photoUrl && !pendingPhotoFile) renderPhotoPreview(""); });
    root.querySelector("#emp-color")?.addEventListener("input", () => { if (!employee.photoUrl && !pendingPhotoFile) renderPhotoPreview(""); });

    function renderTimeOff(){
      root.querySelector("#time-off-list").innerHTML = employee.timeOff.length ? employee.timeOff.map((p,i)=>`<div class="time-off-item"><span><strong>${formatDate(p.startDate)}${p.endDate!==p.startDate?` – ${formatDate(p.endDate)}`:""}</strong><br><small>${p.reason||"Slobodan dan"}</small></span><button class="icon-button" type="button" data-remove-off="${i}">×</button></div>`).join("") : `<div class="empty-state timeoff-empty">No time off has been added.</div>`;
      root.querySelectorAll("[data-remove-off]").forEach((b)=>b.addEventListener("click",()=>{employee.timeOff.splice(Number(b.dataset.removeOff),1);renderTimeOff();}));
    }
    renderTimeOff();
    root.querySelectorAll("[data-close]").forEach((b)=>b.addEventListener("click",()=>root.innerHTML=""));
    root.querySelectorAll("[data-service-enabled]").forEach((box)=>box.addEventListener("change",()=>{const id=box.dataset.serviceEnabled;root.querySelector(`[data-service-price="${id}"]`).disabled=!box.checked;root.querySelector(`[data-service-duration="${id}"]`).disabled=!box.checked;root.querySelector(`[data-service-commission="${id}"]`).disabled=!box.checked;}));
    root.querySelectorAll("[data-work-enabled]").forEach((box)=>box.addEventListener("change",()=>{const d=box.dataset.workEnabled;root.querySelector(`[data-work-start="${d}"]`).disabled=!box.checked;root.querySelector(`[data-work-end="${d}"]`).disabled=!box.checked;}));
    root.querySelector("#add-time-off").addEventListener("click",()=>{const start=root.querySelector("#off-start").value;const end=root.querySelector("#off-end").value||start;if(!start||end<start){showToast("Choose ispravan period.",true);return;}employee.timeOff.push({startDate:start,endDate:end,reason:root.querySelector("#off-reason").value.trim()});root.querySelector("#off-start").value="";root.querySelector("#off-end").value="";root.querySelector("#off-reason").value="";renderTimeOff();});
    const remove = root.querySelector("#remove-employee");
    if(remove) remove.addEventListener("click",async()=>{if(!confirm("This staff member will no longer appear in new bookings. Existing appointment and revenue history will be kept. Continue?"))return;try{await Api.setEmployeeStatus(employee.id,"former");root.innerHTML="";showToast("Staff member deactivated.");await refresh("employees");}catch(error){showToast(error.message,true);}});
    root.querySelector("#employee-form").addEventListener("submit",async(event)=>{
      event.preventDefault(); const saveButton=root.querySelector("#save-employee"); saveButton.disabled=true; saveButton.textContent="Saving...";
      employee.firstName=root.querySelector("#emp-first").value.trim();employee.lastName=root.querySelector("#emp-last").value.trim();employee.displayName=`${employee.firstName} ${employee.lastName}`.trim();employee.phone=root.querySelector("#emp-phone").value.trim();employee.email=root.querySelector("#emp-email").value.trim();employee.color=root.querySelector("#emp-color").value;employee.commissionPercent=Number(root.querySelector("#emp-commission").value||0);employee.visibleInBooking=root.querySelector("#emp-visible").checked;
      employee.services.forEach((link)=>{const enabled=root.querySelector(`[data-service-enabled="${link.serviceId}"]`);if(!enabled)return;link.enabled=enabled.checked;const price=root.querySelector(`[data-service-price="${link.serviceId}"]`).value;const duration=root.querySelector(`[data-service-duration="${link.serviceId}"]`).value;const commission=root.querySelector(`[data-service-commission="${link.serviceId}"]`).value;link.customPrice=price===""?null:Number(price);link.customDuration=duration===""?null:Number(duration);link.customCommission=commission===""?null:Number(commission);});
      employee.workingHours.forEach((row)=>{const day=row.dayOfWeek;row.isWorking=root.querySelector(`[data-work-enabled="${day}"]`).checked;row.startTime=root.querySelector(`[data-work-start="${day}"]`).value;row.endTime=root.querySelector(`[data-work-end="${day}"]`).value;});
      try{
        if (removePhoto) employee.photoUrl = "";
        const saved = await Api.saveEmployee(employee,state.services,original);
        if (pendingPhotoFile) {
          saveButton.textContent = "Otpremanje fotografije...";
          const photoUrl = await Api.uploadEmployeePhoto(saved.id, pendingPhotoFile);
          await Api.setEmployeePhoto(saved.id, photoUrl);
        } else if (removePhoto) {
          await Api.setEmployeePhoto(saved.id, null);
        }
        if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
        root.innerHTML="";showToast("Staff member saved in the local demo.");await refresh("employees");
      }catch(error){showToast(error.message,true);saveButton.disabled=false;saveButton.textContent="Save staff member";}
    });
  }

  function renderServices(){
    document.querySelector("#page-services").innerHTML=`<div class="section-toolbar"><div><h2>Salon treatments</h2><p>Default prices and durations. Staff members can have individual settings.</p></div><button class="primary-button" id="add-service" type="button">+ Add treatment</button></div><div class="service-admin-list">${state.services.map((s)=>`<article class="service-admin-row"><div><strong>${s.name}</strong><div class="muted-small">${s.description||"Bez opisa"}</div></div><strong>${money(s.price)}</strong><span>${s.duration} min</span><button class="ghost-button" data-edit-service="${s.id}" type="button">Edit</button></article>`).join("")}</div>`;
    const root=document.querySelector("#page-services");root.querySelector("#add-service").addEventListener("click",()=>openServiceModal());root.querySelectorAll("[data-edit-service]").forEach((b)=>b.addEventListener("click",()=>openServiceModal(b.dataset.editService)));
  }

  function openServiceModal(id){
    const existing=id?getService(id):null;const service=existing?{...existing}:{id:"",name:"",icon:"✨",price:0,duration:60,description:"",active:true,order:state.services.length+1};const root=document.querySelector("#modal-root");root.innerHTML=`<div class="modal-backdrop"><div class="modal service-modal"><div class="modal-header"><h2>${existing?"Edit treatment":"Add treatment"}</h2><button class="icon-button" data-close type="button">×</button></div><form id="service-form"><div class="modal-body"><div class="form-grid"><label class="field"><span>Name</span><input id="svc-name" required value="${service.name}"></label><label class="field"><span>Base price (GBP)</span><input id="svc-price" type="number" min="0" step="50" required value="${service.price}"></label><label class="field"><span>Base duration (min)</span><input id="svc-duration" type="number" min="5" step="5" required value="${service.duration}"></label></div><label class="field description-field"><span>Description</span><textarea id="svc-description" rows="3">${service.description||""}</textarea></label><label class="checkbox-row active-check"><input id="svc-active" type="checkbox" ${service.active?"checked":""}><span>Treatment is active</span></label></div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" id="save-service" type="submit">Save</button></div></form></div></div>`;
    root.querySelectorAll("[data-close]").forEach((b)=>b.addEventListener("click",()=>root.innerHTML=""));root.querySelector("#service-form").addEventListener("submit",async(e)=>{e.preventDefault();const button=root.querySelector("#save-service");button.disabled=true;service.name=root.querySelector("#svc-name").value.trim();service.price=Number(root.querySelector("#svc-price").value);service.duration=Number(root.querySelector("#svc-duration").value);service.description=root.querySelector("#svc-description").value.trim();service.active=root.querySelector("#svc-active").checked;try{await Api.saveService(service);root.innerHTML="";showToast("Treatment saved.");await refresh("services");}catch(error){showToast(error.message,true);button.disabled=false;}});
  }

  function calendarMonthMarkup() {
    const selected = localDate(calendarDate);
    const year = selected.getFullYear(), month = selected.getMonth();
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const leading = (first.getDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < leading; i += 1) cells.push(`<div class="month-day empty"></div>`);
    const today = dateToString(new Date());
    for (let day = 1; day <= days; day += 1) {
      const date = dateToString(new Date(year, month, day));
      const items = state.appointments.filter((a) => a.date === date && a.status !== "cancelled");
      const cancelledItems = state.appointments.filter((a) => a.date === date && a.status === "cancelled");
      const employeeIds = [...new Set(items.map((a) => a.employeeId))];
      const cancelledLabel = cancelledItems.length ? `<small class="month-cancelled-count">${cancelledItems.length} ${cancelledItems.length===1?"cancelled":"cancelleda"}</small>` : "";
      cells.push(`<button class="month-day${date===calendarDate?" selected":""}${date===today?" today":""}" data-calendar-day="${date}" type="button"><span class="month-day-number">${day}</span>${items.length ? `<strong>${items.length} ${items.length===1?"appointment":"appointments"}</strong><div class="month-employee-dots">${employeeIds.slice(0,5).map((id)=>`<i style="background:${getEmployee(id)?.color || "#6d5a75"}"></i>`).join("")}</div>` : `<small>—</small>`}${cancelledLabel}</button>`);
    }
    while (cells.length % 7) cells.push(`<div class="month-day empty"></div>`);
    const title = new Intl.DateTimeFormat("en-GB", { month:"long", year:"numeric" }).format(first);
    return `<section class="month-calendar panel"><div class="month-calendar-toolbar"><button class="ghost-button" id="prev-month" type="button">←</button><h2>${title}</h2><button class="ghost-button" id="next-month" type="button">→</button><button class="secondary-button" id="today-month" type="button">Today</button></div><div class="month-weekdays"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="month-grid">${cells.join("")}</div></section>`;
  }

  function selectedDayTimes(employees) {
    const dayOfWeek = localDate(calendarDate).getDay();
    const minute = (value) => { const [h,m] = String(value || "00:00").split(":").map(Number); return h*60+m; };
    const workingRows = employees.flatMap((employee) => employee.workingHours.filter((row) => row.dayOfWeek === dayOfWeek && row.isWorking));
    const min = workingRows.length ? Math.min(...workingRows.map((row)=>minute(row.startTime))) : 8*60;
    const max = workingRows.length ? Math.max(...workingRows.map((row)=>minute(row.endTime))) : 20*60;
    const interval = Math.max(15, Number(state.business.slotInterval || 30));
    const times = [];
    for (let m = min; m < max; m += interval) times.push(`${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`);
    return times;
  }

  function renderCalendar(){
    const employees = state.employees.filter((x)=>x.status!=="former").sort((a,b)=>a.order-b.order);
    const appointments = state.appointments.filter((x)=>x.date===calendarDate && x.status!=="cancelled");
    const cancelledAppointments = state.appointments
      .filter((x)=>x.date===calendarDate && x.status==="cancelled")
      .sort((a,b)=>a.startTime.localeCompare(b.startTime));
    const times = selectedDayTimes(employees);
    const head = `<div class="calendar-head" style="--employee-count:${employees.length}"><div>Time</div>${employees.map((e)=>`<div><span class="employee-dot" style="background:${e.color}"></span>${e.displayName}</div>`).join("")}</div>`;
    const rows = times.map((time)=>`<div class="calendar-row" style="--employee-count:${employees.length}"><div class="calendar-time">${time}</div>${employees.map((e)=>{const items=appointments.filter((a)=>a.employeeId===e.id&&a.startTime===time);return `<div>${items.map((a)=>`<button class="appointment-chip calendar-appointment status-${a.status}" data-appointment="${a.id}" type="button" style="background:${e.color}"><strong>${clientName(a.clientId)}</strong>${serviceName(a.serviceId)} · ${a.startTime}–${a.endTime}<small>${a.status==="completed"?"Completed":a.status==="no_show"?"No-show":"Booked"}</small></button>`).join("")}</div>`;}).join("")}</div>`).join("");
    const cancelledHistory = showCancelledAppointments ? `
      <section class="panel cancelled-history-panel">
        <div class="panel-header"><div><h2>Cancelled appointments</h2><p class="muted-small">${formatDate(calendarDate)} · cancelled appointment history for selected day</p></div><span class="pill muted">${cancelledAppointments.length}</span></div>
        <div class="panel-body no-pad">${cancelledAppointments.length ? `<div class="table-wrap"><table class="cancelled-appointments-table"><thead><tr><th>Time</th><th>Client</th><th>Treatment</th><th>Staff</th><th>Notes</th><th></th></tr></thead><tbody>${cancelledAppointments.map((a)=>`<tr><td><strong>${a.startTime}–${a.endTime}</strong></td><td>${escapeHtml(clientName(a.clientId))}</td><td>${escapeHtml(serviceName(a.serviceId))}</td><td>${escapeHtml(employeeName(a.employeeId))}</td><td>${escapeHtml(a.adminNote||"—")}</td><td><button class="ghost-button" data-cancelled-appointment="${a.id}" type="button">Details</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No cancelled appointments for this day.</div>`}</div>
      </section>` : "";
    document.querySelector("#page-calendar").innerHTML = `${calendarMonthMarkup()}<div class="day-calendar-section"><div class="calendar-toolbar"><button class="ghost-button" id="prev-date">← Day</button><input id="calendar-date" type="date" value="${calendarDate}"><button class="ghost-button" id="next-date">Day →</button><button class="secondary-button" id="today-date">Today</button><button class="ghost-button calendar-history-toggle${showCancelledAppointments?" active":""}" id="toggle-cancelled" type="button">Cancelled (${cancelledAppointments.length})</button><strong class="selected-day-label">${new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long"}).format(localDate(calendarDate))}</strong></div><div class="calendar-board"><div class="calendar-grid">${head}${rows}</div></div>${cancelledHistory}</div>`;
    const root = document.querySelector("#page-calendar");
    root.querySelector("#calendar-date").addEventListener("change",(e)=>{calendarDate=e.target.value;renderCalendar();});
    root.querySelector("#prev-date").addEventListener("click",()=>changeDate(-1));
    root.querySelector("#next-date").addEventListener("click",()=>changeDate(1));
    root.querySelector("#today-date").addEventListener("click",()=>{calendarDate=dateToString(new Date());renderCalendar();});
    root.querySelector("#toggle-cancelled").addEventListener("click",()=>{showCancelledAppointments=!showCancelledAppointments;renderCalendar();});
    root.querySelector("#today-month").addEventListener("click",()=>{calendarDate=dateToString(new Date());renderCalendar();});
    root.querySelector("#prev-month").addEventListener("click",()=>changeMonth(-1));
    root.querySelector("#next-month").addEventListener("click",()=>changeMonth(1));
    root.querySelectorAll("[data-calendar-day]").forEach((button)=>button.addEventListener("click",()=>{calendarDate=button.dataset.calendarDay;renderCalendar();}));
    root.querySelectorAll("[data-appointment]").forEach((button)=>button.addEventListener("click",()=>openAppointmentModal(button.dataset.appointment)));
    root.querySelectorAll("[data-cancelled-appointment]").forEach((button)=>button.addEventListener("click",()=>openAppointmentModal(button.dataset.cancelledAppointment)));
  }

  function changeDate(delta){const d=localDate(calendarDate);d.setDate(d.getDate()+delta);calendarDate=dateToString(d);renderCalendar();}
  function changeMonth(delta){const d=localDate(calendarDate);d.setDate(1);d.setMonth(d.getMonth()+delta);calendarDate=dateToString(d);renderCalendar();}

  function openAppointmentModal(id) {
    const appointment = state.appointments.find((item)=>item.id===id);
    if (!appointment) return;
    const client = getClient(appointment.clientId);
    const payment = paymentForAppointment(id)[0] || null;
    const clientRewards = (state.loyaltyRewards || []).filter((reward) =>
      reward.clientId === appointment.clientId &&
      (reward.status === "available" || reward.id === payment?.loyaltyRewardId)
    );
    const clientPlans = eligibleClientPlans(appointment, payment);
    const outcomeLocked = !appointmentHasStarted(appointment);
    const root = document.querySelector("#modal-root");
    const operatorCompletedLocked = !isOwner() && appointment.status === "completed";
    if (operatorCompletedLocked) {
      root.innerHTML = `<div class="modal-backdrop"><div class="modal appointment-modal"><div class="modal-header"><div><p class="eyebrow">Completed appointment</p><h2>${escapeHtml(clientName(appointment.clientId))}</h2></div><button class="icon-button" data-close type="button">×</button></div><div class="modal-body"><div class="appointment-summary-grid"><div><small>Date and time</small><strong>${formatDate(appointment.date)} · ${appointment.startTime}–${appointment.endTime}</strong></div><div><small>Treatment</small><strong>${escapeHtml(serviceName(appointment.serviceId))}</strong></div><div><small>Staff</small><strong>${escapeHtml(employeeName(appointment.employeeId))}</strong></div><div><small>Status</small><strong>Completed</strong></div></div><div class="appointment-contact-strip"><div><small>Phone</small><strong>${escapeHtml(client?.phone || "—")}</strong></div><div><small>Email</small><strong>${escapeHtml(client?.email || "—")}</strong></div></div><div class="access-info-card"><strong>Appointment completed</strong><p>Managers and reception staff can complete and charge an appointment, but only the owner can edit completed appointments to protect financial records, loyalty and packages.</p></div></div><div class="modal-actions"><button class="primary-button" data-close type="button">Close</button></div></div></div>`;
      root.querySelectorAll("[data-close]").forEach((button)=>button.addEventListener("click",()=>root.innerHTML=""));
      return;
    }

    const rewardOptions = [
      `<option value="">No loyalty reward</option>`,
      ...clientRewards.map((reward)=>`<option value="${reward.id}" ${reward.id===payment?.loyaltyRewardId?"selected":""}>${escapeHtml(reward.rewardTitle)} · ${escapeHtml(rewardValueLabel(reward))}</option>`)
    ].join("");
    const autoPlanId = payment?.clientPlanId || (!payment && clientPlans.length === 1 ? clientPlans[0].id : null);
    const planOptions = [
      `<option value="" ${autoPlanId?"":"selected"}>No package / membership</option>`,
      ...clientPlans.map((plan)=>`<option value="${plan.id}" ${plan.id===autoPlanId?"selected":""}>${escapeHtml(plan.name)} · ${plan.remainingVisits}/${plan.totalVisits} · do ${formatDate(plan.expiresOn)}</option>`)
    ].join("");

    root.innerHTML = `<div class="modal-backdrop"><div class="modal appointment-modal"><div class="modal-header"><div><p class="eyebrow">Appointment</p><h2>${clientName(appointment.clientId)}</h2></div><button class="icon-button" data-close>×</button></div><form id="appointment-form"><div class="modal-body">
      <div class="appointment-summary-grid"><div><small>Date and time</small><strong>${formatDate(appointment.date)} · ${appointment.startTime}–${appointment.endTime}</strong></div><div><small>Treatment</small><strong>${serviceName(appointment.serviceId)}</strong></div><div><small>Staff</small><strong>${employeeName(appointment.employeeId)}</strong></div><div><small>Appointment price</small><strong>${money(appointment.price)}</strong></div></div>
      <div class="appointment-contact-strip"><div><small>Phone</small><strong>${escapeHtml(client?.phone || "—")}</strong></div><div><small>Email</small><strong>${escapeHtml(client?.email || "—")}</strong></div>${appointment.customerNote?`<div class="appointment-customer-note"><small>Client notes</small><strong>${escapeHtml(appointment.customerNote)}</strong></div>`:""}</div>
      <div class="form-grid appointment-edit-grid"><label class="field"><span>Status</span><select id="appointment-status"><option value="confirmed" ${appointment.status==="confirmed"?"selected":""}>Booked</option><option value="completed" ${appointment.status==="completed"?"selected":""} ${outcomeLocked?"disabled":""}>${outcomeLocked?"Completed — available after the start time":"Completed"}</option><option value="no_show" ${appointment.status==="no_show"?"selected":""} ${outcomeLocked?"disabled":""}>${outcomeLocked?"No-show — available after the start time":"No-show"}</option><option value="cancelled" ${appointment.status==="cancelled"?"selected":""}>Cancelled</option></select></label><label class="field"><span>Notes</span><input id="appointment-note" value="${String(appointment.adminNote||"").replace(/"/g,"&quot;")}"></label></div>
      ${outcomeLocked ? `<p class="future-completion-warning">Outcomes <strong>Completed</strong> and <strong>No-show</strong> will become available on ${formatDate(appointment.date)} at ${appointment.startTime} (${escapeHtml(state.business.timezone || "Europe/London")}).</p>` : ""}
      <section id="payment-fields" class="payment-fields"><h3>Payment</h3>
        ${clientPlans.length || payment?.clientPlanId ? `<div class="loyalty-checkout-card plan-checkout-card"><div><span class="eyebrow">Package / membership</span><strong>Use an included visit</strong><p>One visit will automatically be deducted from the selected plan.</p></div><label class="field"><span>Apply plan</span><select id="payment-client-plan">${planOptions}</select></label></div>` : ""}
        ${clientRewards.length || payment?.loyaltyRewardId ? `<div class="loyalty-checkout-card"><div><span class="eyebrow">Loyalty</span><strong>Available reward</strong><p>Select a reward if the client wishes to use it for this appointment.</p></div><label class="field"><span>Apply reward</span><select id="payment-loyalty-reward">${rewardOptions}</select></label></div>` : ""}
        <div class="checkout-calculation"><div><span>Standard price</span><strong>${money(payment?.grossAmount || appointment.price)}</strong></div><div><span>Discount / cover</span><strong id="payment-discount">− ${money(payment?.discountAmount || 0)}</strong></div><div class="checkout-total"><span>Amount due</span><strong id="payment-due">${money(payment?.amount ?? appointment.price)}</strong></div></div>
        <div class="form-grid"><label class="field"><span>Charged</span><input id="payment-amount" type="number" min="0" step="50" value="${payment?.amount ?? appointment.price}"></label><label class="field"><span>Payment method</span><select id="payment-method"><option value="cash" ${payment?.paymentMethod==="cash"||!payment?"selected":""}>Cash</option><option value="card" ${payment?.paymentMethod==="card"?"selected":""}>Card</option><option value="bank" ${payment?.paymentMethod==="bank"?"selected":""}>Bank transfer</option><option value="other" ${payment?.paymentMethod==="other"?"selected":""}>Other</option></select></label></div>
        <p class="form-help" id="payment-help">Marking an appointment completed adds its charge to financial reports.</p>
      </section>
      </div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" id="save-appointment" type="submit">Save</button></div></form></div></div>`;

    const statusSelect=root.querySelector("#appointment-status");
    const paymentFields=root.querySelector("#payment-fields");
    const amountInput=root.querySelector("#payment-amount");
    const rewardSelect=root.querySelector("#payment-loyalty-reward");
    const planSelect=root.querySelector("#payment-client-plan");
    const discountLabel=root.querySelector("#payment-discount");
    const dueLabel=root.querySelector("#payment-due");
    const help=root.querySelector("#payment-help");

    const syncPaymentVisibility=()=>{ paymentFields.hidden=statusSelect.value!=="completed"; };
    const syncCheckout=()=>{
      const gross=Number(appointment.price||0);
      const plan=planSelect?.value ? (state.clientPlans||[]).find(x=>x.id===planSelect.value) : null;
      const reward=rewardSelect?.value ? (state.loyaltyRewards||[]).find(x=>x.id===rewardSelect.value) : null;
      if(plan && rewardSelect){ rewardSelect.value=""; rewardSelect.disabled=true; } else if(rewardSelect){ rewardSelect.disabled=false; }
      if(reward && planSelect){ planSelect.value=""; planSelect.disabled=true; } else if(planSelect){ planSelect.disabled=false; }

      let discount=0, due=gross;
      if(plan){ discount=gross; due=0; amountInput.value="0"; amountInput.readOnly=true; help.textContent=`${plan.name}: one included visit will be deducted automatically. Visits remaining after this booking: ${Math.max(0,plan.remainingVisits-1)}.`; }
      else if(reward){
        discount=loyaltyDiscountAmount(reward,gross); due=Math.max(0,Math.round((gross-discount)*100)/100);
        if(["fixed_discount","percent_discount","free_service"].includes(reward.rewardType)){amountInput.value=String(due);amountInput.readOnly=true;}
        else amountInput.readOnly=false;
        help.textContent=`${reward.rewardTitle}: ${rewardValueLabel(reward)}.`;
      } else {
        amountInput.readOnly=false;
        if(!payment || (!payment.clientPlanId && !payment.loyaltyRewardId)) amountInput.value=String(payment?.amount ?? gross);
        help.textContent="Marking an appointment completed adds its charge to financial reports.";
      }
      discountLabel.textContent=`− ${money(discount)}`;
      dueLabel.textContent=money(Number(amountInput.value||0));
    };

    syncPaymentVisibility(); syncCheckout();
    statusSelect.addEventListener("change",syncPaymentVisibility);
    rewardSelect?.addEventListener("change",syncCheckout);
    planSelect?.addEventListener("change",syncCheckout);
    amountInput.addEventListener("input",()=>{if(!amountInput.readOnly) dueLabel.textContent=money(Number(amountInput.value||0));});
    root.querySelectorAll("[data-close]").forEach((button)=>button.addEventListener("click",()=>root.innerHTML=""));
    root.querySelector("#appointment-form").addEventListener("submit",async(event)=>{
      event.preventDefault(); const button=root.querySelector("#save-appointment"); button.disabled=true;
      try{
        const status=statusSelect.value;
        if(["completed","no_show"].includes(status) && !appointmentHasStarted(appointment)){
          showToast(status === "completed" ? "Upcoming appointments cannot be marked completed before they start." : "An appointment cannot be marked as a no-show before its scheduled start.", true);
          button.disabled=false;
          return;
        }
        const paymentPayload=status==="completed"?{
          amount:Number(amountInput.value||0),
          paymentMethod:root.querySelector("#payment-method").value,
          loyaltyRewardId:rewardSelect?.value||null,
          clientPlanId:planSelect?.value||null
        }:null;
        await Api.saveAppointmentDetails(appointment.id,{status,adminNote:root.querySelector("#appointment-note").value.trim()},paymentPayload);
        root.innerHTML="";
        showToast(status==="completed" && planSelect?.value ? "Appointment completed and one visit deducted from the package/membership." : "Appointment saved.");
        await refresh("calendar");
      }catch(error){showToast(error.message,true);button.disabled=false;}
    });
  }

  function clientFinancials(clientId) {
    const entries = financeEntries().filter((entry)=>entry.appointment.clientId===clientId);
    return {
      spent: entries.reduce((sum,entry)=>sum+entry.amount,0),
      completed: state.appointments.filter((x)=>x.clientId===clientId && x.status==="completed").length,
      noShows: state.appointments.filter((x)=>x.clientId===clientId && x.status==="no_show").length
    };
  }

  function renderClients(){
    const reactivation = reactivationSegments();
    document.querySelector("#page-clients").innerHTML=`
      <div class="section-toolbar client-toolbar">
        <div><h2>Client records</h2><p>Booking history, spending, notes and marketing consent.</p></div>
        <label class="client-search"><span>Search</span><input id="client-search" type="search" placeholder="Name, phone or email"></label>
      </div>
      <div class="stats-grid crm-stats-grid">
        <article class="stat-card"><span>Total clients</span><strong>${state.clients.length.toLocaleString("en-GB")}</strong></article>
        <article class="stat-card"><span>Marketing consent</span><strong>${state.clients.filter((c)=>c.marketingOptIn).length}</strong></article>
        <article class="stat-card"><span>Inactive for 30+ days</span><strong>${reactivation.all.length}</strong><small>no upcoming appointments</small></article>
        <article class="stat-card"><span>No visits for 90+ days</span><strong>${reactivation.d90.length}</strong><small>marketing consent</small></article>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Client</th><th>Phone</th><th>Last visit</th><th>Completed</th><th>No-show</th><th>Spent</th><th></th></tr></thead><tbody id="clients-tbody"></tbody></table></div>`;

    const tbody=document.querySelector("#clients-tbody");
    let clientPage=0;
    const CLIENTS_PAGE_SIZE=25;
    const renderRows=(query="")=>{
      const q=query.trim().toLocaleLowerCase("en-GB");
      const clients=state.clients.filter((client)=>!q || `${client.fullName} ${client.phone} ${client.email}`.toLocaleLowerCase("en-GB").includes(q));
      const pageCount=Math.max(1,Math.ceil(clients.length/CLIENTS_PAGE_SIZE));
      clientPage=Math.min(clientPage,pageCount-1);
      tbody.innerHTML=clients.length?clients.slice(clientPage*CLIENTS_PAGE_SIZE,(clientPage+1)*CLIENTS_PAGE_SIZE).map((client)=>{
        const history=clientHistory(client.id);
        const completed=history.filter((x)=>x.status==="completed");
        const last=completed[0];
        const stats=clientFinancials(client.id);
        return `<tr><td><strong>${escapeHtml(client.fullName)}</strong>${client.marketingOptIn?'<span class="mini-consent">marketing ✓</span>':''}</td><td>${escapeHtml(client.phone)}</td><td>${last?formatDate(last.date):"—"}</td><td>${stats.completed}</td><td>${stats.noShows}</td><td>${money(stats.spent)}</td><td><button class="ghost-button" data-client="${client.id}" type="button">Details</button></td></tr>`;
      }).join(""):`<tr><td colspan="7"><div class="empty-state">No clients match your search.</div></td></tr>`;
      const existingPager=document.querySelector("#clients-pagination");
      existingPager?.remove();
      const pager=document.createElement("div");pager.id="clients-pagination";pager.style.cssText="display:flex;gap:12px;align-items:center;justify-content:center;padding:16px;flex-wrap:wrap";
      pager.innerHTML=`<button class="ghost-button" id="clients-prev" type="button" ${clientPage===0?"disabled":""}>Previous</button><span>Page ${clientPage+1} of ${pageCount} · ${clients.length} clients</span><button class="ghost-button" id="clients-next" type="button" ${clientPage>=pageCount-1?"disabled":""}>Next</button>`;
      tbody.closest(".table-wrap").after(pager);
      pager.querySelector("#clients-prev").addEventListener("click",()=>{clientPage--;renderRows(query)});
      pager.querySelector("#clients-next").addEventListener("click",()=>{clientPage++;renderRows(query)});
      tbody.querySelectorAll("[data-client]").forEach((b)=>b.addEventListener("click",()=>openClientModal(b.dataset.client)));
    };
    renderRows();
    document.querySelector("#client-search").addEventListener("input",(event)=>{clientPage=0;renderRows(event.target.value)});
  }

  function openClientModal(id){
    const client=getClient(id); if(!client)return;
    const history=clientHistory(id);
    const stats=clientFinancials(id);
    const completed=history.filter((x)=>x.status==="completed");
    const last=completed[0];
    const loyalty=loyaltyClientState(id);
    const root=document.querySelector("#modal-root");
    root.innerHTML=`<div class="modal-backdrop"><div class="modal client-modal"><div class="modal-header"><div><p class="eyebrow">CRM profil</p><h2>${escapeHtml(client.fullName)}</h2></div><button class="icon-button" data-close type="button">×</button></div>
      <form id="client-form"><div class="modal-body">
        <div class="client-summary-strip"><div><small>Total spent</small><strong>${money(stats.spent)}</strong></div><div><small>Completed appointments</small><strong>${stats.completed}</strong></div><div><small>No-show</small><strong>${stats.noShows}</strong></div><div><small>Last visit</small><strong>${last?formatDate(last.date):"—"}</strong></div></div>
        ${state.loyaltySettings?.enabled ? `<div class="client-loyalty-strip"><div><small>Loyalty visits</small><strong>${loyalty.visits}</strong></div><div><small>Progress</small><strong>${loyalty.available.length?"Reward available":`${loyalty.progress}/${loyalty.required}`}</strong></div><div><small>Available rewards</small><strong>${loyalty.available.length}</strong></div></div>` : ""}
        <section class="employee-form-section"><h3>Client details</h3><div class="form-grid"><label class="field"><span>Full name</span><input id="client-name" required value="${escapeHtml(client.fullName)}"></label><label class="field"><span>Phone</span><input id="client-phone" required value="${escapeHtml(client.phone)}"></label><label class="field"><span>Email</span><input id="client-email" type="email" value="${escapeHtml(client.email)}"></label><label class="checkbox-row client-consent"><input id="client-marketing" type="checkbox" ${client.marketingOptIn?"checked":""}><span>Client has agreed to promotional notifications.</span></label></div><label class="field description-field"><span>Client notes</span><textarea id="client-notes" rows="4" placeholder="Preferences and important notes for the next visit...">${escapeHtml(client.notes)}</textarea></label></section>
        <section class="employee-form-section"><div class="section-inline-head"><h3>Appointment history</h3><span class="muted-small">${history.length} total</span></div>${history.length?`<div class="table-wrap client-history-table"><table><thead><tr><th>Date</th><th>Treatment</th><th>Staff</th><th>Status</th><th>Amount</th><th>Notes</th></tr></thead><tbody>${history.map((a)=>`<tr><td>${formatDate(a.date)} ${a.startTime}</td><td>${escapeHtml(serviceName(a.serviceId))}</td><td>${escapeHtml(employeeName(a.employeeId))}</td><td>${appointmentStatusLabel(a.status)}</td><td>${money(paymentForAppointment(a.id).reduce((sum,p)=>sum+p.amount,0) || (a.status==="completed"?a.price:0))}</td><td>${escapeHtml(a.adminNote||"—")}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state">No appointments.</div>`}</section>
      </div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" id="save-client" type="submit">Save profile</button></div></form></div></div>`;
    root.querySelectorAll("[data-close]").forEach((b)=>b.addEventListener("click",()=>root.innerHTML=""));
    root.querySelector("#client-form").addEventListener("submit",async(e)=>{
      e.preventDefault(); const button=root.querySelector("#save-client"); button.disabled=true; button.textContent="Saving...";
      try{
        await Api.saveClient(client.id,{fullName:root.querySelector("#client-name").value.trim(),phone:root.querySelector("#client-phone").value.trim(),email:root.querySelector("#client-email").value.trim(),notes:root.querySelector("#client-notes").value.trim(),marketingOptIn:root.querySelector("#client-marketing").checked});
        root.innerHTML=""; showToast("Client profile saved."); await refresh(currentPage === "reactivation" ? "reactivation" : "clients");
      }catch(error){showToast(error.message,true);button.disabled=false;button.textContent="Save profile";}
    });
  }

  function openReactivationCampaignModal(clientIds) {
    const recipients = clientIds.map((id)=>getClient(id)).filter(Boolean);
    if (!recipients.length) { showToast("Choose bar jednog klijenta.", true); return; }
    const root = document.querySelector("#modal-root");
    const previewNames = recipients.slice(0,6).map((client)=>escapeHtml(client.fullName)).join(", ");
    const extra = recipients.length > 6 ? ` and another ${recipients.length - 6}` : "";
    root.innerHTML = `<div class="modal-backdrop"><div class="modal campaign-modal"><div class="modal-header"><div><p class="eyebrow">Reactivation campaign</p><h2>Send offer</h2></div><button class="icon-button" data-close type="button">×</button></div>
      <form id="reactivation-campaign-form"><div class="modal-body">
        <div class="campaign-recipient-summary"><strong>${recipients.length}</strong><span>${recipients.length === 1 ? "selected client" : "selected clients"}</span><small>${previewNames}${extra}</small></div>
        <label class="field"><span>Title</span><input id="campaign-title" required value="We miss you ✨"></label>
        <label class="field description-field"><span>Message</span><textarea id="campaign-body" rows="5" required>We haven't seen you for a while. Enjoy a special offer this week. Browse available appointments and book your next treatment.</textarea></label>
        <p class="form-help">This message is sent only to selected clients and appears in their in-app Notification Centre. External push delivery is not enabled in this offline demo.</p>
      </div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" id="send-reactivation-campaign" type="submit">Send to ${recipients.length} ${recipients.length === 1 ? "client" : "clients"}</button></div></form></div></div>`;
    root.querySelectorAll("[data-close]").forEach((button)=>button.addEventListener("click",()=>root.innerHTML=""));
    root.querySelector("#reactivation-campaign-form").addEventListener("submit", async (event)=>{
      event.preventDefault();
      const button = root.querySelector("#send-reactivation-campaign");
      button.disabled = true; button.textContent = "Slanje...";
      try {
        await Api.createNotifications(clientIds, {
          title: root.querySelector("#campaign-title").value.trim(),
          body: root.querySelector("#campaign-body").value.trim(),
          type: "promotion",
          linkUrl: "./index.html#notifications"
        });
        root.innerHTML = "";
        showToast(`Offer sent to ${recipients.length} ${recipients.length === 1 ? "client" : "clients"}.`);
        await refresh("reactivation");
      } catch (error) {
        showToast(error.message, true); button.disabled = false; button.textContent = `Send to ${recipients.length} ${recipients.length === 1 ? "client" : "clients"}`;
      }
    });
  }

  function renderReactivation() {
    const segments = reactivationSegments();
    const lists = { all: segments.all, "30": segments.d30, "60": segments.d60, "90": segments.d90 };
    const labels = { all: "All 30+ days", "30": "30–59 days", "60": "60–89 days", "90": "90+ days" };
    const visible = lists[reactivationFilter] || segments.all;
    const selected = new Set(visible.map((item)=>item.client.id));

    document.querySelector("#page-reactivation").innerHTML = `
      <div class="section-toolbar reactivation-toolbar">
        <div><button class="ghost-button reactivation-back" id="reactivation-back" type="button">← Dashboard</button><h2>Clients to reconnect with</h2><p>The last completed visit was at least 30 days ago, marketing consent is recorded and there is no upcoming appointment.</p></div>
        <button class="primary-button" id="open-reactivation-campaign" type="button">Send offer (<span id="reactivation-selected-count">${selected.size}</span>)</button>
      </div>
      <div class="reactivation-segment-summary">
        <button class="reactivation-segment ${reactivationFilter==="all"?"active":""}" data-reactivation-filter="all" type="button"><strong>${segments.all.length}</strong><span>All 30+ days</span></button>
        <button class="reactivation-segment ${reactivationFilter==="30"?"active":""}" data-reactivation-filter="30" type="button"><strong>${segments.d30.length}</strong><span>30–59 days</span></button>
        <button class="reactivation-segment ${reactivationFilter==="60"?"active":""}" data-reactivation-filter="60" type="button"><strong>${segments.d60.length}</strong><span>60–89 days</span></button>
        <button class="reactivation-segment ${reactivationFilter==="90"?"active":""}" data-reactivation-filter="90" type="button"><strong>${segments.d90.length}</strong><span>90+ days</span></button>
      </div>
      <section class="panel reactivation-list-panel">
        <div class="panel-header"><div><h2>${labels[reactivationFilter] || labels.all}</h2><span class="muted-small">${visible.length} ${visible.length === 1 ? "client" : "clients"} in this segment</span></div><label class="select-all-reactivation"><input id="reactivation-select-all" type="checkbox" ${visible.length?"checked":""}> Select all</label></div>
        <div class="panel-body no-pad">${visible.length ? `<div class="table-wrap reactivation-table"><table><thead><tr><th></th><th>Client</th><th>Last visit</th><th>Elapsed</th><th>Last treatment</th><th>Channel</th><th></th></tr></thead><tbody>${visible.map((item)=>`<tr>
          <td><input type="checkbox" data-reactivation-client="${item.client.id}" checked></td>
          <td><button class="client-link-button" data-open-reactivation-client="${item.client.id}" type="button"><strong>${escapeHtml(item.client.fullName)}</strong></button><div class="muted-small">${escapeHtml(item.client.phone)}</div></td>
          <td>${formatDate(item.lastVisit)}</td>
          <td><strong>${item.days} days</strong></td>
          <td>${escapeHtml(item.lastService)}</td>
          <td><span class="pill ${item.pushEnabled?"success":""}">${item.pushEnabled?"Push + app":"App inbox"}</span></td>
          <td><button class="ghost-button" data-open-reactivation-client="${item.client.id}" type="button">Details</button></td>
        </tr>`).join("")}</tbody></table></div>` : `<div class="empty-state reactivation-empty">No clients in this segment. Clients with future appointments or without marketing consent are excluded.</div>`}</div>
      </section>`;

    const root = document.querySelector("#page-reactivation");
    const sendButton = root.querySelector("#open-reactivation-campaign");
    const countNode = root.querySelector("#reactivation-selected-count");
    const selectAll = root.querySelector("#reactivation-select-all");
    const boxes = [...root.querySelectorAll("[data-reactivation-client]")];

    function syncSelection() {
      selected.clear();
      boxes.filter((box)=>box.checked).forEach((box)=>selected.add(box.dataset.reactivationClient));
      countNode.textContent = selected.size;
      sendButton.disabled = selected.size === 0;
      if (selectAll) {
        selectAll.checked = boxes.length > 0 && boxes.every((box)=>box.checked);
        selectAll.indeappointmentste = boxes.some((box)=>box.checked) && !boxes.every((box)=>box.checked);
      }
    }

    root.querySelector("#reactivation-back").addEventListener("click",()=>showPage("dashboard"));
    root.querySelectorAll("[data-reactivation-filter]").forEach((button)=>button.addEventListener("click",()=>{ reactivationFilter = button.dataset.reactivationFilter; renderReactivation(); }));
    boxes.forEach((box)=>box.addEventListener("change",syncSelection));
    if (selectAll) selectAll.addEventListener("change",()=>{ boxes.forEach((box)=>box.checked=selectAll.checked); syncSelection(); });
    root.querySelectorAll("[data-open-reactivation-client]").forEach((button)=>button.addEventListener("click",()=>openClientModal(button.dataset.openReactivationClient)));
    sendButton.addEventListener("click",()=>openReactivationCampaignModal([...selected]));
    syncSelection();
  }

  function employeeOutstandingCommission(employeeId) {
    const completedIds = new Set(state.appointments.filter((appointment) => appointment.employeeId === employeeId && appointment.status === "completed").map((appointment) => appointment.id));
    return (state.payments || []).filter((payment) => completedIds.has(payment.appointmentId) && !payment.commissionPaidAt && Number(payment.commissionAmount || 0) > 0).reduce((sum, payment) => sum + Number(payment.commissionAmount || 0), 0);
  }

  function employeeLastPayout(employeeId) {
    return [...(state.employeePayouts || [])].filter((payout) => payout.employeeId === employeeId).sort((a,b) => String(b.paidAt || "").localeCompare(String(a.paidAt || "")))[0] || null;
  }

  function payoutDateTime(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" }).format(date);
  }

  function renderFinance() {
    const range = periodRange(financePeriod, financeAnchor);
    const stats = financeForRange(range);
    const previousStats = financeForRange(previousPeriodRange(financePeriod, financeAnchor));
    const trend = financeTrend(financePeriod, financeAnchor, stats.revenueEntries);
    const byEmployee = state.employees.map((employee)=>{ const entries=stats.entries.filter((entry)=>entry.appointment.employeeId===employee.id); return { employee, total: entries.reduce((sum,entry)=>sum+Number(entry.grossAmount||entry.amount||0),0), commission: entries.reduce((sum,entry)=>sum+Number(entry.commissionAmount||0),0), count: stats.completed.filter((a)=>a.employeeId===employee.id).length, outstanding: employeeOutstandingCommission(employee.id), lastPayout: employeeLastPayout(employee.id) }; }).filter((item)=>item.total||item.count||item.outstanding||item.lastPayout).sort((a,b)=>b.outstanding-a.outstanding || b.total-a.total);
    const payoutRows = byEmployee.filter((item)=>item.employee.status !== "former" || item.outstanding > 0 || item.lastPayout);
    const outstandingTotal = payoutRows.reduce((sum,item)=>sum+Number(item.outstanding||0),0);
    const byService = state.services.map((service)=>({ service, total: stats.entries.filter((entry)=>entry.appointment.serviceId===service.id).reduce((sum,entry)=>sum+Number(entry.grossAmount||entry.amount||0),0), count: stats.completed.filter((a)=>a.serviceId===service.id).length })).filter((item)=>item.total||item.count).sort((a,b)=>b.total-a.total);
    const methodLabels = { cash:"Cash", card:"Card", bank:"Bank transfer", other:"Other", unrecorded:"Payment method not recorded" };
    const byMethodMap = new Map();
    stats.revenueEntries.forEach((entry)=>byMethodMap.set(entry.paymentMethod,(byMethodMap.get(entry.paymentMethod)||0)+entry.amount));
    const byMethod = [...byMethodMap.entries()].sort((a,b)=>b[1]-a[1]);
    const recent = [...stats.revenueEntries].sort((a,b)=>`${b.date}${b.time||""}`.localeCompare(`${a.date}${a.time||""}`)).slice(0,30);
    const loyaltyDiscounts = stats.entries.reduce((sum, entry)=>sum+(entry.loyaltyRewardId ? Number(entry.discountAmount||0) : 0),0);
    const previousLoyaltyDiscounts = previousStats.entries.reduce((sum, entry)=>sum+(entry.loyaltyRewardId ? Number(entry.discountAmount||0) : 0),0);
    const planCoverage = stats.entries.reduce((sum, entry)=>sum+(entry.clientPlanId ? Number(entry.discountAmount||0) : 0),0);
    const previousPlanCoverage = previousStats.entries.reduce((sum, entry)=>sum+(entry.clientPlanId ? Number(entry.discountAmount||0) : 0),0);
    const periodNames = { day:"Day", week:"Week", month:"Month", year:"Year" };
    const maxEmployee = Math.max(1,...byEmployee.map((item)=>item.total));
    const maxService = Math.max(1,...byService.map((item)=>item.total));

    const transactionDescription = (entry) => {
      if (entry.kind === "plan") return `${entry.transactionLabel} · ${entry.clientPlanName}`;
      return serviceName(entry.appointment.serviceId);
    };
    const transactionType = (entry) => entry.kind === "plan" ? entry.transactionLabel : "Appointment";
    const coverageMarkup = (entry) => {
      if (!entry.discountAmount) return "—";
      if (entry.clientPlanId) return `<span class="finance-discount">− ${money(entry.discountAmount)}</span><small class="finance-loyalty-note">Package/membership${entry.clientPlanName?`: ${escapeHtml(entry.clientPlanName)}`:""}</small>`;
      if (entry.loyaltyRewardId) return `<span class="finance-discount">− ${money(entry.discountAmount)}</span><small class="finance-loyalty-note">Loyalty${entry.loyaltyRewardTitle?`: ${escapeHtml(entry.loyaltyRewardTitle)}`:""}</small>`;
      return `<span class="finance-discount">− ${money(entry.discountAmount)}</span>`;
    };

    document.querySelector("#page-finance").innerHTML = `
      <div class="finance-toolbar">
        <div class="period-switch">${Object.entries(periodNames).map(([key,label])=>`<button class="${financePeriod===key?"active":""}" data-finance-period="${key}" type="button">${label}</button>`).join("")}</div>
        <div class="finance-date-nav"><button class="ghost-button" id="finance-prev" type="button">←</button><input id="finance-anchor" type="date" value="${dateToString(financeAnchor)}"><button class="ghost-button" id="finance-next" type="button">→</button><button class="secondary-button" id="finance-today" type="button">Today</button></div>
      </div>
      <div class="finance-period-heading"><p class="eyebrow">Selected period</p><h2>${periodLabel(financePeriod, financeAnchor)}</h2></div>
      <div class="stats-grid finance-stats-grid">
        <article class="stat-card"><span>Revenue</span><strong>${money(stats.revenue)}</strong>${comparisonMarkup(stats.revenue,previousStats.revenue)}</article>
        <article class="stat-card"><span>Completed appointments</span><strong>${stats.completed.length}</strong>${comparisonMarkup(stats.completed.length,previousStats.completed.length)}</article>
        <article class="stat-card"><span>Average booking value</span><strong>${money(stats.average)}</strong>${comparisonMarkup(stats.average,previousStats.average)}</article>
        <article class="stat-card"><span>Clients during period</span><strong>${stats.clients}</strong>${comparisonMarkup(stats.clients,previousStats.clients)}</article>
        <article class="stat-card"><span>Package / membership sales</span><strong>${money(stats.planRevenue)}</strong>${comparisonMarkup(stats.planRevenue,previousStats.planRevenue)}</article>
        <article class="stat-card"><span>Staff commissions</span><strong>${money(stats.commission)}</strong>${comparisonMarkup(stats.commission,previousStats.commission)}</article>
        <article class="stat-card"><span>Salon revenue after commissions</span><strong>${money(stats.salonNet)}</strong>${comparisonMarkup(stats.salonNet,previousStats.salonNet)}</article>
        <article class="stat-card"><span>Covered by packages / memberships</span><strong>${money(planCoverage)}</strong>${comparisonMarkup(planCoverage,previousPlanCoverage)}</article>
        <article class="stat-card"><span>Loyalty discounts</span><strong>${money(loyaltyDiscounts)}</strong>${comparisonMarkup(loyaltyDiscounts,previousLoyaltyDiscounts)}</article>
      </div>
      <section class="panel finance-trend-panel"><div class="panel-header"><h2>Revenue trend</h2><span class="muted-small">${periodNames[financePeriod]}</span></div><div class="panel-body">${renderTrendChart(trend)}</div></section>
      <section class="panel employee-payout-panel">
        <div class="employee-payout-heading">
          <div><p class="eyebrow">STAFF COMMISSIONS</p><h2>Staff payments due</h2><p>The balance includes unpaid commissions since the last recorded payment. Marking a payment as paid does not remove revenue or transaction history.</p></div>
          <div class="employee-payout-total"><small>TOTAL OUTSTANDING PAYMENTS</small><strong>${money(outstandingTotal)}</strong></div>
        </div>
        <div class="employee-payout-grid">${payoutRows.length ? payoutRows.map((item)=>`
          <article class="employee-payout-card ${item.outstanding>0?"has-balance":"is-settled"}">
            <div class="employee-payout-person">${employeeAvatarMarkup(item.employee,"employee-payout-avatar")}<div><strong>${escapeHtml(item.employee.displayName)}</strong><small>${item.count} completed appointments in the selected period</small></div></div>
            <div class="employee-payout-values">
              <div><span>Revenue for selected period</span><strong>${money(item.total)}</strong></div>
              <div><span>Commission for selected period</span><strong>${money(item.commission)}</strong></div>
              <div class="employee-payout-balance"><span>Outstanding balance</span><strong>${money(item.outstanding)}</strong></div>
            </div>
            <div class="employee-payout-footer">
              <small>${item.lastPayout?`Poslednja isplata: ${payoutDateTime(item.lastPayout.paidAt)} · ${money(item.lastPayout.amount)}`:"No payments recorded yet."}</small>
              <button class="${item.outstanding>0?"primary-button":"secondary-button"} payout-paid-button" data-settle-employee="${item.employee.id}" type="button" ${item.outstanding>0?"":"disabled"}>${item.outstanding>0?"Paid":"Saldo 0,00"}</button>
            </div>
          </article>`).join("") : `<div class="empty-state">No staff commissions to display.</div>`}</div>
      </section>
      <div class="content-grid finance-breakdowns">
        <section class="panel"><div class="panel-header"><h2>Revenue by staff member · selected period</h2></div><div class="panel-body">${byEmployee.length?`<div class="metric-list">${byEmployee.map((item)=>`<div class="metric-row commission-metric-row"><span><i class="employee-dot" style="background:${item.employee.color}"></i>${item.employee.displayName} <small>(${item.count})</small><small class="commission-detail">Commission: ${money(item.commission)} · salon revenue: ${money(item.total-item.commission)}</small></span><strong>${money(item.total)}</strong><div class="bar"><i style="width:${(item.total/maxEmployee)*100}%"></i></div></div>`).join("")}</div>`:`<div class="empty-state">No data for this period.</div>`}</div></section>
        <section class="panel"><div class="panel-header"><h2>Treatment revenue by service</h2></div><div class="panel-body">${byService.length?`<div class="metric-list">${byService.map((item)=>`<div class="metric-row"><span>${item.service.name} <small>(${item.count})</small></span><strong>${money(item.total)}</strong><div class="bar"><i style="width:${(item.total/maxService)*100}%"></i></div></div>`).join("")}</div>`:`<div class="empty-state">No data for this period.</div>`}</div></section>
      </div>
      <div class="content-grid finance-breakdowns">
        <section class="panel"><div class="panel-header"><h2>Payment method</h2></div><div class="panel-body">${byMethod.length?`<div class="payment-method-list">${byMethod.map(([method,total])=>`<div><span>${methodLabels[method]||method}</span><strong>${money(total)}</strong></div>`).join("")}</div>`:`<div class="empty-state">No recorded payments.</div>`}</div></section>
        <section class="panel"><div class="panel-header"><h2>How revenue is calculated</h2></div><div class="panel-body"><p class="finance-note">Revenue includes appointment payments and actual purchases or renewals of packages and memberships. An appointment covered by a prepaid package does not generate new revenue on the day of the treatment because payment was recorded when the package or membership was purchased. Staff commission remains linked to the treatment provided.</p></div></section>
      </div>
      <section class="panel finance-table-panel"><div class="panel-header"><h2>Revenue for selected period</h2><span class="muted-small">last 30 maximum</span></div><div class="panel-body no-pad">${recent.length?`<div class="table-wrap finance-table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Stavka</th><th>Type</th><th>Standard price</th><th>Discount / cover</th><th>Charged</th><th>Commission</th><th>Payment method</th></tr></thead><tbody>${recent.map((entry)=>`<tr><td>${formatDate(entry.date)} ${entry.time||""}</td><td>${entry.clientId?clientName(entry.clientId):"—"}</td><td><strong>${escapeHtml(transactionDescription(entry))}</strong></td><td>${escapeHtml(transactionType(entry))}</td><td>${money(entry.grossAmount||entry.amount)}</td><td>${coverageMarkup(entry)}</td><td><strong>${money(entry.amount)}</strong></td><td>${money(entry.commissionAmount||0)}</td><td>${methodLabels[entry.paymentMethod]||entry.paymentMethod}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state">No revenue recorded for this period.</div>`}</div></section>`;

    const root=document.querySelector("#page-finance");
    root.querySelectorAll("[data-finance-period]").forEach((button)=>button.addEventListener("click",()=>{financePeriod=button.dataset.financePeriod;renderFinance();}));
    root.querySelector("#finance-prev").addEventListener("click",()=>{moveFinanceAnchor(-1);renderFinance();});
    root.querySelector("#finance-next").addEventListener("click",()=>{moveFinanceAnchor(1);renderFinance();});
    root.querySelector("#finance-today").addEventListener("click",()=>{financeAnchor=new Date();renderFinance();});
    root.querySelector("#finance-anchor").addEventListener("change",(event)=>{financeAnchor=localDate(event.target.value);renderFinance();});
    root.querySelectorAll("[data-settle-employee]").forEach((button)=>button.addEventListener("click",async()=>{
      const employeeId = button.dataset.settleEmployee;
      const employee = getEmployee(employeeId);
      const balance = employeeOutstandingCommission(employeeId);
      if (!employee || balance <= 0) return;
      const confirmed = window.confirm(`Confirm payment of ${money(balance)} to ${employee.displayName}?\n\nRevenue and history are preserved, and the outstanding payment balance resets to zero.`);
      if (!confirmed) return;
      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = "Recording…";
      try {
        const result = await Api.settleEmployeeCommission(employeeId);
        await refresh("finance");
        const amount = Number(result?.amount ?? balance);
        showToast(`Payment recorded: ${employee.displayName} · ${money(amount)}.`);
      } catch (error) {
        button.disabled = false;
        button.textContent = originalText;
        showToast(error.message, true);
      }
    }));
  }

  function renderLoyalty() {
    const settings = state.loyaltySettings || {
      enabled: false,
      visitsRequired: 10,
      rewardType: "fixed_discount",
      rewardValue: 10,
      rewardTitle: "Loyalty reward 🎁",
      rewardDescription: "A reward for loyal clients."
    };
    const rows = state.clients.map((client) => ({ client, loyalty: loyaltyClientState(client.id) }))
      .filter((row) => row.loyalty.visits > 0 || row.loyalty.rewards.length > 0)
      .sort((a,b) => b.loyalty.visits - a.loyalty.visits || a.client.fullName.localeCompare(b.client.fullName,"sr"));
    const availableRewards = (state.loyaltyRewards || []).filter((reward) => reward.status === "available");
    const redeemedRewards = (state.loyaltyRewards || []).filter((reward) => reward.status === "redeemed");
    const participating = rows.filter((row) => row.loyalty.visits > 0).length;
    const avgVisits = participating ? rows.reduce((sum,row)=>sum+row.loyalty.visits,0) / participating : 0;

    document.querySelector("#page-loyalty").innerHTML = `
      <div class="section-toolbar loyalty-toolbar">
        <div><h2>Loyalty programme</h2><p>Automatically track paid completed visits and reward loyal clients.</p></div>
        <span class="pill ${settings.enabled?"success":"warning"}">${settings.enabled?"Programme active":"Programme disabled"}</span>
      </div>
      <div class="stats-grid loyalty-stats-grid">
        <article class="stat-card"><span>Clients with loyalty visits</span><strong>${participating}</strong></article>
        <article class="stat-card"><span>Available rewards</span><strong>${availableRewards.length}</strong></article>
        <article class="stat-card"><span>Redeemed rewards</span><strong>${redeemedRewards.length}</strong></article>
        <article class="stat-card"><span>Average paid visits</span><strong>${avgVisits.toFixed(1)}</strong></article>
      </div>
      <div class="content-grid loyalty-layout">
        <section class="panel loyalty-settings-panel">
          <div class="panel-header"><div><h2>Programme settings</h2><span class="muted-small">Changes apply to future rewards; existing rewards remain valid.</span></div></div>
          <div class="panel-body">
            <form id="loyalty-settings-form" class="loyalty-settings-form">
              <label class="checkbox-row loyalty-enabled-row"><input id="loyalty-enabled" type="checkbox" ${settings.enabled?"checked":""}><span>Enable loyalty programme</span></label>
              <div class="form-grid">
                <label class="field"><span>Visits required for a reward</span><input id="loyalty-visits" type="number" min="2" max="50" step="1" value="${settings.visitsRequired}"></label>
                <label class="field"><span>Reward type</span><select id="loyalty-type"><option value="fixed_discount" ${settings.rewardType==="fixed_discount"?"selected":""}>Fixed discount (GBP)</option><option value="percent_discount" ${settings.rewardType==="percent_discount"?"selected":""}>Percentage discount</option><option value="free_service" ${settings.rewardType==="free_service"?"selected":""}>Free treatment</option><option value="custom" ${settings.rewardType==="custom"?"selected":""}>Custom reward</option></select></label>
                <label class="field"><span id="loyalty-value-label">Value</span><input id="loyalty-value" type="number" value="${settings.rewardValue}"></label>
                <label class="field"><span>Reward name</span><input id="loyalty-title" value="${escapeHtml(settings.rewardTitle)}"></label>
              </div>
              <label class="field"><span>Message to the client</span><textarea id="loyalty-description" rows="3">${escapeHtml(settings.rewardDescription)}</textarea></label>
              <div class="loyalty-rule-preview"><span>Example rule</span><strong>After every ${settings.visitsRequired} paid completed visits → ${escapeHtml(rewardValueLabel(settings))}</strong></div>
              <button class="primary-button" id="save-loyalty" type="submit">Save loyalty programme</button>
            </form>
          </div>
        </section>
        <section class="panel loyalty-info-panel">
          <div class="panel-header"><h2>How it works</h2></div>
          <div class="panel-body"><div class="loyalty-how-list"><div><strong>1</strong><span>A completed paid appointment counts as one loyalty visit.</span></div><div><strong>2</strong><span>A reward is created automatically when the client reaches the target.</span></div><div><strong>3</strong><span>The client receives an in-app notification and, if enabled, a push notification.</span></div><div><strong>4</strong><span>When a reward is applied at checkout, the discount is calculated automatically and the reward is marked as redeemed.</span></div></div></div>
        </section>
      </div>
      <section class="panel loyalty-clients-panel">
        <div class="panel-header"><div><h2>Client loyalty progress</h2><span class="muted-small">${rows.length} clients with loyalty history</span></div></div>
        <div class="panel-body no-pad">${rows.length ? `<div class="table-wrap loyalty-table"><table><thead><tr><th>Client</th><th>Paid visits</th><th>Progress</th><th>Reward</th><th>Status</th><th></th></tr></thead><tbody>${rows.slice(0,30).map(({client,loyalty})=>{
          const available = loyalty.available[0];
          const percent = available ? 100 : Math.min(100,(loyalty.progress / loyalty.required) * 100);
          const status = available ? `<span class="pill success">Reward available</span>` : `<span class="muted-small">${loyalty.untilReward} more visits until the next reward</span>`;
          return `<tr><td><button class="client-link-button" data-loyalty-client="${client.id}" type="button"><strong>${escapeHtml(client.fullName)}</strong></button><div class="muted-small">${escapeHtml(client.phone)}</div></td><td><strong>${loyalty.visits}</strong></td><td><div class="loyalty-progress-cell"><div class="loyalty-progress-track"><i style="width:${percent}%"></i></div><small>${available?`${loyalty.required}/${loyalty.required}`:`${loyalty.progress}/${loyalty.required}`}</small></div></td><td>${available?`<strong>${escapeHtml(available.rewardTitle)}</strong><div class="muted-small">${escapeHtml(rewardValueLabel(available))}</div>`:`<span class="muted-small">—</span>`}</td><td>${status}</td><td>${available?`<button class="secondary-button" data-redeem-loyalty="${available.id}" type="button">Redeem</button>`:""}</td></tr>`;
        }).join("")}</tbody></table></div>` : `<div class="empty-state">There is no loyalty history yet. Completed and paid visits will appear here automatically.</div>`}</div>
      </section>`;

    const root = document.querySelector("#page-loyalty");
    const loyaltyTypeInput = root.querySelector("#loyalty-type");
    const loyaltyValueInput = root.querySelector("#loyalty-value");
    const loyaltyValueLabel = root.querySelector("#loyalty-value-label");
    const loyaltyVisitsInput = root.querySelector("#loyalty-visits");
    const loyaltyPreview = root.querySelector(".loyalty-rule-preview strong");

    function syncLoyaltyValueField({ resetInvalid = false } = {}) {
      const type = loyaltyTypeInput.value;
      const current = Number(loyaltyValueInput.value || 0);

      loyaltyValueInput.disabled = false;
      loyaltyValueInput.removeAttribute("max");

      if (type === "percent_discount") {
        loyaltyValueLabel.textContent = "Popust (%)";
        loyaltyValueInput.min = "1";
        loyaltyValueInput.max = "100";
        loyaltyValueInput.step = "1";
        loyaltyValueInput.placeholder = "npr. 20";
        if (resetInvalid && (current < 1 || current > 100)) loyaltyValueInput.value = "20";
      } else if (type === "fixed_discount") {
        loyaltyValueLabel.textContent = "Discount amount (GBP)";
        loyaltyValueInput.min = "0";
        loyaltyValueInput.step = "50";
        loyaltyValueInput.placeholder = "e.g. 10";
        if (resetInvalid && current < 0) loyaltyValueInput.value = "10";
      } else {
        loyaltyValueLabel.textContent = type === "free_service" ? "Value" : "Value";
        loyaltyValueInput.min = "0";
        loyaltyValueInput.step = "1";
        loyaltyValueInput.value = "0";
        loyaltyValueInput.placeholder = type === "free_service" ? "Not required" : "Not required";
        loyaltyValueInput.disabled = true;
      }
      updateLoyaltyPreview();
    }

    function updateLoyaltyPreview() {
      const previewSettings = {
        visitsRequired: Number(loyaltyVisitsInput.value || 5),
        rewardType: loyaltyTypeInput.value,
        rewardValue: Number(loyaltyValueInput.value || 0),
        rewardTitle: root.querySelector("#loyalty-title").value.trim() || "Loyalty reward"
      };
      loyaltyPreview.textContent = `After every ${previewSettings.visitsRequired} paid completed visits → ${rewardValueLabel(previewSettings)}`;
    }

    loyaltyTypeInput.addEventListener("change", () => syncLoyaltyValueField({ resetInvalid: true }));
    loyaltyValueInput.addEventListener("input", updateLoyaltyPreview);
    loyaltyVisitsInput.addEventListener("input", updateLoyaltyPreview);
    root.querySelector("#loyalty-title").addEventListener("input", updateLoyaltyPreview);
    syncLoyaltyValueField();

    root.querySelector("#loyalty-settings-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = root.querySelector("#save-loyalty"); button.disabled = true;
      try {
        await Api.saveLoyaltySettings({
          enabled: root.querySelector("#loyalty-enabled").checked,
          visitsRequired: Number(root.querySelector("#loyalty-visits").value || 10),
          rewardType: root.querySelector("#loyalty-type").value,
          rewardValue: Number(root.querySelector("#loyalty-value").value || 0),
          rewardTitle: root.querySelector("#loyalty-title").value.trim(),
          rewardDescription: root.querySelector("#loyalty-description").value.trim()
        });
        showToast("Loyalty programmeme saved.");
        await refresh("loyalty");
      } catch (error) { showToast(error.message,true); button.disabled=false; }
    });
    root.querySelectorAll("[data-redeem-loyalty]").forEach((button)=>button.addEventListener("click", async ()=>{
      if (!confirm("Mark this loyalty reward as redeemed?")) return;
      button.disabled = true;
      try { await Api.redeemLoyaltyReward(button.dataset.redeemLoyalty); showToast("Reward marked as redeemed."); await refresh("loyalty"); }
      catch (error) { showToast(error.message,true); button.disabled=false; }
    }));
    root.querySelectorAll("[data-loyalty-client]").forEach((button)=>button.addEventListener("click",()=>openClientModal(button.dataset.loyaltyClient)));
  }

  function renderPlans() {
    const root=document.querySelector("#page-plans");
    const today=dateToString(new Date());
    const plans=(state.clientPlans||[]).map(p=>({...p,effectiveStatus:effectivePlanStatus(p)}));
    const active=plans.filter(p=>p.effectiveStatus==="active");
    const memberships=active.filter(p=>p.type==="membership");
    const remaining=active.reduce((s,p)=>s+p.remainingVisits,0);
    const sales=(state.clientPlanPayments||[]).reduce((s,p)=>s+p.amount,0);
    const offers=(state.planOffers||[]);
    const methodLabels={cash:"Cash",card:"Card",bank:"Bank transfer",other:"Other"};

    root.innerHTML=`
      <div class="segment-grid">
        <article class="segment-card"><strong>${active.length}</strong><span>Active packages</span></article>
        <article class="segment-card"><strong>${memberships.length}</strong><span>Active memberships</span></article>
        <article class="segment-card"><strong>${remaining}</strong><span>Remaining visits</span></article>
        <article class="segment-card"><strong>${money(sales)}</strong><span>Total package sales</span></article>
      </div>
      <div class="plans-layout">
        <section class="panel"><div class="panel-header"><div><h2>Catalogue</h2><p class="muted-small">Define the packages and memberships available to clients.</p></div><button class="primary-button" id="new-plan-offer" type="button">+ New plan</button></div>
          <div class="panel-body no-pad">${offers.length?`<div class="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Treatment</th><th>Visits</th><th>Price</th><th>Valid until</th><th></th></tr></thead><tbody>${offers.map(o=>`<tr><td><strong>${escapeHtml(o.name)}</strong><div class="muted-small">${escapeHtml(o.description||"")}</div></td><td>${planTypeLabel(o.type)}</td><td>${o.serviceId?escapeHtml(serviceName(o.serviceId)):"All treatments"}</td><td>${o.visitsIncluded}</td><td>${money(o.price)}</td><td>${o.validityDays} days</td><td><button class="ghost-button" data-edit-offer="${o.id}" type="button">Edit</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state">No packages or memberships have been created yet.</div>`}</div>
        </section>
        <section class="panel"><div class="panel-header"><h2>Assign to client</h2></div><div class="panel-body">
          <form id="assign-plan-form" class="form-grid">
            <label class="field"><span>Client</span><select id="assign-plan-client" required><option value="">Choose a client</option>${state.clients.map(c=>`<option value="${c.id}">${escapeHtml(c.fullName)}</option>`).join("")}</select></label>
            <label class="field"><span>Package / membership</span><select id="assign-plan-offer" required><option value="">Choose plan</option>${offers.filter(o=>o.active).map(o=>`<option value="${o.id}">${escapeHtml(o.name)}</option>`).join("")}</select></label>
            <label class="field"><span>Start</span><input id="assign-plan-start" type="date" value="${today}" required></label>
            <label class="field"><span>Charged</span><input id="assign-plan-price" type="number" min="0" step="100" value="0"></label>
            <label class="field"><span>Payment method</span><select id="assign-plan-method"><option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="other">Other</option></select></label>
            <label class="field field-wide"><span>Notes</span><input id="assign-plan-notes" placeholder="optional"></label>
            <button class="primary-button" type="submit">Activate plan</button>
          </form>
        </div></section>
      </div>
      <section class="panel"><div class="panel-header"><h2>Client packages & memberships</h2><span class="muted-small">${plans.length} total</span></div><div class="panel-body no-pad">${plans.length?`<div class="table-wrap"><table><thead><tr><th>Client</th><th>Plan</th><th>Remaining</th><th>Valid until</th><th>Status</th><th>Paid</th><th></th></tr></thead><tbody>${plans.map(p=>`<tr><td><button class="table-link" data-plan-client="${p.clientId}" type="button"><strong>${escapeHtml(clientName(p.clientId))}</strong></button></td><td><strong>${escapeHtml(p.name)}</strong><div class="muted-small">${planTypeLabel(p.type)} · ${p.serviceId?escapeHtml(serviceName(p.serviceId)):"all treatments"}</div></td><td><strong>${p.remainingVisits}/${p.totalVisits}</strong></td><td>${formatDate(p.expiresOn)}</td><td><span class="pill ${p.effectiveStatus==="active"?"success":"muted"}">${planStatusLabel(p.effectiveStatus)}</span></td><td>${money(p.pricePaid)}<div class="muted-small">${methodLabels[p.paymentMethod]||p.paymentMethod}</div></td><td><div class="waitlist-admin-actions">${p.type==="membership"&&p.effectiveStatus!=="cancelled"?`<button class="ghost-button" data-renew-plan="${p.id}" type="button">Renew</button>`:""}${p.effectiveStatus==="active"?`<button class="ghost-button danger-text" data-cancel-plan="${p.id}" type="button">Cancel</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state">No clients currently have an active package or membership.</div>`}</div></section>`;

    root.querySelector("#new-plan-offer")?.addEventListener("click",()=>openPlanOfferModal());
    root.querySelectorAll("[data-edit-offer]").forEach(b=>b.addEventListener("click",()=>openPlanOfferModal(b.dataset.editOffer)));
    root.querySelectorAll("[data-plan-client]").forEach(b=>b.addEventListener("click",()=>openClientModal(b.dataset.planClient)));
    const offerSelect=root.querySelector("#assign-plan-offer"), priceInput=root.querySelector("#assign-plan-price");
    offerSelect?.addEventListener("change",()=>{const o=offers.find(x=>x.id===offerSelect.value);if(o)priceInput.value=String(o.price);});
    root.querySelector("#assign-plan-form")?.addEventListener("submit",async(e)=>{
      e.preventDefault(); const btn=e.currentTarget.querySelector('button[type="submit"]');btn.disabled=true;
      try{await Api.assignClientPlan({clientId:root.querySelector("#assign-plan-client").value,offerId:offerSelect.value,startsOn:root.querySelector("#assign-plan-start").value,pricePaid:Number(priceInput.value||0),paymentMethod:root.querySelector("#assign-plan-method").value,notes:root.querySelector("#assign-plan-notes").value.trim()});showToast("Package/membership activated.");await refresh("plans");}
      catch(err){showToast(err.message,true);btn.disabled=false;}
    });
    root.querySelectorAll("[data-cancel-plan]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Cancel this plan?"))return;try{await Api.cancelClientPlan(b.dataset.cancelPlan);showToast("Plan je cancelled.");await refresh("plans");}catch(e){showToast(e.message,true);}}));
    root.querySelectorAll("[data-renew-plan]").forEach(b=>b.addEventListener("click",()=>openRenewPlanModal(b.dataset.renewPlan)));
  }

  function openPlanOfferModal(id=null){
    const offer=id?(state.planOffers||[]).find(x=>x.id===id):null;
    const root=document.querySelector("#modal-root");
    root.innerHTML=`<div class="modal-backdrop"><div class="modal"><div class="modal-header"><div><p class="eyebrow">Offer</p><h2>${offer?"Edit plan":"New package / membership"}</h2></div><button class="icon-button" data-close>×</button></div><form id="plan-offer-form"><div class="modal-body"><div class="form-grid">
      <label class="field"><span>Type</span><select id="plan-type"><option value="package" ${offer?.type!=="membership"?"selected":""}>Package</option><option value="membership" ${offer?.type==="membership"?"selected":""}>Membership</option></select></label>
      <label class="field"><span>Name</span><input id="plan-name" required value="${escapeHtml(offer?.name||"")}"></label>
      <label class="field field-wide"><span>Description</span><input id="plan-description" value="${escapeHtml(offer?.description||"")}"></label>
      <label class="field"><span>Treatment</span><select id="plan-service"><option value="">All treatments</option>${state.services.filter(s=>s.active).map(s=>`<option value="${s.id}" ${offer?.serviceId===s.id?"selected":""}>${escapeHtml(s.name)}</option>`).join("")}</select></label>
      <label class="field"><span>Number of visits</span><input id="plan-visits" type="number" min="1" max="200" required value="${offer?.visitsIncluded||5}"></label>
      <label class="field"><span>Price (GBP)</span><input id="plan-price" type="number" min="0" step="100" required value="${offer?.price||0}"></label>
      <label class="field"><span>Valid for (days)</span><input id="plan-validity" type="number" min="1" max="730" required value="${offer?.validityDays||30}"></label>
      <label class="checkbox-row"><input id="plan-active" type="checkbox" ${offer?.active!==false?"checked":""}><span>Available for sale</span></label>
      </div></div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" type="submit">Save</button></div></form></div></div>`;
    root.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>root.innerHTML=""));
    root.querySelector("#plan-offer-form").addEventListener("submit",async(e)=>{e.preventDefault();const btn=e.currentTarget.querySelector('button[type="submit"]');btn.disabled=true;try{await Api.savePlanOffer({id:offer?.id||null,type:root.querySelector("#plan-type").value,name:root.querySelector("#plan-name").value.trim(),description:root.querySelector("#plan-description").value.trim(),serviceId:root.querySelector("#plan-service").value||null,visitsIncluded:Number(root.querySelector("#plan-visits").value),price:Number(root.querySelector("#plan-price").value),validityDays:Number(root.querySelector("#plan-validity").value),active:root.querySelector("#plan-active").checked});root.innerHTML="";showToast("Plan saved.");await refresh("plans");}catch(err){showToast(err.message,true);btn.disabled=false;}});
  }

  function openRenewPlanModal(id){
    const plan=(state.clientPlans||[]).find(x=>x.id===id); if(!plan)return;
    const offer=(state.planOffers||[]).find(x=>x.id===plan.offerId);
    const root=document.querySelector("#modal-root");
    root.innerHTML=`<div class="modal-backdrop"><div class="modal"><div class="modal-header"><div><p class="eyebrow">Membership renewal</p><h2>${escapeHtml(plan.name)}</h2></div><button class="icon-button" data-close>×</button></div><form id="renew-plan-form"><div class="modal-body"><p>Renewal resets the remaining visits to <strong>${plan.totalVisits}</strong> and starts a new period of ${plan.validityDays} days.</p><div class="form-grid"><label class="field"><span>Charged</span><input id="renew-price" type="number" min="0" step="100" value="${offer?.price??plan.pricePaid}"></label><label class="field"><span>Payment method</span><select id="renew-method"><option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="other">Other</option></select></label></div></div><div class="modal-actions"><button class="ghost-button" data-close type="button">Cancel</button><button class="primary-button" type="submit">Renew membership</button></div></form></div></div>`;
    root.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>root.innerHTML=""));
    root.querySelector("#renew-plan-form").addEventListener("submit",async(e)=>{e.preventDefault();const btn=e.currentTarget.querySelector('button[type="submit"]');btn.disabled=true;try{await Api.renewClientPlan(plan.id,{pricePaid:Number(root.querySelector("#renew-price").value||0),paymentMethod:root.querySelector("#renew-method").value});root.innerHTML="";showToast("Membership renewed.");await refresh("plans");}catch(err){showToast(err.message,true);btn.disabled=false;}});
  }

  function renderWaitlist(){
    const entries = [...(state.waitlistEntries || [])].sort((a,b)=>`${a.desiredDate}${a.createdAt}`.localeCompare(`${b.desiredDate}${b.createdAt}`));
    const waiting = entries.filter((item)=>item.status === "waiting");
    const notified = entries.filter((item)=>item.status === "notified");
    const booked = entries.filter((item)=>item.status === "booked");
    const today = dateToString(new Date());
    const tomorrow = dateToString(addDays(new Date(),1));
    const urgent = entries.filter((item)=>["waiting","notified"].includes(item.status) && (item.desiredDate===today || item.desiredDate===tomorrow));
    const statusClass = (status)=>status==="notified"?"success":status==="waiting"?"warning":status==="booked"?"success":"";
    const offeredLabel = (item)=>item.offeredStartTime ? `${item.offeredStartTime} · ${employeeName(item.offeredEmployeeId)}` : "—";

    document.querySelector("#page-waitlist").innerHTML = `
      <div class="segment-grid waitlist-admin-summary">
        <article class="segment-card"><strong>${waiting.length}</strong><span>Awaiting a booking</span></article>
        <article class="segment-card"><strong>${notified.length}</strong><span>Notifiedi</span></article>
        <article class="segment-card"><strong>${urgent.length}</strong><span>Today / Tomorrow</span></article>
        <article class="segment-card"><strong>${booked.length}</strong><span>Booked from waiting list</span></article>
      </div>
      <section class="panel waitlist-info-panel"><div class="panel-body"><div class="waitlist-info-head"><div><p class="eyebrow">Automated system</p><h2>How the waiting list works</h2></div><span id="waitlist-realtime-status" class="pill ${waitlistRealtimeMeta().className}">${waitlistRealtimeMeta().label}</span></div><p>The system periodically checks for available appointments matching clients' preferences. In this local demo, notifications are stored in the app and no external push messages are sent.</p></div></section>
      <section class="panel"><div class="panel-header"><h2>Requests</h2><span class="muted-small">${entries.length} total</span></div><div class="panel-body no-pad">${entries.length ? `<div class="table-wrap waitlist-admin-table"><table><thead><tr><th>Client</th><th>Treatment</th><th>Staff</th><th>Date</th><th>Time</th><th>Status</th><th>Offered</th><th></th></tr></thead><tbody>${entries.map((item)=>`<tr><td>${isOwner()?`<button class="table-link" data-waitlist-client="${item.clientId}" type="button"><strong>${escapeHtml(clientName(item.clientId))}</strong></button>`:`<strong>${escapeHtml(clientName(item.clientId))}</strong>`}${item.customerNote?`<div class="muted-small">${escapeHtml(item.customerNote)}</div>`:""}</td><td>${escapeHtml(serviceName(item.serviceId))}</td><td>${item.employeeId?escapeHtml(employeeName(item.employeeId)):"First available specialist"}</td><td>${formatDate(item.desiredDate)}</td><td>${escapeHtml(waitlistTimeLabel(item))}</td><td><span class="pill ${statusClass(item.status)}">${waitlistStatusLabel(item.status)}</span></td><td>${escapeHtml(offeredLabel(item))}${item.notifiedAt?`<div class="muted-small">${new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(item.notifiedAt))}</div>`:""}</td><td><div class="waitlist-admin-actions">${item.status==="notified"?`<button class="ghost-button" data-waitlist-reset="${item.id}" type="button">Return to waiting list</button>`:""}${["waiting","notified"].includes(item.status)?`<button class="ghost-button danger-text" data-waitlist-cancel="${item.id}" type="button">Cancel</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">There are no waiting list requests.</div>`}</div></section>`;

    const root = document.querySelector("#page-waitlist");
    updateWaitlistRealtimeIndicator();
    root.querySelectorAll("[data-waitlist-client]").forEach((button)=>button.addEventListener("click",()=>openClientModal(button.dataset.waitlistClient)));
    root.querySelectorAll("[data-waitlist-reset]").forEach((button)=>button.addEventListener("click",async()=>{
      button.disabled = true;
      try { await Api.setWaitlistStatus(button.dataset.waitlistReset,"waiting"); showToast("Entry returned to waiting list."); await refresh("waitlist"); }
      catch(error){ showToast(error.message,true); button.disabled=false; }
    }));
    root.querySelectorAll("[data-waitlist-cancel]").forEach((button)=>button.addEventListener("click",async()=>{
      if(!confirm("Cancel this waiting-list entry?")) return;
      button.disabled = true;
      try { await Api.setWaitlistStatus(button.dataset.waitlistCancel,"cancelled"); showToast("Request je cancelleda."); await refresh("waitlist"); }
      catch(error){ showToast(error.message,true); button.disabled=false; }
    }));
  }


  async function renderAccess() {
    const root = document.querySelector("#page-access");
    if (!isOwner()) { root.innerHTML = `<div class="empty-state">Only the owner can access this section.</div>`; return; }
    root.innerHTML = `<div class="empty-state">Loading access…</div>`;
    try {
      const access = await Api.getBusinessAccessList();
      root.innerHTML = `
        <div class="access-page-grid">
          <section class="panel"><div class="panel-header"><div><h2>Add new user</h2><p class="muted-small">Managers and receptionists have access only to operational features.</p></div></div><div class="panel-body">
            <form id="access-create-form" class="form-grid">
              <label class="field"><span>Email</span><input id="access-email" type="email" autocomplete="off" required placeholder="staff@example.com"></label>
              <label class="field"><span>Role</span><select id="access-role"><option value="manager">Manager</option><option value="reception">Reception</option></select></label>
              <label class="field field-wide"><span>Temporary password</span><input id="access-password" type="password" minlength="8" autocomplete="new-password" required placeholder="At least 8 characters"></label>
              <button class="primary-button" type="submit">Create account</button>
            </form>
            <p class="form-help access-create-help">The new account can access features permitted by its assigned role.</p>
          </div></section>
          <section class="panel"><div class="panel-header"><h2>Role permissions</h2></div><div class="panel-body"><div class="permission-summary">
            <div><strong>Owner</strong><span>Full access to finances, clients, staff, treatments, loyalty, packages, marketing and user management.</span></div>
            <div><strong>Manager / reception</strong><span>Daily dashboard, calendar, appointment payments and waiting list. Financial reports and business administration are not included.</span></div>
          </div></div></section>
        </div>
        <section class="panel"><div class="panel-header"><h2>Salon user accounts</h2><span class="muted-small">${access.length} total</span></div><div class="panel-body no-pad">
          <div class="table-wrap"><table><thead><tr><th>Email</th><th>Role</th><th>Date added</th><th></th></tr></thead><tbody>${access.map((item)=>`
            <tr data-access-user="${item.user_id}">
              <td><strong>${escapeHtml(item.email || "—")}</strong></td>
              <td>${item.role === "owner" ? `<span class="pill success">Owner</span>` : `<select class="access-role-select"><option value="manager" ${item.role==="manager"?"selected":""}>Manager</option><option value="reception" ${item.role==="reception"?"selected":""}>Reception</option></select>`}</td>
              <td>${item.linked_at ? new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric"}).format(new Date(item.linked_at)) : "—"}</td>
              <td>${item.role === "owner" ? "" : `<div class="waitlist-admin-actions"><button class="ghost-button" data-save-access="${item.user_id}" data-email="${escapeHtml(item.email)}" type="button">Save role</button><button class="ghost-button danger-text" data-remove-access="${item.user_id}" type="button">Ukloni</button></div>`}</td>
            </tr>`).join("")}</tbody></table></div>
        </div></section>`;

      root.querySelector("#access-create-form")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
          await Api.createBusinessAccessAccount(
            root.querySelector("#access-email").value.trim(),
            root.querySelector("#access-password").value,
            root.querySelector("#access-role").value
          );
          showToast("Pristup je kreiran.");
          await renderAccess();
        } catch (error) { showToast(error.message,true); button.disabled=false; }
      });

      root.querySelectorAll("[data-save-access]").forEach((button)=>button.addEventListener("click", async ()=>{
        const row=button.closest("tr"), role=row.querySelector(".access-role-select").value;
        button.disabled=true;
        try { await Api.linkBusinessAccess(button.dataset.email, role); showToast("Role saved."); await renderAccess(); }
        catch(error){ showToast(error.message,true); button.disabled=false; }
      }));

      root.querySelectorAll("[data-remove-access]").forEach((button)=>button.addEventListener("click", async ()=>{
        if(!confirm("Remove access for this account?")) return;
        button.disabled=true;
        try { await Api.unlinkBusinessAccess(button.dataset.removeAccess); showToast("Access removed."); await renderAccess(); }
        catch(error){ showToast(error.message,true); button.disabled=false; }
      }));
    } catch (error) {
      root.innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
    }
  }

  const businessTimezoneOptions = [
    ["Europe/London", "London · United Kingdom"],
    ["Europe/Paris", "Paris · France"],
    ["America/New_York", "New York · USA"],
    ["America/Los_Angeles", "Los Angeles · USA"],
    ["Asia/Dubai", "Dubai · UAE"],
    ["Australia/Sydney", "Sydney · Australia"]
  ];

  function timezonePreview(timezone) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short"
      }).format(new Date());
    } catch (_) {
      return "Time zone not supported.";
    }
  }

  function renderSettings() {
    const root = document.querySelector("#page-settings");
    if (!root) return;
    const currentTimezone = state.business.timezone || "Europe/London";
    if (!businessTimezoneOptions.some(([zone]) => zone === currentTimezone)) businessTimezoneOptions.push([currentTimezone, currentTimezone]);
    const options = [...businessTimezoneOptions];
    if (!options.some(([value]) => value === currentTimezone)) {
      options.unshift([currentTimezone, currentTimezone]);
    }

    root.innerHTML = `
      <section class="panel business-settings-panel">
        <div class="panel-header">
          <div>
            <p class="eyebrow">SALON LOCAL TIME</p>
            <h2>Time zone</h2>
            <p class="settings-intro">SOL uses the salon's time zone for appointments, working hours, appointment statuses and scheduled reminders, regardless of where the owner or client is located.</p>
          </div>
        </div>
        <div class="panel-body">
          <form id="business-timezone-form" class="business-timezone-form">
            <label class="field settings-timezone-field">
              <span>Salon time zone</span>
              <select id="business-timezone">
                ${options.map(([value,label])=>`<option value="${escapeHtml(value)}" ${value===currentTimezone?"selected":""}>${escapeHtml(label)} · ${escapeHtml(value)}</option>`).join("")}
              </select>
            </label>
            <div class="timezone-preview-card">
              <span>Current salon local time</span>
              <strong id="business-timezone-preview">${escapeHtml(timezonePreview(currentTimezone))}</strong>
              <small>Changes affect future scheduling and reminders. Existing appointment dates and times remain unchanged.</small>
            </div>
            <button class="primary-button" id="save-business-timezone" type="submit">Save time zone</button>
          </form>
        </div>
      </section>`;

    const select = root.querySelector("#business-timezone");
    const preview = root.querySelector("#business-timezone-preview");
    select.addEventListener("change", () => {
      preview.textContent = timezonePreview(select.value);
    });
    root.querySelector("#business-timezone-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = root.querySelector("#save-business-timezone");
      button.disabled = true;
      button.textContent = "Saving…";
      try {
        await Api.saveBusinessTimezone(select.value);
        showToast("Time zone saved.");
        await refresh("settings");
      } catch (error) {
        showToast(error.message, true);
        button.disabled = false;
        button.textContent = "Save time zone";
      }
    });
  }

  function renderNotifications(){
    const reactivation=reactivationSegments(),inactive30=reactivation.all.map((item)=>item.client),inactive60=reactivation.all.filter((item)=>item.days>=60).map((item)=>item.client),opted=state.clients.filter((c)=>c.marketingOptIn);
    const sent=[...state.notifications].sort((a,b)=>String(b.sentAt||b.createdAt).localeCompare(String(a.sentAt||a.createdAt)));
    const unread=sent.filter((n)=>!n.readAt).length;
    const activePush=state.pushSubscriptions?.filter((p)=>p.active)||[];
    const pushClients=new Set(activePush.map((p)=>p.clientId));
    const typeLabels={promotion:"Promotion",reminder:"Reminder",loyalty:"Loyalty",waitlist:"Waiting list",info:"Info",system:"Sistem"};
    document.querySelector("#page-notifications").innerHTML=`
      <div class="segment-grid notification-summary-grid">
        <article class="segment-card"><strong>${opted.length}</strong><span>Marketing consent</span></article>
        <article class="segment-card"><strong>${pushClients.size}</strong><span>Push enabled</span></article>
        <article class="segment-card"><strong>${inactive30.length}</strong><span>Inactive for 30+ days</span></article>
        <article class="segment-card"><strong>${inactive60.length}</strong><span>Inactive for 60+ days</span></article>
        <article class="segment-card"><strong>${unread}</strong><span>Unread messages</span></article>
      </div>
      <section class="panel notification-panel"><div class="panel-header"><h2>Send notification</h2></div><div class="panel-body"><form class="notification-form" id="notification-form"><label class="field"><span>Audience</span><select id="notification-target"><option value="all">All opted-in clients (${opted.length})</option><option value="30">Inactive for 30+ days (${inactive30.length})</option><option value="60">Inactive for 60+ days (${inactive60.length})</option></select></label><label class="field"><span>Type</span><select id="notification-type"><option value="promotion">Promotion</option><option value="reminder">Reminder</option><option value="loyalty">Loyalty</option><option value="info">Info</option></select></label><label class="field"><span>Title</span><input id="notification-title" required value="We have something for you ✨"></label><label class="field"><span>Message</span><textarea id="notification-body" required rows="4">It has been a while! Browse available appointments and book your next treatment.</textarea></label><button class="primary-button" id="send-notification" type="submit">🔔 Send notification</button><p class="form-help">Messages are stored in the local demo notification centre. External push delivery is not enabled in this offline demo.</p></form></div></section>
      <section class="panel notification-history-panel"><div class="panel-header"><h2>Sent messages</h2><span class="muted-small">${sent.length} total</span></div><div class="panel-body no-pad">${sent.length?`<div class="table-wrap notification-history-table"><table><thead><tr><th>Client</th><th>Title</th><th>Type</th><th>Sent</th><th>Status</th></tr></thead><tbody>${sent.slice(0,50).map((n)=>`<tr><td>${escapeHtml(clientName(n.clientId))}</td><td><strong>${escapeHtml(n.title)}</strong><div class="muted-small notification-body-preview">${escapeHtml(n.body)}</div></td><td>${typeLabels[n.type]||n.type}</td><td>${n.sentAt?new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(n.sentAt)):"—"}</td><td><span class="pill ${n.readAt?"success":"warning"}">${n.readAt?"Read":"Unread"}</span></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state">No messages have been sent.</div>`}</div></section>`;
    document.querySelector("#notification-form").addEventListener("submit",async(e)=>{e.preventDefault();const target=document.querySelector("#notification-target").value;let clients=opted;if(target==="30")clients=inactive30;if(target==="60")clients=inactive60;const button=document.querySelector("#send-notification");button.disabled=true;if(!clients.length){showToast("No clients in the selected segment.",true);button.disabled=false;return;}try{await Api.createNotifications(clients.map((c)=>c.id),{title:document.querySelector("#notification-title").value.trim(),body:document.querySelector("#notification-body").value.trim(),type:document.querySelector("#notification-type").value,linkUrl:"./index.html#notifications"});showToast(`Sent: ${clients.length} clients.`);await refresh("notifications");}catch(error){showToast(error.message,true);button.disabled=false;}});
  }

  async function enterAdmin() {
    applyRoleUi();
    if (maybeRedirectOwnerMobile()) return;
    showApp();
    document.querySelector("#business-name").textContent=state.business.name;
    document.querySelector("#sidebar-business").textContent=state.business.name;
    const requestedPage = String(location.hash || "").replace(/^#/, "");
    showPage(canAccessPage(requestedPage) ? requestedPage : "dashboard");
    setupWaitlistRealtime();
    setupAppointmentsRealtime();
  }

  document.querySelector("#login-form").addEventListener("submit",async(e)=>{e.preventDefault();const button=document.querySelector("#login-button");button.disabled=true;document.querySelector("#auth-message").textContent="";try{await Api.signIn(document.querySelector("#login-email").value.trim(),document.querySelector("#login-password").value);state=await Api.loadAdminState();await enterAdmin();}catch(error){document.querySelector("#auth-message").textContent=error.message;}finally{button.disabled=false;}});
  document.querySelector("#logout").addEventListener("click",async()=>{await cleanupWaitlistRealtime();await cleanupAppointmentsRealtime();await Api.signOut();state=null;showLogin("You have been signed out.");});
  document.querySelector("#admin-nav").addEventListener("click",(e)=>{const b=e.target.closest("[data-page]");if(b)showPage(b.dataset.page);});
  const sidebar = document.querySelector("#sidebar");
  const sidebarBackdrop = document.querySelector("#sidebar-backdrop");
  const menuButton = document.querySelector("#mobile-menu");
  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarBackdrop.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
  }
  menuButton.addEventListener("click", () => {
    const willOpen = !sidebar.classList.contains("open");
    sidebar.classList.toggle("open", willOpen);
    sidebarBackdrop.hidden = !willOpen;
    menuButton.setAttribute("aria-expanded", String(willOpen));
  });
  document.querySelector("#sidebar-close").addEventListener("click", closeMobileSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMobileSidebar();
  });
  window.matchMedia("(min-width: 761px)").addEventListener("change", (event) => {
    if (event.matches) closeMobileSidebar();
  });
  document.querySelector("#refresh-data").addEventListener("click",async()=>{try{await refresh(currentPage);showToast("Data refreshed.");}catch(_){}});

  // Offline portfolio demo: keep the admin view in sync with bookings saved in
  // another tab of the same browser/origin. The storage event does not fire in
  // the tab that performed the write, which already updates its own view.
  const demoStorageKey = "digitalNestBusinessV1UKDemo";
  let demoSyncTimer = null;
  function scheduleDemoSync() {
    if (!state || appLayout.hidden) return;
    clearTimeout(demoSyncTimer);
    demoSyncTimer = setTimeout(() => {
      demoSyncTimer = null;
      // Avoid discarding text that an admin is currently typing into a form.
      const editing = document.activeElement?.matches?.("input, textarea, select, [contenteditable='true']");
      if (editing && !["dashboard", "calendar"].includes(currentPage)) return;
      refresh(currentPage).catch((error) => console.warn("Local demo sync failed", error));
    }, 150);
  }
  window.addEventListener("storage", (event) => {
    if (event.key === demoStorageKey || event.key === null) scheduleDemoSync();
  });
  // Also handle returning to this tab after changes elsewhere.
  window.addEventListener("focus", scheduleDemoSync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleDemoSync();
  });

  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible" && waitlistRealtimeClient){
      refreshWaitlistRealtimeAuth().catch(()=>{});
    }
    if(document.visibilityState==="visible" && appointmentsRealtimeClient){
      refreshAppointmentsRealtimeAuth().catch(()=>{});
    }
  });

  (async function bootstrap(){
    try{const session=await Api.getSession();if(!session){showLogin();return;}state=await Api.loadAdminState();await enterAdmin();}catch(error){showLogin(error.message);}
  })();
})();
