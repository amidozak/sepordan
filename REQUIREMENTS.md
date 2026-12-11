# Requirements log

## 2026-12-10 — Signup as homepage when logged out

### Requirement
When the visitor is not logged in, the app homepage (`/`) must show/redirect to the signup page. Do not auto-enter a demo account on first visit.

### Why
New users should land on ثبت‌نام immediately; silent demo login skipped the signup funnel on production.

### Test plan
1. Open `/` in a private window (no session cookie) → signup form is shown (URL `/` or `/signup`).
2. Complete signup → redirected to `/farms` and session persists.
3. While logged in, `/` still goes to `/farms`.
4. Logout → returns to signup homepage.
5. Invite (`/join/:token`) and worker (`/w/:token`) links still work without a prior session.

## 2026-12-10 — GoDaddy CNAME for `farmers.signalgod.com`

### Requirement
Add GoDaddy DNS CNAME `farmers` → `ghs.googlehosted.com.` so Cloud Run custom domain + TLS can provision.

### Why
`farmers.signalgod.com` returned NXDOMAIN; Cloud Run domain mapping stayed `CertificatePending` until public DNS existed.

### Test plan
1. GoDaddy DNS lists CNAME `farmers` → `ghs.googlehosted.com.`
2. `nslookup farmers.signalgod.com 8.8.8.8` resolves to `ghs.googlehosted.com`
3. Cloud Run domain mapping leaves `CertificatePending` and becomes Ready
4. `https://farmers.signalgod.com/api/health` returns `{ ok: true }`

## 2026-12-10 — Status progress slider UX

### Requirement
The وضعیت progress slider must drag smoothly; save only when the user finishes the gesture (not on every tick).

### Why
Calling the API on every `onChange` mid-drag caused jank and the thumb to jump as the list re-fetched.

### Test plan
1. Open a farm status marked «در حال انجام».
2. Drag the percentage slider — thumb follows the finger/mouse without jumps.
3. Release — value sticks and persists after refresh.
4. Mark «انجام شد» → slider at 100٪; «شروع نشده» → 0٪.

## 2026-12-10 — Deploy to GCP (`farmers.signalgod.com`)

### Requirement
Deploy Sepordan on Google Cloud with public HTTPS at **https://farmers.signalgod.com**.

### Why
Move from local demo to a shared production URL for real farm use.

### Test plan
1. `https://farmers.signalgod.com/api/health` returns `{ ok: true }`.
2. Open site over HTTPS; signup/login works with secure cookies.
3. Create/open a farm; وضعیت and کارها load against the hosted API.
4. Data survives container restart (persistent volume / disk).
5. DNS for `farmers.signalgod.com` resolves to the GCP service with valid certificate.

## 2026-12-10 — Farm Status home

### Requirement
Replace the farm landing (works board) with a **وضعیت** (Status) home for the selected farm. Show crop/season statuses for the farm; allow add/delete; support partial progress (e.g. harvest in progress with %). From a status, create a task via **ایجاد کار** (same as assign/سپردن). Prefill typical stages for rice, wheat, orchard, vegetable, greenhouse — including **water/irrigation** and other care statuses (fertilizer, pest, weather). UI in Persian.

### Why
Managers need a season overview before the task board. Crop stages (کاشت، داشت، برداشت، …) are the natural home; tasks hang off those stages.

### Test plan
1. Open a farm → lands on `/farm/:id/status` with prefilled stages for that farm type.
2. Change a status to «در حال انجام» and set percentage; mark another «انجام شد».
3. Add a custom status; delete a custom (or unused) status.
4. From a status, tap **ایجاد کار** → assign form opens (same create-work API); task appears on کارها.
5. Menu shows وضعیت | کارها | ایجاد کار | افراد | ادمین; سپردن label removed from primary create action.
6. New farm of type گندم/شالی gets the matching preset list.
