(function () {
    "use strict";

    const Api = window.DNBSupabase;
    const PROFILE_KEY = "digitalNestBusinessUKCustomerProfile";
    const BOOKINGS_KEY = "digitalNestBusinessUKCustomerBookings";
    const ACCESS_KEY = "digitalNestBusinessUKCustomerAccess";
    const DEVICE_TOKEN_KEY = "digitalNestBusinessUKCustomerDeviceToken";
    const INSTALL_HINT_KEY = "digitalNestBusinessInstallHintDismissedAt";
    const INSTALL_HINT_RESHOW_MS = 7 * 24 * 60 * 60 * 1000;

    let catalog = null;
    let selectedServiceId = null;
    let employeeChoice = null;
    let selectedDate = "";
    let selectedTime = "";
    let currentSlots = [];
    let customerPortal = null;
    let portalRefreshTimer = null;
    let liveSyncTimer = null;
    let liveSyncBusy = false;
    let lastLiveStateSignature = "";
    let myAppointmentsTab = "upcoming";
    const LIVE_SYNC_MS = 5000;

    function scheduleCustomerPortalRefresh(delay = 200) {
        clearTimeout(portalRefreshTimer);
        portalRefreshTimer = setTimeout(async () => {
            await refreshCustomerPortal();

            const welcomeScreen = document.querySelector("#welcome-screen");
            if (welcomeScreen && !welcomeScreen.hidden) {
                renderWelcome();
            }

            const appointmentsScreen = document.querySelector("#appointments-screen");
            if (appointmentsScreen && !appointmentsScreen.hidden) {
                await renderMyAppointments();
            }

            const notificationsScreen = document.querySelector("#notifications-screen");
            if (notificationsScreen && !notificationsScreen.hidden) {
                await renderNotifications();
            }

            const loyaltyScreen = document.querySelector("#loyalty-screen");
            if (loyaltyScreen && !loyaltyScreen.hidden) {
                await renderLoyalty();
            }

            const waitlistScreen = document.querySelector("#waitlist-status-screen");
            if (waitlistScreen && !waitlistScreen.hidden) {
                await renderCustomerWaitlist();
            }

            const plansScreen = document.querySelector("#plans-screen");
            if (plansScreen && !plansScreen.hidden) {
                await renderPlans();
            }
        }, delay);
    }

    const screens = [...document.querySelectorAll(".screen")];
    const servicesList = document.querySelector("#services-list");
    const employeesList = document.querySelector("#employees-list");
    const bookingDate = document.querySelector("#booking-date");
    const timeSlots = document.querySelector("#time-slots");
    const timeMessage = document.querySelector("#time-message");
    const bookingSummary = document.querySelector("#booking-summary");
    const toast = document.querySelector("#toast");
    const startButton = document.querySelector("#start-booking");
    const waitlistCta = document.querySelector("#waitlist-cta");

    function showToast(message) {
        toast.textContent = message;
        toast.hidden = false;
        clearTimeout(showToast.timer);
        showToast.timer = setTimeout(() => { toast.hidden = true; }, 3200);
    }

    function showScreen(id) {
        screens.forEach((screen) => { screen.hidden = screen.id !== id; });
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (id === "welcome-screen") renderWelcome();
        if (id === "appointments-screen") {
            myAppointmentsTab = "upcoming";
            renderMyAppointments();
        }
        if (id === "notifications-screen") renderNotifications();
        if (id === "loyalty-screen") renderLoyalty();
        if (id === "waitlist-status-screen") renderCustomerWaitlist();
        if (id === "plans-screen") renderPlans();
    }

    function money(value) {
        const currency = catalog?.business?.currency || "GBP";
        return `${currency === "GBP" ? "£" : currency + " "}${new Intl.NumberFormat("en-GB").format(Number(value || 0))}`;
    }

    function formatDate(dateString) {
        return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long" })
            .format(new Date(`${dateString}T12:00:00`));
    }

    function dateToString(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" })[ch]);
    }

    function makeHomeCardNavigable(card, screenId) {
        if (!card) return;
        card.classList.add("home-nav-card");
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-label", screenId === "loyalty-screen" ? "Open loyalty programme" : "Open packages and memberships");
        card.onclick = () => showScreen(screenId);
        card.onkeydown = (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                showScreen(screenId);
            }
        };
    }

    function normalizeTime(value) {
        return String(value || "").slice(0, 5);
    }

    function getProfile() {
        try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); }
        catch (_) { return null; }
    }

    function saveProfile(profile) {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    }

    function getLocalBookings() {
        try { return JSON.parse(localStorage.getItem(BOOKINGS_KEY) || "[]"); }
        catch (_) { return []; }
    }

    function saveLocalBooking(booking) {
        const items = getLocalBookings().filter((item) => item.appointmentId !== booking.appointmentId);
        items.unshift(booking);
        localStorage.setItem(BOOKINGS_KEY, JSON.stringify(items.slice(0, 50)));
    }


    function createUuid() {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        const bytes = new Uint8Array(16);
        window.crypto?.getRandomValues?.(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        return [...bytes].map((b, i) => ([4,6,8,10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join("");
    }

    function getOrCreateDeviceToken() {
        const stored = localStorage.getItem(DEVICE_TOKEN_KEY);
        if (stored) return stored;

        try {
            const access = JSON.parse(localStorage.getItem(ACCESS_KEY) || "null");
            if (access?.customerToken) {
                localStorage.setItem(DEVICE_TOKEN_KEY, access.customerToken);
                return access.customerToken;
            }
        } catch (_) {}

        const legacyBooking = getLocalBookings().find((item) => item.customerToken);
        if (legacyBooking?.customerToken) {
            localStorage.setItem(DEVICE_TOKEN_KEY, legacyBooking.customerToken);
            return legacyBooking.customerToken;
        }

        const token = createUuid();
        localStorage.setItem(DEVICE_TOKEN_KEY, token);
        return token;
    }

    function saveCustomerAccess(clientId, customerToken) {
        if (!clientId || !customerToken) return;
        const deviceToken = localStorage.getItem(DEVICE_TOKEN_KEY) || customerToken;
        localStorage.setItem(DEVICE_TOKEN_KEY, deviceToken);
        localStorage.setItem(ACCESS_KEY, JSON.stringify({ clientId, customerToken: deviceToken }));
    }

    function getCustomerCredentials() {
        try {
            const access = JSON.parse(localStorage.getItem(ACCESS_KEY) || "null");
            if (access?.clientId && access?.customerToken) {
                const deviceToken = getOrCreateDeviceToken();
                return { clientId: access.clientId, customerToken: deviceToken };
            }
        } catch (_) {}
        const profile = getProfile();
        if (!profile?.clientId) return null;
        const booking = getLocalBookings().find((item) => item.clientId === profile.clientId && item.customerToken);
        if (!booking) return null;
        const deviceToken = getOrCreateDeviceToken();
        return { clientId: profile.clientId, customerToken: deviceToken };
    }

    async function migrateLegacyDeviceAppointments() {
        const credentials = getCustomerCredentials();
        if (!credentials) return;
        const deviceToken = getOrCreateDeviceToken();
        const claims = getLocalBookings()
            .filter((item) => item.clientId === credentials.clientId && item.appointmentId && item.customerToken)
            .map((item) => ({ appointment_id: item.appointmentId, customer_token: item.customerToken }));
        if (!claims.length) return;
        try {
            await Api.claimDeviceAppointments(credentials.clientId, deviceToken, claims);
            const normalized = getLocalBookings().map((item) => item.clientId === credentials.clientId
                ? { ...item, customerToken: deviceToken }
                : item);
            localStorage.setItem(BOOKINGS_KEY, JSON.stringify(normalized.slice(0, 50)));
            saveCustomerAccess(credentials.clientId, deviceToken);
        } catch (_) {
            // Non-blocking migration: booking still works even if an older appointment cannot be claimed.
        }
    }

    function pushDebugEnabled() {
        return new URLSearchParams(window.location.search).get("pushDebug") === "1";
    }

    function formatDiagnosticDate(value) {
        if (!value) return "—";
        try {
            return new Intl.DateTimeFormat("en-GB", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            }).format(new Date(value));
        } catch (_) {
            return String(value);
        }
    }

    function pushSupported() {
        return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    }

    function isIOSDevice() {
        return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
    }

    function isStandalonePwa() {
        return window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
    }

    let deferredInstallPrompt = null;

    function isAndroidDevice() {
        return /android/i.test(navigator.userAgent || "");
    }

    function isSamsungInternet() {
        // Samsung Internet commonly includes "SamsungBrowser" in its user agent.
        return isAndroidDevice() && /SamsungBrowser\//i.test(navigator.userAgent || "");
    }

    function isMobileDevice() {
        return navigator.userAgentData?.mobile === true
            || /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || "")
            || window.matchMedia?.("(max-width: 760px)")?.matches;
    }

    function installHintWasRecentlyDismissed() {
        const value = Number(localStorage.getItem(INSTALL_HINT_KEY) || 0);
        return value > 0 && (Date.now() - value) < INSTALL_HINT_RESHOW_MS;
    }

    function updateInstallOnboardingVisibility() {
        const card = document.querySelector("#install-app-card");
        if (!card) return;
        card.hidden = isStandalonePwa() || !isMobileDevice() || installHintWasRecentlyDismissed();
    }

    function installGuideMarkup(kind) {
        if (kind === "ios") {
            return `
                <div class="install-guide-hero"><span></span><div><strong>iPhone / iPad</strong><p>Dodavanje traje nekoliko sekundi.</p></div></div>
                <ol class="install-steps">
                    <li><span>1</span><div>Otvorite ovu stranicu u <strong>Safari-ju</strong>.</div></li>
                    <li><span>2</span><div>Tap dugme <strong>Share / Podeli</strong> <span class="install-share-icon">⇧</span>.</div></li>
                    <li><span>3</span><div>Choose <strong>Add to Home Screen / Add to Home Screen</strong>.</div></li>
                    <li><span>4</span><div>Tap <strong>Add / Add</strong>. The app icon will appear on your home screen.</div></li>
                </ol>
                <p class="install-guide-note">Once launched from your home screen on iPhone, you can enable push notifications.</p>`;
        }
        if (kind === "samsung") {
            return `
                <div class="install-guide-hero"><span>📲</span><div><strong>Samsung Internet</strong><p>We recommend Google Chrome for installing SOL.</p></div></div>
                <ol class="install-steps">
                    <li><span>1</span><div>Kopirajte adresu ove stranice iz trake browsera.</div></li>
                    <li><span>2</span><div>Otvorite <strong>Google Chrome</strong> na Android telefonu i nalepite adresu.</div></li>
                    <li><span>3</span><div>Open the menu in Chrome <strong>⋮</strong> i izaberite <strong>Install app / Install app</strong> ili <strong>Add to Home screen / Add to Home Screen</strong>.</div></li>
                </ol>
                <p class="install-guide-note">Some devices may show a Google Play Protect warning when installing through Samsung Internet. Do not bypass security warnings; if Chrome shows the same warning, stop and contact support.</p>`;
        }
        if (kind === "android") {
            return `
                <div class="install-guide-hero"><span>🤖</span><div><strong>Android</strong><p>Ako se sistemski prozor nije otvorio automatski:</p></div></div>
                <ol class="install-steps">
                    <li><span>1</span><div>Otvorite meni browsera <strong>⋮</strong>.</div></li>
                    <li><span>2</span><div>Choose <strong>Install app</strong> ili <strong>Add to Home screen</strong>.</div></li>
                    <li><span>3</span><div>Potvrdite <strong>Install / Add</strong>.</div></li>
                </ol>
                <p class="install-guide-note">Menu labels may vary by browser.</p>`;
        }
        return `
            <div class="install-guide-hero"><span>📲</span><div><strong>Add an app shortcut</strong><p>Steps vary depending on your browser.</p></div></div>
            <ol class="install-steps">
                <li><span>1</span><div>Otvorite meni ili Share opciju browsera.</div></li>
                <li><span>2</span><div>Choose <strong>Add to Home Screen</strong> ili <strong>Install app</strong>.</div></li>
                <li><span>3</span><div>Potvrdite dodavanje ikonice.</div></li>
            </ol>`;
    }

    function openInstallGuide(kind) {
        const modal = document.querySelector("#install-guide");
        const body = document.querySelector("#install-guide-body");
        if (!modal || !body) return;
        body.innerHTML = installGuideMarkup(kind);
        modal.hidden = false;
        document.body.classList.add("install-guide-open");
    }

    function closeInstallGuide() {
        const modal = document.querySelector("#install-guide");
        if (!modal) return;
        modal.hidden = true;
        document.body.classList.remove("install-guide-open");
    }

    async function handleInstallAppClick() {
        if (isStandalonePwa()) {
            showToast("The app has already been added to your home screen.");
            updateInstallOnboardingVisibility();
            return;
        }

        if (isIOSDevice()) {
            openInstallGuide("ios");
            return;
        }

        if (isSamsungInternet()) {
            openInstallGuide("samsung");
            return;
        }

        if (deferredInstallPrompt) {
            const promptEvent = deferredInstallPrompt;
            deferredInstallPrompt = null;
            await promptEvent.prompt();
            const choice = await promptEvent.userChoice.catch(() => null);
            if (choice?.outcome === "accepted") {
                localStorage.removeItem(INSTALL_HINT_KEY);
                updateInstallOnboardingVisibility();
                showToast("The app has been added to your home screen. ✓");
                return;
            }
            openInstallGuide("android");
            return;
        }

        openInstallGuide(isAndroidDevice() ? "android" : "generic");
    }

    function setupInstallOnboarding() {
        const installButton = document.querySelector("#install-app-button");
        const dismissButton = document.querySelector("#install-app-dismiss");
        const closeButton = document.querySelector("#install-guide-close");
        const modal = document.querySelector("#install-guide");

        installButton?.addEventListener("click", () => { handleInstallAppClick().catch(() => openInstallGuide(isSamsungInternet() ? "samsung" : "generic")); });
        dismissButton?.addEventListener("click", () => {
            localStorage.setItem(INSTALL_HINT_KEY, String(Date.now()));
            updateInstallOnboardingVisibility();
        });
        closeButton?.addEventListener("click", closeInstallGuide);
        modal?.addEventListener("click", (event) => { if (event.target === modal) closeInstallGuide(); });
        document.addEventListener("keydown", (event) => { if (event.key === "Escape" && modal && !modal.hidden) closeInstallGuide(); });

        window.addEventListener("beforeinstallprompt", (event) => {
            event.preventDefault();
            deferredInstallPrompt = event;
            updateInstallOnboardingVisibility();
        });
        window.addEventListener("appinstalled", () => {
            deferredInstallPrompt = null;
            localStorage.removeItem(INSTALL_HINT_KEY);
            updateInstallOnboardingVisibility();
            closeInstallGuide();
            showToast("The app was successfully added to your home screen. ✓");
        });
        window.matchMedia?.("(display-mode: standalone)")?.addEventListener?.("change", updateInstallOnboardingVisibility);
        updateInstallOnboardingVisibility();
    }

    function urlBase64ToUint8Array(base64String) {
        const padding = "=".repeat((4 - base64String.length % 4) % 4);
        const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
        const rawData = window.atob(base64);
        return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
    }

    async function getBrowserPushSubscription() {
        if (!pushSupported()) return null;
        const registration = await navigator.serviceWorker.ready;
        return registration.pushManager.getSubscription();
    }

    async function enablePushNotifications() {
        const credentials = getCustomerCredentials();
        if (!credentials) {
            showToast("Book an appointment first to link notifications to your profile.");
            return false;
        }
        if (!pushSupported()) {
            showToast("This browser does not support Web Push notifications.");
            return false;
        }
        if (isIOSDevice() && !isStandalonePwa()) {
            showToast("On iPhone, add the app to your home screen, open it from its icon, then enable notifications.");
            return false;
        }
        const vapidPublicKey = String(window.DNB_CONFIG?.vapidPublicKey || "");
        if (!vapidPublicKey) {
            showToast("Push notifications are not available in this portfolio demo.");
            return false;
        }
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
            showToast("Notifications are not permitted on this device.");
            return false;
        }
        const registration = await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
            });
        }
        await Api.registerPushSubscription(credentials.clientId, credentials.customerToken, subscription);
        await refreshCustomerPortal();
        showToast("Push notifications enabled. 🔔");
        return true;
    }

    async function syncGrantedPushSubscription() {
        const credentials = getCustomerCredentials();
        if (!credentials || !pushSupported() || Notification.permission !== "granted") return false;

        const vapidPublicKey = String(window.DNB_CONFIG?.vapidPublicKey || "");
        if (!vapidPublicKey) return false;

        try {
            const registration = await navigator.serviceWorker.ready;
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) {
                subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
                });
            }
            await Api.registerPushSubscription(credentials.clientId, credentials.customerToken, subscription);
            return true;
        } catch (_) {
            return false;
        }
    }

    async function disablePushNotifications() {
        const credentials = getCustomerCredentials();
        const subscription = await getBrowserPushSubscription();
        if (!credentials || !subscription) return false;
        try { await Api.disablePushSubscription(credentials.clientId, credentials.customerToken, subscription.endpoint); } catch (_) {}
        try { await subscription.unsubscribe(); } catch (_) {}
        await refreshCustomerPortal();
        showToast("Push notifications disabled.");
        return true;
    }

    function statusLabel(status) {
        return ({ confirmed: "Booked", completed: "Completed", cancelled: "Cancelled", no_show: "No-show" })[status] || status;
    }

    function statusClass(status) {
        if (status === "confirmed") return "success";
        if (status === "completed") return "completed";
        if (status === "cancelled") return "cancelled";
        if (status === "no_show") return "muted";
        return "";
    }

    function updateLauncherBadge(count) {
        const value = Math.max(0, Number(count || 0));
        try {
            if (value > 0 && typeof navigator.setAppBadge === "function") {
                navigator.setAppBadge(value).catch(() => {});
            } else if (value === 0 && typeof navigator.clearAppBadge === "function") {
                navigator.clearAppBadge().catch(() => {});
            }
        } catch (_) {}
    }

    function updateNotificationBadge() {
        const badge = document.querySelector("#notification-badge");
        const count = (customerPortal?.notifications || []).filter((item) => !item.read_at).length;
        if (badge) {
            badge.textContent = String(count);
            badge.hidden = count === 0;
        }
        updateLauncherBadge(count);
    }

    async function refreshCustomerPortal() {
        const credentials = getCustomerCredentials();
        if (!credentials) { customerPortal = null; updateNotificationBadge(); return null; }
        try {
            customerPortal = await Api.getCustomerPortal(credentials.clientId, credentials.customerToken);
            if (customerPortal?.client) {
                saveProfile({
                    fullName: customerPortal.client.full_name || "",
                    phone: customerPortal.client.phone || "",
                    email: customerPortal.client.email || "",
                    clientId: customerPortal.client.id
                });
            }
            updateNotificationBadge();
            return customerPortal;
        } catch (_) {
            customerPortal = null;
            updateNotificationBadge();
            return null;
        }
    }

    function liveStateSignature(state) {
        if (!state) return "";
        return [
            state.appointments_stamp || "",
            state.appointments_count || 0,
            state.notifications_stamp || "",
            state.notifications_count || 0,
            state.waitlist_stamp || "",
            state.waitlist_count || 0
        ].join("|");
    }

    async function pollCustomerLiveState(forceRefresh = false) {
        if (liveSyncBusy || document.visibilityState === "hidden") return;
        const credentials = getCustomerCredentials();
        if (!credentials) return;

        liveSyncBusy = true;
        try {
            const state = await Api.getCustomerLiveState(credentials.clientId, credentials.customerToken);
            const signature = liveStateSignature(state);

            if (!lastLiveStateSignature) {
                lastLiveStateSignature = signature;
                if (forceRefresh) scheduleCustomerPortalRefresh(20);
                return;
            }

            if (forceRefresh || signature !== lastLiveStateSignature) {
                lastLiveStateSignature = signature;
                scheduleCustomerPortalRefresh(20);
            }
        } catch (error) {
            if (pushDebugEnabled()) console.warn("SOL live sync:", error);
        } finally {
            liveSyncBusy = false;
        }
    }

    function startCustomerLiveSync() {
        clearInterval(liveSyncTimer);
        pollCustomerLiveState(false);
        liveSyncTimer = setInterval(() => pollCustomerLiveState(false), LIVE_SYNC_MS);
    }

    function getService(serviceId) {
        return catalog?.services?.find((item) => item.id === serviceId) || null;
    }

    function getEmployee(employeeId) {
        return catalog?.employees?.find((item) => item.id === employeeId) || null;
    }

    function getEmployeeService(employeeId, serviceId) {
        return catalog?.employee_services?.find((item) => item.employee_id === employeeId && item.service_id === serviceId) || null;
    }

    function effectiveService(employeeId, serviceId) {
        const service = getService(serviceId);
        const link = getEmployeeService(employeeId, serviceId);
        if (!service || !link) return null;
        return {
            ...service,
            duration: Number(link.custom_duration_minutes || service.duration_minutes),
            price: Number(link.custom_price ?? service.price)
        };
    }

    function eligibleEmployees(serviceId) {
        return (catalog?.employees || [])
            .filter((employee) => Boolean(getEmployeeService(employee.id, serviceId)))
            .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
    }

    function setDateLimits() {
        const today = new Date();
        const max = new Date();
        max.setDate(max.getDate() + Number(catalog?.business?.days_available_in_advance || 60));
        bookingDate.min = dateToString(today);
        bookingDate.max = dateToString(max);
    }

    function syncLocalBookingsFromPortal() {
        if (!Array.isArray(customerPortal?.appointments)) return;
        const portalById = new Map(customerPortal.appointments.map((item) => [item.id, item]));
        let changed = false;
        const normalized = getLocalBookings().map((item) => {
            const current = portalById.get(item.appointmentId);
            if (!current) return item;
            const nextStatus = current.status || item.status;
            if (nextStatus === item.status) return item;
            changed = true;
            return { ...item, status: nextStatus };
        });
        if (changed) localStorage.setItem(BOOKINGS_KEY, JSON.stringify(normalized.slice(0, 50)));
    }

    function renderWelcome() {
        const name = catalog?.business?.name || "Maison Beauty Studio";
        const eyebrow = document.querySelector("#welcome-screen .eyebrow");
        if (eyebrow) eyebrow.textContent = name;

        const card = document.querySelector("#next-appointment-card");
        const today = dateToString(new Date());
        syncLocalBookingsFromPortal();
        const portalAppointmentsAvailable = Array.isArray(customerPortal?.appointments);
        const portalUpcoming = (customerPortal?.appointments || [])
            .filter((item) => item.status === "confirmed" && item.date >= today)
            .sort((a, b) => `${a.date}${normalizeTime(a.start_time)}`.localeCompare(`${b.date}${normalizeTime(b.start_time)}`))[0];
        const localUpcoming = getLocalBookings()
            .filter((item) => item.status === "confirmed" && item.date >= today)
            .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))[0];
        const upcoming = portalAppointmentsAvailable ? portalUpcoming : localUpcoming;
        // The starting card is an illustrative appointment, until the visitor makes a real demo booking.
        const showcaseDate = new Date();
        showcaseDate.setDate(showcaseDate.getDate() + 7);
        const visibleDate = upcoming?.date || dateToString(showcaseDate);
        const startTime = upcoming ? normalizeTime(upcoming.start_time || upcoming.startTime) : "11:00";
        const serviceName = upcoming?.service_name || upcoming?.serviceName || "Manicure";
        const employeeName = upcoming?.employee_name || upcoming?.employeeName || "Emily Parker";
        card.innerHTML = `<p class="eyebrow">Next appointment</p><h3>${formatDate(visibleDate)} · ${startTime}</h3><p>${serviceName} · ${employeeName}</p>`;
        card.hidden = false;
        renderWelcomeLoyalty();
        renderWelcomeWaitlist();
        renderWelcomePlans();
    }

    function waitlistStatusLabel(status) {
        return ({ waiting: "Waiting", notified: "Appointment se oslobodio", booked: "Booked", cancelled: "Cancelled", expired: "Isteklo" })[status] || status;
    }

    function waitlistTimeLabel(item) {
        if (item.time_from && item.time_to) return `${normalizeTime(item.time_from)}–${normalizeTime(item.time_to)}`;
        if (item.time_from) return `posle ${normalizeTime(item.time_from)}`;
        if (item.time_to) return `do ${normalizeTime(item.time_to)}`;
        return "bilo koje vreme";
    }

    function activeWaitlistItems() {
        return (customerPortal?.waitlist || []).filter((item) => ["waiting", "notified"].includes(item.status));
    }

    function renderWelcomeWaitlist() {
        const card = document.querySelector("#waitlist-home-card");
        if (!card) return;
        const items = activeWaitlistItems();
        if (!items.length) { card.hidden = true; return; }
        const notified = items.filter((item) => item.status === "notified").length;
        card.hidden = false;
        card.innerHTML = `<div class="waitlist-home-head"><span class="waitlist-home-icon">⏳</span><div><span class="eyebrow">Waiting list</span><h3>${notified ? "Appointment se oslobodio ✨" : `${items.length} aktivna ${items.length===1?"prijava":"prijave"}`}</h3></div></div><p>${notified ? "Check the offered slot before someone else books it." : "We will notify you when a suitable appointment is available."}</p><button class="secondary-button" id="open-waitlist-status" type="button">My waiting list</button>`;
        card.querySelector("#open-waitlist-status")?.addEventListener("click", () => showScreen("waitlist-status-screen"));
    }

    function activeCustomerPlans() {
        return (customerPortal?.plans || []).filter((plan) => plan.status === "active" && Number(plan.remaining_visits || 0) > 0);
    }

    function planTypeLabel(type) {
        return type === "membership" ? "Membership" : "Package";
    }

    function renderWelcomePlans() {
        const card = document.querySelector("#plans-home-card");
        if (!card) return;
        const plans = activeCustomerPlans();
        if (!plans.length) { card.hidden = true; return; }
        const totalRemaining = plans.reduce((sum, plan) => sum + Number(plan.remaining_visits || 0), 0);
        card.hidden = false;
        card.innerHTML = `<div class="plans-home-head"><span class="plans-home-icon">◫</span><div><span class="eyebrow">Packages & memberships</span><h3>${plans.length} ${plans.length===1?"aktivan plan":"aktivna plana"}</h3></div></div><p>Ukupno preostalih visits: <strong>${totalRemaining}</strong></p>`;
        makeHomeCardNavigable(card, "plans-screen");
    }

    async function renderPlans() {
        const root = document.querySelector("#customer-plans");
        if (!root) return;
        root.innerHTML = `<div class="empty-state">Loading packages...</div>`;
        const portal = await refreshCustomerPortal();
        const plans = portal?.plans || [];
        if (!plans.length) {
            root.innerHTML = `<div class="empty-state">You have no active packages or memberships.</div>`;
            return;
        }
        root.innerHTML = `<div class="card-list">${plans.map((plan) => {
            const remaining = Number(plan.remaining_visits || 0);
            const total = Number(plan.total_visits || 0);
            const percent = total ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
            const statusLabel = ({active:"Active",completed:"Redeemed",expired:"Istekao",cancelled:"Cancelled"})[plan.status] || plan.status;
            return `<article class="quick-card customer-plan-card ${plan.status}">
                <div class="customer-plan-head"><div><span class="pill ${plan.status==="active"?"success":"muted"}">${statusLabel}</span><h3>${plan.plan_name}</h3><p>${planTypeLabel(plan.plan_type)} · ${plan.service_name || "All treatments"}</p></div><strong>${remaining}/${total}</strong></div>
                <div class="loyalty-mini-progress"><i style="width:${percent}%"></i></div>
                <div class="customer-plan-meta"><span>Remaining <strong>${remaining} visits</strong></span><span>Valid until <strong>${formatDate(plan.expires_on)}</strong></span></div>
            </article>`;
        }).join("")}</div>`;
    }

    function prepareWaitlistForm() {
        const service = getService(selectedServiceId);
        const employeeLabel = employeeChoice === "any" ? "First available specialist" : getEmployee(employeeChoice)?.display_name || "Staff";
        document.querySelector("#waitlist-summary").innerHTML = `<div class="checkout-row"><span>Treatment</span><strong>${service?.name || ""}</strong></div><div class="checkout-row"><span>Date</span><strong>${formatDate(selectedDate)}</strong></div><div class="checkout-row"><span>Staff</span><strong>${employeeLabel}</strong></div>`;
        const profile = getProfile();
        document.querySelector("#waitlist-name").value = profile?.fullName || "";
        document.querySelector("#waitlist-phone").value = profile?.phone || "";
        document.querySelector("#waitlist-email").value = profile?.email || "";
        document.querySelector("#waitlist-time-from").value = "";
        document.querySelector("#waitlist-time-to").value = "";
        document.querySelector("#waitlist-note").value = "";
    }

    async function submitWaitlist(event) {
        event.preventDefault();
        const button = event.currentTarget.querySelector('button[type="submit"]');
        const timeFrom = document.querySelector("#waitlist-time-from").value;
        const timeTo = document.querySelector("#waitlist-time-to").value;
        if (timeFrom && timeTo && timeTo <= timeFrom) {
            showToast("Time 'Do' mora biti posle vremena 'Od'.");
            return;
        }
        button.disabled = true;
        button.textContent = "Saving waiting-list entry...";
        const fullName = document.querySelector("#waitlist-name").value.trim();
        const phone = document.querySelector("#waitlist-phone").value.trim();
        const email = document.querySelector("#waitlist-email").value.trim();
        try {
            const result = await Api.joinWaitlist({
                serviceId: selectedServiceId,
                employeeId: employeeChoice === "any" ? null : employeeChoice,
                date: selectedDate,
                timeFrom,
                timeTo,
                fullName,
                phone,
                email,
                marketingOptIn: document.querySelector("#waitlist-marketing-opt-in").checked,
                customerNote: document.querySelector("#waitlist-note").value.trim()
            });
            saveProfile({ fullName, phone, email, clientId: result.client_id });
            saveCustomerAccess(result.client_id, result.customer_token);
            await refreshCustomerPortal();
            const service = getService(selectedServiceId);
            const employeeLabel = employeeChoice === "any" ? "First available specialist" : getEmployee(employeeChoice)?.display_name || "Staff";
            document.querySelector("#waitlist-confirmation-details").innerHTML = `<p class="eyebrow">Your request</p><h3>${formatDate(result.desired_date)}</h3><p>${service?.name || "Treatment"}<br>${employeeLabel}<br><strong>${waitlistTimeLabel({ time_from: result.time_from, time_to: result.time_to })}</strong></p>`;
            showScreen("waitlist-confirmation-screen");
        } catch (error) {
            showToast(error.message || "Unable to save waiting-list entry.");
        } finally {
            button.disabled = false;
            button.textContent = "Join the waiting list";
        }
    }

    async function openWaitlistBooking(item) {
        selectedServiceId = item.service_id;
        employeeChoice = item.employee_id || "any";
        selectedDate = item.desired_date;
        selectedTime = "";
        renderTimeSummary();
        bookingDate.value = selectedDate;
        showScreen("time-screen");
        await loadSlots();
    }

    async function renderCustomerWaitlist() {
        const root = document.querySelector("#customer-waitlist");
        if (!root) return;
        root.innerHTML = `<div class="empty-state">Loading waiting list...</div>`;
        const portal = await refreshCustomerPortal();
        const items = portal?.waitlist || [];
        if (!items.length) {
            root.innerHTML = `<div class="empty-state">Nemate prijave on the waiting list.</div>`;
            return;
        }
        const active = items.filter((item) => ["waiting", "notified"].includes(item.status));
        const history = items.filter((item) => !["waiting", "notified"].includes(item.status));
        const card = (item) => {
            const offered = item.status === "notified" && item.offered_start_time
                ? `<div class="waitlist-offer"><strong>✨ An appointment is now available</strong><span>${normalizeTime(item.offered_start_time)} · ${item.offered_employee_name || "Staff"}</span></div>` : "";
            return `<article class="waitlist-status-card ${item.status}"><div class="waitlist-status-head"><div><span class="pill ${item.status==="notified"?"success":item.status==="waiting"?"warning":""}">${waitlistStatusLabel(item.status)}</span><h3>${item.service_name}</h3></div><strong>${formatDate(item.desired_date)}</strong></div><p>${item.employee_name || "First available specialist"} · ${waitlistTimeLabel(item)}</p>${offered}<div class="waitlist-actions">${["waiting","notified"].includes(item.status)?`<button class="secondary-button" data-waitlist-check="${item.id}" type="button">Check availability</button><button class="ghost-button" data-waitlist-cancel="${item.id}" type="button">Cancel request</button>`:""}</div></article>`;
        };
        root.innerHTML = `${active.length ? `<div class="waitlist-section"><h2>Aktivne prijave</h2><div class="card-list">${active.map(card).join("")}</div></div>` : ""}${history.length ? `<div class="waitlist-section"><h2>Istorija</h2><div class="card-list">${history.slice(0,12).map(card).join("")}</div></div>` : ""}`;
        root.querySelectorAll("[data-waitlist-check]").forEach((button) => button.addEventListener("click", async () => {
            const item = items.find((x) => x.id === button.dataset.waitlistCheck);
            if (item) await openWaitlistBooking(item);
        }));
        root.querySelectorAll("[data-waitlist-cancel]").forEach((button) => button.addEventListener("click", async () => {
            const credentials = getCustomerCredentials();
            if (!credentials || !confirm("Cancel this waiting-list entry?")) return;
            button.disabled = true;
            try {
                await Api.cancelWaitlist(button.dataset.waitlistCancel, credentials.clientId, credentials.customerToken);
                showToast("Request je cancelleda.");
                await renderCustomerWaitlist();
                renderWelcomeWaitlist();
            } catch (error) { showToast(error.message || "Unable to cancel waiting-list entry."); button.disabled = false; }
        }));
    }

    function renderServices() {
        const services = (catalog?.services || [])
            .filter((service) => eligibleEmployees(service.id).length)
            .sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));

        servicesList.innerHTML = services.map((service) => {
            const employees = eligibleEmployees(service.id);
            const prices = employees.map((employee) => effectiveService(employee.id, service.id)?.price).filter(Number.isFinite);
            const durations = employees.map((employee) => effectiveService(employee.id, service.id)?.duration).filter(Number.isFinite);
            const minPrice = prices.length ? Math.min(...prices) : Number(service.price);
            const maxPrice = prices.length ? Math.max(...prices) : Number(service.price);
            const minDuration = durations.length ? Math.min(...durations) : Number(service.duration_minutes);
            const maxDuration = durations.length ? Math.max(...durations) : Number(service.duration_minutes);
            const priceLabel = minPrice === maxPrice ? money(minPrice) : `From ${money(minPrice)}`;
            const durationLabel = minDuration === maxDuration ? `${minDuration} min` : `${minDuration}–${maxDuration} min`;
            return `<button class="selection-card service-card" type="button" data-service="${service.id}"><span><strong>${service.name}</strong><small>${service.description || ""} · ${durationLabel}</small></span><strong class="price">${priceLabel}</strong></button>`;
        }).join("");
    }

    function renderEmployees() {
        const service = getService(selectedServiceId);
        document.querySelector("#employee-service-summary").innerHTML = `<span class="pill">${service?.icon || "✨"} ${service?.name || ""}</span>`;
        const employees = eligibleEmployees(selectedServiceId);
        const prices = employees.map((employee) => effectiveService(employee.id, selectedServiceId)?.price).filter(Number.isFinite);
        const anyPrice = prices.length ? Math.min(...prices) : Number(service?.price || 0);

        employeesList.innerHTML = `
            <button class="selection-card employee-card any" type="button" data-employee="any"><span class="avatar">✓</span><span><strong>Any available specialist</strong><small>We'll automatically select an available specialist for your chosen treatment.</small></span><strong class="price">From ${money(anyPrice)}</strong></button>
            ${employees.map((employee) => {
                const effective = effectiveService(employee.id, selectedServiceId);
                const initials = String(employee.display_name || "").split(" ").map((part) => part[0]).slice(0, 2).join("");
                const avatar = employee.photo_url
                    ? `<span class="avatar employee-photo-avatar"><img src="${escapeHtml(employee.photo_url)}" alt="" loading="lazy" decoding="async"></span>`
                    : `<span class="avatar" style="background:${employee.calendar_color || "#6d5a75"}">${initials}</span>`;
                return `<button class="selection-card employee-card" type="button" data-employee="${employee.id}">${avatar}<span><strong>${employee.display_name}</strong><small>${effective.duration} min for this treatment</small></span><strong class="price">${money(effective.price)}</strong></button>`;
            }).join("")}`;
    }

    function renderTimeSummary() {
        const service = getService(selectedServiceId);
        const employeeLabel = employeeChoice === "any" ? "First available specialist" : getEmployee(employeeChoice)?.display_name;
        document.querySelector("#time-selection-summary").innerHTML = `<span class="pill">${service?.name || ""}</span><span class="pill">${employeeLabel || ""}</span>`;
    }

    function groupSlots(rows) {
        const grouped = new Map();
        (rows || []).forEach((row) => {
            const time = normalizeTime(row.start_time);
            if (!grouped.has(time)) grouped.set(time, []);
            grouped.get(time).push({
                startTime: time,
                employeeId: row.employee_id,
                price: Number(row.effective_price),
                duration: Number(row.effective_duration),
                available: row.is_available !== false
            });
        });
        return [...grouped.entries()]
            .map(([startTime, candidates]) => {
                const availableCandidates = candidates.filter((candidate) => candidate.available);
                return { startTime, candidates, availableCandidates, available: availableCandidates.length > 0 };
            })
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
    }

    async function loadSlots() {
        selectedTime = "";
        currentSlots = [];
        timeSlots.innerHTML = "";
        if (waitlistCta) waitlistCta.hidden = true;
        if (!selectedDate) {
            timeMessage.textContent = "Choose a date.";
            return;
        }

        timeMessage.textContent = "Checking availability...";
        try {
            const rows = await Api.getBookingSlots(
                selectedServiceId,
                selectedDate,
                employeeChoice === "any" ? null : employeeChoice
            );
            currentSlots = groupSlots(rows);
            if (!currentSlots.length) {
                timeMessage.textContent = "No available appointments on this date.";
                if (waitlistCta) waitlistCta.hidden = false;
                return;
            }
            const availableCount = currentSlots.filter((slot) => slot.available).length;
            timeMessage.textContent = availableCount
                ? (employeeChoice === "any"
                    ? "Available slots can be selected; booked slots remain visible but cannot be selected."
                    : "Choose an available time. Booked slots are shaded.")
                : "All displayed appointments are booked. You can join the waiting list.";
            if (waitlistCta) waitlistCta.hidden = availableCount > 0;
            timeSlots.innerHTML = currentSlots.map((slot) => `
                <button class="time-slot${slot.available ? "" : " unavailable"}" type="button" data-time="${slot.startTime}" ${slot.available ? "" : "disabled aria-disabled=\"true\""}>
                    <span>${slot.startTime}</span>${slot.available ? "" : "<small>Booked</small>"}
                </button>`).join("");
        } catch (error) {
            timeMessage.textContent = "Unable to load available times.";
            showToast(error.message || "Error loading available times.");
        }
    }

    function renderBookingSummary() {
        const slot = currentSlots.find((item) => item.startTime === selectedTime);
        if (!slot || !slot.available) return;
        const service = getService(selectedServiceId);
        const candidates = slot.availableCandidates || slot.candidates.filter((item) => item.available !== false);
        const exactCandidate = employeeChoice === "any" ? null : candidates.find((item) => item.employeeId === employeeChoice);
        const minPrice = Math.min(...candidates.map((item) => item.price));
        const maxPrice = Math.max(...candidates.map((item) => item.price));
        const priceText = employeeChoice === "any"
            ? (minPrice === maxPrice ? money(minPrice) : `From ${money(minPrice)}`)
            : money(exactCandidate?.price || 0);

        bookingSummary.innerHTML = `
            <div class="checkout-row"><span>Treatment</span><strong>${service?.name || ""}</strong></div>
            <div class="checkout-row"><span>Date</span><strong>${formatDate(selectedDate)}</strong></div>
            <div class="checkout-row"><span>Time</span><strong>${selectedTime}</strong></div>
            <div class="checkout-row"><span>Staff</span><strong>${employeeChoice === "any" ? "Automatically assigned" : getEmployee(employeeChoice)?.display_name || ""}</strong></div>
            <div class="checkout-row"><span>Price</span><strong>${priceText}</strong></div>`;

        const profile = getProfile();
        if (profile) {
            document.querySelector("#customer-name").value = profile.fullName || "";
            document.querySelector("#customer-phone").value = profile.phone || "";
            document.querySelector("#customer-email").value = profile.email || "";
        }
    }

    function loyaltyRewardLabel(item) {
        const type = item?.reward_type || item?.rewardType || "custom";
        const value = Number(item?.reward_value ?? item?.rewardValue ?? 0);
        if (type === "fixed_discount") return `${new Intl.NumberFormat("en-GB").format(value)} GBP discount`;
        if (type === "percent_discount") return `${new Intl.NumberFormat("en-GB", { maximumFractionDigits:1 }).format(value)}% discount`;
        if (type === "free_service") return "Free treatment";
        return item?.reward_title || item?.rewardTitle || "Loyalty reward";
    }

    function loyaltyRuleDescription(loyalty) {
        const required = Number(loyalty?.visits_required || 10);
        return `After every ${required} completed paid visits, you receive ${loyaltyRewardLabel(loyalty)} towards your next treatment.`;
    }

    function renderWelcomeLoyalty() {
        // Showcase-only loyalty card: ALWAYS two visits away, independent of bookings/status.
        const card = document.querySelector("#loyalty-home-card");
        if (!card) return;
        card.hidden = false;
        card.innerHTML = `<div class="loyalty-home-head"><span class="loyalty-gift">★</span><div><span class="eyebrow">Loyalty</span><h3>3/5 visits</h3></div></div><p>2 more visits until your next reward.</p><div class="loyalty-mini-progress"><i style="width:60%"></i></div>`;
        makeHomeCardNavigable(card, "loyalty-screen");
    }

    async function renderLoyalty() {
        const root = document.querySelector("#customer-loyalty");
        if (!root) return;
        root.innerHTML = `<div class="empty-state">Loading loyalty details...</div>`;
        const portal = await refreshCustomerPortal();
        const loyalty = portal?.loyalty;
        if (!loyalty?.enabled) {
            root.innerHTML = `<div class="empty-state">The loyalty programme is currently inactive.</div>`;
            return;
        }
        const availableRewards = (loyalty.rewards || []).filter((reward) => reward.status === "available");
        const redeemedRewards = (loyalty.rewards || []).filter((reward) => reward.status === "redeemed");
        const required = Number(loyalty.visits_required || 10);
        const progress = Number(loyalty.progress_visits || 0);
        const available = Number(loyalty.available_rewards || 0);
        const percent = available ? 100 : Math.min(100, (progress / required) * 100);
        root.innerHTML = `
            <article class="loyalty-main-card">
                <div class="loyalty-main-head"><div><span class="eyebrow">Your progress</span><h2>${available ? "Your reward is ready 🎁" : `${progress} of ${required} visits`}</h2></div><strong>${Number(loyalty.paid_visits || 0)}</strong></div>
                <p>${available ? "Show your reward at the salon on your next visit." : `${Number(loyalty.visits_until_reward || 0)} more visits until your next reward.`}</p>
                <div class="loyalty-progress-large"><i style="width:${percent}%"></i></div>
                <small>After every ${required} paid completed visits osvajate novu nagradu.</small>
            </article>
            ${availableRewards.length ? `<div class="loyalty-section"><h2>Available rewards</h2><div class="card-list">${availableRewards.map((reward)=>`<article class="loyalty-reward-card available"><span class="loyalty-reward-icon">🎁</span><div><span class="pill success">Available</span><h3>${reward.reward_title}</h3><p>${reward.reward_description || loyaltyRewardLabel(reward)}</p><strong>${loyaltyRewardLabel(reward)}</strong><small>Earned after ${reward.earned_after_visit_count} visits</small></div></article>`).join("")}</div></div>` : ""}
            <div class="loyalty-section"><h2>Programme rules</h2><article class="quick-card loyalty-rule-card"><h3>${loyalty.reward_title}</h3><p>${loyaltyRuleDescription(loyalty)}</p><div class="loyalty-rule-row"><span>Reward after</span><strong>${required} visits</strong></div><div class="loyalty-rule-row"><span>Value</span><strong>${loyaltyRewardLabel(loyalty)}</strong></div></article></div>
            ${redeemedRewards.length ? `<div class="loyalty-section"><h2>Redeemed rewards</h2><div class="loyalty-redeemed-list">${redeemedRewards.slice(0,10).map((reward)=>`<div><span>${reward.reward_title}</span><small>${reward.redeemed_at ? new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric"}).format(new Date(reward.redeemed_at)) : "Redeemed"}</small></div>`).join("")}</div></div>` : ""}`;
    }

    function markLocalAppointmentCancelled(appointmentId) {
        const items = getLocalBookings().map((item) =>
            item.appointmentId === appointmentId ? { ...item, status: "cancelled" } : item
        );
        localStorage.setItem(BOOKINGS_KEY, JSON.stringify(items.slice(0, 50)));
    }

    function normalizeCustomerAppointment(item, source) {
        if (source === "portal") {
            return {
                id: item.appointment_id,
                date: item.date,
                startTime: normalizeTime(item.start_time),
                serviceName: item.service_name || "Treatment",
                employeeName: item.employee_name || "Staff",
                price: Number(item.price || 0),
                status: item.status || "confirmed"
            };
        }
        return {
            id: item.appointmentId,
            date: item.date,
            startTime: normalizeTime(item.startTime),
            serviceName: item.serviceName || "Treatment",
            employeeName: item.employeeName || "Staff",
            price: Number(item.price || 0),
            status: item.status || "confirmed"
        };
    }

    function appointmentGroup(status) {
        if (status === "cancelled") return "cancelled";
        if (status === "completed" || status === "no_show") return "completed";
        return "upcoming";
    }

    async function renderMyAppointments() {
        const root = document.querySelector("#my-appointments");
        root.innerHTML = `<div class="empty-state">Loading appointments...</div>`;
        await refreshCustomerPortal();

        const portalAvailable = Array.isArray(customerPortal?.appointments);
        const sourceItems = portalAvailable ? customerPortal.appointments : getLocalBookings();
        const items = sourceItems.map((item) => normalizeCustomerAppointment(item, portalAvailable ? "portal" : "local"));

        const groups = {
            upcoming: items.filter((item) => appointmentGroup(item.status) === "upcoming")
                .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)),
            completed: items.filter((item) => appointmentGroup(item.status) === "completed")
                .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`)),
            cancelled: items.filter((item) => appointmentGroup(item.status) === "cancelled")
                .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`))
        };

        const tabLabels = {
            upcoming: "Upcoming",
            completed: "Completed",
            cancelled: "Cancelled"
        };
        const activeItems = groups[myAppointmentsTab] || groups.upcoming;
        const credentials = getCustomerCredentials();

        root.innerHTML = `
            <div class="appointment-filter-tabs" role="tablist" aria-label="Filter appointments">
                ${Object.keys(tabLabels).map((key) => `
                    <button class="appointment-filter-tab ${myAppointmentsTab === key ? "active" : ""}"
                        data-appointments-tab="${key}" type="button" role="tab" aria-selected="${myAppointmentsTab === key}">
                        <span>${tabLabels[key]}</span><strong>${groups[key].length}</strong>
                    </button>`).join("")}
            </div>
            ${activeItems.length ? `<div class="card-list appointment-tab-list">${activeItems.map((item) => `
                <article class="quick-card appointment-history-card">
                    <span class="pill ${statusClass(item.status)}">${statusLabel(item.status)}</span>
                    <h3>${formatDate(item.date)} · ${item.startTime}</h3>
                    <p>${escapeHtml(item.serviceName)} · ${escapeHtml(item.employeeName)}</p>
                    <strong class="appointment-price">${money(item.price)}</strong>
                    ${myAppointmentsTab === "upcoming" && item.status === "confirmed" && item.id && credentials ? `
                        <button class="appointment-cancel-button" data-cancel-customer-appointment="${item.id}" type="button">Cancel appointment</button>` : ""}
                </article>`).join("")}</div>` : `<div class="empty-state appointment-tab-empty"></div>`}`;

        const empty = root.querySelector(".appointment-tab-empty");
        if (empty) {
            empty.textContent = myAppointmentsTab === "upcoming"
                ? "You have no upcoming appointmentss."
                : myAppointmentsTab === "completed"
                    ? "You have no completed appointments yet."
                    : "You have no cancelled appointments.";
        }

        root.querySelectorAll("[data-appointments-tab]").forEach((button) => {
            button.addEventListener("click", () => {
                myAppointmentsTab = button.dataset.appointmentsTab;
                renderMyAppointments();
            });
        });

        root.querySelectorAll("[data-cancel-customer-appointment]").forEach((button) => {
            button.addEventListener("click", async () => {
                if (!credentials) return;
                if (!confirm("Are you sure you want to cancel this appointment?")) return;
                const appointmentId = button.dataset.cancelCustomerAppointment;
                button.disabled = true;
                button.textContent = "Otkazivanje...";
                try {
                    await Api.cancelAppointment(appointmentId, credentials.clientId, credentials.customerToken);
                    markLocalAppointmentCancelled(appointmentId);
                    await refreshCustomerPortal();
                    renderWelcome();
                    showToast("Appointment cancelled successfully.");
                    await renderMyAppointments();
                } catch (error) {
                    showToast(error.message || "This appointment cannot be cancelled right now.");
                    button.disabled = false;
                    button.textContent = "Cancel appointment";
                }
            });
        });
    }

    async function renderNotifications() {
        const root = document.querySelector("#customer-notifications");
        root.innerHTML = `<div class="empty-state">Loading notifications...</div>`;
        const portal = await refreshCustomerPortal();
        const items = portal?.notifications || [];
        const credentials = getCustomerCredentials();
        let browserSubscription = null;
        try { browserSubscription = await getBrowserPushSubscription(); } catch (_) {}
        const permission = pushSupported() ? Notification.permission : "unsupported";
        const pushActive = Boolean(browserSubscription && permission === "granted");
        const iosNeedsInstall = isIOSDevice() && !isStandalonePwa();

        let pushText = "Enable free reminders and notifications on this device.";
        let pushClass = "";
        if (!credentials) pushText = "Push notifications can be enabled after your first booking on this device.";
        else if (!pushSupported()) { pushText = "This browser does not support Web Push."; pushClass = "blocked"; }
        else if (iosNeedsInstall) { pushText = "Na iPhone-u dodajte aplikaciju na Home Screen i otvorite je preko ikonice."; }
        else if (permission === "denied") { pushText = "Notifications are blocked in your browser or device settings."; pushClass = "blocked"; }
        else if (pushActive) { pushText = "Push notifications are enabled on this device."; pushClass = "active"; }

        let diagnostics = null;
        if (pushDebugEnabled() && credentials) {
            try {
                diagnostics = await Api.getCustomerPushDiagnostics(credentials.clientId, credentials.customerToken);
                console.info("SOL push diagnostics", diagnostics);
            } catch (error) {
                diagnostics = { error: error.message || String(error) };
                console.warn("SOL push diagnostics failed", error);
            }
        }

        const diagnosticMarkup = pushDebugEnabled() ? `
            <details class="push-debug-card" open>
                <summary>Push dijagnostika</summary>
                ${diagnostics?.error ? `<p class="push-debug-error">${escapeHtml(diagnostics.error)}</p>` : `
                    <div class="push-debug-grid">
                        <span>Browser dozvola</span><strong>${escapeHtml(permission)}</strong>
                        <span>Browser subscription</span><strong>${browserSubscription ? "DA" : "NE"}</strong>
                        <span>Server subscription</span><strong>${diagnostics?.server_subscription_active ? "DA" : "NE"}</strong>
                        <span>Aktivnih subscription-a</span><strong>${Number(diagnostics?.active_subscription_count || 0)}</strong>
                        <span>Server updated</span><strong>${formatDiagnosticDate(diagnostics?.subscription_updated_at)}</strong>
                        <span>Last push attempt</span><strong>${formatDiagnosticDate(diagnostics?.latest_push_attempted_at)}</strong>
                        <span>Delivered</span><strong>${Number(diagnostics?.latest_push_delivered_count || 0)}</strong>
                        <span>Error</span><strong>${escapeHtml(diagnostics?.latest_push_error || "—")}</strong>
                    </div>
                    ${credentials ? `<button class="secondary-button push-test-button" id="send-test-push" type="button">Send test push</button>` : ""}
                `}
            </details>` : "";

        const pushCard = `
            <article class="push-settings-card">
                <h3>🔔 Push notifications</h3>
                <p>${pushText}</p>
                <div class="push-status-row">
                    <span class="push-status ${pushClass}">${pushActive ? "Active" : permission === "denied" ? "Blokirano" : "Not enabled"}</span>
                    ${pushActive
                        ? `<button class="secondary-button" id="disable-push" type="button">Disable</button>`
                        : `<button class="primary-button" id="enable-push" type="button" ${!credentials || !pushSupported() || permission === "denied" ? "disabled" : ""}>Enable notifications</button>`}
                </div>
                ${iosNeedsInstall ? `<p class="push-device-note">iPhone: Share → Add to Home Screen → otvorite aplikaciju preko ikonice → Enable notifications.</p>` : ""}
            </article>`;

        const listMarkup = items.length ? items.map((item) => {
            const when = item.sent_at || item.created_at;
            const dateLabel = when ? new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" }).format(new Date(when)) : "";
            return `<article class="notification-item${item.read_at ? "" : " unread"}"><div class="notification-item-head"><strong>${item.title}</strong>${item.read_at ? "" : '<span class="unread-dot" aria-label="Novo"></span>'}</div><p>${item.body}</p><small>${dateLabel}</small></article>`;
        }).join("") : `<div class="empty-state">You have no notifications.</div>`;

        root.innerHTML = pushCard + diagnosticMarkup + listMarkup;

        root.querySelector("#enable-push")?.addEventListener("click", async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            button.textContent = "Enabling...";
            try {
                if (await enablePushNotifications()) {
                    await pollCustomerLiveState(true);
                    await renderNotifications();
                }
            } catch (error) {
                showToast(error.message || "Unable to enable push notifications.");
            } finally {
                if (document.body.contains(button)) {
                    button.disabled = false;
                    button.textContent = "Enable notifications";
                }
            }
        });

        root.querySelector("#disable-push")?.addEventListener("click", async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try { if (await disablePushNotifications()) await renderNotifications(); }
            catch (error) { showToast(error.message || "Unable to disable push notifications."); }
        });

        root.querySelector("#send-test-push")?.addEventListener("click", async (event) => {
            const button = event.currentTarget;
            if (!credentials) return;
            button.disabled = true;
            button.textContent = "Sending...";
            try {
                await syncGrantedPushSubscription();
                await Api.createCustomerPushTest(credentials.clientId, credentials.customerToken);
                showToast("Test notification created. It may take a few seconds.");
                setTimeout(() => pollCustomerLiveState(true), 800);
                setTimeout(() => renderNotifications().catch(() => {}), 2500);
            } catch (error) {
                showToast(error.message || "Unable to send a test notification.");
                button.disabled = false;
                button.textContent = "Send test push";
            }
        });

        if (credentials && items.some((item) => !item.read_at)) {
            try {
                await Api.markCustomerNotificationsRead(credentials.clientId, credentials.customerToken);
                items.forEach((item) => { if (!item.read_at) item.read_at = new Date().toISOString(); });
                updateNotificationBadge();
            } catch (_) {}
        }
    }

    async function submitBooking(event) {
        event.preventDefault();
        const submitButton = event.currentTarget.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        submitButton.textContent = "Saving appointment...";

        const fullName = document.querySelector("#customer-name").value.trim();
        const phone = document.querySelector("#customer-phone").value.trim();
        const email = document.querySelector("#customer-email").value.trim();
        const marketingOptIn = document.querySelector("#marketing-opt-in").checked;

        try {
            const result = await Api.createAppointment({
                serviceId: selectedServiceId,
                employeeId: employeeChoice === "any" ? null : employeeChoice,
                date: selectedDate,
                startTime: selectedTime,
                fullName,
                phone,
                email,
                marketingOptIn,
                customerToken: getOrCreateDeviceToken()
            });

            const employee = getEmployee(result.employee_id);
            const service = getService(selectedServiceId);
            const booking = {
                appointmentId: result.appointment_id,
                customerToken: result.customer_token,
                clientId: result.client_id,
                employeeId: result.employee_id,
                serviceId: selectedServiceId,
                date: result.date,
                startTime: normalizeTime(result.start_time),
                endTime: normalizeTime(result.end_time),
                price: Number(result.price),
                duration: Number(result.duration_minutes),
                employeeName: employee?.display_name || "Staff",
                serviceName: service?.name || "Treatment",
                status: "confirmed"
            };
            saveLocalBooking(booking);
            saveProfile({ fullName, phone, email, clientId: result.client_id });
            saveCustomerAccess(result.client_id, result.customer_token);
            await refreshCustomerPortal();

            document.querySelector("#confirmation-details").innerHTML = `<p class="eyebrow">Appointment details</p><h3>${formatDate(booking.date)} · ${booking.startTime}</h3><p>${booking.serviceName}<br>${booking.employeeName}<br><strong>${money(booking.price)}</strong></p>`;
            showScreen("confirmation-screen");
        } catch (error) {
            showToast(error.message || "Unable to save appointment.");
            showScreen("time-screen");
            await loadSlots();
        } finally {
            submitButton.disabled = false;
            submitButton.textContent = "Confirm booking";
        }
    }

    async function init() {
        startButton.disabled = true;
        startButton.textContent = "Loading...";
        try {
            catalog = await Api.getBookingCatalog();
            setDateLimits();
            await migrateLegacyDeviceAppointments();
            await refreshCustomerPortal();
            await syncGrantedPushSubscription();
            renderWelcome();
            startCustomerLiveSync();
            startButton.disabled = false;
            startButton.textContent = "Book an appointment";
            if (window.location.hash === "#notifications" && getCustomerCredentials()) showScreen("notifications-screen");
            if (window.location.hash === "#loyalty" && getCustomerCredentials()) showScreen("loyalty-screen");
            if (window.location.hash === "#waitlist" && getCustomerCredentials()) showScreen("waitlist-status-screen");
            if (window.location.hash === "#plans" && getCustomerCredentials()) showScreen("plans-screen");
        } catch (error) {
            startButton.textContent = "Trenutno nedostupno";
            showToast(error.message || "Unable to connect to the data store.");
        }
    }

    startButton.addEventListener("click", () => { renderServices(); showScreen("service-screen"); });
    document.querySelector("#appointments-button").addEventListener("click", () => showScreen("appointments-screen"));
    document.querySelector("#notifications-button").addEventListener("click", () => showScreen("notifications-screen"));
    document.querySelector("#confirmation-home").addEventListener("click", () => showScreen("welcome-screen"));
    document.querySelector("#waitlist-confirmation-home")?.addEventListener("click", () => showScreen("welcome-screen"));
    document.querySelector("#join-waitlist")?.addEventListener("click", () => { prepareWaitlistForm(); showScreen("waitlist-screen"); });
    document.querySelector("#enable-push-confirmation")?.addEventListener("click", async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "Enabling...";
        try {
            const enabled = await enablePushNotifications();
            if (enabled) {
                button.textContent = "✓ Notifications enabled";
                setTimeout(() => showScreen("welcome-screen"), 900);
                return;
            }
        } catch (error) {
            showToast(error.message || "Unable to enable push notifications.");
        }
        button.disabled = false;
        button.textContent = "🔔 Enable free reminders";
    });
    document.querySelector("#enable-push-waitlist")?.addEventListener("click", async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "Enabling...";
        try {
            const enabled = await enablePushNotifications();
            if (enabled) {
                button.textContent = "✓ Notifications enabled";
                setTimeout(() => showScreen("waitlist-status-screen"), 900);
                return;
            }
        } catch (error) { showToast(error.message || "Unable to enable push notifications."); }
        button.disabled = false;
        button.textContent = "🔔 Enable appointment alerts";
    });
    document.querySelector("#waitlist-form")?.addEventListener("submit", submitWaitlist);

    document.querySelectorAll("[data-back]").forEach((button) => button.addEventListener("click", () => showScreen(button.dataset.back)));

    servicesList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-service]");
        if (!button) return;
        selectedServiceId = button.dataset.service;
        employeeChoice = null;
        selectedDate = "";
        selectedTime = "";
        renderEmployees();
        showScreen("employee-screen");
    });

    employeesList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-employee]");
        if (!button) return;
        employeeChoice = button.dataset.employee;
        renderTimeSummary();
        bookingDate.value = "";
        selectedDate = "";
        currentSlots = [];
        timeSlots.innerHTML = "";
        timeMessage.textContent = "Choose a date.";
        if (waitlistCta) waitlistCta.hidden = true;
        showScreen("time-screen");
    });

    bookingDate.addEventListener("change", async () => {
        selectedDate = bookingDate.value;
        await loadSlots();
    });

    timeSlots.addEventListener("click", (event) => {
        const button = event.target.closest("[data-time]");
        if (!button || button.disabled || button.classList.contains("unavailable")) return;
        [...timeSlots.querySelectorAll(".time-slot")].forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
        selectedTime = button.dataset.time;
        renderBookingSummary();
        setTimeout(() => showScreen("details-screen"), 100);
    });

    document.querySelector("#booking-form").addEventListener("submit", submitBooking);

    // Live badge sync: when the Service Worker receives a Web Push, it notifies
    // any open app window. We then refresh the customer portal immediately,
    // so the unread badge changes without a manual page refresh.
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("message", (event) => {
            if (event.data?.type === "DNB_PUSH_RECEIVED") {
                scheduleCustomerPortalRefresh(100);
            }
        });
    }

    // Cheap fallback for returning to the app after a notification was received
    // while the tab was hidden or the browser window was in the background.
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && getCustomerCredentials()) {
            syncGrantedPushSubscription().catch(() => {});
            pollCustomerLiveState(true);
        }
    });

    window.addEventListener("focus", () => {
        if (getCustomerCredentials()) pollCustomerLiveState(true);
    });

    window.addEventListener("online", () => {
        if (getCustomerCredentials()) {
            syncGrantedPushSubscription().catch(() => {});
            pollCustomerLiveState(true);
        }
    });

    window.addEventListener("hashchange", () => {
        if (!getCustomerCredentials()) return;
        if (window.location.hash === "#notifications") showScreen("notifications-screen");
        if (window.location.hash === "#loyalty") showScreen("loyalty-screen");
        if (window.location.hash === "#waitlist") showScreen("waitlist-status-screen");
        if (window.location.hash === "#plans") showScreen("plans-screen");
    });

    setupInstallOnboarding();
    init();
})();
