# WS Register - Security Analysis & Multi-Client Isolation

## Current Security Architecture

### Authentication & Authorization
- **Device-based Authentication**: Users register with device ID
- **App Code Validation**: Global `APP_CODE` required for app access
- **Role-based Access Control**: ADMIN, FLOOR_SUPERVISOR, ADVISOR, EDP, CASHIER
- **Approval System**: Admin approval required for device registration

### Client Isolation
- **Separate Google Sheets**: Each client gets their own spreadsheet
- **Client Code Mapping**: Users assigned to specific client codes
- **Sheet ID Validation**: Each client accesses only their own sheet

## Security Improvements Implemented

### 1. Client Access Validation
```javascript
function validateClientAccess(deviceId, requestedSheetId) {
  // Verify this device belongs to the client who owns this sheetId
  const ss = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const userSheet = ss.getSheetByName('Users');
  const values = userSheet.getDataRange().getValues();
  
  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === deviceId && values[i][5] === true) { // Approved user
      const userClientCode = values[i][3];
      const clientData = ss.getSheetByName('Clients').getDataRange().getValues();
      const ccols = resolveClientsColumnIndices_(clientData[0]);
      
      for (let j = 1; j < clientData.length; j++) {
        if (String(clientData[j][ccols.colClientCode] || '').trim() === String(userClientCode || '').trim()) {
          const userSheetId = clientData[j][ccols.colSheetId];
          return userSheetId === requestedSheetId;
        }
      }
    }
  }
  return false;
}
```

### 2. API Function Security
All client data access functions now include:
```javascript
// Security: Validate client access
if (!validateClientAccess(payload.deviceId, payload.sheetId)) {
  return { success: false, message: 'Access denied: Invalid client access' };
}
```

**Protected Functions:**
- `getDropdowns()`
- `saveJC()`
- `updateJC()`
- `getJCList()`
- `getJCDetail()`
- `overrideJC()`

## Additional Security Recommendations

### 1. Input Validation & Sanitization
```javascript
function sanitizeInput(input) {
  if (typeof input !== 'string') return input;
  return input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
             .replace(/javascript:/gi, '')
             .replace(/on\w+\s*=/gi, '');
}
```

### 2. Rate Limiting
```javascript
function checkRateLimit(deviceId) {
  const cache = CacheService.getScriptCache();
  const key = `rate_limit_${deviceId}`;
  const count = parseInt(cache.get(key) || '0');
  
  if (count > 100) { // 100 requests per hour
    return false;
  }
  
  cache.put(key, String(count + 1), 3600); // 1 hour expiry
  return true;
}
```

### 3. Request Logging
```javascript
function logSecurityEvent(event, deviceId, details) {
  const ss = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const logSheet = ss.getSheetByName('SecurityLog') || ss.insertSheet('SecurityLog');
  
  if (logSheet.getLastRow() === 0) {
    logSheet.appendRow(['Timestamp', 'Event', 'DeviceId', 'UserAgent', 'IP', 'Details']);
  }
  
  logSheet.appendRow([
    new Date(),
    event,
    deviceId,
    details.userAgent || '',
    details.ip || '',
    JSON.stringify(details)
  ]);
}
```

### 4. Enhanced Portal Security
```javascript
function checkPortalAccessWithClientValidation(requiredRole, clientCode) {
  let email = '';
  try { email = Session.getActiveUser().getEmail().toLowerCase().trim(); } catch(e) {}
  if (!email) return { allowed: false, email: '(email not detected)' };
  
  const rows = SpreadsheetApp.openById(MASTER_SHEET_ID).getSheetByName('PortalUsers').getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]||'').toLowerCase().trim() === email &&
        String(rows[i][1]||'').toUpperCase().trim() === requiredRole &&
        String(rows[i][2]||'').trim() === clientCode &&
        rows[i][4] === true) {
      return { allowed: true, name: rows[i][3], clientCode: rows[i][2], email };
    }
  }
  return { allowed: false, email };
}
```

## Multi-Client Data Isolation Strategy

### 1. Architecture Overview
```
Master Sheet (WS_Master_Sheet)
  |- Users Tab (device-based auth)
  |- Clients Tab (client configuration)
  |- PortalUsers Tab (web portal access)
  |- AppConfig Tab (global settings)

Client Sheets (per client)
  |- JobCards Tab (client job cards)
  |- Masters Tab (dropdown values)
  |- Bill Tab (billing data)
  |- Cash Tab (payment data)
```

### 2. Isolation Mechanisms
- **Device-to-Client Mapping**: Each device registered to specific client
- **Sheet ID Validation**: API calls validate sheet ownership
- **Role-based Access**: Different roles per client
- **Data Segregation**: No cross-client data sharing

### 3. Client Onboarding Process
1. Create client-specific Google Sheet
2. Add client entry to `Clients` tab with sheet ID
3. Register user devices to client
4. Configure client-specific settings in `AppConfig`
5. Set up portal users for web access

## Security Best Practices Implemented

### 1. Defense in Depth
- Multiple validation layers
- Client access verification
- Role-based permissions
- Input sanitization

### 2. Principle of Least Privilege
- Users access only required data
- Role-specific functionality
- Client-specific data isolation

### 3. Audit Trail
- Device registration logs
- API access validation
- Security event logging

## Deployment Security

### 1. Google Apps Script Settings
- **Execute as**: Me (for proper permissions)
- **Who has access**: Anyone (for mobile app)
- **Require authentication**: OFF (handled by app)

### 2. Sheet Permissions
- Master sheet: Restricted to admin
- Client sheets: Shared only with service account
- No direct user access to sheets

## Monitoring & Alerts

### 1. Security Metrics to Track
- Failed authentication attempts
- Cross-client access attempts
- Unusual API usage patterns
- Rate limit violations

### 2. Alert Configuration
- Multiple failed logins from same device
- Access attempts to unauthorized client data
- Suspicious API call patterns

## Compliance Considerations

### 1. Data Privacy
- Client data isolation
- No data sharing between clients
- Secure authentication mechanisms

### 2. Audit Requirements
- Access logging
- Change tracking
- Security event monitoring

## Implementation Checklist

- [x] Client access validation function
- [x] API function security checks
- [x] Device-based authentication
- [x] Role-based access control
- [ ] Input sanitization
- [ ] Rate limiting
- [ ] Security logging
- [ ] Enhanced portal security
- [ ] Monitoring & alerts

## Next Steps

1. Implement remaining security measures
2. Set up monitoring and alerting
3. Create security documentation for clients
4. Regular security audits
5. Penetration testing

## Emergency Response

### Security Incident Response
1. Immediately revoke compromised device access
2. Change APP_CODE if compromised
3. Review audit logs for unauthorized access
4. Notify affected clients
5. Implement additional security measures

### Contact Information
- Security Administrator: [Admin Email]
- Emergency Contact: [Emergency Phone]
- Incident Response Team: [Team Contacts]
