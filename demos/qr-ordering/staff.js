const ordersList = document.querySelector("#orders-list");
const emptyOrdersMessage = document.querySelector("#empty-orders-message");
const activeOrderCount = document.querySelector("#active-order-count");
const newOrderAlert = document.querySelector("#new-order-alert");
const activeOrdersButton = document.querySelector("#active-orders-button");
const orderHistoryButton = document.querySelector("#order-history-button");
const refreshOrdersButton = document.querySelector("#refresh-orders-button");
const enableSoundButton = document.querySelector("#enable-sound-button");
const staffMenuList = document.querySelector("#staff-menu-list");
const resetDemoButton = document.querySelector("#reset-demo-button");
let currentOrderView = "active";
let knownOrderIds = new Set();
let hasLoadedOrders = false;
let soundEnabled = false;
let audioContext;
let alertTimeout;

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]);
}
function getNextStep(status) {
    return ({ received: ["preparing", "Start preparing"], preparing: ["ready", "Mark as ready"], ready: ["served", "Mark as served"] })[status] || null;
}
function renderMenuAvailability() {
    const availability = CafeDemoStore.getAvailability();
    staffMenuList.replaceChildren();
    menuItems.forEach(item => {
        const available = availability[item.id] !== false;
        const row = document.createElement("div");
        row.className = "staff-menu-item"; row.dataset.available = String(available);
        row.innerHTML = `<div><strong>${item.name}</strong><span class="availability-status">${available ? "Available" : "Unavailable"}</span></div><button class="update-availability-button" type="button" data-item-id="${item.id}" data-available="${!available}">${available ? "Mark unavailable" : "Mark available"}</button>`;
        staffMenuList.append(row);
    });
}
function renderOrders() {
    const allOrders = CafeDemoStore.getOrders();
    const activeOrders = allOrders.filter(order => order.status !== "served");
    const orders = currentOrderView === "history" ? allOrders.filter(order => order.status === "served").slice(0, 100) : activeOrders;
    if (hasLoadedOrders && currentOrderView === "active" && activeOrders.some(order => !knownOrderIds.has(order.id))) {
        newOrderAlert.hidden = false;
        clearTimeout(alertTimeout); alertTimeout = setTimeout(() => { newOrderAlert.hidden = true; }, 4500);
        if (soundEnabled && audioContext) {
            const oscillator = audioContext.createOscillator(); const gain = audioContext.createGain();
            oscillator.frequency.value = 880; gain.gain.value = 0.1; oscillator.connect(gain); gain.connect(audioContext.destination);
            oscillator.start(); gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.35); oscillator.stop(audioContext.currentTime + 0.35);
        }
    }
    knownOrderIds = new Set(activeOrders.map(order => order.id)); hasLoadedOrders = true;
    activeOrderCount.textContent = String(activeOrders.length);
    emptyOrdersMessage.textContent = currentOrderView === "history" ? "There are no completed orders yet." : "There are no active orders.";
    emptyOrdersMessage.hidden = orders.length > 0; ordersList.replaceChildren();
    orders.forEach(order => {
        const card = document.createElement("article"); card.className = "order-card"; card.dataset.status = order.status;
        const next = getNextStep(order.status);
        const itemHtml = order.items.map(line => {
            const item = menuItems.find(entry => entry.id === Number(line.itemId));
            if (!item) return "<li><span>Unknown item</span></li>";
            return `<li><span>${Number(line.quantity)} × ${escapeHtml(item.name)}</span><span>£${(item.price * Number(line.quantity)).toFixed(2)}</span></li>`;
        }).join("");
        const time = new Date(order.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
        card.innerHTML = `<header class="order-card-header"><div><h2>Table ${escapeHtml(order.tableNumber)}</h2><p>${escapeHtml(order.orderNumber)} · ${time}</p></div><strong class="order-status">${escapeHtml(order.status)}</strong></header><ul class="staff-order-items">${itemHtml}</ul><p class="staff-order-total">Total: <strong>£${Number(order.totalPrice).toFixed(2)}</strong></p>${order.note ? `<p class="order-note">Note: ${escapeHtml(order.note)}</p>` : ""}<div class="order-actions">${next ? `<button class="update-order-button" type="button" data-order-id="${escapeHtml(order.id)}" data-next-status="${next[0]}">${next[1]}</button>` : "<p class=\"completed-order-label\">Order completed</p>"}</div>`;
        ordersList.append(card);
    });
}
function changeView(view) {
    currentOrderView = view;
    activeOrdersButton.setAttribute("aria-pressed", String(view === "active"));
    orderHistoryButton.setAttribute("aria-pressed", String(view === "history"));
    renderOrders();
}
activeOrdersButton.addEventListener("click", () => changeView("active"));
orderHistoryButton.addEventListener("click", () => changeView("history"));
refreshOrdersButton.addEventListener("click", () => { renderOrders(); renderMenuAvailability(); });
enableSoundButton.addEventListener("click", async () => {
    audioContext = new (window.AudioContext || window.webkitAudioContext)(); await audioContext.resume();
    soundEnabled = true; enableSoundButton.textContent = "Sound alerts enabled"; enableSoundButton.disabled = true;
});
ordersList.addEventListener("click", event => {
    const button = event.target.closest(".update-order-button");
    if (!button) return;
    CafeDemoStore.updateOrderStatus(button.dataset.orderId, button.dataset.nextStatus);
    renderOrders();
});
staffMenuList.addEventListener("click", event => {
    const button = event.target.closest(".update-availability-button");
    if (!button) return;
    CafeDemoStore.setAvailability(Number(button.dataset.itemId), button.dataset.available === "true");
    renderMenuAvailability();
});
resetDemoButton.addEventListener("click", () => {
    if (confirm("Clear all demo orders and restore every menu item to available?")) CafeDemoStore.reset();
});
window.addEventListener("cafe-demo-updated", () => { renderOrders(); renderMenuAvailability(); });
window.addEventListener("storage", () => { renderOrders(); renderMenuAvailability(); });
renderOrders(); renderMenuAvailability();
setInterval(renderOrders, 1500);
