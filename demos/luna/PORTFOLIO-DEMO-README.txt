LUNA — UK FRONTEND PORTFOLIO TEST EDITION

Open index.html and admin.html using a local web server (e.g. VS Code Live Server).
This version stores all demo records in the browser's localStorage. It never connects to a production Supabase database.
New bookings and cancellations trigger a localStorage change event in OTHER open tabs of the same origin, including the Admin tab. They are not shared across different browsers, devices, or visitors.
Booked and past slots should be visible but disabled. The booking screen now uses English status labels: Booked / Unavailable.

To start a fresh test, clear local storage for the demo's origin in the browser Developer Tools. WARNING: clearing storage erases all demo bookings on that origin and may impact other local demos hosted on the same origin.

This is a source-level review/test edition; the user should verify booking, cancellations, calendar, mobile layouts and cross-tab updates in Chrome before using in a public portfolio.

V2 mobile/admin update:
- Constrained customer hero and screen widths on mobile, keeping headings and buttons inside the viewport.
- Added Back to customer booking link to admin login and Customer app link to admin header.
- All data is local to this browser, without production access.
