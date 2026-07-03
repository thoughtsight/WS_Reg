# WS Register — Admin Manual

## Overview

This manual provides comprehensive guidance for system administrators responsible for configuring, maintaining, and managing the WS Register workshop management system. It covers Android app administration, Google Apps Script management, and web portal administration.

---

## Table of Contents

1. [Initial Setup](#initial-setup)
2. [User Management](#user-management)
3. [Google Sheets Configuration](#google-sheets-configuration)
4. [Google Apps Script Management](#google-apps-script-management)
5. [Web Portal Administration](#web-portal-administration)
6. [System Maintenance](#system-maintenance)
7. [Troubleshooting](#troubleshooting)
8. [Security Best Practices](#security-best-practices)

---

## Initial Setup

### 1. Create WS_Master Sheet

1. Create a new Google Sheet named "WS_Register_Master"
2. Create the following tabs:
   - **DeviceAuth**: For Android device registration
   - **AppConfig**: For client configuration
   - **PortalUsers**: For web portal user management
   - **WS_Master_Sheet**: Main data storage (single sheet architecture)

### 2. Configure Google Apps Script

1. Open [script.google.com](https://script.google.com)
2. Create new project
3. Copy contents from `GAS/Code.gs`
4. Replace `YOUR_WS_MASTER_SHEET_ID` with actual sheet ID
5. Deploy as Web App:
   - Type: Web App
   - Execute as: Me
   - Who has access: Anyone
6. Save the deployment URL for Android app configuration

### 3. Android App Configuration

1. Open Android project in Android Studio
2. Update `BASE_URL` in `ApiService.kt` with GAS deployment URL
3. Build and distribute APK to users

---

## User Management

### Android Device Registration

#### DeviceAuth Tab Management

| Column | Purpose | Admin Actions |
|--------|---------|---------------|
| DeviceId | Unique Android device identifier | Read-only (auto-populated) |
| UserName | Advisor name | Edit for corrections |
| Mobile | Advisor mobile number | Edit for corrections |
| ClientCode | Client assignment | Edit to reassign devices |
| WS | Workshop name | Edit for corrections |
| Role | User permissions | Change between ADVISOR/FLOOR_SUPERVISOR/ADMIN |
| Status | Registration status | Change PENDING → APPROVED/REJECTED |
| AppCode | Registration code | Read-only |
| RegisteredAt | Registration timestamp | Read-only |

#### Registration Workflow

1. **Advisor Registration**:
   - Advisor installs app and enters details
   - Creates PENDING row in DeviceAuth
   - Admin receives notification (manual process)

2. **Admin Approval**:
   - Review DeviceAuth for new PENDING entries
   - Verify ClientCode assignment
   - Set appropriate Role
   - Change Status to APPROVED
   - Advisor can now use the app

3. **Role Management**:
   - **ADVISOR**: Can create/edit own JCs, submit sections
   - **FLOOR_SUPERVISOR**: Can unlock Section 2, perform final inspection
   - **ADMIN**: Full access, can override any lock

### Web Portal User Management

#### PortalUsers Tab Management

| Column | Purpose | Admin Actions |
|--------|---------|---------------|
| Email | Google account for portal access | Edit for corrections |
| Role | Portal-specific role | Set EDP or CASHIER |
| ClientCode | Client assignment | Edit to reassign users |
| Name | User's full name | Edit for corrections |
| Active | Enable/disable access | Toggle TRUE/FALSE |

#### Portal Access Setup

1. **Add New User**:
   - Enter Google account email
   - Set appropriate Role (EDP/CASHIER)
   - Assign ClientCode
   - Enter full name
   - Set Active = TRUE

2. **Modify Existing User**:
   - Update email if changed
   - Change role if responsibilities change
   - Update ClientCode for reassignment
   - Deactivate by setting Active = FALSE

3. **Access Control**:
   - Users can only access portals matching their Role
   - ClientCode restricts data access to specific client
   - Inactive users cannot access any portal

---

## Google Sheets Configuration

### AppConfig Tab

This tab controls system-wide configuration per client.

| Column | Purpose | Example |
|--------|---------|---------|
| ClientCode | Unique client identifier | WS001 |
| Client | Display name | Main Workshop |
| WS | Workshop name | Downtown Service Center |
| Prefix | JC number prefix | WS-APR |
| DmsPrefix | DMS JC prefix | DMS-APR |
| Code | App registration code | 123456 |
| SheetID | Optional client sheet ID | 1BxiM... |
| SheetName | Active JC tab name | JC_Apr2026 |
| BillTabName | Billing data tab | Billing |
| CashTabName | Payment data tab | Payments |

#### Configuration Guidelines

1. **ClientCode**: Must be unique across all clients
2. **Prefix/DmsPrefix**: Update monthly for proper sequencing
3. **Code**: Share same code with all advisors of that client
4. **SheetName**: Change monthly to create new JC tabs
5. **BillTabName/CashTabName**: Must match actual tab names in WS_Master_Sheet

### Masters Tab (Optional)

For dropdown data in Android app:

| Column | Content | Example |
|--------|---------|---------|
| ServiceType | Service categories | General Service, Accidental Repair |
| ModelName | Vehicle models | Swift, Baleno, Dzire |
| VAS | Value-added services | PPF, Coating, Tinting |
| Technician | Technician names | Rahul, Amit, Vikas |
| SpecialNote | Floor notes | Final Inspection, Insurance Approval |
| PendingReason | Delay reasons | Parts Awaited, Customer Not Responding |
| FloorSupervisor | Supervisor names | Suresh, Mahesh |

---

## Google Apps Script Management

### Deployment Management

#### Version Control

1. **Before Updates**:
   - Backup current Code.gs
   - Note deployment version
   - Test changes in copy

2. **Deployment Process**:
   - Update Code.gs with changes
   - Save project
   - Deploy → New Deployment
   - Update version description
   - Test deployment URL

3. **Rollback Plan**:
   - Keep previous deployments active
   - Can quickly revert if issues occur
   - Document all changes

#### Monitoring

1. **Execution Logs**:
   - Monitor Apps Script Dashboard
   - Check for errors in executions
   - Review performance metrics

2. **Quota Management**:
   - Monitor daily quota usage
   - Optimize heavy operations
   - Consider quotas for multiple clients

### Code Modifications

#### Safe Modification Practices

1. **Backup First**:
   - Always copy current working version
   - Test in separate project
   - Document changes

2. **Testing**:
   - Test with sample data
   - Verify all API endpoints
   - Check Android app compatibility

3. **Common Modifications**:
   - Adding new dropdown fields
   - Modifying validation rules
   - Updating email notifications
   - Changing date formats

---

## Web Portal Administration

### EDP Billing Portal

#### Access Control

- Only users with Role = EDP in PortalUsers can access
- ClientCode restricts data visibility
- Active = FALSE denies access

#### Data Management

1. **Billing Tab Configuration**:
   - Ensure BillTabName in AppConfig matches sheet name
   - Verify column headers match portal expectations
   - Test with sample billing data

2. **Common Issues**:
   - Missing columns: Portal auto-adds missing columns
   - Data format: Ensure Indian date format (DD-MMM-YY)
   - Permissions: Verify GAS has edit access to sheet

### Cashier Portal

#### Access Control

- Only users with Role = CASHIER can access
- Same ClientCode restrictions apply
- Active status controls access

#### Payment Processing

1. **Cash Tab Setup**:
   - Ensure CashTabName in AppConfig matches sheet
   - Verify required columns exist
   - Test payment workflow

2. **Payment Validation**:
   - Portal calculates difference automatically
   - Warns on overpayment
   - Records payment mode and details

---

## System Maintenance

### Regular Tasks

#### Daily

1. **Monitor Registrations**:
   - Check DeviceAuth for new PENDING entries
   - Approve legitimate registrations
   - Reject suspicious ones

2. **Review Portal Access**:
   - Monitor new portal user requests
   - Verify user roles and assignments
   - Deactivate departed employees

#### Weekly

1. **Data Backup**:
   - Create backup of WS_Master_Sheet
   - Export critical tabs to CSV
   - Store backup securely

2. **Performance Review**:
   - Check GAS execution logs
   - Monitor Android app crash reports
   - Review user feedback

#### Monthly

1. **Sheet Rotation** (if using legacy monthly tabs):
   - Update SheetName in AppConfig
   - Create new monthly JC tab
   - Archive old monthly tabs

2. **User Access Review**:
   - Review all active users
   - Remove departed employees
   - Update role changes

3. **System Updates**:
   - Apply GAS script updates
   - Update Android app if needed
   - Document all changes

### Backup Strategy

#### Automated Backups

1. **Google Sheets**:
   - Enable version history
   - Set up daily export to Google Drive
   - Create monthly archive copies

2. **Configuration Backup**:
   - Export AppConfig tab monthly
   - Document portal user changes
   - Save GAS script versions

#### Recovery Procedures

1. **Data Recovery**:
   - Use Google Sheets version history
   - Restore from backup copies
   - Validate data integrity

2. **System Recovery**:
   - Redeploy last working GAS version
   - Roll back Android app if needed
   - Communicate with users

---

## Troubleshooting

### Common Issues and Solutions

#### Android App Issues

| Problem | Cause | Solution |
|---------|--------|---------|
| "Invalid App Code" | Wrong code in AppConfig | Verify Code column matches exactly |
| Dropdowns empty | Missing Masters tab or wrong headers | Check Masters tab exists and headers match |
| Can't save JC | SheetName not set or wrong | Update SheetName in AppConfig |
| Registration stuck | Status still PENDING | Change Status to APPROVED in DeviceAuth |
| Override not working | User role incorrect | Verify Role in DeviceAuth is ADMIN |

#### Web Portal Issues

| Problem | Cause | Solution |
|---------|--------|---------|
| Access denied | Wrong role or inactive user | Check PortalUsers for correct Role and Active=TRUE |
| Data not loading | Wrong tab names | Verify BillTabName/CashTabName in AppConfig |
| Billing not saving | Missing columns or permissions | Ensure GAS has edit access to sheet |
| Payment calculation error | Data format issues | Verify Total Due column contains numbers |

#### Google Apps Script Issues

| Problem | Cause | Solution |
|---------|--------|---------|
| Execution timeout | Large data processing | Optimize queries, add pagination |
| Permission errors | Sheet access lost | Re-share sheet with GAS account |
| Quota exceeded | Too many API calls | Implement caching, reduce frequency |
| Deployment errors | Syntax errors in code | Check Apps Script Dashboard for errors |

### Debugging Tools

#### Google Apps Script

1. **Logs**: View execution logs in Apps Script Dashboard
2. **Debugger**: Use built-in debugger for complex issues
3. **Test Function**: Test individual functions with sample data

#### Android App

1. **Logs**: Use Android Studio Logcat for error tracking
2. **Network Monitor**: Check API calls and responses
3. **Crash Reports**: Monitor Firebase Console if integrated

---

## Security Best Practices

### Access Control

1. **Principle of Least Privilege**:
   - Give users minimum required access
   - Review roles regularly
   - Remove access for departed employees

2. **Password Security**:
   - Use strong app codes
   - Change codes periodically
   - Don't share codes via insecure channels

### Data Protection

1. **Sheet Security**:
   - Limit sheet sharing to authorized accounts
   - Enable notification rules
   - Regular access reviews

2. **API Security**:
   - Deploy GAS with appropriate access levels
   - Monitor for unusual API usage
   - Use HTTPS for all communications

### Audit Trail

1. **Maintain Logs**:
   - Keep record of all admin actions
   - Document configuration changes
   - Track user access modifications

2. **Regular Audits**:
   - Monthly review of all users
   - Quarterly security assessment
   - Annual access rights review

### Incident Response

1. **Security Incidents**:
   - Immediate password changes
   - Revoke suspicious access
   - Document all actions taken

2. **Data Breaches**:
   - Identify affected data
   - Notify stakeholders
   - Implement preventive measures

---

## Emergency Procedures

### System Downtime

1. **Communication**:
   - Notify all users immediately
   - Provide estimated resolution time
   - Set up alternative processes

2. **Recovery**:
   - Restore from most recent backup
   - Verify system functionality
   - Document root cause

### Data Corruption

1. **Immediate Actions**:
   - Stop all write operations
   - Preserve current state
   - Assess damage scope

2. **Recovery Process**:
   - Restore from clean backup
   - Validate data integrity
   - Re-enable operations gradually

---

## Contact and Support

### Technical Support

For technical issues beyond this manual:

1. **Documentation**: Check README.md and User Manual
2. **Logs**: Collect relevant error logs
3. **Reproduction**: Document steps to reproduce issue

### System Administrator Contacts

Maintain current contact information for:

- Primary System Administrator
- Backup Administrator
- Google Apps Script Developer
- Android App Developer

---

## Appendix

### Quick Reference

#### Common Admin Tasks

| Task | Location | Frequency |
|-------|-----------|------------|
| Approve device registrations | DeviceAuth tab | Daily |
| Review portal users | PortalUsers tab | Weekly |
| Update JC prefix | AppConfig tab | Monthly |
| Backup data | WS_Master_Sheet | Daily |
| Review access rights | DeviceAuth + PortalUsers | Monthly |

#### Critical Configuration Values

| Setting | Location | Impact |
|---------|-----------|---------|
| MASTER_SHEET_ID | Code.gs line 6 | System connectivity |
| BASE_URL | ApiService.kt | Android app communication |
| ClientCode | AppConfig tab | Data segregation |
| BillTabName/CashTabName | AppConfig tab | Portal functionality |

---

*This manual should be updated regularly as the system evolves. Last updated: April 2026*
