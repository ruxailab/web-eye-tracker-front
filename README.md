# 👁️ Eye Lab — Web-based Gaze Tracking & Calibration

Eye Lab is an open-source tool for creating **browser-based eye-tracking usability tests** using **Webcam + TensorFlow.js**, without plugins or native installations.

Originally created by [Karine Pistili](https://www.linkedin.com/in/karine-pistili/) as a graduation project, Eye Lab has evolved into a full calibration and gaze-tracking microservice used standalone or fully integrated into **RUXAILAB**.

---

# 🧩 Architecture Overview

Eye Lab has **two repositories**:

| Component | Description |
|----------|-------------|
| **Frontend** (this repo) | Calibration UI + gaze tracking client (Vue.js) |
| **Backend** | API handling calibration uploads and optional forwarding to RUXAILAB |

Backend repository:  
https://github.com/ruxailab/eye-tracker-api

---

# 👩‍💻 Local Setup

### **Prerequisites**
- Vue CLI 4.x  
- Node.js 14.x  

---

### **1. Install dependencies**
```bash
npm install
```

### **2. Run in development mode**
```bash
npm run serve:development
```

The root URL opens the dashboard for signed-in users and redirects other users
to sign in.

### **3. Build**
- Build with development env vars:
```bash
npm run build:development
```
- Build with production env vars:
```bash
npm run build:production
```
- Standard production build:
```bash
npm run build
```

---

# ☁️ Deploying to Firebase Hosting

1. Create `.env` files for each environment. This project reads environment keys using a suffix of `_DEV` or `_PROD`.

`.env.development`
```
VUE_APP_ENV=dev
VUE_APP_FIREBASE_API_KEY_DEV='your-dev-api-key'
VUE_APP_FIREBASE_AUTH_DOMAIN_DEV='your-dev-auth-domain'
VUE_APP_FIREBASE_PROJECT_ID_DEV='your-dev-project-id'
VUE_APP_FIREBASE_STORAGE_BUCKET_DEV='your-dev-storage-bucket'
VUE_APP_FIREBASE_MESSAGING_SENDER_ID_DEV='your-dev-sender-id'
VUE_APP_FIREBASE_APP_ID_DEV='your-dev-app-id'
VUE_APP_FIREBASE_MEASUREMENT_ID_DEV='your-dev-measurement-id'
VUE_APP_API_BASE_URL_DEV='https://api-dev.example.com'
VUE_APP_RUXAILAB_URL_DEV='https://ruxailab-dev.example.com'
VUE_APP_RUXAILAB_APP_URL_DEV='https://app-dev.example.com'
```

`.env.production`
```
VUE_APP_ENV=prod
VUE_APP_FIREBASE_API_KEY_PROD='your-prod-api-key'
VUE_APP_FIREBASE_AUTH_DOMAIN_PROD='your-prod-auth-domain'
VUE_APP_FIREBASE_PROJECT_ID_PROD='your-prod-project-id'
VUE_APP_FIREBASE_STORAGE_BUCKET_PROD='your-prod-storage-bucket'
VUE_APP_FIREBASE_MESSAGING_SENDER_ID_PROD='your-prod-sender-id'
VUE_APP_FIREBASE_APP_ID_PROD='your-prod-app-id'
VUE_APP_FIREBASE_MEASUREMENT_ID_PROD='your-prod-measurement-id'
VUE_APP_API_BASE_URL_PROD='https://api.example.com'
VUE_APP_RUXAILAB_URL_PROD='https://ruxailab.example.com'
VUE_APP_RUXAILAB_APP_URL_PROD='https://app.example.com'
```

`VUE_APP_RUXAILAB_URL_*` is the Functions base URL, while
`VUE_APP_RUXAILAB_APP_URL_*` is the RUXAILAB frontend origin trusted for
the calibration authorization handshake. Both applications must use the
same Firebase project for each environment. Enable Firebase Authentication
with email/password and Google for standalone accounts and anonymous sign-in
for RUXAILAB participants. Configure the Eye Lab domain as an authorized
Firebase Auth domain. Google sign-in uses a popup, which must be allowed by the
browser. New email/password accounts follow the same password policy as
RUXAILAB; existing passwords are not restricted at sign-in.

2. Deploy to the development hosting site:
```bash
npm run deploy:development
```

3. Deploy to the production hosting site:
```bash
npm run deploy:production
```

> `deploy:development` uses `dev` Firebase project alias and the `eye-tracking-calib-dev` hosting target.
> `deploy:production` uses `prod` Firebase project alias.

---

# 🔄 GitHub CI/CD

This project includes a Firebase Hosting workflow.  
You can customize the settings inside:

```
.github/workflows/
```

---

# 🚀 Eye Lab + RUXAILAB Integration

Eye Lab is used by RUXAILAB as an **external calibration and gaze-tracking service**.  
The workflow below explains the exact communication pipeline.

---

## 🔗 1. Redirect From RUXAILAB → Eye Lab

During a usability test, RUXAILAB redirects the participant to the Eye Lab URL:

```
VUE_APP_EYE_LAB_FRONTEND_URL/calibration/camera?auth=<userId>&test=<testId>
```

RUXAILAB creates a short-lived, single-use authorization for its authenticated
participant and study. The participant may be anonymously authenticated and
does not need to sign in to Eye Lab. The parent window transfers the
authorization to the Eye Lab popup through origin-checked `postMessage`, not
through the URL. If the popup loses its authorization, reopen calibration
from RUXAILAB.

Eye Lab frontend then:

- sets `fromRuxailab = true`
- sets `calibrationName = userId`
- loads `DoubleCalibrationRecord.vue`
- calls `getRuxailabConfig(auth, test)`  
  → makes a GET request to:

```
${VUE_APP_RUXAILAB_URL}/getCalibrationConfig
```

RUXAILAB returns the admin-defined calibration configuration, which is stored in the Eye Lab Vuex store.

---

## 🎯 2. User Performs Calibration

Eye Lab shows the multi-point calibration interface, collecting:

- iris positions  
- timestamps  
- fixed-point reference geometry  

All data stays **local in the browser** until calibration is completed.

---

## 📡 3. Sending Calibration to Eye Lab Backend

When calibration finishes, Eye Lab calls:

```js
POST /api/session/calib_validation
```

Payload includes (inside FormData):

- `from_ruxailab`
- `file_name`, `user_id`, and `study_id`
- fixed circle iris points
- calibrated iris predictions
- `screen_height`, `screen_width`
- `k` (calibration factor)
- calibration model name

In the RUXAILAB flow, the post-calibration board is read-only and the only
action sends the result back to RUXAILAB. The request also carries
the temporary authorization in its `Authorization` header.

---

## 🔁 4. Forwarding Calibration to RUXAILAB

If `from_ruxailab = true`, the Eye Lab backend forwards the following JSON to RUXAILAB:

```json
{
  "session_id": "<generated-session-id>",
  "model": "Linear Regression",
  "screen_height": 1080,
  "screen_width": 1920,
  "k": 9,
  "user_id": "<participant-id>",
  "study_id": "<study-id>",
  "fixed_points": [],
  "calib_points": []
}
```

Sent to the endpoint:

```
POST /receiveCalibration
```

The function validates and consumes the authorization, and stores the result
in `calibrations` with the verified participant and study IDs. The Firestore
indexes configuration enables a TTL policy on `calibrationGrants.expiresAt`
to clean up abandoned authorizations; expiry is enforced even before TTL
deletion.

Standalone users sign in or create an email/password account. Their saved
calibrations carry their Firebase UID and a server-generated `createdAt` timestamp,
and the dashboard lists those records alongside study calibrations for studies
whose `testAdmin.userDocId` matches that UID. The Participant column distinguishes
the user's own calibrations from other participants; missing user IDs are shown
as `-`. Creation dates are shown in local time as `dd/mm/yyyy`; existing
records without `createdAt` are listed after dated records.
The dashboard combines search with filters for origin, model, point count,
study ID, detail availability and creation date. Date boundaries are inclusive
in the browser's local time; records without a creation date are excluded only
when a date filter is active.
Firestore rules also enforce ownership. For records without a saved calibration
pattern, the table indicates whether the available samples can be recalculated
on opening; incomplete records cannot be opened. Recalculated results may differ
from the original and are not written back to Firestore. The detail view uses a
saved model comparison when available, or recalculates it when the samples,
model, point count and original screen dimensions are available. Standalone
records saved before screen dimensions were recorded may not be recalculable;
the detail view indicates when the comparison is unavailable. Older
standalone records without a trustworthy UID are not assigned automatically and
require a separate migration.

The post-calibration board displays recorded targets, predictions and model
overlays in their original coordinates. Drag to pan, scroll or use the buttons
to zoom, click a target for details, and use **Fit all** to show the full
available data. When available, a rectangle labeled **Screen** shows the recorded
width and height in pixels; if they are missing, only points are shown.
records contain screen dimensions rather than the original viewport size, so
the rectangle may not exactly represent the calibration area. Points discarded
by the backend before saving cannot be displayed.
The settings menu adjusts the prediction distance threshold, starts a new
calibration of all configured points, and provides the
standalone save action. Unsaved standalone results can also be saved from the
button beside My Calibrations. Selecting points highlights them on the board; it does
not limit the points collected during recalibration. Recalibrating only
selected points is not currently available.
Recalibration requests fullscreen before opening the recording screen; allow
fullscreen if the browser asks. Points are positioned using the fullscreen
viewport before training begins. Recalibrating an existing standalone
calibration updates that record when saved, preserving its creation date; only
its owner can do so. Study calibrations cannot be recalibrated here.
Point details show mean target error and the mean X/Y standard deviation in
pixels without assigning quality ratings. Missing metrics are unavailable, and
the prediction plot uses the same scale on both axes.

The post-calibration screen keeps its current data in the browser so it can
recover after a refresh, including before saving. The samples and results are
stored in IndexedDB, and a small entry in `sessionStorage` links them to the
tab, so a session can only be reopened from the tab that created it. The
RUXAILAB authorization token is kept only in `sessionStorage`, until the tab is
closed; neither the token nor samples are placed in the URL. Sessions left in
IndexedDB by closed tabs are deleted after 24 hours, the next time Eye Lab is
opened in that browser. Scripts on the same origin can access this storage, and
browser session restoration may retain it. Signing out clears it. If storage is
unavailable or full, the screen warns that refresh recovery is unavailable.
Standalone sessions saved before origin tracking was added cannot be saved
safely after refresh: reopen the original record or start a new calibration.
Deploy the updated RUXAILAB Firestore rules before the frontend so updates to
existing standalone calibrations are authorized.
Deploy the RUXAILAB functions, Firestore rules and indexes, Eye Lab API, and
both frontends together: older clients cannot submit to the protected endpoint.

---

# 📋 Integration Diagram

![alt text](ruxailab-diagram.png)

---

# 📌 Notes

- **No webcam video is transmitted or stored in this project** — only numeric gaze-related data.
- Accuracy depends on lighting, camera quality and user stability.
- Fully browser-based using TensorFlow.js.

---

# 🧑‍🤝‍🧑 Contributing

Pull requests are welcome.  
Found a bug? Open an issue.

---

# 📄 License

MIT License  
Copyright © Uramaki Lab
