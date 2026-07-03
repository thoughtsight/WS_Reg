# WS Register — AppConfig Structure Guide

## Overview

The AppConfig tab in WS_Master_Sheet contains configuration settings for each client/workshop. This guide shows the complete structure with examples and explanations.

---

## AppConfig Tab Structure

| Column | Required | Data Type | Example | Description |
|--------|-----------|------------|---------|-------------|
| **ClientCode** | Yes | Text | WS001 | Unique identifier for each client/workshop |
| **Client** | Yes | Text | Main Workshop | Display name of the client |
| **WS** | Yes | Text | Downtown Service Center | Workshop location name |
| **Prefix** | Yes | Text | WS-APR | JC number prefix (update monthly) |
| **DmsPrefix** | Yes | Text | DMS-APR | DMS JC number prefix (update monthly) |
| **Code** | Yes | Number | 123456 | App registration code shared by all advisors |
| **SheetID** | No | Text | 1BxiM... | Optional client sheet ID (for dropdowns) |
| **SheetName** | Yes | Text | JC_Apr2026 | Active JC tab name (change monthly) |
| **BillTabName** | Yes | Text | Billing | Name of billing data tab in WS_Master_Sheet |
| **CashTabName** | Yes | Text | Payments | Name of payment data tab in WS_Master_Sheet |

---

## Column Details

### ClientCode
- **Purpose**: Unique identifier used throughout the system
- **Format**: Alphanumeric (e.g., WS001, WS002, MAIN)
- **Rules**: Must be unique across all clients
- **Used in**: DeviceAuth, PortalUsers, data filtering

### Client
- **Purpose**: Human-readable client name
- **Format**: Text
- **Example**: "Main Workshop", "Downtown Service Center"

### WS
- **Purpose**: Workshop location/branch name
- **Format**: Text
- **Example**: "Downtown Service Center", "North Branch"

### Prefix
- **Purpose**: JC number prefix for auto-generation
- **Format**: Text with month indicator
- **Examples**:
  - January: WS-JAN
  - February: WS-FEB
  - April: WS-APR
- **Update**: Change monthly for proper sequencing

### DmsPrefix
- **Purpose**: DMS JC number prefix
- **Format**: Text with month indicator
- **Examples**:
  - January: DMS-JAN
  - April: DMS-APR
- **Update**: Change monthly to match Prefix

### Code
- **Purpose**: App registration code for Android users
- **Format**: 6-digit number
- **Security**: Share only with authorized advisors
- **Change**: Update periodically for security

### SheetID
- **Purpose**: Google Sheet ID for client-specific data
- **Format**: Google Sheet ID (44 characters)
- **Usage**: Optional, only if using separate client sheets for dropdowns
- **How to get**: From client sheet URL (between `/d/` and `/edit`)

### SheetName
- **Purpose**: Active JC data tab name
- **Format**: Text with month/year
- **Examples**: JC_Apr2026, JC_May2026
- **Rotation**: Admin changes monthly to create new tabs
- **Auto-creation**: GAS creates tab if it doesn't exist

### BillTabName
- **Purpose**: Tab name for EDP billing data
- **Format**: Text
- **Example**: Billing, Invoices, BillData
- **Requirement**: Must exist in WS_Master_Sheet
- **Used by**: EDP Billing Portal

### CashTabName
- **Purpose**: Tab name for payment/cash data
- **Format**: Text
- **Example**: Payments, Cash, Receipts
- **Requirement**: Must exist in WS_Master_Sheet
- **Used by**: Cashier Portal

---

## Example AppConfig Rows

### Row 1: Main Workshop
```
ClientCode: WS001
Client: Main Workshop
WS: Downtown Service Center
Prefix: WS-APR
DmsPrefix: DMS-APR
Code: 123456
SheetID: 1BxiMVs0XRA5nNpd8V1X9qOQ7c8GzqNpXhE_vdqaS
SheetName: JC_Apr2026
BillTabName: Billing
CashTabName: Payments
```

### Row 2: Branch Workshop
```
ClientCode: WS002
Client: Branch Workshop
WS: North Branch
Prefix: WS-APR
DmsPrefix: DMS-APR
Code: 789012
SheetID: 
SheetName: JC_Apr2026
BillTabName: Billing_North
CashTabName: Payments_North
```

---

## Monthly Update Process

### 1. Update Prefixes
- Change `Prefix` from WS-APR to WS-MAY (for May)
- Change `DmsPrefix` from DMS-APR to DMS-MAY
- This affects new JC number generation

### 2. Update SheetName
- Change `SheetName` from JC_Apr2026 to JC_May2026
- GAS will automatically create new tab with headers
- Old data remains in previous month's tab

### 3. Verify Tab Names
- Ensure `BillTabName` and `CashTabName` point to correct tabs
- These usually don't change monthly
- Verify tabs exist in WS_Master_Sheet

---

## Validation Rules

### Required Fields
- ClientCode, Client, WS, Prefix, DmsPrefix, Code, SheetName, BillTabName, CashTabName are mandatory
- SheetID is optional (only needed for separate client sheets)

### Data Format
- ClientCode: No spaces, alphanumeric only
- Prefix/DmsPrefix: Format: PREFIX-MMM (e.g., WS-APR)
- Code: 6-digit number
- SheetID: Valid Google Sheet ID if provided

### Uniqueness
- ClientCode must be unique across all rows
- No duplicate ClientCode values allowed

---

## Common Configurations

### Single Workshop Setup
```
ClientCode: WS001
Client: My Workshop
WS: Main Location
Prefix: WS-APR
DmsPrefix: DMS-APR
Code: 123456
SheetID: 
SheetName: JC_Apr2026
BillTabName: Billing
CashTabName: Payments
```

### Multi-Workshop Setup
```
ClientCode: WS001
Client: Downtown Workshop
WS: Downtown
Prefix: DT-APR
DmsPrefix: DMS-DT-APR
Code: 111111
SheetName: JC_Apr2026
BillTabName: Billing_DT
CashTabName: Payments_DT

ClientCode: WS002
Client: North Workshop
WS: North
Prefix: NT-APR
DmsPrefix: DMS-NT-APR
Code: 222222
SheetName: JC_Apr2026
BillTabName: Billing_NT
CashTabName: Payments_NT
```

---

## Integration Points

### Android App
- Uses `Code` for registration validation
- Uses `Prefix` for JC number generation
- Uses `SheetName` for data operations
- Uses `ClientCode` for data filtering

### Web Portals
- EDP Portal uses `BillTabName` for billing data
- Cashier Portal uses `CashTabName` for payment data
- Both use `ClientCode` for data segregation

### Google Apps Script
- Reads all configuration values during operations
- Validates ClientCode for user access
- Routes data to correct tabs based on configuration

---

## Troubleshooting

### Common Issues

| Problem | Cause | Solution |
|---------|--------|---------|
| "Invalid App Code" | Code doesn't match AppConfig | Verify Code column value exactly |
| JC not saving | SheetName doesn't exist | Check SheetName spelling, create tab if needed |
| Portal access denied | BillTabName/CashTabName wrong | Verify tab names exist in WS_Master_Sheet |
| Wrong JC prefix | Prefix not updated monthly | Update Prefix and DmsPrefix for new month |
| Data mixing | ClientCode not unique | Ensure each client has unique ClientCode |

### Validation Checklist

Before saving AppConfig changes:

1. [ ] ClientCode is unique
2. [ ] Prefix format is correct (PREFIX-MMM)
3. [ ] DmsPrefix format matches Prefix pattern
4. [ ] Code is 6-digit number
5. [ ] SheetName follows JC_MMMYYYY format
6. [ ] BillTabName and CashTabName tabs exist
7. [ ] SheetID is valid (if provided)

---

## Best Practices

### Security
- Change registration codes quarterly
- Don't share codes via unsecure channels
- Monitor for unauthorized registration attempts

### Maintenance
- Update prefixes on 1st of each month
- Create new monthly JC tabs proactively
- Review ClientCode assignments monthly

### Documentation
- Keep record of monthly changes
- Document any special configurations
- Maintain backup of AppConfig

---

*Last updated: April 2026*
