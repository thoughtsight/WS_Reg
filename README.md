# WS Register — Workshop Job Card Management System

## Overview

WS Register is a comprehensive multi-client Android app for workshop Service Advisors to create and manage Job Cards (JCs). It features a 3-stage locked workflow, role-based access control, and integrated web portals for billing and payment management. The system combines an Android mobile app with Google Apps Script backend and web-based staff portals.

---

## Architecture

### Android Architecture

The Android app follows a clean architecture pattern with clear separation of concerns:

```
app/src/main/java/com/wsregister/
├── config/                    ← Configuration Engine Layer
│   ├── ConfigEngine.kt       ← Central engine for UI rules and validation
│   ├── ConfigRepository.kt   ← Abstraction layer for configuration storage
│   ├── ConfigDatabase.kt     ← Room database for local caching
│   ├── ConfigDao.kt          ← Data access objects
│   ├── ConfigEntities.kt     ← Room entities
│   ├── ConfigDtos.kt         ← Data transfer objects
│   ├── ConfigSyncManager.kt  ← Best-effort sync manager
│   ├── ConfigPrefs.kt        ← SharedPreferences for metadata
│   ├── ConfigEngineFlags.kt  ← Master kill-switch
│   └── ConfigScreens.kt      ← Screen constants
├── data/
│   ├── api/
│   │   └── ApiService.kt     ← HTTP client and repository
│   └── model/
│       └── Models.kt         ← Data classes
├── ui/
│   ├── auth/
│   │   └── AuthActivity.kt   ← Registration and login
│   ├── dashboard/
│   │   ├── DashboardActivity.kt
│   │   └── JcAdapters.kt
│   ├── intake/
│   │   ├── IntakeActivity.kt
│   │   └── IntakeDetailActivity.kt
│   ├── jc/
│   │   ├── JcFormActivity.kt ← JC creation with ConfigEngine integration
│   │   ├── JcDetailActivity.kt
│   │   └── addons/
│   │       └── AddonAdapters.kt
│   ├── supervisor/
│   │   ├── SupervisorActivity.kt
│   │   └── SupervisorAdapter.kt
│   └── report/
│       ├── ReportDashboardActivity.kt
│       ├── ReportDashboardViewModel.kt
│       └── UnpaidAdapter.kt
└── utils/
    ├── SessionManager.kt     ← Session management
    ├── AddonResolver.kt      ← Dynamic addon resolution
    └── DateFilterHelper.kt   ← Date filtering utilities
```

**Key Patterns:**
- **Repository Pattern**: ApiService.kt acts as repository for backend communication
- **Configuration Engine**: ConfigEngine provides dynamic UI rules with AND-only restriction logic
- **Room Database**: Local caching of configuration data for offline resilience
- **Fire-and-forget Sync**: Configuration loading is non-blocking during login
- **Backward Compatibility**: ConfigEngineFlags.isEnabled defaults to false for legacy behavior

### Google Apps Script Architecture

The GAS backend provides a unified API for both Android and web portals:

```
GAS/Code.gs
├── Constants & Setup
│   ├── MASTER_SHEET_ID        ← Central sheet identifier
│   └── Cache initialization
├── Authentication
│   ├── registerDevice()       ← Device registration
│   ├── validateSession_()     ← Session validation
│   └── generateSessionToken_() ← Token generation
├── Android API Routes
│   ├── auth                   ← Login endpoint
│   ├── getDropdowns           ← Master data fetch
│   ├── saveJC                 ← Create job card
│   ├── updateJC               ← Update job card
│   ├── overrideJC             ← Admin override
│   ├── getJCList              ← List job cards
│   ├── getJCDetail            ← Job card details
│   └── loadConfiguration_     ← Configuration engine data
├── Portal Routes
│   ├── serveHomePage()        ← Portal entry
│   ├── serveEDPPortal()       ← EDP billing portal
│   └── serveCashierPortal()   ← Cashier portal
├── Portal Actions
│   ├── getEDPList()           ← Billing list
│   ├── submitBilling()        ← Submit invoice
│   ├── getCashierList()       ← Payment list
│   └── submitPayment()        ← Submit payment
└── Dashboard Actions
    ├── getDashboardData()     ← Dashboard analytics
    └── sendDayCloseEmail()    ← Daily reports
```

**Key Features:**
- **Session-based Auth**: 8-hour session tokens with role-based access
- **Multi-tenant Routing**: All operations routed by SheetID from AppConfig
- **Security Logging**: All access attempts logged for audit
- **Cache Layer**: 3-hour cache for frequently accessed data
- **Error Handling**: Comprehensive error responses with clear messages

### Google Sheets Architecture

The system uses a two-tier sheet architecture:

**WS_Master Sheet (Central)**
- `DeviceAuth`: Device registration and approval workflow
- `AppConfig`: Per-client configuration (SheetID, prefixes, tab names)
- `PortalUsers`: Web portal user authentication
- `WS_Master_Sheet`: Main job card data (single sheet architecture)
- `BillingData`: Invoice and billing records
- `CashData`: Payment and receipt records

**Client Sheets (Per Workshop)**
- `Masters`: Dropdown data (ServiceType, ModelName, VAS, Technician, etc.)
- `JC_*`: Monthly job card tabs (optional, for legacy support)

**Sheet Rotation:**
- Admin changes `SheetName` in AppConfig to rotate monthly
- GAS auto-creates new tab with headers if missing
- All historical data preserved in WS_Master_Sheet

### Multi Client Design

The system supports multiple workshops from a single deployment:

**Per-Client Configuration:**
- Unique `ClientCode` (e.g., WS001, WS002)
- Unique `AppCode` for device registration
- Separate Google Sheet for dropdown masters
- Separate job card tabs
- Independent user management

**Shared Infrastructure:**
- Single deployed GAS URL
- Single WS_Master Sheet for device auth and config
- Single Android app package
- Session tokens scoped by client

**Data Isolation:**
- All operations routed by SheetID
- Users see only their client's data
- Portal access restricted by ClientCode

---

## Key Features

### Android App Features
- **3-Section Locked Workflow**: Advisor → Technician → Final Inspection stages
- **Role-Based Access**: ADVISOR, FLOOR_SUPERVISOR, ADMIN with different permissions
- **Section 1 Toggles**: VAS, GST Party, EW, AMC, I Connect (Yes/No)
- **Supervisor Activity**: Dedicated final inspection interface with filtering
- **Multi-Client Support**: Single app serves multiple workshops
- **Real-time Sync**: All data synced to Google Sheets
- **Dashboard**: Card and table views with advanced filtering
- **Admin Override**: Bypass locks for emergency edits

### Web Portal Features
- **EDP Billing Portal**: Invoice creation and management
- **Cashier Portal**: Payment collection and receipt generation
- **Role-Based Authentication**: Email-based access control
- **Indian Date Format**: DD/MM/YYYY for UI, DD-MMM-YY for storage
- **One-Time Operations**: Billing and payment cannot be edited after submission
- **Responsive Design**: Works on desktop and mobile browsers

### Dynamic Configuration Engine

The Configuration Engine enables server-side control of UI behavior without app updates:

**Core Components:**
- `ConfigEngine.kt`: Central engine for applying UI rules and validation
- `ConfigRepository.kt`: Abstraction layer between ConfigEngine and storage
- `ConfigDatabase.kt`: Room database for local caching
- `ConfigSyncManager.kt`: Best-effort synchronization from Master Sheet

**Capabilities:**
- **Visibility Control**: Dynamically hide/show fields based on role and screen
- **Editability Control**: Dynamically enable/disable fields
- **Caption Override**: Change field labels/hints dynamically
- **Validation Rules**: Server-side validation rules applied client-side

**AND-Only Restriction Logic:**
```
Final Visible  = ExistingVisible AND ConfigVisible
Final Editable = ExistingEditable AND ConfigEditable
```
Configuration can only ADD restrictions, never relax existing business rules.

**Backward Compatibility:**
- `ConfigEngineFlags.isEnabled` defaults to `false`
- If disabled or fails, app falls back to legacy hardcoded behavior
- Non-blocking sync during login (fire-and-forget)

### Dynamic Addons

The system supports dynamic addon rendering based on configuration:

**AddonResolver:**
- Resolves which addons should be displayed for a given job card
- Filters addons based on vehicle type, service type, and configuration
- Supports category-based grouping (e.g., Exterior, Interior, Mechanical)

**AddonAdapters:**
- RecyclerView adapter for addon chips
- Supports multiple selection
- Category headers for organized display
- Real-time price calculation

**Integration:**
- Addons resolved before form display
- Selected addons included in JC payload
- Prices calculated dynamically

### User Approval Workflow

Device registration requires admin approval:

**Registration Flow:**
1. Advisor enters: Full Name, Mobile, App Access Code
2. App validates code against AppConfig
3. Creates PENDING row in DeviceAuth tab
4. Admin reviews registration in WS_Master Sheet
5. Admin changes Status to APPROVED
6. Advisor re-taps Register → gains access immediately

**Role Assignment:**
- Default role: ADVISOR
- Admin can change to FLOOR_SUPERVISOR or ADMIN
- Role changes take effect on next login

**Portal User Workflow:**
- Admin adds user to PortalUsers tab
- User logs in with Google account
- Role-based access (EDP or CASHIER)
- Active flag enables/disables access

---

## Google Sheet Setup

### 1. WS_Master Sheet — Create a new Google Sheet

#### Tab: `DeviceAuth`
| Column | Description |
|--------|-------------|
| DeviceId | Android Device ID (auto-filled on registration) |
| UserName | Advisor name |
| Mobile | Advisor mobile |
| ClientCode | Which client this device belongs to (e.g. WS001) |
| WS | Workshop name |
| Role | ADVISOR / FLOOR_SUPERVISOR / ADMIN |
| Status | PENDING / APPROVED / REJECTED |
| AppCode | The app code used during registration |
| RegisteredAt | Timestamp |

**Admin workflow:** When an advisor registers, a PENDING row appears. Admin changes Status to APPROVED.  
To make someone Floor Supervisor or Admin, change their Role column.

#### Tab: `AppConfig`
| Column | Description |
|--------|-------------|
| ClientCode | Unique code per client (e.g. WS001, WS002) |
| Client | Client display name |
| WS | Workshop name |
| Prefix | JC number prefix (e.g. WS-APR) |
| DmsPrefix | DMS JC prefix (e.g. DMS-APR) |
| Code | App access code (shared by all advisors of this client) |
| SheetID | Google Sheet ID of the client's own sheet |
| SheetName | Active JC tab name (e.g. JC_Apr2026) — admin changes this to rotate sheets |
| BillTabName | Name of billing data tab in WS_Master_Sheet |
| CashTabName | Name of cash/payment data tab in WS_Master_Sheet |

**Sheet rotation:** Admin changes `SheetName` to e.g. `JC_May2026` when they want a new sheet.  
The GAS will auto-create new tab with headers if it doesn't exist.

#### Tab: `PortalUsers`
| Column | Description |
|--------|-------------|
| Email | User's Google account email |
| Role | EDP / CASHIER (portal-specific roles) |
| ClientCode | Client identifier |
| Name | User's full name |
| Active | TRUE/FALSE - enable/disable access |

#### Tab: `WS_Master_Sheet` (Main Data)
Contains all job card data in a single sheet with comprehensive columns for billing and payment tracking.

---

### 2. Client Sheet — Create one per client

#### Tab: `Masters`
All dropdown data in separate columns (row 1 = header, rows 2+ = values):

| ServiceType | ModelName | VAS | Technician | SpecialNote | PendingReason | FloorSupervisor |
|-------------|-----------|-----|------------|-------------|---------------|-----------------|
| General Service | Swift | PPF | Rahul | Floor Note | Parts Awaited | Suresh |
| Accidental Repair | Baleno | Coating | Amit | Final Inspection | Insurance Approval | Mahesh |
| Running Repair | Dzire | Tinting | Vikas | | Customer Not Responding | |
| ... | ... | ... | ... | | | |

---

## GAS Deployment

1. Open [script.google.com](https://script.google.com)
2. Create a new project
3. Paste the contents of `GAS/Code.gs`
4. Replace `YOUR_WS_MASTER_SHEET_ID` (line 6) with your WS_Master Sheet ID
5. Click **Deploy → New Deployment**
   - Type: **Web App**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the Web App URL and configure it in the Android App's ApiService (BASE_URL) before building.

---

## Build Instructions

### Android App

**Requirements:**
- Android Studio Hedgehog or newer
- Android SDK 24+ (Android 7.0)
- Kotlin 1.9+
- Gradle 8.0+

**Build Steps:**
```bash
# Clone or extract the project
cd WSRegister

# Open in Android Studio
# File → Open → select WSRegister folder

# Sync Gradle
# Build → Make Project

# Configure API URL
# Edit app/src/main/java/com/wsregister/data/api/ApiService.kt
# Set BASE_URL to your deployed GAS Web App URL

# Run on device or emulator
# Run → Run 'app'
```

**Debug Build:**
```bash
./gradlew assembleDebug
```

**Release Build:**
```bash
./gradlew assembleRelease
```

**Dependencies (auto-downloaded via Gradle):**
- Material Components 1.11.0
- Kotlin Coroutines 1.7.3
- Gson 2.10.1
- AndroidX RecyclerView, SwipeRefreshLayout, Lifecycle
- Room Database 2.6.1
- Flexbox 3.0.0
- Mockito 5.8.0 (testing)

### Google Apps Script

**Requirements:**
- Google Account with access to Google Sheets
- Google Apps Script project

**Deployment Steps:**
1. Open [script.google.com](https://script.google.com)
2. Create a new project
3. Paste the contents of `GAS/Code.gs`
4. Replace `MASTER_SHEET_ID` (line 5) with your WS_Master Sheet ID
5. Click **Deploy → New Deployment**
   - Type: **Web App**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the Web App URL
7. Configure this URL in Android App's ApiService (BASE_URL)
8. Test the deployment by accessing the URL with `?page=home`

**Versioning:**
- Use semantic versioning for releases
- Update version number in GAS before redeploying
- Keep a backup of previous deployments

## Deployment Instructions

### Android App Deployment

**Play Store Deployment:**
1. Generate signed APK/AAB:
   ```bash
   ./gradlew assembleRelease
   ```
2. Sign the APK/AAB with your keystore
3. Upload to Google Play Console
4. Complete store listing and screenshots
5. Submit for review

**Internal Testing:**
1. Generate debug APK:
   ```bash
   ./gradlew assembleDebug
   ```
2. Share APK file with testers
3. Enable "Install from unknown sources" on test devices

**Configuration:**
- Set `BASE_URL` in ApiService.kt before building
- Ensure `ConfigEngineFlags.isEnabled` is set appropriately
- Test with both enabled and disabled ConfigEngine

### Google Apps Script Deployment

**Production Deployment:**
1. Test thoroughly in development environment
2. Update MASTER_SHEET_ID to production sheet
3. Deploy as Web App with "Anyone" access
4. Update Android app BASE_URL
5. Monitor execution logs for errors

**Version Management:**
- Keep track of deployed versions
- Test new versions in a separate script project first
- Maintain backward compatibility with Android app versions

**Monitoring:**
- Check GAS execution logs regularly
- Monitor quota usage
- Set up alerts for script failures

### Google Sheets Setup

**Initial Setup:**
1. Create WS_Master Sheet
2. Create required tabs (DeviceAuth, AppConfig, PortalUsers, WS_Master_Sheet, BillingData, CashData)
3. Add headers to each tab
4. Share sheet with GAS service account
5. Configure AppConfig for first client

**Client Onboarding:**
1. Create client-specific Google Sheet
2. Add Masters tab with dropdown data
3. Add row to AppConfig in WS_Master Sheet
4. Generate unique ClientCode and AppCode
5. Share client sheet with GAS service account

**Maintenance:**
- Rotate job card tabs monthly (if using monthly tabs)
- Review and approve device registrations
- Monitor sheet size and performance
- Archive old data periodically

---

## App Flow

### First Launch — Registration
1. Advisor enters: Full Name, Mobile, App Access Code
3. App sends to GAS → matched against AppConfig → if code valid, creates PENDING row in DeviceAuth
4. Admin opens WS_Master Sheet → DeviceAuth tab → changes Status to **APPROVED**
5. Advisor re-taps Register → gets access immediately

### JC Form — 3 Locked Sections

#### Section 1 (Advisor — on vehicle arrival)
- Party Name, Mobile (with tap-to-call), Vehicle Reg/Frame No
- Service Type, Model Name (from client sheet dropdowns)
- **NEW**: VAS, GST Party, EW, AMC, I Connect (YES/NO toggles)
- Estimate, Special Note, Complaint
- **Submit & Lock** → generates JC No (Prefix_DDMMYY_XXXX), saves to Google Sheet, locks Section 1

#### Section 2 (Advisor — after DMS entry)
- DMS JC No (prefix auto-filled, advisor enters numeric part only)
- Technician, JC Date, Floor Supervisor
- Additional Estimate (auto-adds to base estimate, shows Total)
- Additional Est. Notes
- Pending Reason (if vehicle not delivered same day)
- **Submit & Lock** → saves to Sheet, locks Section 2

#### Section 3 (Floor Supervisor / Admin only)
- **REMOVED**: Final Inspection moved to dedicated SupervisorActivity
- Floor Supervisor uses separate activity for final inspection management

### Web Portals

#### Access Control
- All portals require Google account authentication
- Role-based access via PortalUsers tab
- Single sign-on across all portals

#### EDP Billing Portal
- **URL**: `?page=edp`
- **Features**:
  - Search by JC No. or customer name
  - Pending/Recently Billed tabs
  - Comprehensive billing form
  - One-time submission (cannot edit after)
  - Indian date format throughout

#### Cashier Portal
- **URL**: `?page=cashier`
- **Features**:
  - Payment collection interface
  - Automatic difference calculation
  - Multiple payment modes (Cash, GooglePay, Card, Cheque, NEFT)
  - Gate pass management
  - Receipt generation

#### Home Page
- **URL**: Base URL (no parameters)
- **Purpose**: Portal entry point with navigation cards

### Lock/Unlock Rules

| Role | Section 1 | Section 2 | Section 3 | Closed JC |
|------|-----------|-----------|-----------|-----------|
| ADVISOR | Submit only | Submit only | Cannot submit | No access |
| FLOOR_SUPERVISOR | Cannot unlock | Can unlock | Can submit Final Inspection | No access |
| ADMIN | Can override | Can override | Can override | Full override |

---

## New Activities

### SupervisorActivity
- **Purpose**: Dedicated final inspection management
- **Features**:
  - Date filtering with Indian format (DD/MM/YYYY)
  - Status filtering (JC OPEN/JC CLOSED/ALL)
  - Pull-to-refresh
  - Card-based JC display
  - Final inspection confirmation dialog
  - Access control (denies advisors)

---

## Dashboard

### Filters
- **Date filter:** Default = Today, tap calendar to pick any date
- **Status filter:** ALL / OPEN / CLOSED

### Role-based visibility
- **ADVISOR:** Sees only their own JCs
- **FLOOR_SUPERVISOR / ADMIN:** See all JCs for the workshop

### View Toggle
- **Card view:** Rich cards showing all key info, status chip, pending reason badge
- **Table view:** Horizontal scroll compact table (JC No, Party, Vehicle, Service, Estimate, Status)

### Stats Bar (top)
Shows: Total · Open · Closed · Pending (for current filter)

---

## JC Number Format
```
{Prefix}_{DDMMYY}_{Sequence}
Example: WS-APR_090426_0001
```

## DMS JC Number Format
```
{DmsPrefix}-{AdvisorEnteredNumeric}
Example: DMS-APR-12345
```

---

## Sheet Column Reference (JC Tab)

| Column | Description |
|--------|-------------|
| JcNo | Auto-generated Job Card Number |
| PartyName | Customer name |
| Mobile | Customer mobile |
| VehicleReg | Vehicle registration or frame number |
| ServiceType | From dropdown |
| ModelName | From dropdown |
| VAS | YES / NO (toggle) |
| GstParty | YES / NO (toggle) |
| EW | YES / NO (toggle) |
| AMC | YES / NO (toggle) |
| IConnect | YES / NO (toggle) |
| Estimate | Base estimate |
| SpecialNote | Floor Note / Final Inspection / etc. |
| Complaint | Customer complaint details |
| AdvisorName | Name of submitting advisor |
| AdvisorMobile | Advisor's mobile |
| ClientCode | Client identifier |
| Prefix | JC prefix |
| DmsJcNo | DMS Job Card Number |
| Technician | Assigned technician |
| JcDate | Date set in Section 2 |
| FloorSupervisor | Floor supervisor name |
| AddlEstimate | Additional estimate amount |
| AddlEstNotes | Additional estimate notes |
| TotalEstimate | Base + Additional estimate |
| PendingReason | Reason if vehicle pending |
| FinalInspection | OK (when closed) |
| FinalInspectionAt | Timestamp of final inspection |
| FinalInspectionBy | Who marked final inspection |
| JcStatus | OPEN / CLOSED |
| Section1Locked | TRUE/FALSE |
| Section2Locked | TRUE/FALSE |
| Section3Locked | TRUE/FALSE |
| Section2LockedAt | Timestamp |
| Section2LockedBy | Who locked S2 |
| LastOverriddenBy | Admin who last overrode |
| LastOverriddenAt | Timestamp of override |
| CreatedAt | JC creation timestamp |

---

## Multi-Client Setup

Each client gets:
1. Their own Google Sheet (Masters tab + JC tabs)
2. A row in `AppConfig` with their SheetID, unique ClientCode, unique AppCode
3. Devices registered under their ClientCode in `DeviceAuth`

The GAS routes all operations by SheetID — all clients share **one deployed GAS URL**.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Invalid App Code" | Check AppConfig tab — Code column must match exactly |
| Dropdowns empty | Check Masters tab column headers match exactly: ServiceType, ModelName, VAS, Technician, SpecialNote, PendingReason, FloorSupervisor |
| Can't unlock Section 2 | User's Role in DeviceAuth must be FLOOR_SUPERVISOR or ADMIN |
| "Cannot access client sheet" | Check SheetID in AppConfig; ensure GAS has access to sheet (same Google account) |
| JC not saving | Check SheetName in AppConfig is set; GAS will auto-create tab if missing |
| Registration stuck on PENDING | Admin must open WS_Master → DeviceAuth → change Status to APPROVED |
| Portal access denied | Check PortalUsers tab for correct email, role, and Active=TRUE |
| Billing/Payment not saving | Ensure BillTabName/CashTabName are correctly set in AppConfig |

---

## File Structure

```
WSRegister/
├── GAS/
│   └── Code.gs                          ← Central Google Apps Script
├── app/
│   ├── build.gradle
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── java/com/wsregister/
│       │   ├── data/
│       │   │   ├── api/
│       │   │   │   └── ApiService.kt    ← HTTP + Repository
│       │   │   └── model/
│       │   │       └── Models.kt        ← All data classes
│       │   ├── ui/
│       │   │   ├── auth/
│       │   │   │   └── AuthActivity.kt
│       │   │   ├── intake/
│       │   │   │   ├── IntakeActivity.kt
│       │   │   │   └── IntakeDetailActivity.kt
│       │   │   ├── jc/
│       │   │   │   ├── JcFormActivity.kt
│       │   │   │   └── JcDetailActivity.kt
│       │   │   └── supervisor/
│       │   │       ├── SupervisorActivity.kt
│       │   │       └── SupervisorAdapter.kt
│       │   └── utils/
│       │       └── SessionManager.kt   ← Session + Validators + Extensions
│       └── res/
│           ├── layout/
│           │   ├── activity_auth.xml
│           │   ├── activity_dashboard.xml
│           │   ├── activity_jc_form.xml
│           │   ├── activity_jc_detail.xml
│           │   ├── activity_intake_detail.xml
│           │   ├── activity_supervisor.xml
│           │   ├── dialog_admin_override.xml
│           │   ├── item_jc_card.xml
│           │   ├── item_jc_table_row.xml
│           │   └── item_supervisor_card.xml
│           ├── drawable/
│           │   ├── ic_add.xml
│           │   ├── ic_call.xml
│           │   ├── ic_logout.xml
│           │   ├── ic_table.xml
│           │   ├── ic_cards.xml
│           │   ├── ic_currency.xml
│           │   ├── ic_ws_logo.xml
│           │   ├── bg_spinner.xml
│           │   ├── bg_chip_blue.xml
│           │   └── bg_chip_green.xml
│           └── values/
│               ├── colors.xml
│               ├── themes.xml
│               └── strings.xml
├── build.gradle
└── settings.gradle
```

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | Apr 2026 | Initial release — Auth, 3-section JC form, Dashboard (card+table), Admin override, Role-based locking |
| 2.0.0 | Apr 2026 | Major update — Added Section 1 toggles (VAS/GST/EW/AMC/IConnect), SupervisorActivity for final inspection, Web portals (EDP + Cashier), Single sheet architecture, Indian date formats |

---

## Recent Updates (v2.0.0)

### Android Changes
- **Gap 1**: Added Section 1 toggle block (VAS, GST Party, EW, AMC, I Connect) to IntakeDetailActivity
- **Gap 2**: Created SupervisorActivity from scratch with comprehensive final inspection management
- **Gap 3**: Removed Final Inspection from IntakeDetailActivity (moved to dedicated activity)

### Web Portal Changes
- **EDP Billing Portal**: Complete billing interface with search, filtering, and one-time submission
- **Cashier Portal**: Payment collection with diff calculation, multiple payment modes, and receipt management
- **Home Page**: Central portal entry point with navigation
- **Authentication**: Email-based role verification via PortalUsers tab
- **Date Handling**: Indian format (DD/MM/YYYY) for UI, DD-MMM-YY for sheet storage

### Backend Changes
- **Single Sheet Architecture**: All data in WS_Master_Sheet only
- **Dynamic Configuration**: Client-specific tab names via AppConfig
- **Enhanced Security**: Role-based access for all portals
- **Improved Validation**: Comprehensive form validation and error handling

---

## Next Steps / Planned Features
- Push notifications when JC status changes
- PDF export of JC
- Daily summary report via email
- Offline mode with sync queue
- Technician performance dashboard

---

## Support and Maintenance

### Regular Tasks
- Monthly sheet rotation (if using legacy monthly tabs)
- User access management in DeviceAuth and PortalUsers
- Backup of WS_Master_Sheet
- Monitor GAS quota usage

### Security Considerations
- Regular review of user access rights
- GAS script permissions audit
- Sheet sharing permissions verification
- Device registration monitoring
