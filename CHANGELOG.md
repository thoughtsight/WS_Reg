# Changelog

All notable changes to WSRegister will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-07-03

### Added
- **Configuration Engine**: Dynamic UI rules and validation system
  - ConfigEngine.kt for applying visibility, editability, and caption rules
  - ConfigRepository abstraction layer for storage-agnostic configuration access
  - Room Database (ConfigDatabase) for local caching of configuration
  - ConfigSyncManager for best-effort, non-blocking configuration sync
  - AND-only restriction logic (Final = Existing AND Config)
  - Master kill-switch (ConfigEngineFlags.isEnabled) for backward compatibility
- **Dynamic Addons**: AddonResolver for dynamic addon rendering
  - Category-based addon grouping
  - Real-time price calculation
  - Integration with JC form
- **User Approval Workflow**: Device registration with admin approval
  - PENDING/APPROVED/REJECTED status workflow
  - Role-based access control (ADVISOR, FLOOR_SUPERVISOR, ADMIN)
  - Portal user management via PortalUsers tab
- **Web Portals**: EDP Billing Portal and Cashier Portal
  - Invoice creation and management
  - Payment collection and receipt generation
  - Role-based authentication via Google account
  - Indian date format (DD/MM/YYYY)
- **SupervisorActivity**: Dedicated final inspection interface
  - Date filtering with Indian format
  - Status filtering (JC OPEN/JC CLOSED/ALL)
  - Pull-to-refresh
  - Card-based JC display
- **Section 1 Toggles**: VAS, GST Party, EW, AMC, I Connect (Yes/No)
- **Report Dashboard**: Unpaid job card tracking
- **Single Sheet Architecture**: All data in WS_Master_Sheet
- **Enhanced Security**: Session-based auth with 8-hour tokens
- **Unit Tests**: ConfigEngine validation and AND-only logic tests

### Changed
- Moved Final Inspection from IntakeDetailActivity to dedicated SupervisorActivity
- Improved error handling and logging throughout
- Enhanced session management with SessionManager
- Updated JC form to integrate with ConfigEngine (Stage 1)
- Improved date handling with Indian format support

### Fixed
- Fixed configuration loading to be non-blocking during login
- Fixed ConfigEngine to only add restrictions, never relax existing rules
- Fixed nested block-comment issue in ConfigEngine KDoc

## [1.0.0] - 2026-04-01

### Added
- Initial release
- Device registration and authentication
- 3-section locked JC workflow (Advisor → Technician → Final Inspection)
- Role-based access control (ADVISOR, FLOOR_SUPERVISOR, ADMIN)
- Dashboard with card and table views
- Admin override functionality
- Multi-client support
- Real-time sync to Google Sheets
- Dropdown data from client sheets
- JC number generation with prefix and sequence
- DMS JC number integration
