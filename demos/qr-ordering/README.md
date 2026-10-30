# North Café QR Ordering — Local Portfolio Demo

A self-contained portfolio demonstration of a café QR ordering flow. This separate copy does not connect to Supabase or any remote database.

## What the demo shows

- Table-specific menu entry with `?table=1` through `?table=9`
- Menu categories, availability and cart quantity controls
- Optional order notes and order confirmation
- Staff dashboard with active orders, order history and order status workflow
- Staff controls for item availability and a reset button
- Responsive layouts for customer and staff screens

## Run locally

Serve this folder from a local web server, for example with VS Code Live Server. Open the customer view and staff dashboard in tabs from the same browser and same local server:

- Customer menu: `http://localhost:5500/index.html?table=1`
- Staff dashboard: `http://localhost:5500/staff.html`

Change the table number to `2`–`9` to try another table. Add an order on the customer page, then update its status on the staff page.

## Demo storage limits

Orders and menu availability are stored in the browser's `localStorage`. Both pages share them only when opened in the same browser profile and on the same local origin. Data is not shared between visitors, devices or browsers and can be cleared by browser storage cleanup. This is a portfolio demo, not a live café ordering service.

## Project files

- `index.html` — customer menu and order flow
- `staff.html` — demo staff dashboard
- `customer.js`, `staff.js` — interface behavior
- `demo-store.js` — browser-only shared data store
- `menu-data.js` — sample menu items and prices
- `style.css` — responsive styling

## Technology

HTML, CSS, vanilla JavaScript, browser `localStorage`. No Supabase SDK, credentials, schema, authentication or remote backend are included.
