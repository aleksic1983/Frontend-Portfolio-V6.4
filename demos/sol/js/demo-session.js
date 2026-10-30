(function () {
  "use strict";
  const keys = [
    "digitalNestBusinessV1UKDemo",
    "digitalNestBusinessUKCustomer",
    "digitalNestBusinessUKCustomerProfile",
    "digitalNestBusinessUKCustomerBookings",
    "digitalNestBusinessUKCustomerAccess",
    "digitalNestBusinessUKCustomerDeviceToken"
  ];
  // Reset is deliberately explicit, never tied to refresh or app-to-admin navigation.
  window.SOLDemoSession = Object.freeze({
    reset() {
      for (const key of keys) localStorage.removeItem(key);
      sessionStorage.removeItem("solDemoStartedAt");
      sessionStorage.setItem("solDemoStartedAt", String(Date.now()));
    }
  });
})();
