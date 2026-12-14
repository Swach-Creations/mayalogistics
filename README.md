# Maya Logistics

Astro and React serve the public site. Customer requests, staff sessions, published content and shipment lookups use the Node API and PostgreSQL. Cloudflare Pages forwards /api requests to Railway so staff use a same-origin, HTTP-only session cookie.

## Local setup

Use Node 22 or newer and PostgreSQL 15 or newer. From the repository root run `npm ci`. In `api/`, run `npm ci`, set DATABASE_URL to your local PostgreSQL database and run `npm start`. The API applies its idempotent schema at startup. In a second terminal run `npm run dev` from the repository root and open http://localhost:4321. Local Astro proxies /api to port 3001.

Provision each authorised staff member by setting STAFF_EMAIL and STAFF_PASSWORD in a private terminal environment and running `npm run provision` in api/. Use a unique password of at least 12 characters. Remove the password variable afterwards. Sign in at /staff/login. Customers use the website as guests.

## Hosting

- Create a Railway PostgreSQL database and a Node service from this GitHub repository with root directory `/api`, install command `npm ci` and start command `npm start`. Set DATABASE_URL to the private connection string, NODE_ENV to production, and SITE_ORIGIN to the exact public frontend origin without a trailing slash. Health check path is /api/health.
- Connect the repository root to Cloudflare Pages. Build with `npm ci && npm run build` and publish `dist`. Set SITE_ORIGIN for the frontend build to generate the production sitemap and canonical links. Set API_ORIGIN for Pages Functions to the Railway service HTTPS origin. Deploy the functions directory together with the site. Production and preview sites should point to their corresponding environments. Use HTTPS and check the staff login cookie on the final domain.
- Set provider spending controls and check usage against the ₹0 monthly operating target. The target launch date is 1 January 2027.

## Existing Bolt records

The original Supabase migration is in supabase/migrations. Use a fresh Railway database for the first cutover. Take a backup, pause incoming writes during final copying, provide a read-only BOLT_DATABASE_URL for the source plus DATABASE_URL for the target and run `node import-bolt.mjs` from api/. Check record counts, references, tracking lookups and published entries before routing traffic to the new API. Staff accounts must be provisioned on Railway separately. Keep Bolt data available until the owner verifies the transfer.

## Shipping operations

All three forms save a reference and send requests to the staff desk. A pickup is confirmed when staff set its status to confirmed. With SMTP_URL and MAIL_FROM configured, the API sends confirmation email to pickup customers who provided email. Pending messages retry after ten minutes. Staff can see Pending or Sent on the request. Leave SMTP unconfigured until Maya approves email as a channel and supplies the sender. Repeated confirmation of a request queues only one message. A provider accepting a message before a process interruption can cause a retry.

In the staff desk, choose Create Shipment to enter a new courier tracking number, courier, status and optional public city or facility. Choose Find Shipment to open an existing number, then select Add a tracking update to publish the next event. The customer tracking page shows the current status and timestamped history for visible shipments. Statuses are entered by staff. Each new event records its source so future carrier integrations can use the same timeline. A version check prevents stale updates from replacing other staff changes.

Use the staff editor to save and publish section copy, an approved gallery photo URL, FAQs, services, careers, destinations and contact details. Draft sections fall back to the static website. The supplied service illustrations are distinct from the company photo gallery. For launch, confirm the Call number, email, address, featured destinations, partner artwork, domain and notification settings with Maya.

The coverage illustration uses Natural Earth public-domain land geometry distributed in world-atlas. The map illustrates global reach.

## Shipment automation

For Delhivery B2C Scan Push, use a sandbox or a dedicated preview API and database first. Set a random `DELHIVERY_WEBHOOK_SECRET` of at least 32 characters on the API service and configure Delhivery to send that value in the `X-Maya-Carrier-Token` header to `POST /api/carrier/delhivery`. Keep the token in the provider settings and the API environment. The integration uses the documented Scan Push payload and only publishes recognised tracking milestones.

Staff still confirm and book the shipment through Delhivery. To skip entering the waybill on the Maya staff desk, pass the exact confirmed Maya quote or pickup reference as the Delhivery order reference. The first matching scan registers the waybill and the request displays a link to customer tracking after refresh. Without a matching reference, register the waybill once under Delhivery and subsequent scans update it. Other carriers can continue using the manual workflow. Scan Push does not replay all missed events. Verify provider delivery logs and reconcile gaps using the provider's tracking portal and Maya staff updates.

For Maya's own drivers, create a shipment with the Maya Local Delivery courier. Staff can generate a private update link and QR code for the assigned driver, and can revoke or replace the link at any time. The link expires after 24 hours. Keep the driver QR separate from any customer-facing parcel label. The driver can mark pickup and delivery on a phone without an admin login.

The `shipment-automation-preview` branch exposes `/automation-preview/` with simulated data, independent of live credentials. To build the same demo locally, set `MAYA_AUTOMATION_DEMO=1` before building or starting Astro. Ordinary production builds omit this page.
