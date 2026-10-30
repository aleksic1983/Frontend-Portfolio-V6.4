const menuList = document.querySelector("#menu-list");
const categoryButtons = document.querySelectorAll(".category-button");
const tableNumberElement = document.querySelector("#table-number");
const cartButton = document.querySelector("#cart-button");
const cartItemCount = document.querySelector("#cart-item-count");
const cartTotal = document.querySelector("#cart-total");
const customerHeader = document.querySelector(".customer-header");
const categoryNavigation = document.querySelector(".category-navigation");
const menuSection = document.querySelector(".menu-section");
const cartPanel = document.querySelector("#cart-panel");
const closeCartButton = document.querySelector("#close-cart-button");
const cartItemsContainer = document.querySelector("#cart-items");
const cartTableNumber = document.querySelector("#cart-table-number");
const orderTotal = document.querySelector("#order-total");
const placeOrderButton = document.querySelector("#place-order-button");
const orderNote = document.querySelector("#order-note");
const orderConfirmation = document.querySelector("#order-confirmation");
const customerOrdersList = document.querySelector("#customer-orders-list");
const orderMoreButton = document.querySelector("#order-more-button");
const viewOrdersButton = document.querySelector("#view-orders-button");

let currentTableNumber = null;
let cart = [];
const tableParam = new URLSearchParams(location.search).get("table");
if (tableParam && /^[1-9]\d{0,2}$/.test(tableParam)) currentTableNumber = tableParam;
tableNumberElement.textContent = currentTableNumber || "Demo";
cartTableNumber.textContent = currentTableNumber || "Demo";

const cartKey = () => `northCafeCart:${currentTableNumber || "demo"}`;
const customerOrderKey = () => `northCafeCustomerOrders:${currentTableNumber || "demo"}`;
const customerOrderIds = () => {
    try { return JSON.parse(localStorage.getItem(customerOrderKey())) || []; }
    catch { return []; }
};
function saveCustomerOrderIds(ids) { localStorage.setItem(customerOrderKey(), JSON.stringify(ids)); }
function restoreCart() {
    try { cart = JSON.parse(localStorage.getItem(cartKey())) || []; } catch { cart = []; }
    orderNote.value = localStorage.getItem(`${cartKey()}:note`) || "";
}
function saveCart() {
    localStorage.setItem(cartKey(), JSON.stringify(cart));
    localStorage.setItem(`${cartKey()}:note`, orderNote.value);
}
function renderMenu(items = menuItems) {
    const availability = CafeDemoStore.getAvailability();
    menuList.replaceChildren();
    items.forEach(item => {
        const available = availability[item.id] !== false;
        const card = document.createElement("article");
        card.className = `menu-card${available ? "" : " menu-card-unavailable"}`;
        card.innerHTML = `<div class="menu-card-info"><h3>${item.name}</h3><p class="menu-item-description">${item.description}</p><p class="menu-item-price">£${item.price.toFixed(2)}</p></div><button class="add-item-button" type="button" data-item-id="${item.id}" ${available ? "" : "disabled"}>${available ? "Add" : "Unavailable"}</button>`;
        menuList.append(card);
    });
}
function updateCartButton() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    const total = cart.reduce((sum, line) => {
        const item = menuItems.find(entry => entry.id === line.itemId);
        return sum + (item ? item.price * line.quantity : 0);
    }, 0);
    cartItemCount.textContent = `${count} ${count === 1 ? "item" : "items"}`;
    cartTotal.textContent = `£${total.toFixed(2)}`;
    cartButton.hidden = count === 0 || !cartPanel.hidden || !orderConfirmation.hidden;
}
function renderCart() {
    cartItemsContainer.replaceChildren();
    cart.forEach(line => {
        const item = menuItems.find(entry => entry.id === line.itemId);
        if (!item) return;
        const card = document.createElement("article");
        card.className = "cart-item";
        card.innerHTML = `<div class="cart-item-info"><h3>${item.name}</h3><p>£${item.price.toFixed(2)} each</p></div><div class="quantity-controls"><button class="quantity-button" data-action="decrease" data-item-id="${item.id}" aria-label="Remove one ${item.name}">−</button><span class="item-quantity">${line.quantity}</span><button class="quantity-button" data-action="increase" data-item-id="${item.id}" aria-label="Add one ${item.name}">+</button></div><strong class="cart-item-total">£${(item.price * line.quantity).toFixed(2)}</strong>`;
        cartItemsContainer.append(card);
    });
    const total = cart.reduce((sum, line) => sum + menuItems.find(item => item.id === line.itemId).price * line.quantity, 0);
    orderTotal.textContent = `£${total.toFixed(2)}`;
    cartTableNumber.textContent = currentTableNumber || "Demo";
}
function addItem(itemId) {
    const item = menuItems.find(entry => entry.id === itemId);
    if (!item || CafeDemoStore.getAvailability()[itemId] === false) return;
    const line = cart.find(entry => entry.itemId === itemId);
    if (line) line.quantity += 1; else cart.push({ itemId, quantity: 1 });
    saveCart(); updateCartButton();
}
function changeQuantity(itemId, delta) {
    const line = cart.find(entry => entry.itemId === itemId);
    if (!line) return;
    line.quantity += delta;
    if (line.quantity <= 0) cart = cart.filter(entry => entry.itemId !== itemId);
    saveCart(); renderCart(); updateCartButton();
}
function customerStatus(status) {
    return ({ received: "Received", preparing: "Preparing", ready: "Ready", served: "Served" })[status] || "Received";
}
function renderCustomerOrders() {
    const ids = new Set(customerOrderIds());
    const orders = CafeDemoStore.getOrders().filter(order => ids.has(order.id));
    viewOrdersButton.hidden = orders.length === 0;
    customerOrdersList.replaceChildren();
    orders.forEach(order => {
        const card = document.createElement("article");
        card.className = "customer-order";
        card.dataset.status = order.status;
        card.innerHTML = `<p class="customer-order-number">Order ${order.orderNumber}</p><p class="customer-order-table">Table ${order.tableNumber}</p><p class="customer-order-status">Status ${customerStatus(order.status)}</p>`;
        if (order.status === "served") {
            const remove = document.createElement("button");
            remove.type = "button"; remove.className = "remove-customer-order-button";
            remove.dataset.orderId = order.id; remove.textContent = "Remove from screen";
            card.append(remove);
        }
        customerOrdersList.append(card);
    });
}
function showConfirmation() {
    customerHeader.hidden = true; categoryNavigation.hidden = true; menuSection.hidden = true;
    cartPanel.hidden = true; cartButton.hidden = true; orderConfirmation.hidden = false;
    renderCustomerOrders(); window.scrollTo({ top: 0, behavior: "smooth" });
}
function showMenu() {
    orderConfirmation.hidden = true; cartPanel.hidden = true;
    customerHeader.hidden = false; categoryNavigation.hidden = false; menuSection.hidden = false;
    renderMenu(); updateCartButton();
}

placeOrderButton.addEventListener("click", () => {
    if (!currentTableNumber) { alert("For this demo, open the customer page with a table number, for example ?table=1."); return; }
    if (!cart.length) return;
    const note = orderNote.value.trim();
    const order = CafeDemoStore.createOrder({ tableNumber: currentTableNumber, items: cart, note });
    const ids = customerOrderIds(); ids.push(order.id); saveCustomerOrderIds(ids);
    cart = []; orderNote.value = ""; localStorage.removeItem(cartKey()); localStorage.removeItem(`${cartKey()}:note`);
    sessionStorage.removeItem("customerView"); showConfirmation();
});
menuList.addEventListener("click", event => {
    const button = event.target.closest(".add-item-button");
    if (button) addItem(Number(button.dataset.itemId));
});
categoryButtons.forEach(button => button.addEventListener("click", () => {
    categoryButtons.forEach(item => item.classList.toggle("active", item === button));
    renderMenu(button.dataset.category === "all" ? menuItems : menuItems.filter(item => item.category === button.dataset.category));
}));
cartButton.addEventListener("click", () => {
    sessionStorage.setItem("customerView", "cart"); renderCart();
    customerHeader.hidden = true; categoryNavigation.hidden = true; menuSection.hidden = true; cartButton.hidden = true; cartPanel.hidden = false;
});
closeCartButton.addEventListener("click", () => {
    sessionStorage.removeItem("customerView"); cartPanel.hidden = true;
    customerHeader.hidden = false; categoryNavigation.hidden = false; menuSection.hidden = false; updateCartButton();
});
cartItemsContainer.addEventListener("click", event => {
    const button = event.target.closest(".quantity-button");
    if (button) changeQuantity(Number(button.dataset.itemId), button.dataset.action === "increase" ? 1 : -1);
});
orderNote.addEventListener("input", saveCart);
orderMoreButton.addEventListener("click", showMenu);
viewOrdersButton.addEventListener("click", showConfirmation);
customerOrdersList.addEventListener("click", event => {
    const button = event.target.closest(".remove-customer-order-button");
    if (!button) return;
    saveCustomerOrderIds(customerOrderIds().filter(id => id !== button.dataset.orderId));
    renderCustomerOrders();
});
window.addEventListener("cafe-demo-updated", () => { renderMenu(); renderCustomerOrders(); });
window.addEventListener("storage", renderCustomerOrders);

restoreCart(); renderMenu(); renderCustomerOrders();
if (customerOrderIds().length) showConfirmation();
else if (sessionStorage.getItem("customerView") === "cart" && cart.length) {
    renderCart(); customerHeader.hidden = true; categoryNavigation.hidden = true; menuSection.hidden = true; cartButton.hidden = true; cartPanel.hidden = false;
} else updateCartButton();
setInterval(renderCustomerOrders, 1500);
