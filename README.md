# Smart HRMS — Phase 1 source package

A Node.js + Express + MySQL HRMS foundation using the supplied FACE.zip face-api.js models and descriptor matching. Attendance requires **facial descriptor match + assigned office GPS geofence**. Cloud liveness is intentionally not included.

## Included in this package

- Secure login cookie (HTTP-only), password hashing, role checks and rate limiting.
- Employee creation/list/update, office assignment, tracking permission toggle and admin face-enrollment unlock.
- Face enrollment lock: employee enrollment locks automatically after saving; an authorized admin can unlock.
- Face + GPS check-in/check-out with server-side descriptor comparison and Haversine geofence distance.
- Web GPS tracking endpoint, last-known locations and 30-day route-history API. Tracking only accepts points during an active work session.
- Departments, designations, shifts, holidays, leave requests/approval and basic payroll-run APIs.
- MySQL schema with indexes, foreign keys, cascade deletion and legal retention holds.
- Responsive Apple-inspired starter UI and the face-api.js model weights copied from the supplied FACE.zip.

## Important scope / production notes

This is a runnable Phase 1 implementation, not a certified or fully audited HR/payroll product. The UI currently exposes core employee, office, face, attendance and leave workflows. Department/designation/shift/holiday/payroll endpoints are present, but dedicated full-featured screens, payslip generation, Excel/PDF reporting, granular permission editor, route-map UI, scheduled background tracking and comprehensive automated tests remain follow-up work. Browser GPS tracking only works while the web app is open and the user has granted location permission.

Face-api.js descriptor matching is not liveness detection and can be spoofed with a photo/video. Do not use it as the sole control for high-risk attendance without an accepted risk assessment and a non-biometric alternative. Obtain employee notice/consent, provide an alternative attendance method, define retention, and review applicable Indian privacy and employment requirements. No cloud liveness service is called.

## Requirements

- Ubuntu 22.04/24.04 VPS
- Node.js 20+
- MySQL 8+
- Nginx and an HTTPS certificate
- Browser with camera and location permission

## Install locally

```bash
unzip HRMS.zip
cd HRMS
npm install
cp .env.example .env
```

Edit `.env` and configure MySQL. Generate strong secrets:

```bash
openssl rand -hex 32
```

Use the first output for `JWT_SECRET` (or a longer random string). Generate a separate 32-byte key:

```bash
openssl rand -hex 32
```

Set that second output as `BIOMETRIC_ENCRYPTION_KEY`. This key is required for encrypted face descriptors. Keep it outside source control and back it up securely; losing it makes enrolled templates unreadable.

Create the MySQL database/user (replace passwords):

```sql
CREATE USER 'hrms_user'@'localhost' IDENTIFIED BY 'A_LONG_RANDOM_DB_PASSWORD';
GRANT ALL PRIVILEGES ON smart_hrms.* TO 'hrms_user'@'localhost';
FLUSH PRIVILEGES;
```

Then run:

```bash
npm run db:init
npm run admin:create -- admin@example.com 'ReplaceWithStrongPassword!' 'Super Admin'
npm start
```

Open `http://127.0.0.1:5000` locally. For camera/geolocation, use HTTPS in production (localhost is allowed by browsers).

## Ubuntu VPS + Nginx + PM2

```bash
sudo apt update
sudo apt install -y nginx mysql-server unzip
# Install Node.js 20 LTS using NodeSource or your preferred trusted Node repository.
sudo npm install -g pm2
sudo mkdir -p /var/www/hrms
sudo chown -R "$USER":"$USER" /var/www/hrms
# Upload and extract HRMS.zip into /var/www/hrms
cd /var/www/hrms/HRMS
npm ci
cp .env.example .env
nano .env
npm run db:init
npm run admin:create -- admin@example.com 'StrongUniquePassword!' 'Super Admin'
pm2 start server.js --name smart-hrms
pm2 save
pm2 startup
```

Nginx site example:

```nginx
server {
  listen 80;
  server_name hrms.example.com;
  client_max_body_size 10m;
  location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Enable the site, test Nginx, then issue TLS with Certbot. Set `NODE_ENV=production` and `APP_ORIGIN` in `.env`. Keep port 5000 private; expose only Nginx/HTTPS.

## Key API routes

- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET/POST /api/employees`, `PATCH/DELETE /api/employees/:id`
- `POST /api/employees/:id/face/unlock` (admin)
- `POST /api/attendance/face/enroll`
- `POST /api/attendance/verify` with `{descriptor:[128 numbers], latitude, longitude, accuracy, action:"checkin"|"checkout"}`
- `GET /api/attendance/today`
- `GET/POST /api/admin/offices`
- `PATCH /api/admin/employees/:id/tracking`
- `POST /api/admin/locations/ping` (employee tracking)
- `GET /api/admin/locations/live`, `GET /api/admin/locations/:employeeId/history`
- `GET /api/hr/departments`, `/designations`, `/shifts`, `/holidays`
- `GET/POST /api/hr/leaves`, `PATCH /api/hr/leaves/:id`
- `GET/POST /api/hr/payroll`

## Security checklist before real employee data

1. Put the app behind HTTPS and configure `APP_ORIGIN`.
2. Keep `.env`, MySQL and biometric key outside public directories and backups with restricted access.
3. Add CSRF protection/origin validation before internet exposure; current cookie auth is HTTP-only but same-site protection alone is not a complete CSRF strategy.
4. Add MFA, password reset, account lockout, granular permission policies and a full audit review.
5. Review the demo super-admin creation process; use a unique email and strong password.
6. Add report exports, payslip access controls, retention scheduler and tested backup expiry workflow before production payroll.
7. Add tests for geofence boundary, face threshold, duplicate punches, concurrent requests, deletion, retention holds and permissions.
8. Configure a lawful retention schedule. SQL cascade deletion does not erase historical backups; expire backups under a documented lifecycle.

## Additional APIs

- `GET /api/reports/attendance.xlsx` and `/api/reports/attendance.pdf`
- `GET/PUT /api/permissions` (Super Admin updates the role matrix)
- `GET/POST /api/hr/salary-structures`, `GET/POST /api/hr/payroll`


### Windows local MySQL connection (sha256_password)

For local development, set these values in `.env` (use the same username and password as your MySQL Workbench `almaz` connection):

```env
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=smart_hrms_app
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_ROOT_PASSWORD
DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true
```

The app and both database scripts enable MySQL public-key retrieval in development mode to support local MySQL accounts using `sha256_password`. This is intended only for local development without TLS. For production, use TLS or configure a trusted MySQL server public key, and set `NODE_ENV=production`.

If `.env` already exists, extracting this update will not replace it. Manually add `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` and set `NODE_ENV=development` in your existing `.env`.


### Existing MySQL database compatibility

If this database was created by an earlier version of the HRMS and the `employees` table already existed, `CREATE TABLE IF NOT EXISTS` does not add newer columns. The updated `npm run db:init` checks for the missing `employees.full_name` column and adds it safely, copying values from an existing `name` or `email` column where available. Then rerun the Super Admin creation command. Back up an existing database before applying schema changes.


### Windows setup note

Use a dedicated database name `smart_hrms_app` in `.env`. The initializer creates that database and installs this application schema there; it does not alter an existing `smart_hrms` database or legacy tables. For local MySQL `sha256_password` connections, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` may be used for local development only. Use TLS or a trusted server public key in production.

## Tracking and map fixes (Windows local build)

- Employee directory queries now include `tracking_enabled`, so the Enable/Disable tracking button reflects the saved database value.
- Tracking permission is separate from active GPS reporting. The employee must be signed into their own account, have an open browser session, allow location access, and have an active check-in. The employee browser checks tracking permission periodically and sends a location immediately when tracking becomes eligible, then every 60 seconds.
- GPS reporting stops after check-out, when tracking is disabled, or when the active work session ends. Browser-based tracking is not reliable when the browser is closed or the phone is locked/background-restricted.
- The live map now uses CARTO's light basemap tiles with OpenStreetMap/CARTO attribution instead of the blocked public OSM standard tile endpoint.
- `/api/auth/me` now returns the same `name` field shape as login, fixing the `undefined · super_admin` account label.

After replacing the project files, restart the server with `Ctrl+C` and `npm start`. No database re-import is required for these UI/API fixes.

## GPS accuracy policy

Super Admin can configure the maximum accepted GPS uncertainty from **Permissions → GPS accuracy policy**. The value is stored in `app_settings` as `gps_max_accuracy_m` and applies to both face/GPS attendance verification and live location pings. Allowed values are whole numbers from 10 to 500 metres. Lower values are stricter; a practical initial setting is 50 metres, but actual accuracy depends on the device and environment. Employees' browsers make up to three high-accuracy location attempts before reporting an accuracy error.

After updating the project, run `npm run db:init` once to ensure the `app_settings` table exists, then restart with `npm start`.


## Employee live location history

The Live Tracking page now includes an employee selector, date range, route map, and GPS point table.
Choose an employee and date range, then select **Show map history**. The route is drawn in timestamp order;
the first and latest recorded positions are highlighted. Auto-refresh reloads the selected employee's
history every 60 seconds while the tracking page is open.

History is sourced from `location_points`. It only contains GPS samples actually received by the server
while tracking was enabled and the employee had an active attendance session. The route connects samples
and does not imply continuous tracking between them.

API:
- `GET /api/admin/locations/:employeeId/history?from=YYYY-MM-DD&to=YYYY-MM-DD&limit=5000`
- If dates are omitted, the API returns the previous 24 hours.
- Maximum returned points: 5,000.


## Map tile provider fallback

The live tracking map uses keyless OpenStreetMap community tile endpoints with automatic fallback:
openstreetmap.de, OpenStreetMap HOT (France), then the standard OpenStreetMap tile endpoint.
If the network blocks all tile providers, the map will show a clear error notification. Tile availability
depends on provider service and fair-use policies; do not use these public endpoints for high-volume
commercial traffic without checking their terms or arranging a suitable tile service.
