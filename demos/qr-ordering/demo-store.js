// Browser-only demo storage shared by the customer and staff pages.
(function () {
    const STORAGE_KEY = "northCafeLocalDemo:v1";
    const DEFAULT_DATA = {
        orders: [],
        availability: Object.fromEntries(menuItems.map(item => [item.id, true]))
    };

    function read() {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (!stored || !Array.isArray(stored.orders) || !stored.availability) {
                return structuredClone(DEFAULT_DATA);
            }
            return stored;
        } catch (error) {
            console.warn("Demo data could not be read; using defaults.", error);
            return structuredClone(DEFAULT_DATA);
        }
    }

    function write(data) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        window.dispatchEvent(new CustomEvent("cafe-demo-updated"));
    }

    function getOrders() {
        return read().orders.slice().sort((a, b) =>
            new Date(b.createdAt) - new Date(a.createdAt)
        );
    }

    function getAvailability() {
        return { ...DEFAULT_DATA.availability, ...read().availability };
    }

    function createOrder({ tableNumber, items, note }) {
        const data = read();
        const orderItems = items.map(({ itemId, quantity }) => ({
            itemId: Number(itemId), quantity: Number(quantity)
        }));
        const totalPrice = orderItems.reduce((sum, line) => {
            const item = menuItems.find(menuItem => menuItem.id === line.itemId);
            return sum + (item ? item.price * line.quantity : 0);
        }, 0);
        const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const order = {
            id,
            orderNumber: `NC-${String(Date.now()).slice(-6)}`,
            tableNumber: String(tableNumber),
            items: orderItems,
            note: note || "",
            totalPrice,
            status: "received",
            createdAt: new Date().toISOString()
        };
        data.orders.push(order);
        write(data);
        return order;
    }

    function updateOrderStatus(orderId, status) {
        const data = read();
        const order = data.orders.find(item => item.id === orderId);
        if (!order) return false;
        order.status = status;
        write(data);
        return true;
    }

    function setAvailability(itemId, available) {
        const data = read();
        data.availability[itemId] = Boolean(available);
        write(data);
    }

    function reset() {
        localStorage.removeItem(STORAGE_KEY);
        write(structuredClone(DEFAULT_DATA));
    }

    window.CafeDemoStore = {
        getOrders,
        getAvailability,
        createOrder,
        updateOrderStatus,
        setAvailability,
        reset
    };
    window.addEventListener("storage", event => {
        if (event.key === STORAGE_KEY) window.dispatchEvent(new CustomEvent("cafe-demo-updated"));
    });
})();
