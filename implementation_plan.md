# WSRegister — Audit & Stabilization Plan

## Goal
Audit the WSRegister Android app to align it with the SheetID-based architecture, remove all GAS URL dependencies, fix compile errors, and produce clean documentation (App Bible).

---

## 🔍 Audit Findings Summary

### 🔴 CRITICAL — Compile Errors (Unresolved References)

| # | File | Line | Issue |
|---|------|------|-------|
| 1 | [AuthActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/auth/AuthActivity.kt#L68) | 68 | `ApiService.sheetId = response.config!!.sheetId` — `ApiService` has no `sheetId` property. Won't compile. |
| 2 | [DashboardActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/dashboard/DashboardActivity.kt#L48) | 48 | `ApiService.gasUrl = SessionManager.getGasUrl(this)` — `ApiService` has no `gasUrl` property. Won't compile. |
| 3 | [JcFormActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/jc/JcFormActivity.kt#L39) | 39 | `ApiService.gasUrl = SessionManager.getGasUrl(this)` — Same unresolved reference. |
| 4 | [JcDetailActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/jc/JcDetailActivity.kt#L35) | 35 | `ApiService.gasUrl = SessionManager.getGasUrl(this)` — Same unresolved reference. |

### 🟠 CRITICAL — Action Name Mismatch (Auth Will Always Fail)

| # | File | Line | Issue |
|---|------|------|-------|
| 5 | [Models.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/data/model/Models.kt#L9) | 9 | `AuthRequest.action = "authUser"` — but GAS `Code.gs:16` handles `case "auth"`. **Auth requests will always fail with "Unknown action: authUser"**. |
| 6 | [Code.gs](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/GAS/Code.gs#L45) | 45 | GAS destructures `userName` from payload, but Android sends `name` (Models.kt:12). User's name will be `undefined` in the sheet. |

### 🟡 Architecture Violations (Must Remove)

| # | File | Line | Issue |
|---|------|------|-------|
| 7 | [SessionManager.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/utils/SessionManager.kt#L36-L41) | 36-41 | `getGasUrl()` and `saveGasUrl()` — dead code, violates "no dynamic URL" rule. |
| 8 | [activity_auth.xml](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/res/layout/activity_auth.xml#L41-L86) | 41-86 | Entire "GAS URL Card" UI with `etGasUrl` + `btnSetUrl` — users should never enter a URL. |

### 🟡 Null Safety

| # | File | Line | Issue |
|---|------|------|-------|
| 9 | [AuthActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/auth/AuthActivity.kt#L68) | 68 | `response.config!!` — Force unwrap. NPE crash if backend doesn't return config. |
| 10 | [AuthActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/auth/AuthActivity.kt#L76) | 76 | `response.config!!` — Second force unwrap on same nullable field. |

### 🔵 Documentation

| # | File | Line | Issue |
|---|------|------|-------|
| 11 | [README.md](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/README.md#L87-L88) | 87-88 | Instructs users to "Paste [URL] into the Android app's GAS URL field". Must be removed. |
| 12 | [README.md](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/README.md#L124) | 124 | "Admin sets the GAS URL (one time per device)". Must be removed. |

---

## Proposed Changes

### Android Source — ApiService
#### [MODIFY] [ApiService.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/data/api/ApiService.kt)
- No changes needed. `BASE_URL` is correctly hardcoded. `post()` always uses it. ✅
- All repository methods correctly pass `sheetId` as a parameter. ✅

---

### Android Source — AuthActivity  
#### [MODIFY] [AuthActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/auth/AuthActivity.kt)
- **L68**: Remove `ApiService.sheetId = response.config!!.sheetId` (no such property; sheetId comes from session)
- **L9**: Remove unused `import com.wsregister.data.api.ApiService`
- **L68, L76**: Replace `response.config!!` with safe access + error handling

---

### Android Source — DashboardActivity
#### [MODIFY] [DashboardActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/dashboard/DashboardActivity.kt)
- **L48**: Remove `ApiService.gasUrl = SessionManager.getGasUrl(this)` 
- **L15**: Remove unused `import com.wsregister.data.api.ApiService`

---

### Android Source — JcFormActivity
#### [MODIFY] [JcFormActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/jc/JcFormActivity.kt)
- **L39**: Remove `ApiService.gasUrl = SessionManager.getGasUrl(this)`
- **L12**: Remove unused `import com.wsregister.data.api.ApiService`

---

### Android Source — JcDetailActivity
#### [MODIFY] [JcDetailActivity.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/ui/jc/JcDetailActivity.kt)
- **L35**: Remove `ApiService.gasUrl = SessionManager.getGasUrl(this)`
- **L10**: Remove unused `import com.wsregister.data.api.ApiService`

---

### Android Source — SessionManager
#### [MODIFY] [SessionManager.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/utils/SessionManager.kt)
- **L36-41**: Remove `getGasUrl()` and `saveGasUrl()` functions entirely.

---

### Android Source — Models
#### [MODIFY] [Models.kt](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/java/com/wsregister/data/model/Models.kt)
- **L9**: Change `action = "authUser"` → `action = "auth"` to match GAS backend `case "auth"`.

> [!IMPORTANT]
> **Decision Required: Field name mismatch (`name` vs `userName`)**
> 
> The Android `AuthRequest` sends field `name` (Models.kt:12), but GAS `handleAuth()` destructures `userName` (Code.gs:45).
> 
> **Option A** (recommended): Change GAS to use `name` — aligns with the user requirement spec which says the app sends `"name"`.  
> **Option B**: Change Android to use `userName` — matches GAS expectation.
> 
> I recommend **Option A**: Update GAS `Code.gs:45` to destructure `name` instead of `userName`, since the Android model has the comment `// ✅ CHANGE userName → name` indicating this was intentional.

---

### Layout — Auth Screen
#### [MODIFY] [activity_auth.xml](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/app/src/main/res/layout/activity_auth.xml)
- **L41-86**: Remove entire "GAS URL Card" `MaterialCardView` (contains `etGasUrl`, `btnSetUrl`).

---

### GAS Backend
#### [MODIFY] [Code.gs](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/GAS/Code.gs)
- **L45**: Change `userName` → `name` in destructuring to match Android's `AuthRequest.name` field.
- **L16**: Add `case "authUser"` as an alias → `handleAuth(payload)` for backwards compatibility (optional — or just fix Android).

---

### Documentation  
#### [MODIFY] [README.md](file:///c:/Users/madha/AndroidStudioProjects/WSRegister/README.md)
- Remove GAS URL references from deployment steps and app flow sections.
- Update to reflect SheetID-based architecture.

#### [NEW] App Bible
- Full technical documentation artifact — produced after all fixes.

---

## ✅ What's Already Correct

| Component | Status |
|-----------|--------|
| `ApiService.BASE_URL` — single hardcoded constant | ✅ |
| `AuthRequest.action` — has `action` field (just wrong value) | ✅ (fix value) |
| `UserSession` — stores full `AppConfig` with `sheetId` | ✅ |
| `SessionManager.saveSession/getSession` — stores/retrieves session with config | ✅ |
| All 6 repository methods accept `sheetId` param | ✅ |
| `DashboardActivity.loadJcList()` — uses `session.config.sheetId` | ✅ |
| `JcFormActivity` — all 3 submit methods use `session.config.sheetId` | ✅ |
| `JcDetailActivity` — loadDetail + submitOverride use `session.config.sheetId` | ✅ |
| GAS `doPost` — routes by action, all handlers accept `sheetId` from payload | ✅ |
| GAS opens client sheet via `SpreadsheetApp.openById(sheetId)` | ✅ |
| `Models.kt` — all request classes include `sheetId` field | ✅ |

---

## Verification Plan

### Automated Checks
1. Remove all offending lines → verify no remaining `gasUrl` references via grep
2. Verify no remaining `ApiService.sheetId` or `ApiService.gasUrl` references  
3. Confirm `AuthRequest.action` matches GAS `case` statement

### Manual Verification
1. Build project in Android Studio — must compile without errors
2. End-to-end test: New user registration → PENDING → Admin approves → Login → SheetID returned → Dashboard loads data

---

## Open Questions

> [!IMPORTANT]
> **Field name alignment**: Should we change GAS (`userName` → `name`) or Android (`name` → `userName`)? I recommend changing GAS since the Android model comment suggests `name` was the intended field. Please confirm.
