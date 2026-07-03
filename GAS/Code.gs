// -
// WS Register - Code.gs  (cleaned & fixed)
// -

const MASTER_SHEET_ID = '1x1ndJ2ON0BJegmcJZd3mfhCjBFytowqjNRASTPpRdDo';

// -
// ROUTING
// -

function doPost(e) {
  let data = {};
  try {
    if (e.postData && e.postData.contents) {
      data = JSON.parse(e.postData.contents);
    } else if (e.parameter && e.parameter.payload) {
      data = JSON.parse(decodeURIComponent(e.parameter.payload));
    } else {
      data = e.parameter || {};
    }

    const deviceId = data.deviceId;
    const action   = data.action;

    if (deviceId && !checkRateLimit(deviceId)) {
      logSecurityEvent('RATE_LIMIT_EXCEEDED', deviceId, { action });
      return json({ success: false, message: 'Rate limit exceeded. Please try again later.' });
    }

    // FIX: Only log INVALID_REQUEST when BOTH are missing, not just one
    if (!action && !deviceId) {
      logSecurityEvent('INVALID_REQUEST', deviceId, { action });
    }

    if (action === 'authUser')       return authUser(data);
    if (action === 'getDropdowns')   return json(getDropdowns(data));
    if (action === 'saveJC')         return json(saveJC(data));
    if (action === 'updateJC')       return json(updateJC(data));
    if (action === 'getJCList')      return json(getJCList(data));
    if (action === 'getJCDetail')    return json(getJCDetail(data));
    if (action === 'overrideJC')     return json(overrideJC(data));
    if (action === 'submitJobCard')  return submitJobCard(data);
    if (action === 'getEDPList')     return json(getEDPJCList(data));
    if (action === 'submitBilling')  return json(submitBilling(data));
    if (action === 'getCashierList') return json(getCashierJCList(data));
    if (action === 'submitPayment')  return json(submitPayment(data));
    if (action === 'getDashboardData') return json(getDashboardDataAndroid(data));
    if (action === 'cancelJobCard')    return json(cancelJobCard(data));
    if (action === 'loadConfiguration') return json(loadConfiguration_(data));

    logSecurityEvent('INVALID_ACTION', deviceId, { action });
    return json({ success: false, message: 'Invalid action', receivedAction: action });
  } catch (err) {
    logSecurityEvent('SYSTEM_ERROR', data && data.deviceId, { error: err.toString(), action: data && data.action });
    return json({ success: false, message: err.toString() });
  }
}

function doGet(e) {
  try {
    const page = (e && e.parameter && e.parameter.page) ? e.parameter.page : '';
   if (page === 'edp')     return serveEDPPortal(e);
    if (page === 'cashier') return serveCashierPortal(e);
    if (page === 'dashboard') {
      const t = (e && e.parameter && e.parameter.t) ? e.parameter.t : '';
      const role = (e && e.parameter && e.parameter.role) ? e.parameter.role.toUpperCase() : '';
      if (!['ADMIN','MANAGER'].includes(role)) return accessDeniedPage('', 'ROLE_NOT_ALLOWED');
      const session = validateSession_(t, role);
      if (!session) return serveLoginPage_('EDP');
      return serveDashboardPage_(e);
    }
    if (page === 'refresh') return handleManualRefresh_(e);
    return serveHomePage();
  } catch (err) {
    return HtmlService.createHtmlOutput(
      '<h3 style="font-family:sans-serif;color:#A32D2D;padding:40px">Error: ' + err.toString() + '</h3>'
    ).setTitle('Error');
  }
}

// -
// CONFIG HELPERS
// -

/**
 * Purpose: Resolves a ClientCode given an AppCode.
 * Inputs: appCode
 * Outputs: ClientCode or null
 * Backward compatibility: Single source of truth for AppCode resolution. Reads AppConfig strictly by header.
 */
function resolveClientByAppCode(appCode) {
  if (!appCode) return null;
  const ss = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const sheet = ss.getSheetByName('AppConfig');
  if (!sheet) return null;
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return null;

  const headers = values[0];
  let clientCol = -1, appCodeCol = -1;
  for (let i = 0; i < headers.length; i++) {
    const h = String(headers[i]).trim();
    if (h === 'ClientCode') clientCol = i;
    if (h === 'AppCode') appCodeCol = i;
  }
  
  if (clientCol === -1 || appCodeCol === -1) {
    throw new Error('Configuration Error: Missing mandatory columns in AppConfig sheet (ClientCode, AppCode).');
  }

  let matchCount = 0;
  let matchedClientCode = null;

  for (let i = 1; i < values.length; i++) {
    const sheetAppCode = String(values[i][appCodeCol] || '').trim();
    if (sheetAppCode === String(appCode).trim()) {
      matchCount++;
      matchedClientCode = String(values[i][clientCol] || '').trim();
    }
  }

  if (matchCount > 1) {
    throw new Error('DuplicateAppCodeError');
  }

  return matchedClientCode;
}
function getClientTabNames(clientCode) {
  const data = SpreadsheetApp.openById(MASTER_SHEET_ID).getSheetByName('AppConfig').getDataRange().getValues();
  // FIX: cashTabName default was 'cash' (lowercase) - changed to 'Cash' to match ensureCashTab_ header
  let billTabName = 'Bill', cashTabName = 'Cash', ledgerTabName = 'PaymentLedger';
  for (let i = 1; i < data.length; i++) {
    const key = String(data[i][0] || '').trim();
    const val = String(data[i][1] || '').trim();
    if (key === 'BillTabName_'   + clientCode && val) billTabName   = val;
    if (key === 'CashTabName_'   + clientCode && val) cashTabName   = val;
    if (key === 'LedgerTabName_' + clientCode && val) ledgerTabName = val;
    if (key === 'BillTabName'    && val && billTabName   === 'Bill')          billTabName   = val;
    if (key === 'CashTabName'    && val && cashTabName   === 'Cash')          cashTabName   = val;
    if (key === 'LedgerTabName'  && val && ledgerTabName === 'PaymentLedger') ledgerTabName = val;
  }
  return { billTabName, cashTabName, ledgerTabName };
}

function resolveClientsColumnIndices_(headerRow) {
  const hdr  = headerRow.map(h => String(h || '').replace(/\\s+/g, '').toLowerCase());
  const find = (aliases, fallback) => {
    for (const a of aliases) {
      const j = hdr.indexOf(a.replace(/\\s+/g, '').toLowerCase());
      if (j !== -1) return j;
    }
    return fallback;
  };
  return {
    colClientCode: find(['clientcode'], 0),
    colClientName: find(['clientname'], 1),
    colSheetId:    find(['currentsheetid', 'sheetid', 'spreadsheetid', 'googlesheetid'], 4),
    colPrefix:     find(['prefix', 'jcprefix', 'jobcardprefix', 'jcnoprefix', 'jcprefixcode'], -1),
    colDmsPrefix:  find(['dmsprefix', 'dms_prefix', 'dmsjcprefix'], -1)
  };
}

function getClientSS_(clientCode) {
  const ss         = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const clientData = ss.getSheetByName('Clients').getDataRange().getValues();
  const ccols      = resolveClientsColumnIndices_(clientData[0]);
  for (let i = 1; i < clientData.length; i++) {
    if (String(clientData[i][ccols.colClientCode] || '').trim() === String(clientCode || '').trim()) {
      const sheetId = String(clientData[i][ccols.colSheetId] || '').trim();
      if (!sheetId) return null;
      return SpreadsheetApp.openById(sheetId);
    }
  }
  return null;
}

function getClientPrefixes_(clientCode) {
  const data    = SpreadsheetApp.openById(MASTER_SHEET_ID).getSheetByName('Clients').getDataRange().getValues();
  const headers = data[0];
const trimmed = headers.map(h => String(h || '').trim());
  const idx = {
    code:       trimmed.indexOf('ClientCode'),
    inv:        trimmed.indexOf('InvoicePrefix'),
    receipt:    trimmed.indexOf('ReceiptPrefix'),
    gatePass:   trimmed.indexOf('GatePassPrefix'),
    ownerEmail: trimmed.indexOf('OwnerEmail')
  };
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idx.code]).trim() === String(clientCode).trim()) {
      const lastRcptIdx = trimmed.indexOf('LastRcptNo');
      return {
        invoicePrefix:  data[i][idx.inv]        || 'INV',
        receiptPrefix:  idx.receipt   >= 0 ? (data[i][idx.receipt]   || 'RCP') : 'RCP',
        gatePassPrefix: idx.gatePass  >= 0 ? (data[i][idx.gatePass]  || 'GP')  : 'GP',
        ownerEmail:     idx.ownerEmail >= 0 ? (data[i][idx.ownerEmail] || '')   : '',
        lastRcptNo:     lastRcptIdx   >= 0 ? (String(data[i][lastRcptIdx] || '')) : ''
      };
    }
  }
  return { invoicePrefix: 'INV', receiptPrefix: 'RCP', gatePassPrefix: 'GP', ownerEmail: '', lastRcptNo: '' };
}
function getCachedMOPList_(clientCode, sessionToken, role) {
  const cache  = CacheService.getScriptCache();
  const key    = 'mop_' + clientCode;

  const cached = cache.get(key);
  if (cached) {
    try { return JSON.parse(cached); } catch(e) {}
  }

  const masters = getPortalMasters(sessionToken, role);

  if (masters.success && masters.mopList && masters.mopList.length) {
    cache.put(key, JSON.stringify(masters.mopList), 3600); // 1 hour
    return masters.mopList;
  }

  return [];
}
// -
// GET MOP FROM CLIENT MASTERS (REAL SOURCE)
// -
function getPortalMasters(sessionToken, role) {
  const session = validateSession_(sessionToken, role);
  if (!session) return { success: false, message: 'SESSION_EXPIRED' };

  const clientSS = getClientSS_(session.clientCode);
  if (!clientSS) return { success: false, message: 'CLIENT_NOT_FOUND' };

  const ms = clientSS.getSheetByName('Masters');
  if (!ms) return { success: false, message: 'MASTERS_NOT_FOUND' };

  const data = ms.getDataRange().getValues();
  if (!data || data.length < 2) {
    return { success: false, message: 'NO_MASTER_DATA' };
  }

  // normalize headers
  const norm = s => String(s || '').replace(/\\s+/g,'').toLowerCase();
  const headers = data[0].map(h => norm(h));

  // - IMPORTANT: match YOUR sheet column
const mopCol = headers.findIndex(h =>
  ['paymentmode','modeofpayment','payment mode','mop'].includes(h)
);

// - fallback to column B (index 1) because your sheet uses \"Payment Mode\"
if (mopCol === -1) {
  return { success: false, message: 'PAYMENT_MODE_COLUMN_NOT_FOUND' };
}
const finalCol = mopCol;

const set = new Set();

data.slice(1).forEach(r => {
  const val = String(r[finalCol] || '').trim();
  if (val) set.add(val);
});

const mopList = Array.from(set);

// - safety: never return empty
if (!mopList.length) {
  return { success: false, message: 'NO_PAYMENT_MODES_FOUND' };
}

return { success: true, mopList };
} // - CLOSE FUNCTION

// -
// PURE HELPERS
// -

// FIX: safeNum_ centralised here - was duplicated and scattered
function safeNum_(val) {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(String(val).replace(/[^0-9.-]+/g, ''));
  return isNaN(n) ? 0 : n;
}
function parseIndianDate_(str) {
  if (typeof str === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + str * 86400000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (!str) return null;
  // Native Date object passed directly (from getDataRange().getValues())
  if (str instanceof Date) return isNaN(str.getTime()) ? null : str;
  const s = String(str).trim();
  if (!s) return null;
  // dd-MM-yyyy  e.g. 21-04-2026
  const p = s.split('-');
  if (p.length === 3 && p[0].length <= 2 && p[1].length === 2 && p[2].length === 4) {
    const d = new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]));
    return isNaN(d.getTime()) ? null : d;
  }
  // d-MMM-yy  e.g. 1-Apr-26 (Google Sheets text export of Date)
  const months = {Jan:0,Feb:1,Mar:2,Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11};
  if (p.length === 3 && isNaN(Number(p[1])) && months[p[1]] !== undefined) {
    const yr = Number(p[2]) < 100 ? 2000 + Number(p[2]) : Number(p[2]);
    const d = new Date(yr, months[p[1]], Number(p[0]));
    return isNaN(d.getTime()) ? null : d;
  }
  // ISO yyyy-MM-dd or JS Date string fallback
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}



function formatDateIndian(dateVal) {
  if (!dateVal) return '';
  const d = parseIndianDate_(dateVal);
  if (!d || isNaN(d.getTime())) return String(dateVal);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd-MM-yyyy');
}

function formatDate(date) {
  const d = new Date(date);
  return String(d.getDate()).padStart(2, '0') + String(d.getMonth() + 1).padStart(2, '0') + String(d.getFullYear()).slice(2);
}

function formatDateYmd_(date) {
  const d = new Date(date);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function truthyCell_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 'True'; }

function legacySheetStatusToJcStatus_(s) {
  const u = String(s || '').trim().toUpperCase();
  if (!u || u === 'NEW' || u === 'OPEN') return 'INTAKE_OPEN';
  if (u.includes('CLOSE')) return 'JC_CLOSED';
  return u || 'INTAKE_OPEN';
}

function normalizeModernJcStatus_(s) {
  const u = String(s || '').trim().toUpperCase();
  if (u === 'OPEN')   return 'INTAKE_OPEN';
  if (u === 'CLOSED') return 'JC_CLOSED';
  // Pass through new GAS-set statuses unchanged
  if (['BILLED','PARTIAL_PAID','PAID','DELIVERED','DELIVERED_UNPAID'].includes(u)) return u;
  return u || 'INTAKE_OPEN';
}

function findHeaderColumnIndex_(headers, candidates) {
  const trimmed = headers.map(h => String(h || '').trim());
  for (const c of candidates) { const j = trimmed.indexOf(c); if (j !== -1) return j; }
  const norm  = s => String(s || '').replace(/\\s+/g, '').toLowerCase();
  const nTrim = trimmed.map(norm);
  for (const c of candidates) { const k = nTrim.indexOf(norm(c)); if (k !== -1) return k; }
  return -1;
}

function getUserByDeviceId_(deviceId) {
  if (!deviceId) return null;
  const ss = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const users = ss.getSheetByName('Users').getDataRange().getValues();
  if (users.length < 2) return null;
  const headers = users[0].map(h => String(h || '').trim().toLowerCase());
  
  const colDeviceId   = headers.indexOf('deviceid');
  const colClientCode = headers.findIndex(h => h === 'clientcode');
  const colStatus     = headers.findIndex(h => h === 'status');
  const colIsActive   = headers.findIndex(h => h === 'isactive');
  const colRole       = headers.findIndex(h => h === 'role');
  const colName       = headers.findIndex(h => h === 'username' || h === 'name');
  const colMobile     = headers.findIndex(h => h === 'mobile');
  const colLocation   = headers.findIndex(h => h === 'location');

  for (let i = 1; i < users.length; i++) {
    const row = users[i];
    if (String(row[colDeviceId === -1 ? 0 : colDeviceId]) !== String(deviceId)) continue;
    
    const isActiveVal = colIsActive !== -1 ? row[colIsActive] : row[5];
    const isActive = (isActiveVal === true || String(isActiveVal).toUpperCase() === 'TRUE');
    
    let isApproved = true;
    if (colStatus !== -1) {
      isApproved = String(row[colStatus]).toUpperCase().trim() === 'APPROVED';
    } else {
      isApproved = isActive; // Legacy fallback
    }

    return {
      deviceId:   String(row[colDeviceId   === -1 ? 0 : colDeviceId]),
      name:       String(row[colName       === -1 ? 1 : colName]),
      mobile:     String(row[colMobile     === -1 ? 2 : colMobile]),
      clientCode: String(row[colClientCode === -1 ? 3 : colClientCode]).trim(),
      location:   String(row[colLocation   === -1 ? 4 : colLocation]).trim(),
      isActive:   isActive,
      isApproved: isApproved,
      role:       String(row[colRole       === -1 ? 6 : colRole]).toUpperCase().trim() || 'ADVISOR',
      rawRow:     row
    };
  }
  return null;
}

function getClientCodeFromDevice(deviceId) {
  const user = getUserByDeviceId_(deviceId);
  return (user && user.isActive && user.isApproved) ? user.clientCode : null;
}

function getNextReceiptNo_(clientCode, ledger, ledgerHdrs, prefix) {
  try {
    const rows   = ledger.getDataRange().getValues();
    const rNoCol = ledgerHdrs.indexOf('ReceiptNo');

    // Build set of all existing receipt nos for duplicate check
    const existingSet = new Set();
    if (rNoCol !== -1 && rows.length > 1) {
      rows.slice(1).forEach(row => {
        const v = String(row[rNoCol] || '').trim();
        if (v) existingSet.add(v);
      });
    }

    // Step 1: Find max sequence from ledger for this prefix
    let maxSeq = 0;
    existingSet.forEach(v => {
      if (!v.startsWith(prefix)) return;
      const num = parseInt(v.slice(prefix.length), 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    });

    // Step 2: Fallback to LastRcptNo in Clients sheet if ledger has nothing
    if (maxSeq === 0) {
      try {
        const ss         = SpreadsheetApp.openById(MASTER_SHEET_ID);
        const clientData = ss.getSheetByName('Clients').getDataRange().getValues();
        const hdrs       = clientData[0];
        const codeCol    = hdrs.indexOf('ClientCode');
        const lastCol    = hdrs.indexOf('LastRcptNo');
        if (codeCol !== -1 && lastCol !== -1) {
          for (let i = 1; i < clientData.length; i++) {
            if (String(clientData[i][codeCol]).trim() === String(clientCode).trim()) {
              const lastVal = String(clientData[i][lastCol] || '').trim();
              if (lastVal && lastVal.startsWith(prefix)) {
                const num = parseInt(lastVal.slice(prefix.length), 10);
                if (!isNaN(num)) maxSeq = num;
              }
              break;
            }
          }
        }
      } catch(fe) { /* ignore fallback error */ }
    }

    // Step 3: Generate next, loop until no duplicate
    let candidate;
    let attempts = 0;
    do {
      maxSeq++;
      candidate = prefix + String(maxSeq).padStart(4, '0');
      attempts++;
    } while (existingSet.has(candidate) && attempts < 1000);

    // Step 4: Update LastRcptNo in Clients sheet
    try {
      const ss         = SpreadsheetApp.openById(MASTER_SHEET_ID);
      const clientSheet = ss.getSheetByName('Clients');
      const clientData  = clientSheet.getDataRange().getValues();
      const hdrs        = clientData[0];
      const codeCol     = hdrs.indexOf('ClientCode');
      let   lastCol     = hdrs.indexOf('LastRcptNo');
      if (lastCol === -1) {
        lastCol = hdrs.length;
        clientSheet.getRange(1, lastCol + 1).setValue('LastRcptNo').setFontWeight('bold');
      }
      if (codeCol !== -1) {
        for (let i = 1; i < clientData.length; i++) {
          if (String(clientData[i][codeCol]).trim() === String(clientCode).trim()) {
            clientSheet.getRange(i + 1, lastCol + 1).setValue(candidate);
            break;
          }
        }
      }
    } catch(ue) { /* ignore update error */ }

    return candidate;
  } catch (e) {
    return prefix + '0001';
  }
}

// -
// SECURITY
// -

function validateClientAccess(deviceId, requestedSheetId) {
  if (!deviceId || !requestedSheetId) throw new Error("Access denied: Missing deviceId (" + deviceId + ") or requestedSheetId (" + requestedSheetId + ")");
  const user = getUserByDeviceId_(deviceId);
  if (!user) throw new Error("Access denied: User not found for device: " + deviceId);
  if (!user.isActive) throw new Error("Access denied: User is not active");
  if (!user.isApproved) throw new Error("Access denied: User is not approved");
  
  const ss      = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const clients = ss.getSheetByName('Clients').getDataRange().getValues();
  const ccols   = resolveClientsColumnIndices_(clients[0]);
  
  for (let j = 1; j < clients.length; j++) {
    if (String(clients[j][ccols.colClientCode] || '').trim() === user.clientCode) {
      if (String(clients[j][ccols.colSheetId] || '').trim() === String(requestedSheetId).trim()) {
         return true;
      } else {
         throw new Error("Access denied: Sheet mismatch. User's client=" + user.clientCode + " requested=" + requestedSheetId);
      }
    }
  }
  throw new Error("Access denied: Client code " + user.clientCode + " not found in Clients sheet");
}

function checkPortalAccess(requiredRole) {
  // Email detection is UNRELIABLE in GAS for Workspace accounts
  // We use token-based auth instead - token is passed from frontend
  // This function is now only called with a token parameter
  // See checkPortalAccessByToken_ below
  
  // Fallback: try email if available
  let email = '';
  try { email = Session.getActiveUser().getEmail(); } catch(e) {}
  email = (email || '').toLowerCase().trim();
  
  if (email) {
    // Email detected - use normal email check
    return checkPortalAccessByEmail_(email, requiredRole);
  }
  
  // Email not detected - return token-required signal
  return { allowed: false, email: '', reason: 'TOKEN_REQUIRED' };
}

function checkPortalAccessByEmail_(email, requiredRole) {
  const ss      = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const rows    = ss.getSheetByName('PortalUsers').getDataRange().getValues();
  const clients = ss.getSheetByName('Clients').getDataRange().getValues();
  const ccols   = resolveClientsColumnIndices_(clients[0]);

  const hdrs      = rows[0].map(h => String(h||'').trim().toLowerCase()); // <-- use hdrs
  const colEmail  = hdrs.indexOf('email');
  const colRole   = hdrs.indexOf('role');
  const colClient = hdrs.indexOf('clientcode');
  const colName   = hdrs.indexOf('name');
  // FIX: was 'headers.findIndex' - headers is undefined, must be hdrs
  const colActive = hdrs.findIndex(h => h === 'isactive');

  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][colEmail]||'').toLowerCase().trim() !== email) continue;
    if (String(rows[i][colRole]||'').toUpperCase().trim() !== requiredRole.toUpperCase()) continue;
    const isActive = rows[i][colActive];
    if (isActive !== true && String(isActive).toUpperCase().trim() !== 'TRUE') continue;

    const clientCode = String(rows[i][colClient]||'').trim();
    const name       = String(rows[i][colName]||'').trim() || email;
    let clientName = clientCode, location = '';
    for (let j = 1; j < clients.length; j++) {
      if (String(clients[j][ccols.colClientCode]||'').trim() === clientCode) {
        clientName = String(clients[j][ccols.colClientName]||'').trim() || clientCode;
        location   = String(clients[j][2]||'').trim();
        break;
      }
    }
    logSecurityEvent('ACCESS_GRANTED_EMAIL', email, { role: requiredRole, clientCode });
    return { allowed: true, name, clientCode, clientName, location, email };
  }
  logSecurityEvent('BLOCKED_NOT_AUTHORISED', email, { email, requiredRole });
  return { allowed: false, email, reason: 'NOT_AUTHORISED' };
}

// Called from frontend via google.script.run
function checkPortalAccessByToken(token, requiredRole) {
  if (!token || String(token).trim().length < 8) {
    logSecurityEvent('BLOCKED_INVALID_TOKEN', '', { requiredRole });
    return { allowed: false, reason: 'INVALID_TOKEN' };
  }

  const ss      = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const rows    = ss.getSheetByName('PortalUsers').getDataRange().getValues();
  const clients = ss.getSheetByName('Clients').getDataRange().getValues();
  const ccols   = resolveClientsColumnIndices_(clients[0]);

  const hdrs      = rows[0].map(h => String(h||'').trim().toLowerCase());
  const colEmail  = hdrs.indexOf('email');
  const colRole   = hdrs.indexOf('role');
  const colClient = hdrs.indexOf('clientcode');
  const colName   = hdrs.indexOf('name');
  // FIX: was 'headers.findIndex' - undefined variable
  const colActive = hdrs.findIndex(h => h === 'isactive');
  const colToken  = hdrs.findIndex(h => h === 'portal_token');

  if (colToken === -1) {
    logSecurityEvent('BLOCKED_NO_TOKEN_COLUMN', '', {});
    return { allowed: false, reason: 'CONFIG_ERROR' };
  }

  const tokenClean = String(token).trim();

  for (let i = 1; i < rows.length; i++) {
    const rowToken = String(rows[i][colToken]||'').trim();
    if (!rowToken || rowToken !== tokenClean) continue;

    const rowRole = String(rows[i][colRole]||'').toUpperCase().trim();
    if (rowRole !== requiredRole.toUpperCase().trim()) {
      logSecurityEvent('BLOCKED_WRONG_ROLE', tokenClean, { requiredRole, actualRole: rowRole });
      return { allowed: false, reason: 'WRONG_ROLE' };
    }

    const isActive = rows[i][colActive];
    if (isActive !== true && String(isActive).toUpperCase().trim() !== 'TRUE') {
      logSecurityEvent('BLOCKED_INACTIVE_TOKEN', tokenClean, { requiredRole });
      return { allowed: false, reason: 'INACTIVE' };
    }

    const email      = String(rows[i][colEmail]  ||'').trim();
    const clientCode = String(rows[i][colClient] ||'').trim();
    const name       = String(rows[i][colName]   ||'').trim() || email;
    let clientName = clientCode, location = '';
    for (let j = 1; j < clients.length; j++) {
      if (String(clients[j][ccols.colClientCode]||'').trim() === clientCode) {
        clientName = String(clients[j][ccols.colClientName]||'').trim() || clientCode;
        location   = String(clients[j][2]||'').trim();
        break;
      }
    }
logSecurityEvent('ACCESS_GRANTED_TOKEN', email, { role: rowRole, clientCode });

// -
// CREATE SESSION (ADD THIS BLOCK)
// -
const sessionToken = token; // reuse portal token

const session = {
  sessionToken: sessionToken,
  name: name,
  email: email,
  role: rowRole,
  clientCode: clientCode,
  clientName: clientName,
  location: location,
  createdAt: new Date().getTime(),
  lastAccess: new Date().getTime()
};

const cache = CacheService.getScriptCache();

// -
// SINGLE LOGIN - CASHIER ONLY
// -
if (rowRole === 'CASHIER') {
  const userKey = 'active_sess_' + clientCode + '_' + email;

  const oldSessionToken = cache.get(userKey);

  if (oldSessionToken) {
    // remove old session
    cache.remove('sess_' + oldSessionToken);
  }

  // store new active session
  cache.put(userKey, sessionToken, 10800);
}

// store session
cache.put('sess_' + sessionToken, JSON.stringify(session), 10800);

// return sessionToken also
return {
  allowed: true,
  name,
  clientCode,
  clientName,
  location,
  email,
  sessionToken: sessionToken
};
  }

  logSecurityEvent('BLOCKED_TOKEN_NOT_FOUND', tokenClean, { requiredRole });
  return { allowed: false, reason: 'TOKEN_NOT_FOUND' };
}


function logSecurityEvent(event, deviceId, details) {
  const ALWAYS_LOG = ['LOGIN_SUCCESS','ACCESS_DENIED_PAGE','OTP_MAX_ATTEMPTS',
                      'RATE_LIMIT_EXCEEDED','SYSTEM_ERROR','BILLING_MOVE_ERROR'];
  if (!ALWAYS_LOG.includes(event) && Math.random() >= 0.1) return;
  try {
    const ss       = SpreadsheetApp.openById(MASTER_SHEET_ID);
    const logSheet = ss.getSheetByName('SecurityLog') || ss.insertSheet('SecurityLog');
    if (logSheet.getLastRow() === 0) {
      logSheet.appendRow(['Timestamp', 'Event', 'DeviceId', 'Details']);
      logSheet.getRange(1, 1, 1, 4).setFontWeight('bold');
      logSheet.setFrozenRows(1);
    }
    logSheet.appendRow([new Date(), event, deviceId || '', JSON.stringify(details)]);
  } catch (e) { /* fail silently */ }
}

function checkRateLimit(deviceId) {
  if (!deviceId) return true;
  const cache = CacheService.getScriptCache();
  const key   = 'rl_' + String(deviceId).replace(/[^a-z0-9]/gi, '_');
  const count = parseInt(cache.get(key) || '0');
  if (count >= 200) return false; // max 200 requests per minute
  cache.put(key, String(count + 1), 60);
  return true;
}
function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function sanitizeInput(input) {
  if (typeof input !== 'string') return input;
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
}

function accessDeniedPage(email, reason) {
  const displayEmail = email || 'Unknown';
  const isNoEmail    = !email || reason === 'EMAIL_NOT_DETECTED';
  const msg = isNoEmail
    ? 'Could not detect your Google account. Please sign in with an authorised account.'
    : 'Your email <b>' + displayEmail + '</b> is not authorised to access this portal.';

  logSecurityEvent('ACCESS_DENIED_PAGE', displayEmail, { reason: reason || 'NOT_IN_PORTAL_USERS' });

  return HtmlService.createHtmlOutput(`<!DOCTYPE html><html><head>
    <title>Access Denied</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body{font-family:Arial,sans-serif;background:#f5f5f5;display:flex;
           align-items:center;justify-content:center;min-height:100vh;margin:0}
      .box{background:white;border-radius:12px;padding:48px 40px;text-align:center;
           max-width:460px;width:90%;box-shadow:0 4px 20px rgba(0,0,0,.12);
           border-top:5px solid #A32D2D}
      h2{color:#A32D2D;font-size:22px;margin:16px 0 12px}
      p{color:#555;font-size:14px;line-height:1.6;margin-bottom:8px}
      .email{background:#ffeaea;border:1px solid #ffcdd2;border-radius:4px;
             padding:8px 14px;font-size:13px;color:#b71c1c;margin:14px 0;
             font-family:monospace;word-break:break-all;display:inline-block}
      a{color:#185FA5;font-size:13px}
    </style></head><body>
    <div class="box">
      <div style="font-size:48px">-</div>
      <h2>Access Denied</h2>
      <p>${msg}</p>
      ${!isNoEmail ? '<div class="email">' + displayEmail + '</div>' : ''}
      <p>Contact your administrator to get access.</p>
      <br>
      <a href="https://accounts.google.com/logout">Sign out and try a different account</a>
    </div>
    </body></html>`).setTitle('Access Denied');
}

/**
 * Purpose: Authenticate Android user or register a new one.
 * Inputs: { deviceId, name, mobile, appCode }
 * Outputs: { success, status, message, ...data }
 * Backward compatibility: Dynamically reads headers and gracefully supports 6-col legacy sheets.
 */
function authUser(data) {
  const ss        = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const userSheet = ss.getSheetByName('Users');
  if (!userSheet) return json({ success: false, message: 'Users sheet not found.' });

  const values    = userSheet.getDataRange().getValues();
  if (values.length === 0) return json({ success: false, message: 'Users sheet is empty.' });

  const { deviceId, name, mobile, appCode } = data;

  // 1 & 2. Validate AppCode and Resolve ClientCode
  let resolvedClientCode = null;
  try {
    resolvedClientCode = resolveClientByAppCode(appCode);
  } catch(e) {
    if (e.message === 'DuplicateAppCodeError') {
      logSecurityEvent('DUPLICATE_APP_CODE', deviceId, { appCode });
      return json({ success: false, message: 'Duplicate APP_CODE configuration detected. Contact Administrator.' });
    }
    return json({ success: false, message: e.message });
  }
  if (!resolvedClientCode) {
    return json({ success: false, message: 'Invalid App Access Code' });
  }

  // Find Headers
  const headers = values[0];
  const hmap = {};
  for (let i = 0; i < headers.length; i++) {
    hmap[String(headers[i]).trim()] = i;
  }

  const reqHeaders = ['DeviceId', 'UserName', 'Mobile', 'ClientCode'];
  for (let h of reqHeaders) {
    if (hmap[h] === undefined) {
      return json({ success: false, message: 'Configuration Error: Missing mandatory columns in Users sheet.' });
    }
  }

  // 3. Locate DeviceId
  let userRow = null;
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][hmap['DeviceId']] || '').trim() === String(deviceId).trim()) { 
      userRow = values[i]; 
      break; 
    }
  }

  // Registration Flow
  if (!userRow) {
    const newRow = [];
    for (let i = 0; i < headers.length; i++) newRow[i] = '';
    newRow[hmap['DeviceId']] = deviceId;
    newRow[hmap['UserName']] = name;
    newRow[hmap['Mobile']] = mobile;
    newRow[hmap['ClientCode']] = resolvedClientCode;
    
    if (hmap['Status'] !== undefined) newRow[hmap['Status']] = 'PENDING';
    if (hmap['RegisteredAt'] !== undefined) newRow[hmap['RegisteredAt']] = new Date();
    if (hmap['IsActive'] !== undefined) newRow[hmap['IsActive']] = true;

    userSheet.appendRow(newRow);
    return json({ success: true, status: 'PENDING', message: 'Your registration is awaiting administrator approval.' });
  }

  // Existing Login Flow
  // 4. Verify Users.ClientCode == resolved ClientCode
  const userClientCode = String(userRow[hmap['ClientCode']] || '').trim();
  if (userClientCode !== resolvedClientCode) {
    // 5. Mismatch return
    return json({ success: false, message: 'Invalid App Access Code' });
  }

  // 6. Evaluate IsActive
  if (hmap['IsActive'] !== undefined) {
    const isActiveVal = userRow[hmap['IsActive']];
    const isActiveStr = String(isActiveVal).toUpperCase().trim();
    if (isActiveStr !== '' && isActiveStr !== 'TRUE' && isActiveVal !== true) {
      return json({ success: false, message: 'Your account has been deactivated. Contact your administrator.' });
    }
  }

  // 7. Evaluate Status
  let status = 'APPROVED'; // default for legacy
  if (hmap['Status'] !== undefined) {
    const s = String(userRow[hmap['Status']] || '').toUpperCase().trim();
    if (s !== '') status = s;
  }

  if (status === 'PENDING') {
    return json({ success: true, status: 'PENDING', message: 'Your registration is awaiting administrator approval.' });
  }
  if (status === 'REJECTED') {
    return json({ success: false, message: 'Registration has been rejected.' });
  }
  if (status !== 'APPROVED') {
    return json({ success: false, message: 'Unknown status. Contact your administrator.' });
  }

  // 8. ONLY APPROVED + IsActive=TRUE get here
  const location = hmap['WSCode'] !== undefined ? userRow[hmap['WSCode']] : '';
  const role = hmap['Role'] !== undefined ? (userRow[hmap['Role']] || 'ADVISOR') : 'ADVISOR';

  const clientData = ss.getSheetByName('Clients').getDataRange().getValues();
  const ccols      = resolveClientsColumnIndices_(clientData[0]);
  let sheetId = null, clientName = null, cfgPrefix = 'JC', cfgDmsPrefix = 'DMS';

  for (let i = 1; i < clientData.length; i++) {
    const row = clientData[i];
    if (String(row[ccols.colClientCode] || '').trim() !== String(userClientCode || '').trim()) continue;
    sheetId    = row[ccols.colSheetId];
    clientName = row[ccols.colClientName];
    if (ccols.colPrefix    >= 0 && row[ccols.colPrefix])    cfgPrefix    = String(row[ccols.colPrefix]).trim()    || cfgPrefix;
    if (ccols.colDmsPrefix >= 0 && row[ccols.colDmsPrefix]) cfgDmsPrefix = String(row[ccols.colDmsPrefix]).trim() || cfgDmsPrefix;
    break;
  }
  if (!sheetId) return json({ success: false, message: 'Client mapping not found.' });

  const displayName = (clientName && String(clientName).trim()) ? String(clientName).trim() : String(userClientCode || '').trim();
  return json({
    success: true, status: 'APPROVED', advisorName: name, role, clientCode: userClientCode,
    config: {
      clientCode: userClientCode, sheetId: String(sheetId || '').trim(), sheetName: 'JobCards',
      location, clientName: displayName, prefix: cfgPrefix, dmsPrefix: cfgDmsPrefix
    }
  });
}


// -
// TAB AUTO-CREATE HELPERS
// -

function ensureBillTab_(clientSS, tabName) {
  let sheet = clientSS.getSheetByName(tabName);
  if (!sheet) {
    sheet = clientSS.insertSheet(tabName);
    const hdrs = [
      'JC No.', 'Party Name', 'Mobile', 'Vehicle Reg', 'Service Type', 'Model Name', 'Advisor',
      'Invoice No.', 'Inv. Date',
      'Oil (Rs.)', 'Parts (Rs.)', 'Labour (Rs.)', 'Accessories (Rs.)', 'Tax Rs.', 'Invoice (Rs.)',
      'BilledBy', 'BilledAt', 'Status'
    ];
    sheet.getRange(1, 1, 1, hdrs.length).setValues([hdrs]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureCashTab_(clientSS, tabName) {
  let sheet = clientSS.getSheetByName(tabName);
  if (!sheet) {
    sheet = clientSS.insertSheet(tabName);
    const hdrs = [
      'JC No.', 'Party Name', 'Mobile', 'Vehicle Reg', 'Service Type', 'Model Name',
      'Invoice (Rs.)', 'Total Due Rs.', 'Status'
    ];
    sheet.getRange(1, 1, 1, hdrs.length).setValues([hdrs]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// FIX: ensurePaymentLedger_ now includes GatePassNo and GatePassOnly in default headers
// so new clients don't need the ensureCol patch on first run
function ensurePaymentLedger_(clientSS, tabName) {
  let sheet = clientSS.getSheetByName(tabName);
  if (!sheet) {
    sheet = clientSS.insertSheet(tabName);
    const hdrs = [
      'JcNo', 'ClientCode', 'ReceiptNo', 'ReceiptDate', 'ReceiptRs', 'ModeOfPayment',
      'GatePassNo', 'GatePassDate', 'GatePassOnly', 'Remarks', 'CollectedBy', 'CollectedAt', 'Timestamp', 'Status'
    ];
    sheet.getRange(1, 1, 1, hdrs.length).setValues([hdrs]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureCashTabRow_(clientSS, clientCode, jcNo) {
  try {
    const tabs      = getClientTabNames(clientCode);
    const cashSheet = ensureCashTab_(clientSS, tabs.cashTabName);
    const rows      = cashSheet.getDataRange().getValues();
    const headers   = rows[0];
    const jcCol     = headers.findIndex(h => ['JC No.', 'JcNo'].includes(String(h).trim()));
    if (jcCol === -1) return;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][jcCol] || '').trim() === String(jcNo).trim()) return;
    }
    const newRow = headers.map(h => {
      if (['JC No.', 'JcNo'].includes(String(h).trim())) return jcNo;
      if (String(h).trim() === 'Total Due Rs.')          return 0;
      if (String(h).trim() === 'Invoice (Rs.)')          return 0;
      return '';
    });
    cashSheet.appendRow(newRow);
  } catch (e) {
    logSecurityEvent('CASH_ROW_ERROR', '', { error: e.toString(), jcNo, clientCode });
  }
}

function updateCashTotalDue_(clientSS, clientCode, jcNo, invoiceRs) {
  try {
    const tabs      = getClientTabNames(clientCode);
    const cashSheet = ensureCashTab_(clientSS, tabs.cashTabName);
    const rows      = cashSheet.getDataRange().getValues();
    const headers   = rows[0];
    const jcCol     = headers.findIndex(h => ['JC No.', 'JcNo'].includes(String(h).trim()));
    const tdCol     = headers.findIndex(h => String(h).trim() === 'Total Due Rs.');
    const invCol    = headers.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
    if (jcCol === -1) return;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][jcCol] || '').trim() === String(jcNo).trim()) {
        if (tdCol  !== -1) cashSheet.getRange(i + 1, tdCol  + 1).setValue(invoiceRs);
        if (invCol !== -1) cashSheet.getRange(i + 1, invCol + 1).setValue(invoiceRs);
        return;
      }
    }
    const newRow = headers.map(h => {
      if (['JC No.', 'JcNo'].includes(String(h).trim())) return jcNo;
      if (String(h).trim() === 'Total Due Rs.')          return invoiceRs;
      if (String(h).trim() === 'Invoice (Rs.)')          return invoiceRs;
      return '';
    });
    cashSheet.appendRow(newRow);
  } catch (e) {
    logSecurityEvent('CASH_UPDATE_ERROR', '', { error: e.toString(), jcNo });
  }
}


function updateJCStatus_(clientSS, jcNo, newStatus) {
  try {
    const jcSheet = clientSS.getSheetByName('JobCards');
    if (!jcSheet) return;
    const data    = jcSheet.getDataRange().getValues();
    const headers = data[0];
    const jcCol   = headers.indexOf('JcNo');
    const stCol   = headers.indexOf('JcStatus');
    if (jcCol === -1 || stCol === -1) return;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][jcCol] || '').trim() === String(jcNo).trim()) {
        jcSheet.getRange(i + 1, stCol + 1).setValue(newStatus);
        return;
      }
    }
  } catch(e) {
    logSecurityEvent('STATUS_UPDATE_ERROR', '', { error: e.toString(), jcNo, newStatus });
  }
}


function updateStatusAllTabs_(clientSS, clientCode, jcNo, newStatus) {
  // 1. JobCards
  updateJCStatus_(clientSS, jcNo, newStatus);

  const tabs = getClientTabNames(clientCode);

  // 2. Bill tab
  try {
    const billSheet = ensureBillTab_(clientSS, tabs.billTabName);
    const billRows  = billSheet.getDataRange().getValues();
    const billHdrs  = billRows[0];
    const jcCol     = billHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
    let   stCol     = billHdrs.findIndex(h => String(h).trim() === 'Status');
    if (stCol === -1) {
      stCol = billHdrs.length;
      billSheet.getRange(1, stCol + 1).setValue('Status').setFontWeight('bold');
    }
    if (jcCol !== -1) {
      for (let i = 1; i < billRows.length; i++) {
        if (String(billRows[i][jcCol]||'').trim() === String(jcNo).trim()) {
          billSheet.getRange(i + 1, stCol + 1).setValue(newStatus); break;
        }
      }
    }
  } catch(e) { logSecurityEvent('BILL_STATUS_ERR','',{error:e.toString(),jcNo}); }

  // 3. Cash tab
  try {
    const cashSheet = ensureCashTab_(clientSS, tabs.cashTabName);
    const cashRows  = cashSheet.getDataRange().getValues();
    const cashHdrs  = cashRows[0];
    const jcCol     = cashHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
    let   stCol     = cashHdrs.findIndex(h => String(h).trim() === 'Status');
    if (stCol === -1) {
      stCol = cashHdrs.length;
      cashSheet.getRange(1, stCol + 1).setValue('Status').setFontWeight('bold');
    }
    if (jcCol !== -1) {
      for (let i = 1; i < cashRows.length; i++) {
        if (String(cashRows[i][jcCol]||'').trim() === String(jcNo).trim()) {
          cashSheet.getRange(i + 1, stCol + 1).setValue(newStatus); break;
        }
      }
    }
  } catch(e) { logSecurityEvent('CASH_STATUS_ERR','',{error:e.toString(),jcNo}); }

  // 4. PaymentLedger - update ALL rows for this JC
  try {
    const ledger     = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);
    const ledgerRows = ledger.getDataRange().getValues();
    const ledgerHdrs = ledgerRows[0];
    const jcCol      = ledgerHdrs.findIndex(h => String(h).trim() === 'JcNo');
    let   stCol      = ledgerHdrs.findIndex(h => String(h).trim() === 'Status');
    if (stCol === -1) {
      stCol = ledgerHdrs.length;
      ledger.getRange(1, stCol + 1).setValue('Status').setFontWeight('bold');
    }
    if (jcCol !== -1 && ledgerRows.length > 1) {
      for (let i = 1; i < ledgerRows.length; i++) {
        if (String(ledgerRows[i][jcCol]||'').trim() === String(jcNo).trim()) {
          ledger.getRange(i + 1, stCol + 1).setValue(newStatus);
        }
      }
    }
  } catch(e) { logSecurityEvent('LEDGER_STATUS_ERR','',{error:e.toString(),jcNo}); }
}


function refreshReports_(clientSS, clientCode) {
  try { buildDailyReport_(clientSS, clientCode);       } catch(e) { logSecurityEvent('RPT_DAILY_ERR','',{error:e.toString()}); }
  try { buildOutstandingReport_(clientSS, clientCode); } catch(e) { logSecurityEvent('RPT_OUTST_ERR','',{error:e.toString()}); }
  try { buildAdvisorReport_(clientSS, clientCode);     } catch(e) { logSecurityEvent('RPT_ADVSR_ERR','',{error:e.toString()}); }
}
// - REPLACEMENT BLOCK - FROM HERE -
function handleManualRefresh_(e) {
  // Token passed as ?page=refresh&t=TOKEN from the portal header link
  const token = (e && e.parameter && e.parameter.t) ? e.parameter.t : '';

  // Try EDP first, then CASHIER
  let session    = validateSession_(token, 'EDP');
  let clientCode = session ? session.clientCode : '';

  if (!clientCode) {
    session    = validateSession_(token, 'CASHIER');
    clientCode = session ? session.clientCode : '';
  }

  if (!clientCode) {
    logSecurityEvent('REFRESH_UNAUTHORISED', '', { reason: 'no valid session token' });
    return HtmlService.createHtmlOutput(
      '<p style="font-family:sans-serif;padding:20px;color:#d32f2f">- Not authorised. ' +
      'Please <a href="javascript:history.back()">go back</a> and try again.</p>'
    ).setTitle('Not Authorised');
  }

  const clientSS = getClientSS_(clientCode);
  if (clientSS) refreshReports_(clientSS, clientCode);

  return HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif;padding:20px;color:green">- Reports refreshed. ' +
    '<a href="javascript:history.back()">Go back</a></p>'
  ).setTitle('Reports Refreshed');
}
// - REPLACEMENT BLOCK - TO HERE -
function buildDailyReport_(clientSS, clientCode) {
  const sheetName = 'RPT_Daily';
  let rpt = clientSS.getSheetByName(sheetName);
  if (!rpt) rpt = clientSS.insertSheet(sheetName);
  rpt.clearContents();

  // Current month filter
  const now   = new Date();
  const yy    = now.getFullYear();
  const mm    = now.getMonth(); // 0-indexed

  const tabs      = getClientTabNames(clientCode);
  const jcSheet   = clientSS.getSheetByName('JobCards');
  const billSheet = ensureBillTab_(clientSS, tabs.billTabName);
  const ledger    = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);

  // Read JobCards
  const jcRows  = jcSheet ? jcSheet.getDataRange().getValues() : [[]];
  const jcHdrs  = jcRows[0];
  const jcNoCol = jcHdrs.indexOf('JcNo');
  const jcStCol = jcHdrs.indexOf('JcStatus');
  const jcDtCol = jcHdrs.indexOf('CreatedAt');

  // Read Bill
  const billRows = billSheet.getDataRange().getValues();
  const bHdrs    = billRows[0];
  const bJcCol   = bHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const bInvCol  = bHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
  const bDtCol   = bHdrs.findIndex(h => String(h).trim() === 'BilledAt');
  const invoiceMap = {};
  if (bJcCol !== -1 && billRows.length > 1) {
    billRows.slice(1).forEach(r => {
      const jcNo = String(r[bJcCol]||'').trim();
      if (jcNo) invoiceMap[jcNo] = { inv: safeNum_(r[bInvCol]), dt: r[bDtCol] };
    });
  }

  // Read Ledger
  const lRows  = ledger.getDataRange().getValues();
  const lHdrs  = lRows[0];
  const lJcCol = lHdrs.indexOf('JcNo');
  const lRsCol = lHdrs.indexOf('ReceiptRs');
  const lDtCol = lHdrs.indexOf('ReceiptDate');
  const collectionMap = {};
  if (lJcCol !== -1 && lRows.length > 1) {
    lRows.slice(1).forEach(r => {
      const jcNo = String(r[lJcCol]||'').trim();
      if (!jcNo) return;
      if (!collectionMap[jcNo]) collectionMap[jcNo] = 0;
      collectionMap[jcNo] += safeNum_(r[lRsCol]);
    });
  }

  // Build day-wise summary for current month
  const dayMap = {};
  if (jcNoCol !== -1 && jcDtCol !== -1 && jcRows.length > 1) {
    jcRows.slice(1).forEach(r => {
      const dt = new Date(r[jcDtCol]);
      if (isNaN(dt) || dt.getFullYear() !== yy || dt.getMonth() !== mm) return;
      const day = Utilities.formatDate(dt, Session.getScriptTimeZone(), 'dd-MM-yyyy');
      if (!dayMap[day]) dayMap[day] = { opened:0, closed:0, billed:0, invoiceAmt:0, collected:0 };
      dayMap[day].opened++;
      const st = String(r[jcStCol]||'').trim().toUpperCase();
      if (['JC_CLOSED','BILLED','PARTIAL_PAID','PAID','DELIVERED','DELIVERED_UNPAID'].includes(st)) dayMap[day].closed++;
    });
  }
  // Add billing and collection to day map
Object.keys(invoiceMap).forEach(jcNo => {
    const entry = invoiceMap[jcNo];
    const dt    = parseIndianDate_(String(entry.dt || ''));
    if (!dt || isNaN(dt) || dt.getFullYear() !== yy || dt.getMonth() !== mm) return;
    const day = Utilities.formatDate(dt, Session.getScriptTimeZone(), 'dd-MM-yyyy');
    if (!dayMap[day]) dayMap[day] = { opened:0, closed:0, billed:0, invoiceAmt:0, collected:0 };
    dayMap[day].billed++;
    
    dayMap[day].invoiceAmt += entry.inv;
dayMap[day].collected += collectionMap[jcNo] || 0;
  });

  // Write report
  const hdrs = ['Date','JCs Opened','JCs Closed','JCs Billed','Invoice Amt (Rs.)','Collected (Rs.)','Outstanding (Rs.)'];
  const rows = [hdrs];
Object.keys(dayMap)
  .sort((a,b) => parseIndianDate_(a) - parseIndianDate_(b))
  .forEach(day => {
    const d = dayMap[day];
    rows.push([day, d.opened, d.closed, d.billed, d.invoiceAmt, d.collected, d.invoiceAmt - d.collected]);
  });
  if (rows.length > 1) {
    rpt.getRange(1, 1, rows.length, hdrs.length).setValues(rows);
    rpt.getRange(1, 1, 1, hdrs.length).setFontWeight('bold').setBackground('#1565c0').setFontColor('white');
    rpt.setFrozenRows(1);
  }
}

function buildOutstandingReport_(clientSS, clientCode) {
  const sheetName = 'RPT_Outstanding';
  let rpt = clientSS.getSheetByName(sheetName);
  if (!rpt) rpt = clientSS.insertSheet(sheetName);
  rpt.clearContents();

  const tabs      = getClientTabNames(clientCode);
  const billSheet = ensureBillTab_(clientSS, tabs.billTabName);
  const ledger    = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);
  const jcSheet   = clientSS.getSheetByName('JobCards');

  const billRows = billSheet.getDataRange().getValues();
  const bHdrs    = billRows[0];
  const bJcCol   = bHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const bInvCol  = bHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
  const bInvNoCol= bHdrs.findIndex(h => String(h).trim() === 'Invoice No.');
  const bDtCol   = bHdrs.findIndex(h => String(h).trim() === 'BilledAt');
  const bStCol   = bHdrs.findIndex(h => String(h).trim() === 'Status');
  const bPnCol   = bHdrs.findIndex(h => String(h).trim() === 'Party Name');
  const bVrCol   = bHdrs.findIndex(h => String(h).trim() === 'Vehicle Reg');

  const lRows  = ledger.getDataRange().getValues();
  const lHdrs  = lRows[0];
  const lJcCol = lHdrs.indexOf('JcNo');
  const lRsCol = lHdrs.indexOf('ReceiptRs');
  const collMap = {};
  if (lJcCol !== -1 && lRows.length > 1) {
    lRows.slice(1).forEach(r => {
      const jcNo = String(r[lJcCol]||'').trim();
      if (!jcNo) return;
      if (!collMap[jcNo]) collMap[jcNo] = 0;
      collMap[jcNo] += safeNum_(r[lRsCol]);
    });
  }

  const hdrs = ['JC No.','Party Name','Vehicle Reg','Invoice No.','Invoice Amt','Collected','Outstanding','Status','Billed Date'];
  const rows = [hdrs];

  if (bJcCol !== -1 && billRows.length > 1) {
    billRows.slice(1).forEach(r => {
      const jcNo   = String(r[bJcCol]||'').trim();
      if (!jcNo) return;
      const inv    = safeNum_(r[bInvCol]);
      const coll   = collMap[jcNo] || 0;
      const outstanding = inv - coll;
      const status = bStCol >= 0 ? String(r[bStCol]||'') : '';
      // Only include non-delivered with outstanding > 0
      if (outstanding <= 0) return;
      if (['DELIVERED','PAID'].includes(status.toUpperCase())) return;
      rows.push([
        jcNo,
        bPnCol  >= 0 ? String(r[bPnCol]  ||'') : '',
        bVrCol  >= 0 ? String(r[bVrCol]  ||'') : '',
        bInvNoCol >= 0 ? String(r[bInvNoCol]||'') : '',
        inv, coll, outstanding, status,
        bDtCol  >= 0 ? String(r[bDtCol]  ||'') : ''
      ]);
    });
  }

  if (rows.length > 1) {
    rows.sort((a,b) => (b[6]||0) - (a[6]||0)); // sort by outstanding desc
    rows.unshift(rows.shift()); // keep header at top after sort
    rpt.getRange(1, 1, rows.length, hdrs.length).setValues(rows);
    rpt.getRange(1, 1, 1, hdrs.length).setFontWeight('bold').setBackground('#b71c1c').setFontColor('white');
    rpt.setFrozenRows(1);
  }
}
function buildAdvisorReport_(clientSS, clientCode) {
  const sheetName = 'RPT_Advisor';
  let rpt = clientSS.getSheetByName(sheetName);
  if (!rpt) rpt = clientSS.insertSheet(sheetName);
  rpt.clearContents();

  const now = new Date();
  const yy  = now.getFullYear();
  const mm  = now.getMonth();

  const jcSheet = clientSS.getSheetByName('JobCards');
  if (!jcSheet) return;
  const jcRows  = jcSheet.getDataRange().getValues();
  const jcHdrs  = jcRows[0];
  const jcNoCol = jcHdrs.indexOf('JcNo');
  const advCol  = jcHdrs.indexOf('AdvisorName');
  const stCol   = jcHdrs.indexOf('JcStatus');
  const dtCol   = jcHdrs.indexOf('CreatedAt');

  const tabs      = getClientTabNames(clientCode);
  const billSheet = ensureBillTab_(clientSS, tabs.billTabName);
  const billRows  = billSheet.getDataRange().getValues();
  const bHdrs     = billRows[0];
  const bJcCol    = bHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const bInvCol   = bHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
  const bAdvCol   = bHdrs.findIndex(h => String(h).trim() === 'Advisor');
  const bDtCol    = bHdrs.findIndex(h => String(h).trim() === 'BilledAt');

  // Advisor map: { opened, closed, billed, invoiceAmt, delivered }
  const advMap = {};
  const ensure = (a) => {
    if (!advMap[a]) advMap[a] = { opened:0, closed:0, billed:0, invoiceAmt:0, delivered:0 };
  };

  if (advCol !== -1 && jcRows.length > 1) {
    jcRows.slice(1).forEach(r => {
      const dt  = new Date(r[dtCol]);
      if (isNaN(dt) || dt.getFullYear() !== yy || dt.getMonth() !== mm) return;
      const adv = String(r[advCol]||'Unknown').trim();
      const st  = String(r[stCol] ||'').trim().toUpperCase();
      ensure(adv);
      advMap[adv].opened++;
      if (['JC_CLOSED','BILLED','PARTIAL_PAID','PAID','DELIVERED','DELIVERED_UNPAID'].includes(st))
        advMap[adv].closed++;
      if (st === 'DELIVERED') advMap[adv].delivered++;
    });
  }

  if (bAdvCol !== -1 && billRows.length > 1) {
    billRows.slice(1).forEach(r => {
      const dt  = parseIndianDate_(String(r[bDtCol] || ''));
      if (!dt || isNaN(dt) || dt.getFullYear() !== yy || dt.getMonth() !== mm) return;
      const adv = String(r[bAdvCol]||'Unknown').trim();
      ensure(adv);
      advMap[adv].billed++;
      advMap[adv].invoiceAmt += safeNum_(r[bInvCol]);
    });
  }

  const hdrs = ['Advisor','JCs Opened','JCs Closed','JCs Billed','Invoice Amt (Rs.)','Delivered','Conversion %'];
  const rows = [hdrs];
  Object.keys(advMap).sort().forEach(adv => {
    const d = advMap[adv];
    const pct = d.opened > 0 ? Math.round((d.closed/d.opened)*100) + '%' : '0%';
    rows.push([adv, d.opened, d.closed, d.billed, d.invoiceAmt, d.delivered, pct]);
  });

  if (rows.length > 1) {
    rpt.getRange(1, 1, rows.length, hdrs.length).setValues(rows);
    rpt.getRange(1, 1, 1, hdrs.length).setFontWeight('bold').setBackground('#0F6E56').setFontColor('white');
    rpt.setFrozenRows(1);
  }
}
// -
// PORTAL PAGES
// -

function serveHomePage() {
  return HtmlService.createHtmlOutput(`<!DOCTYPE html><html><head>
    <title>WS Register - Staff Portals</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body{font-family:Arial,sans-serif;margin:0;padding:40px 20px;background:#f5f5f5}
      .container{max-width:800px;margin:0 auto}
      h1{text-align:center;color:#333;margin-bottom:40px}
      .cards{display:flex;gap:30px;justify-content:center;flex-wrap:wrap}
      .card{background:white;border-radius:12px;padding:40px;text-align:center;box-shadow:0 4px 12px rgba(0,0,0,.1);transition:transform .2s;text-decoration:none;color:inherit;display:block;min-width:200px}
      .card:hover{transform:translateY(-4px)}
      .card.edp{border-top:4px solid #185FA5}
      .card.cashier{border-top:4px solid #0F6E56}
      .card h2{margin:0 0 12px;font-size:24px}
      .card p{margin:0;color:#666;font-size:14px}
      .footer{text-align:center;margin-top:60px;color:#666;font-size:14px}
    </style></head><body>
    <div class="container">
      <h1>WS Register - Staff Portals</h1>
      <div class="cards">
        <a href="?page=edp"     class="card edp">    <h2>EDP Billing Portal</h2>    <p>Manage invoices and billing</p>    </a>
        <a href="?page=cashier" class="card cashier"> <h2>Cashier Portal</h2>         <p>Record payments and receipts</p> </a>
      </div>
      <div class="footer"><p>Sign in with your authorised Google account to continue.</p></div>
    </div></body></html>`).setTitle('WS Register - Staff Portals');
}

function serveEDPPortal(e) {
  const token = (e && e.parameter && e.parameter.t) ? e.parameter.t : '';
  if (token) {
    const session = validateSession_(token, 'EDP');
    if (session) {
      const auth = {
        allowed: true, name: session.name, clientCode: session.clientCode,
        clientName: session.clientName, location: session.location,
        email: session.email, sessionToken: token
      };
      logSecurityEvent('DIRECT_PORTAL_LOAD', session.email, { role: 'EDP' });
     try { return serveEDPPortalHTML_(auth); } catch(err) {
        logSecurityEvent('EDP_HTML_ERROR', session.email, { error: err.toString(), stack: err.stack });
        return HtmlService.createHtmlOutput('<pre style="padding:20px;color:red">ERROR: ' + err.toString() + '</pre>');
      }
    }
  }
  return serveLoginPage_('EDP');
}

function serveCashierPortal(e) {
  const token = (e && e.parameter && e.parameter.t) ? e.parameter.t : '';
  if (token) {
    const session = validateSession_(token, 'CASHIER');
    if (session) {
      const auth = {
        allowed: true, name: session.name, clientCode: session.clientCode,
        clientName: session.clientName, location: session.location,
        email: session.email, sessionToken: token
      };
      logSecurityEvent('DIRECT_PORTAL_LOAD', session.email, { role: 'CASHIER' });
      try { return serveCashierPortalHTML_(auth); } catch(err) {
        logSecurityEvent('CASHIER_HTML_ERROR', session.email, { error: err.toString(), stack: err.stack });
        return HtmlService.createHtmlOutput('<pre style="padding:20px;color:red">ERROR: ' + err.toString() + '</pre>');
      }
    }
  }
  return serveLoginPage_('CASHIER');
}

// - NEW: lightweight loading shell -
// Served immediately on page load. Reads token from sessionStorage
// and asks the server to validate + return the real portal HTML.
// If no token or invalid - redirects to login page.
function servePortalShell_(role) {
  const scriptUrl = ScriptApp.getService().getUrl();
  const loginUrl  = scriptUrl + '?page=' + role.toLowerCase();
  const color     = role === 'CASHIER' ? '#0F6E56' : '#185FA5';
  const title     = role === 'CASHIER' ? 'Cashier Portal' : 'EDP Billing Portal';

  return HtmlService.createHtmlOutput(`<!DOCTYPE html><html><head>
  <title>WS Register - ${title}</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;background:#f5f5f5;display:flex;
         align-items:center;justify-content:center;min-height:100vh}
    .shell{text-align:center;color:#888}
    .shell-icon{font-size:48px;margin-bottom:16px}
    .shell-text{font-size:15px;color:#666}
    .shell-bar{width:200px;height:4px;background:#e0e0e0;border-radius:2px;
               margin:16px auto 0;overflow:hidden}
    .shell-fill{height:100%;width:0;background:${color};border-radius:2px;
                animation:load 1.8s ease-in-out infinite}
    @keyframes load{0%{width:0}60%{width:100%}100%{width:100%}}
  </style></head><body>
  <div class="shell">
    <div class="shell-icon">-</div>
    <div class="shell-text" id="shellMsg">Verifying your session...</div>
    <div class="shell-bar"><div class="shell-fill"></div></div>
  </div>
  <script>
    (function() {

      // Helper: read a URL query param by name
      function getParam(name) {
        var match = window.location.search.match(new RegExp('[?&]' + name + '=([^&]*)'));
        return match ? decodeURIComponent(match[1]) : null;
      }

      // Step 1: If token came in URL (fresh login), save to sessionStorage
      // then immediately replace URL to strip the token from history
      var urlToken = getParam('t');
      if (urlToken) {
        sessionStorage.setItem('ws_token', urlToken);
        // Strip ?t= from URL without reloading
        var cleanUrl = window.location.href
          .replace(/[?&]t=[^&]*/g, '')
          .replace(/\?&/, '?')
          .replace(/\?$/, '');
        window.history.replaceState({}, document.title, cleanUrl);
      }

      // Step 2: Read token from sessionStorage
      var token = sessionStorage.getItem('ws_token');

      if (!token) {
        document.getElementById('shellMsg').textContent = 'No session. Redirecting to login...';
        setTimeout(function() {
          window.top.location.href = ${JSON.stringify(loginUrl)};
        }, 800);
        return;
      }

      // Step 3: Set a timeout in case server never responds
      var timeoutHandle = setTimeout(function() {
        document.body.innerHTML =
          '<div style="text-align:center;padding:60px;font-family:Arial,sans-serif">' +
          '<div style="font-size:36px">-</div>' +
          '<p style="color:#d32f2f;margin:12px 0;font-size:15px">Request timed out.</p>' +
          '<p style="color:#888;font-size:13px;margin-bottom:20px">The server took too long.</p>' +
          '<button onclick="location.reload()" style="padding:10px 24px;background:${color};' +
          'color:white;border:none;border-radius:6px;font-size:14px;cursor:pointer;margin-right:8px">Retry</button>' +
          '<button onclick="doForceLogout()" style="padding:10px 24px;background:white;' +
          'color:#d32f2f;border:2px solid #d32f2f;border-radius:6px;font-size:14px;cursor:pointer">Re-login</button></div>';
      }, 25000);

      function doForceLogout() {
        sessionStorage.removeItem('ws_token');
        sessionStorage.removeItem('ws_name');
        sessionStorage.removeItem('ws_email');
        sessionStorage.removeItem('ws_clientCode');
        window.top.location.href = ${JSON.stringify(loginUrl)};
      }

      // Step 4: Ask server to validate session and return full portal HTML
      google.script.run
        .withSuccessHandler(function(res) {
          clearTimeout(timeoutHandle);
          if (!res || !res.allowed) {
            sessionStorage.removeItem('ws_token');
            sessionStorage.removeItem('ws_name');
            sessionStorage.removeItem('ws_email');
            sessionStorage.removeItem('ws_clientCode');
            window.top.location.href = ${JSON.stringify(loginUrl)};
          } else {
            // Write the full portal HTML into this document
            document.open();
            document.write(res.html);
            document.close();
          }
        })
        .withFailureHandler(function(err) {
          clearTimeout(timeoutHandle);
          document.body.innerHTML =
            '<div style="text-align:center;padding:60px;font-family:Arial,sans-serif">' +
            '<div style="font-size:36px">-</div>' +
            '<p style="color:#d32f2f;margin:12px 0">Server error: ' +
            (err ? err.message : 'unknown') + '</p>' +
            '<button onclick="location.reload()" style="padding:10px 24px;background:${color};' +
            'color:white;border:none;border-radius:6px;font-size:14px;cursor:pointer;margin-right:8px">Retry</button>' +
            '<button onclick="doForceLogout()" style="padding:10px 24px;background:white;' +
            'color:#d32f2f;border:2px solid #d32f2f;border-radius:6px;font-size:14px;cursor:pointer">Re-login</button></div>';
        })
        .getPortalHTML(${JSON.stringify(role)}, token);

    })();
  </script></body></html>`)
  .setTitle('WS Register - ' + title)
  .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
// - NEW: server-side session validator + portal HTML provider -
// Called by the shell via google.script.run.
// Validates the session token, then returns the full portal HTML
// as a plain string so the shell can document.write() it.
function getPortalHTML(role, sessionToken) {
  if (!role || !sessionToken) return { allowed: false };

  const session = validateSession_(sessionToken, role);
  if (!session) {
    logSecurityEvent('SHELL_SESSION_INVALID', '', { role });
    return { allowed: false };
  }

  const auth = {
    allowed:      true,
    name:         session.name,
    clientCode:   session.clientCode,
    clientName:   session.clientName,
    location:     session.location,
    email:        session.email,
    sessionToken: sessionToken   // passed into the portal JS for API calls,
                                 // but never placed in the URL
  };

  logSecurityEvent('SHELL_SESSION_OK', session.email, { role, clientCode: session.clientCode });

  try {
    const htmlOutput = role === 'EDP'
      ? serveEDPPortalHTML_(auth)
      : serveCashierPortalHTML_(auth);
    return { allowed: true, html: htmlOutput.getContent() };
  } catch(e) {
    logSecurityEvent('PORTAL_HTML_ERROR', session.email, { error: e.toString(), role });
    return { allowed: false };
  }
}
function serveEDPPortalHTML_(auth) {

  const scriptUrl = ScriptApp.getService().getUrl();
  const prefixCfg = getClientPrefixes_(auth.clientCode);

  return HtmlService.createHtmlOutput(`<!DOCTYPE html><html><head>
  <title>WS Register - EDP Billing Portal</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;background:#f5f5f5}
    .header{background:#185FA5;color:white;padding:12px 20px;display:flex;justify-content:space-between;align-items:center}
    .header h1{font-size:18px;font-weight:500}
    .header .user{font-size:13px;opacity:.9}
    .header a{color:white}
    .main{display:flex;height:calc(100vh - 48px)}
    .left-panel{width:35%;background:white;border-right:1px solid #e0e0e0;overflow-y:auto;display:flex;flex-direction:column}
    .right-panel{width:65%;background:#f9f9f9;overflow-y:auto}
    .search-box{padding:12px;border-bottom:1px solid #e0e0e0}
    .search-box input{width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:4px;font-size:13px;box-sizing:border-box}
    .filter-tabs{padding:8px 12px;display:flex;gap:6px;border-bottom:1px solid #e0e0e0}
    .tab{padding:5px 12px;border-radius:14px;font-size:12px;cursor:pointer;border:none;background:#e0e0e0;color:#666}
    .tab.active{background:#185FA5;color:white}
    .jc-list{padding:8px;flex:1;overflow-y:auto}
    .jc-card{background:white;border-radius:6px;padding:10px 12px;margin-bottom:6px;cursor:pointer;border:1px solid #e0e0e0}
    .jc-card:hover,.jc-card.selected{border-color:#185FA5;background:#E6F1FB}
    .jc-number{font-weight:bold;color:#185FA5;font-size:13px}
    .jc-status{float:right;padding:2px 7px;border-radius:10px;font-size:10px;font-weight:bold}
    .status-pending{background:#ff9800;color:white}
    .status-billed{background:#4caf50;color:white}
    .cinfo{margin-top:3px;font-size:11px;color:#888;clear:both}
    .right-content{padding:20px}
    .placeholder{text-align:center;color:#bbb;margin-top:100px;font-size:15px}
    .summary-card{background:#f0f4f8;border-radius:8px;padding:14px;margin-bottom:16px;font-size:13px}
    .summary-card h3{font-size:14px;margin-bottom:10px;color:#333;font-weight:600}
    .summary-row{display:flex;flex-wrap:wrap;gap:4px 14px;margin-bottom:5px;align-items:baseline;line-height:1.6}
    .sl{color:#888;font-size:11px;white-space:nowrap}
    .sv{color:#1a1a1a;font-weight:500;font-size:13px}
    .sdiv{color:#ccc;font-size:12px}
    .form-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
    .form-group{display:flex;flex-direction:column}
    .form-group label{font-size:11px;color:#888;margin-bottom:3px}
    .form-group input{padding:8px 10px;border:1px solid #ddd;border-radius:4px;font-size:13px}
    .form-group input:disabled{background:#f5f5f5;color:#aaa}
    .pfx-wrap{display:flex;border:1px solid #ddd;border-radius:4px;overflow:hidden}
    .pfx-wrap.has-error{border-color:#d32f2f}
    .pfx-badge{padding:8px 9px;background:#e8eef6;color:#185FA5;font-size:12px;font-weight:bold;border-right:1px solid #ddd;white-space:nowrap;user-select:none;line-height:1.4}
    .pfx-input{flex:1;padding:8px 10px;border:none;outline:none;font-size:13px;min-width:0}
    .pfx-input:disabled{background:#f5f5f5;color:#aaa}
    .err-msg{color:#d32f2f;font-size:10px;margin-top:3px;min-height:14px}
    .form-group.total-hi input{background:#FFF8E1!important;border-color:#F9A825!important;font-weight:700;color:#5D4037;font-size:14px}
    .form-group.grand-hi input{background:#E8F5E9!important;border-color:#2E7D32!important;font-weight:700;color:#1B5E20;font-size:15px}
    input.f-err{border-color:#d32f2f!important;background:#fff8f8!important}
    .submit-btn{background:#185FA5;color:white;padding:12px;border:none;border-radius:4px;font-size:15px;font-weight:bold;cursor:pointer;width:100%;margin-top:4px}
    .submit-btn:hover{background:#124f8a}
    .submit-btn:disabled{background:#aaa;cursor:not-allowed}
    .warning{color:#d32f2f;font-size:11px;text-align:center;margin-top:6px}
    .success-banner{background:#4caf50;color:white;padding:10px 14px;border-radius:4px;margin-bottom:14px;font-size:13px;text-align:center}
    .loading{text-align:center;padding:30px;color:#888;font-size:13px}
    .empty{text-align:center;padding:30px;color:#bbb;font-size:13px}
  </style></head><body>
  <div class="header">
    <h1>WS Register - EDP Billing Portal</h1>
<div class="user">${escapeHtml_(auth.name)} &nbsp;|&nbsp; ${escapeHtml_(auth.clientName)} &nbsp;|&nbsp; ${escapeHtml_(auth.location)} &nbsp;|&nbsp; 
<a href="javascript:void(0)" onclick="openDashboard()">- Dashboard</a>&nbsp;|&nbsp; <a href="javascript:void(0)" onclick="doSignOut()">Sign out</a>
</div>
  </div>
  <div class="main">
    <div class="left-panel">
      <div class="search-box"><input type="text" id="searchInput" placeholder="Search JC No., customer, vehicle..." oninput="filterJCs()"></div>
      <div class="filter-tabs">
        <button class="tab active" onclick="switchTab('pending',this)">Pending Billing</button>
        <button class="tab"        onclick="switchTab('recent',this)">Recently Billed</button>
      </div>
      <div class="jc-list" id="jcList"><div class="loading">Loading...</div></div>
    </div>
    <div class="right-panel">
      <div class="right-content" id="rightContent"><div class="placeholder">- Select a JC to fill billing details</div></div>
    </div>
  </div>
  <script>
 const SCRIPT_URL     = '${scriptUrl}';
    (function(){var h=window.location.href;var c=h.replace(/[?&]t=[^&]*/g,'');if(c.indexOf('?&')!==-1)c=c.replace('?&','?');if(c.slice(-1)==='?')c=c.slice(0,-1);if(c!==h)window.history.replaceState({},document.title,c);})();
const CLIENT_CODE    = '${auth.clientCode}';
const SESSION_TOKEN  = '${auth.sessionToken || ''}';

sessionStorage.setItem('ws_token', SESSION_TOKEN || '');
var _resolvedToken = SESSION_TOKEN;
    const INVOICE_PREFIX = '${prefixCfg.invoicePrefix}';
    const AMC_PREFIX     = '${prefixCfg.amcPrefix}';

    let pendingJCs = [], recentJCs = [], currentTab = 'pending', selectedJC = null;
    let usedInvoiceNos = new Set();
    let usedAmcInvNos  = new Set();

  let MOP_LIST = [];

window.onload = function() {
  google.script.run
    .withSuccessHandler(function(r) {
      if (!r || !r.success) {
        alert('MOP Load Failed: ' + (r && r.message));
        return;
      }
      MOP_LIST = r.mopList;
      loadJCs();
    })
    .withFailureHandler(function() {
      alert('Failed to load Masters');
    })
    .getPortalMasters((function(){ var t=sessionStorage.getItem('ws_token'); return (t&&t!=='null'&&t!=='undefined')?t:SESSION_TOKEN; })(), 'EDP');
};
    // - INSERT FROM HERE -
    function doSignOut() {
      if (!confirm('Sign out of WS Register?')) return;
      google.script.run
        .withSuccessHandler(function() {
          sessionStorage.removeItem('ws_token');
          sessionStorage.removeItem('ws_name');
          sessionStorage.removeItem('ws_email');
          sessionStorage.removeItem('ws_clientCode');
window.top.location.href = ${JSON.stringify(scriptUrl + '?page=edp')};
        })
        .withFailureHandler(function() {
          sessionStorage.clear();
         window.top.location.href = ${JSON.stringify(scriptUrl + '?page=edp')};
        })
        .logoutSession(SESSION_TOKEN);
    }
    // - INSERT TO HERE -

    function getVal(id) {
      const el = document.getElementById(id);
      return Number(el ? el.value : 0) || 0;
    }

    function calculateInvoiceTotal() {
      const t = Math.round(getVal('f_oil')+getVal('f_parts')+getVal('f_labour')+getVal('f_accessories')+getVal('f_vas')+getVal('f_tax'));
      const el = document.getElementById('f_invoice');
      if (el) el.value = t;
      calculateGrandTotal();
      liveValidateTax();
    }

    function calculateGrandTotal() {
      const t = Math.round(getVal('f_invoice')+getVal('f_amcEwRs')+getVal('f_amcEwTaxRs'));
      const el = document.getElementById('f_grandTotal');
      if (el) el.value = t;
    }

    function liveValidateTax() {
      const bad = getVal('f_invoice') > 0 && getVal('f_tax') <= 0;
      const el  = document.getElementById('f_tax');
      const err = document.getElementById('taxErr');
      if (el)  el.classList.toggle('f-err', bad);
      if (err) err.textContent = bad ? '- Tax required when Invoice Total > 0' : '';
    }

    function liveValidateAmcTax() {
      const bad = getVal('f_amcEwRs') > 0 && getVal('f_amcEwTaxRs') <= 0;
      const el  = document.getElementById('f_amcEwTaxRs');
      const err = document.getElementById('amcTaxErr');
      if (el)  el.classList.toggle('f-err', bad);
    }

    function liveValidateAmcInvNo() {
      const amcRs = getVal('f_amcEwRs');
      const val   = (document.getElementById('f_amcEwInvNo') || {}).value || '';
      const wrap  = document.getElementById('amcWrap');
      const err   = document.getElementById('amcInvErr');
      if (!wrap) return;
      const missing = amcRs > 0 && !val.trim();
      const isDup   = val.trim() && usedAmcInvNos.has(val.trim());
      wrap.classList.toggle('has-error', missing || isDup);
      return !missing && !isDup;
    }

    function liveValidateInvNo() {
      const val  = (document.getElementById('f_invoiceNo') || {}).value || '';
      const wrap = document.getElementById('invWrap');
      const err  = document.getElementById('invErr');
      if (!wrap) return;
      const isDup = val.trim() && usedInvoiceNos.has(val.trim());
      wrap.classList.toggle('has-error', isDup);
      if (err) err.textContent = isDup ? '- Invoice No. already used' : '';
      return !isDup;
    }

function loadJCs() {
  document.getElementById('jcList').innerHTML = '<div class="loading">Loading...</div>';
  var token = sessionStorage.getItem('ws_token') || SESSION_TOKEN;  // fallback to embedded token
  google.script.run
    .withSuccessHandler(function(d) {
      if (!d) {
        document.getElementById('jcList').innerHTML = '<div class="loading">Error: null response - session may have expired. <a href="javascript:location.reload()">Reload</a></div>';
        return;
      }
      if (!d.success) {
        if (d.message === 'SESSION_EXPIRED') {
          sessionStorage.removeItem('ws_token');
          window.top.location.href = SCRIPT_URL + '?page=edp';
          return;
        }
        document.getElementById('jcList').innerHTML = '<div class="loading">Error: ' + (d.message || 'Unknown') + '</div>';
        return;
      }
      pendingJCs     = d.pending || [];
      recentJCs      = d.recent  || [];
      usedInvoiceNos = new Set(recentJCs.map(j=>(j.invoiceNo||'').trim()).filter(Boolean));
      usedAmcInvNos  = new Set(recentJCs.map(j=>(j.amcEwInvNo||'').trim()).filter(Boolean));
      filterJCs();
    })
    .withFailureHandler(function(err) {
      document.getElementById('jcList').innerHTML = '<div class="loading">Server Error: '+(err ? err.message : 'unknown')+'</div>';
    })
   .getEDPJCList({
  clientCode: CLIENT_CODE,
  sessionToken: _resolvedToken || sessionStorage.getItem('ws_token') || SESSION_TOKEN
});
}

    function switchTab(tab, btn) {
      currentTab = tab;
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      filterJCs();
    }

    function filterJCs() {
      const q   = document.getElementById('searchInput').value.toLowerCase().trim();
      const jcs = currentTab === 'pending' ? pendingJCs : recentJCs;
      const filtered = q ? jcs.filter(j =>
        (j.jcNo||'').toLowerCase().includes(q) || (j.partyName||'').toLowerCase().includes(q) ||
        (j.vehicleReg||'').toLowerCase().includes(q) || (j.mobile||'').toLowerCase().includes(q)
      ) : jcs;
      const list = document.getElementById('jcList');
      if (!filtered.length) { list.innerHTML = '<div class="empty">No JCs found</div>'; return; }
      list.innerHTML = filtered.map(j => {
        const isBilled = recentJCs.some(r => r.jcNo === j.jcNo);
        return \`<div class="jc-card" onclick="selectJC('\${j.jcNo}',this)">
          <span class="jc-number">\${j.jcNo}</span>
          <span class="jc-status \${isBilled?'status-billed':'status-pending'}">\${isBilled?'BILLED':'PENDING'}</span>
          <div class="cinfo">\${j.partyName||'N/A'} | \${j.vehicleReg||'N/A'}</div>
          <div class="cinfo">\${j.serviceType||''} | \${j.modelName||''}</div>
        </div>\`;
      }).join('');
    }

    function selectJC(jcNo, el) {
      selectedJC = [...pendingJCs, ...recentJCs].find(j => j.jcNo === jcNo);
      document.querySelectorAll('.jc-card').forEach(c => c.classList.remove('selected'));
      if (el) el.classList.add('selected');
      if (selectedJC) renderFormEDP();
    }

    function renderFormEDP() {
      if (!selectedJC) return;
      const jc       = selectedJC;
      const isBilled = recentJCs.some(j => j.jcNo === jc.jcNo);
      const dis      = isBilled ? 'disabled' : '';
      const techChip = jc.technician ? \`<span class="sdiv">|</span><span class="sl">Technician:</span><span class="sv">\${jc.technician}</span>\` : '';

      document.getElementById('rightContent').innerHTML = \`
        <div class="summary-card">
          <h3>JC Summary</h3>
          <div class="summary-row">
            <span class="sl">JC No:</span><span class="sv">\${jc.jcNo}</span>
            <span class="sdiv">|</span><span class="sl">Advisor:</span><span class="sv">\${jc.advisorName||'N/A'}</span>
            \${techChip}
          </div>
          <div class="summary-row">
            <span class="sl">Customer:</span><span class="sv">\${jc.partyName||'N/A'}</span>
            <span class="sdiv">|</span><span class="sl">Mobile:</span><span class="sv">\${jc.mobile||'N/A'}</span>
          </div>
          <div class="summary-row">
            <span class="sl">Service:</span><span class="sv">\${jc.serviceType||'N/A'}</span>
            <span class="sdiv">|</span><span class="sl">Model:</span><span class="sv">\${jc.modelName||'N/A'}</span>
            <span class="sdiv">|</span><span class="sl">Vehicle:</span><span class="sv">\${jc.vehicleReg||'N/A'}</span>
          </div>
        </div>
        \${isBilled?'<div class="success-banner">- Billed by '+(jc.billedBy||'N/A')+' on '+(jc.billedAt||'N/A')+'</div>':''}
        <div class="form-grid">
          <div class="form-group">
            <label>Invoice No. *</label>
            \${isBilled
              ? \`<input value="\${jc.invoiceNo||''}" disabled>\`
              : \`<div class="pfx-wrap" id="invWrap"><span class="pfx-badge">\${INVOICE_PREFIX}</span>
                 <input class="pfx-input" id="f_invoiceNo" placeholder="Enter invoice number" value="\${jc.invoiceNo||''}" oninput="liveValidateInvNo()"></div>
                 <div class="err-msg" id="invErr"></div>\`}
          </div>
          <div class="form-group"><label>Invoice Date *</label><input type="date" id="f_invDate" value="\${jc.invDate||''}" \${dis}></div>
          <div class="form-group"><label>Oil (Rs.)</label><input type="number" id="f_oil" min="0" value="\${jc.oil||0}" \${dis} oninput="calculateInvoiceTotal()"></div>
          <div class="form-group"><label>Parts (Rs.)</label><input type="number" id="f_parts" min="0" value="\${jc.parts||0}" \${dis} oninput="calculateInvoiceTotal()"></div>
          <div class="form-group"><label>Labour (Rs.)</label><input type="number" id="f_labour" min="0" value="\${jc.labour||0}" \${dis} oninput="calculateInvoiceTotal()"></div>
          <div class="form-group"><label>Accessories (Rs.)</label><input type="number" id="f_accessories" min="0" value="\${jc.accessories||0}" \${dis} oninput="calculateInvoiceTotal()"></div>
          <div class="form-group"><label>Tax (Rs.)</label><input type="number" id="f_tax" min="0" value="\${jc.tax||0}" \${dis} oninput="calculateInvoiceTotal()"><div class="err-msg" id="taxErr"></div></div>
          <div class="form-group total-hi"><label>Invoice Total (Rs.)</label><input type="number" id="f_invoice" value="\${jc.invoice||0}" disabled></div>
          <div class="form-group">
            \${isBilled
              ? \`<input value="\${jc.amcEwInvNo||''}" disabled>\`
              : \`<div class="pfx-wrap" id="amcWrap"><span class="pfx-badge">\${AMC_PREFIX}</span>
                 <div class="err-msg" id="amcInvErr"></div>\`}
          </div>
          <div class="form-group grand-hi"><label>Grand Total (Rs.)</label><input type="number" id="f_grandTotal" value="0" disabled></div>
        </div>
        \${!isBilled?\`<button class="submit-btn" id="submitBtn" onclick="submitBilling()">SUBMIT BILLING - ONE TIME ONLY</button>
        <div class="warning">- Once submitted, billing cannot be edited from this portal.</div>\`:''}
      \`;
      setTimeout(() => {
        const df = document.getElementById('f_invDate');
        if (df && !df.value) df.value = new Date().toISOString().split('T')[0];
        calculateInvoiceTotal();
        calculateGrandTotal();
      }, 50);
    }

    function onAmcRsChange() {
      calculateGrandTotal();
      liveValidateAmcTax();
      liveValidateAmcInvNo();
      const star = document.getElementById('amcReqStar');
      if (star) star.textContent = getVal('f_amcEwRs') > 0 ? '*' : '';
    }

    function submitBilling() {
      const jc        = selectedJC;
      const invNoEl   = document.getElementById('f_invoiceNo');
      const invoiceNo = (invNoEl ? invNoEl.value : '').trim();
      if (!invoiceNo)                      { alert('Invoice No. is required.'); invNoEl && invNoEl.focus(); return; }
      if (usedInvoiceNos.has(invoiceNo))   { alert('Invoice No. already used.'); invNoEl && invNoEl.focus(); return; }
      const invDate      = (document.getElementById('f_invDate')||{}).value||'';
      if (!invDate)                        { alert('Invoice Date is required.'); return; }
      const invoiceTotal = getVal('f_invoice');
      if (invoiceTotal > 0 && getVal('f_tax') <= 0) { alert('Tax Rs. must be > 0 when Invoice Total > 0.'); document.getElementById('f_tax').focus(); return; }
      const amcRs = getVal('f_amcEwRs'), amcTax = getVal('f_amcEwTaxRs');
      const amcInvEl   = document.getElementById('f_amcEwInvNo');
      const amcEwInvNo = (amcInvEl ? amcInvEl.value : '').trim();
      const calcTotal = Math.round(getVal('f_oil')+getVal('f_parts')+getVal('f_labour')+getVal('f_accessories')+getVal('f_vas')+getVal('f_tax'));
      if (calcTotal !== Math.round(invoiceTotal)) { alert('Invoice total mismatch. Check line items.'); return; }
      if (!confirm('Submit billing for JC '+jc.jcNo+'?\\n\\nThis CANNOT be undone.')) return;
      const btn = document.getElementById('submitBtn');
      btn.disabled = true; btn.textContent = 'Submitting...';
      google.script.run
        .withSuccessHandler(function(res) {
          if (res && res.success) {
            alert('- Billing submitted for '+jc.jcNo);
            selectedJC = null;
            document.getElementById('rightContent').innerHTML = '<div class="placeholder">- Select a JC to fill billing details</div>';
            loadJCs();
          } else {
            alert('Error: '+(res?res.message:'Unknown error'));
            btn.disabled = false; btn.textContent = 'SUBMIT BILLING - ONE TIME ONLY';
          }
        })
        .withFailureHandler(function(err) {
          alert('Server error: '+err.message);
          btn.disabled = false; btn.textContent = 'SUBMIT BILLING - ONE TIME ONLY';
        })
        .submitBilling({
          clientCode: CLIENT_CODE, jcNo: jc.jcNo, invoiceNo, invDate,
          oil: getVal('f_oil'), parts: getVal('f_parts'), labour: getVal('f_labour'),
          accessories: getVal('f_accessories'), tax: getVal('f_tax'),
          invoice: getVal('f_invoice'), amcEwInvNo, amcEwRs: amcRs, amcEwTaxRs: amcTax,
submittedBy: ${JSON.stringify(auth.name)}, submittedAt: new Date().toISOString().split('T')[0],
          sessionToken: sessionStorage.getItem('ws_token'),
        });
    }
 </script></body></html>`
  + getDashboardModalCode_({role:'EDP',sessionToken:auth.sessionToken,scriptUrl:scriptUrl,mode:'modal',clientName:auth.clientName})
  ).setTitle('EDP Billing Portal');
}


function serveCashierPortalHTML_(auth) {

  const scriptUrl = ScriptApp.getService().getUrl();
  const prefixCfg = getClientPrefixes_(auth.clientCode);

  return HtmlService.createHtmlOutput(`  <!DOCTYPE html><html><head>
  <title>WS Register - Cashier Portal</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;background:#f5f5f5}
    .header{background:#0F6E56;color:white;padding:12px 20px;display:flex;justify-content:space-between;align-items:center}
    .header h1{font-size:18px;font-weight:500}
    .header .user{font-size:13px;opacity:.9}
    .header a{color:white}
    .main{display:flex;height:calc(100vh - 48px)}
    .left-panel{width:35%;background:white;border-right:1px solid #e0e0e0;overflow-y:auto;display:flex;flex-direction:column}
    .right-panel{width:65%;background:#f9f9f9;overflow-y:auto}
    .search-box{padding:12px;border-bottom:1px solid #e0e0e0}
    .search-box input{width:100%;padding:8px 10px;border:1px solid #ddd;border-radius:4px;font-size:13px;box-sizing:border-box}
    .filter-tabs{padding:8px 12px;display:flex;gap:6px;border-bottom:1px solid #e0e0e0;flex-wrap:wrap}
    .tab{padding:5px 12px;border-radius:14px;font-size:12px;cursor:pointer;border:none;background:#e0e0e0;color:#666}
    .tab.active{background:#0F6E56;color:white}
    .jc-list{padding:8px;flex:1;overflow-y:auto}
    .jc-card{background:white;border-radius:6px;padding:10px 12px;margin-bottom:6px;cursor:pointer;border:1px solid #e0e0e0}
    .jc-card:hover,.jc-card.selected{border-color:#0F6E56;background:#E1F5EE}
    .jc-number{font-weight:bold;color:#0F6E56;font-size:13px}
    .jc-status-badge{float:right;padding:2px 7px;border-radius:10px;font-size:10px;font-weight:bold}
    .badge-advance{background:#9c27b0;color:white}
    .badge-partial{background:#ff9800;color:white}
    .badge-pending{background:#e53935;color:white}
    .badge-paid{background:#4caf50;color:white}
    .badge-delivered{background:#1565c0;color:white}
.badge-del-unpaid{background:#bf360c;color:white}
    .cinfo{margin-top:3px;font-size:11px;color:#888;clear:both}
    .due-info{margin-top:4px;font-size:12px;font-weight:bold;color:#0F6E56}
    .right-content{padding:12px}
    .placeholder{text-align:center;color:#bbb;margin-top:100px;font-size:15px}
    .summary-card{background:#f0f4f8;border-radius:8px;padding:8px;margin-bottom:8px;font-size:13px}
    .summary-card h3{font-size:14px;margin-bottom:10px;color:#333;font-weight:600}
    .summary-row{display:flex;flex-wrap:wrap;gap:2px 10px;margin-bottom:2px;align-items:baseline;line-height:1.5}
    .sl{color:#888;font-size:11px;white-space:nowrap}
    .sv{color:#1a1a1a;font-weight:500;font-size:13px}
    .sdiv{color:#ccc;font-size:12px}
.due-box{font-size:20px;font-weight:bold;color:#0F6E56;text-align:center;padding:8px;background:#E1F5EE;border-radius:8px;margin-bottom:4px}
.due-sub{text-align:center;font-size:11px;color:#888;margin-bottom:8px}
    .payment-history{background:white;border:1px solid #e0e0e0;border-radius:6px;padding:12px;margin-bottom:16px}
    .payment-history h4{font-size:13px;color:#333;margin-bottom:8px}
    .ph-row{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:6px;font-size:11px;padding:5px 0;border-bottom:1px solid #f5f5f5;align-items:center}
    .ph-row.hdr{font-weight:bold;color:#888;font-size:10px;text-transform:uppercase}
    .ph-row:last-child{border-bottom:none;font-weight:bold}
    .ph-badge{padding:1px 5px;border-radius:8px;font-size:9px;font-weight:bold;background:#e0e0e0;color:#555}
    .ph-badge.gp{background:#fff9c4;color:#827717}
    .section-title{font-size:13px;font-weight:600;color:#333;margin-bottom:6px;padding-bottom:4px;border-bottom:2px solid #0F6E56;display:block}
    .form-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
    .form-group{display:flex;flex-direction:column}
    .form-group label{font-size:11px;color:#888;margin-bottom:3px}
    .form-group input,.form-group select{padding:5px 8px;border:1px solid #ddd;border-radius:4px;font-size:13px}
    .form-group input:disabled{background:#f5f5f5;color:#555}
    .receipt-auto{background:#e8f5e9;border:1px solid #a5d6a7;border-radius:4px;padding:10px 12px;font-size:15px;font-weight:bold;color:#1b5e20;letter-spacing:1px}
    .receipt-auto-label{font-size:10px;color:#388e3c;margin-bottom:3px}
    .pfx-wrap{display:flex;border:1px solid #ddd;border-radius:4px;overflow:hidden}
    .pfx-wrap.err{border-color:#d32f2f}
    .pfx-badge{padding:8px 9px;background:#e0f2ee;color:#0F6E56;font-size:12px;font-weight:bold;border-right:1px solid #ddd;white-space:nowrap;user-select:none}
    .pfx-input{flex:1;padding:8px 10px;border:none;outline:none;font-size:13px;min-width:0}
    .err-msg{color:#d32f2f;font-size:10px;margin-top:3px;min-height:14px}
    .diff-box{text-align:center;padding:12px;border-radius:6px;font-size:15px;font-weight:bold;margin-bottom:16px}
    .diff-pos{background:#fff3e0;color:#e65100}
    .diff-zero{background:#e8f5e9;color:#1b5e20}
    .diff-neg{background:#ffebee;color:#b71c1c}
    .gp-section{background:#fffde7;border:1px solid #fff176;border-radius:6px;padding:8px;margin-bottom:8px}
    .gp-section-title{font-size:12px;font-weight:bold;color:#f57f17;margin-bottom:10px}
    .divider{border:none;border-top:1px solid #e0e0e0;margin:8px 0}
   .btn-main{background:#0F6E56;color:white;padding:9px;border:none;border-radius:4px;font-size:14px;font-weight:bold;cursor:pointer;width:100%;margin-bottom:6px}
    .btn-main:hover{background:#0a5740}
    .btn-main:disabled{background:#aaa;cursor:not-allowed}
    .btn-gp{background:white;color:#f57f17;border:2px solid #f57f17;border-radius:4px;padding:7px;font-size:13px;font-weight:bold;cursor:pointer;width:100%}
    .btn-gp:hover{background:#fffde7}
    .btn-gp:disabled{opacity:.5;cursor:not-allowed}
    .warning{color:#d32f2f;font-size:11px;text-align:center;margin-top:6px}
    .success-banner{background:#4caf50;color:white;padding:10px 14px;border-radius:4px;margin-top:16px;font-size:13px;text-align:center}
    .chip-advance{background:#f3e5f5;color:#6a1b9a;padding:3px 8px;border-radius:10px;font-size:11px;font-weight:bold;margin-left:6px}
    .loading{text-align:center;padding:30px;color:#888;font-size:13px}
    .empty{text-align:center;padding:30px;color:#bbb;font-size:13px}
    .jc-due{background:#ffeaea!important;border-left:4px solid #e53935!important}
  </style></head><body>
  <div class="header">
    <h1>WS Register - Cashier Portal</h1>
<div class="user">${escapeHtml_(auth.name)} &nbsp;|&nbsp; ${escapeHtml_(auth.clientName)} &nbsp;|&nbsp; ${escapeHtml_(auth.location)} &nbsp;|&nbsp; <a href="javascript:void(0)" onclick="openDashboard()">- Dashboard</a> &nbsp;|&nbsp; <a href="javascript:void(0)" onclick="doSignOut()">Sign out</a>
</div>
  </div>
  <div class="main">
    <div class="left-panel">
      <div class="search-box"><input type="text" id="searchInput" placeholder="Search JC No., customer, vehicle reg..." oninput="filterJCs()"></div>
      <div class="filter-tabs">
        <button class="tab active" onclick="switchTab('pending',this)">Pending Payment</button>
        <button class="tab"        onclick="switchTab('paid',this)">Fully Paid</button>
      </div>
      <div class="jc-list" id="jcList"><div class="loading">Loading...</div></div>
    </div>
    <div class="right-panel">
      <div class="right-content" id="rightContent"><div class="placeholder">- Select a JC to record payment</div></div>
    </div>
  </div>
  <script>
(function(){var h=window.location.href;var c=h.replace(/[?&]t=[^&]*/g,'');if(c.indexOf('?&')!==-1)c=c.replace('?&','?');if(c.slice(-1)==='?')c=c.slice(0,-1);if(c!==h)window.history.replaceState({},document.title,c);})();
const CLIENT_CODE    = ${JSON.stringify(auth.clientCode)};
const GP_PREFIX      = ${JSON.stringify(prefixCfg.gatePassPrefix)};
const RCP_PREFIX     = ${JSON.stringify(prefixCfg.receiptPrefix)};
const LAST_RCPT_NO   = ${JSON.stringify(prefixCfg.lastRcptNo || '')};
const SESSION_TOKEN  = ${JSON.stringify(auth.sessionToken || '')};
if (SESSION_TOKEN) sessionStorage.setItem('ws_token', SESSION_TOKEN);

let pendingJCs = [], paidJCs = [], currentTab = 'pending', selectedJC = null;
    let usedGatePassNos = new Set();
    let MOP_LIST = [];

    window.onload = function() {
      google.script.run
        .withSuccessHandler(function(r) {
          if (r && r.success) MOP_LIST = r.mopList;
          loadJCs();
        })
        .withFailureHandler(function() {
          loadJCs();
        })
        .getPortalMasters(SESSION_TOKEN, 'CASHIER');
    };
// - INSERT FROM HERE -
    function doSignOut() {
      if (!confirm('Sign out of WS Register?')) return;
      google.script.run
        .withSuccessHandler(function() {
          sessionStorage.removeItem('ws_token');
          sessionStorage.removeItem('ws_name');
          sessionStorage.removeItem('ws_email');
          sessionStorage.removeItem('ws_clientCode');
      window.top.location.href = ${JSON.stringify(scriptUrl + '?page=cashier')};
        })
        .withFailureHandler(function() {
          sessionStorage.clear();
          window.top.location.href = ${JSON.stringify(scriptUrl + '?page=cashier')};
        })
        .logoutSession(SESSION_TOKEN);
    }
    // - INSERT TO HERE -

    // FIX: Single loadJCs function - calls getCashierJCList (not getEDPJCList)
    function loadJCs() {
      document.getElementById('jcList').innerHTML = '<div class="loading">Loading...</div>';
      google.script.run
        .withSuccessHandler(function(d) {
          if (d && d.success) {
            pendingJCs = d.pending || [];
            paidJCs    = d.paid    || [];
            usedGatePassNos = new Set();
            [...pendingJCs, ...paidJCs].forEach(j => {
              if (!Array.isArray(j.payments)) return;

j.payments.forEach(p => {
                if (p.gatePassNo) usedGatePassNos.add(String(p.gatePassNo).trim());
              });
            });
            filterJCs();
          } else {
            document.getElementById('jcList').innerHTML =
              '<div style="padding:16px;color:#d32f2f;font-size:13px;font-weight:bold">- Error: '
              + (d ? (d.message || 'success=false') : 'null response') + '</div>';
          }
        })
        .withFailureHandler(function(err) {
          document.getElementById('jcList').innerHTML =
            '<div style="padding:16px;color:#d32f2f;font-size:13px;font-weight:bold">- Server Error: '
            + (err ? err.message : 'unknown') + '</div>';
        })
   .getCashierJCList({
  clientCode: CLIENT_CODE,
  sessionToken: (function(){ var t=sessionStorage.getItem('ws_token'); return (t&&t!=='null'&&t!=='undefined')?t:SESSION_TOKEN; })()
});
    }

    function switchTab(tab, btn) {
      currentTab = tab;
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      filterJCs();
    }

    function filterJCs() {
      const q   = document.getElementById('searchInput').value.toLowerCase().trim();
      const jcs = currentTab === 'pending' ? pendingJCs : paidJCs;
      const filtered = q ? jcs.filter(j =>
        (j.jcNo||'').toLowerCase().includes(q) ||
        (j.partyName||'').toLowerCase().includes(q) ||
        (j.vehicleReg||'').toLowerCase().includes(q)
      ) : jcs;
      const list = document.getElementById('jcList');
      if (!filtered.length) { list.innerHTML = '<div class="empty">No JCs found</div>'; return; }

filtered.sort((a,b) => (b.invoiceRs - b.totalCollected) - (a.invoiceRs - a.totalCollected));
      list.innerHTML = filtered.map(j => {
        const due   = j.invoiceRs - j.totalCollected;
        const isDue = due > 0;
const badge =
          j.paymentStatus==='ADVANCE'          ? '<span class="jc-status-badge badge-advance">ADVANCE</span>'            :
          j.paymentStatus==='PARTIAL'          ? '<span class="jc-status-badge badge-partial">PARTIAL</span>'            :
          j.paymentStatus==='PARTIAL_PAID'     ? '<span class="jc-status-badge badge-partial">PARTIAL</span>'            :
          j.paymentStatus==='PAID'             ? '<span class="jc-status-badge badge-paid">PAID</span>'                  :
          j.paymentStatus==='DELIVERED'        ? '<span class="jc-status-badge badge-delivered">DELIVERED</span>'        :
          j.paymentStatus==='DELIVERED_UNPAID' ? '<span class="jc-status-badge badge-del-unpaid">DEL-UNPAID</span>'      :
                                                 '<span class="jc-status-badge badge-pending">PENDING</span>';
        const dueText = j.invoiceRs > 0
          ? 'Due: -'+Math.max(0,due)
          : (j.totalCollected>0 ? 'Advance: -'+j.totalCollected : 'Not yet billed');
        return \`<div class="jc-card\${isDue?' jc-due':''}" onclick="selectJC('\${j.jcNo}',this)">
          <span class="jc-number">\${j.jcNo}</span>\${badge}
          <div class="cinfo">\${j.partyName||'N/A'} | \${j.vehicleReg||'N/A'}</div>
          <div class="due-info">\${dueText}</div>
        </div>\`;
      }).join('');
    }

    function selectJC(jcNo, el) {
      selectedJC = [...pendingJCs, ...paidJCs].find(j => j.jcNo === jcNo);
      document.querySelectorAll('.jc-card').forEach(c => c.classList.remove('selected'));
      if (el) el.classList.add('selected');
      if (selectedJC) renderFormCashier();
    }

    function renderFormCashier() {
      if (!selectedJC) return;
      const jc             = selectedJC;
      // Only DELIVERED means vehicle has physically left - form is closed
      // PAID means money collected but gate pass not yet issued - form stays open
      const isPaid = jc.paymentStatus === 'DELIVERED';
      const hasGatePass    = jc.paymentStatus === 'DELIVERED' || jc.paymentStatus === 'DELIVERED_UNPAID';
      const today          = new Date().toISOString().split('T')[0];
      const payments       = jc.payments || [];
      const invoiceRs      = jc.invoiceRs     || 0;
      const totalCollected = jc.totalCollected || 0;
      const balance        = invoiceRs - totalCollected;

      const historyRows = payments.length
        ? \`<div class="ph-row hdr"><span>Date</span><span>No.</span><span>MOP/Type</span><span>-</span></div>\`
          + payments.map(p => {
              const isGP = p.gatePassOnly === 'YES';
              return \`<div class="ph-row">
                <span>\${isGP?(p.gatePassDate||''):(p.receiptDate||'')}</span>
                <span>\${isGP?(p.gatePassNo||''):(p.receiptNo||'')}</span>
                <span>\${isGP?'<span class="ph-badge gp">GATE PASS</span>':(p.mop||'')}</span>
                <span>\${isGP?'-':'-'+(p.receiptRs||0)}</span>
              </div>\`;
            }).join('')
          + \`<div class="ph-row"><span>Total Collected</span><span></span><span></span><span>-\${totalCollected}</span></div>\`
        : '';

      document.getElementById('rightContent').innerHTML = \`
        <div class="summary-card">
          <h3>JC Summary</h3>
          <div class="summary-row">
            <span class="sl">JC No:</span><span class="sv">\${jc.jcNo}</span>
            \${jc.advisorName?\`<span class="sdiv">|</span><span class="sl">Advisor:</span><span class="sv">\${jc.advisorName}</span>\`:''}
            \${jc.invoiceNo?\`<span class="sdiv">|</span><span class="sl">Invoice No:</span><span class="sv">\${jc.invoiceNo}</span>\`:''}
          </div>
         <div class="summary-row">
            <span class="sl">Customer:</span><span class="sv">\${jc.partyName||'N/A'}</span>
            <span class="sdiv">|</span><span class="sl">Service:</span><span class="sv">\${jc.serviceType||'N/A'}</span>
          </div>
          <div class="summary-row">
            <span class="sl">Vehicle:</span><span class="sv">\${jc.vehicleReg||'N/A'}</span>
            \${invoiceRs===0?'<span class="chip-advance">- Not yet billed</span>':''}
          </div>
        </div>
        <div class="due-box">\${invoiceRs>0?'Balance Due: -'+Math.max(0,balance):'No Invoice Yet'}</div>
        <div class="due-sub">Invoice: -\${invoiceRs} &nbsp;|&nbsp; Collected: -\${totalCollected}
          \${invoiceRs===0?' &nbsp;|&nbsp; Advance will adjust on billing':''}
        </div>
        \${payments.length>0?\`<div class="payment-history"><h4>Transaction History (\${payments.length})</h4>\${historyRows}</div>\`:''}
        \${!isPaid?\`
          <span class="section-title">- Record New Payment</span>
          <div class="form-grid" style="margin-bottom:12px">
            <div class="form-group">
              <div class="receipt-auto-label">Receipt No. (Auto-generated on submit)</div>
              <div class="receipt-auto">\${RCP_PREFIX} &mdash; Auto</div>
            </div>
            <div class="form-group"><label>Receipt Date *</label><input type="date" id="f_receiptDate" value="\${new Date().toISOString().split('T')[0]}"></div>
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Receipt Amount (Rs.) *</label>
              <input type="number" id="f_receiptRs" value="0" min="0" oninput="updateDiff(\${invoiceRs},\${totalCollected})">
            </div>
            <div class="form-group"><label>Mode of Payment *</label>
              <select id="f_mop">
                <option value="">Select...</option>
                \${MOP_LIST.map(m => '<option value="'+m+'">'+m+'</option>').join('')}
              </select>
            </div>
          </div>
          <div id="diffBox" class="diff-box diff-pos">Enter amount above</div>
          <hr class="divider">
          \${hasGatePass ? '<div style="background:#fff3e0;border:1px solid #ffe0b2;border-radius:6px;padding:8px;margin-bottom:8px;font-size:12px;color:#e65100">- Gate Pass already issued for this JC. A second gate pass cannot be issued.</div>' : ''}
          <div class="gp-section" style="\${hasGatePass?'opacity:.4;pointer-events:none':''}">
            <div class="gp-section-title">- Gate Pass (optional with payment, or use button below)</div>
            <div class="form-grid">
              <div class="form-group">
                <label>Gate Pass No. <span style="color:#888;font-size:10px">(numeric part)</span></label>
                <div class="pfx-wrap" id="gpWrap">
                  <span class="pfx-badge">\${GP_PREFIX}</span>
                  <input class="pfx-input" id="f_gatePassNo" type="number" min="1" placeholder="e.g. 001" oninput="validateGP()">
                </div>
                <div class="err-msg" id="gpErr"></div>
              </div>
              <div class="form-group"><label>Gate Pass Date</label><input type="date" id="f_gatePass" value="\${new Date().toISOString().split('T')[0]}"></div>
            </div>
          </div>
          <div class="form-group" style="margin-bottom:16px"><label>Remarks</label><input id="f_remarks" placeholder="Optional"></div>
          <button class="btn-main" id="submitBtn" onclick="doSubmit(false)">- RECORD PAYMENT</button>
        <button class="btn-gp" id="gpOnlyBtn" onclick="doSubmit(true)"
              \${hasGatePass ? 'disabled title="Gate Pass already issued for this JC"' : (jc.invoiceNo && jc.invoiceRs >= 0) ? '' : 'disabled title="Billing required before Gate Pass"'}>
              - ISSUE GATE PASS ONLY (no payment)</button>
          <div class="warning" style="margin-top:8px">Multiple payments allowed. Gate Pass Only sends owner alert if balance outstanding.</div>
        \`:'<div class="success-banner">- Fully Paid - No further payments required.</div>'}
      \`;
    }

    function validateGP() {
      const el    = document.getElementById('f_gatePassNo');
      const wrap  = document.getElementById('gpWrap');
      const errEl = document.getElementById('gpErr');
      if (!el || !wrap) return true;
      const num    = el.value.trim();
      if (!num) { wrap.classList.remove('err'); if(errEl) errEl.textContent=''; return true; }
      const fullGP = GP_PREFIX + num;
      const isDup  = usedGatePassNos.has(fullGP);
      wrap.classList.toggle('err', isDup);
      if (errEl) errEl.textContent = isDup ? '- Gate Pass No. '+fullGP+' already used' : '';
      return !isDup;
    }

    function updateDiff(invoiceRs, alreadyCollected) {
      const rcpt = Number(document.getElementById('f_receiptRs').value) || 0;
      const box  = document.getElementById('diffBox');
      if (!box) return;
      if (rcpt === 0) { box.className='diff-box diff-pos'; box.textContent='Enter amount above'; return; }
      const newTotal = alreadyCollected + rcpt;
      const diff     = invoiceRs > 0 ? invoiceRs - newTotal : -1;
      if (invoiceRs === 0)  { box.className='diff-box diff-pos'; box.innerHTML='Advance: -'+rcpt+'<br><small>Adjusts when billing is done</small>'; }
      else if (diff > 0)    { box.className='diff-box diff-pos'; box.innerHTML='Remaining after this: -'+diff+'<br><small>Partial payment</small>'; }
      else if (diff === 0)  { box.className='diff-box diff-zero'; box.innerHTML='- Fully paid with this receipt'; }
      else                  { box.className='diff-box diff-neg'; box.innerHTML='WARNING: Exceeds invoice by -'+Math.abs(diff)+'<br><small>Verify amount</small>'; }
    }

    function doSubmit(gatePassOnly) {
      const jc         = selectedJC;
      const gpNumRaw   = (document.getElementById('f_gatePassNo')||{}).value || '';
      const gpDate     = (document.getElementById('f_gatePass')   ||{}).value || '';
      const remarks    = (document.getElementById('f_remarks')    ||{}).value || '';
      const gatePassNo = gpNumRaw.trim() ? GP_PREFIX + gpNumRaw.trim() : '';

      if (gatePassOnly) {
        if (!gatePassNo) { alert('Gate Pass No. is required.'); document.getElementById('f_gatePassNo').focus(); return; }
        if (!gpDate)     { alert('Gate Pass Date is required.'); document.getElementById('f_gatePass').focus(); return; }
        if (!validateGP()){ alert('Gate Pass No. '+gatePassNo+' already used.'); return; }
        if (!confirm('Issue Gate Pass '+gatePassNo+' for JC '+jc.jcNo+'?\\n\\n'
          +(jc.invoiceRs>jc.totalCollected
            ?'- Outstanding: -'+(jc.invoiceRs-jc.totalCollected)+'. Owner will be notified.'
            :'No outstanding balance.'))) return;
        const btn = document.getElementById('gpOnlyBtn');
        btn.disabled=true; btn.textContent='Issuing...';
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success) {
              alert('- '+res.message);
              selectedJC = null;
              document.getElementById('rightContent').innerHTML='<div class="placeholder">- Select a JC to record payment</div>';
              loadJCs();
            } else {
              alert('Error: '+(res?res.message:'Unknown error'));
              btn.disabled=false; btn.textContent='- ISSUE GATE PASS ONLY (no payment)';
            }
          })
          .withFailureHandler(function(err) {
            alert('Server error: '+err.message);
            btn.disabled=false; btn.textContent='- ISSUE GATE PASS ONLY (no payment)';
          })
          .submitPayment({

            clientCode: CLIENT_CODE, jcNo: jc.jcNo,
            partyName: jc.partyName||'', vehicleReg: jc.vehicleReg||'',
            gatePassOnly: true, gatePassNo, gatePassDate: gpDate, remarks,
submittedBy: ${JSON.stringify(auth.name)},
            submittedAt: new Date().toISOString().split('T')[0],
            sessionToken: sessionStorage.getItem('ws_token'),
          });
      } else {
        const rcptDate = (document.getElementById('f_receiptDate')||{}).value||'';
        const mop      = (document.getElementById('f_mop')        ||{}).value||'';
        const rcptRs   = Number((document.getElementById('f_receiptRs')||{}).value)||0;
        if (!rcptDate)  { alert('Receipt Date is required.'); return; }
        if (!mop)       { alert('Mode of Payment is required.'); return; }
        if (rcptRs<=0)  { alert('Receipt amount must be > 0.'); return; }
        if (gatePassNo && !validateGP()) { alert('Gate Pass No. '+gatePassNo+' already used.'); return; }
        if (gatePassNo && !gpDate) { alert('Gate Pass Date required when Gate Pass No. entered.'); document.getElementById('f_gatePass').focus(); return; }
        if (!confirm('Record payment of -'+rcptRs+' for JC '+jc.jcNo+'?')) return;
        const btn = document.getElementById('submitBtn');
        btn.disabled=true; btn.textContent='Saving...';
        google.script.run
          .withSuccessHandler(function(res) {
            if (res && res.success) {
              alert('- '+res.message+(res.receiptNo?'\\nReceipt No: '+res.receiptNo:''));
              selectedJC = null;
              document.getElementById('rightContent').innerHTML='<div class="placeholder">- Select a JC to record payment</div>';
              loadJCs();
            } else {
              alert('Error: '+(res?res.message:'Unknown error'));
              btn.disabled=false; btn.textContent='- RECORD PAYMENT';
            }
          })
          .withFailureHandler(function(err) {
            alert('Server error: '+err.message);
            btn.disabled=false; btn.textContent='- RECORD PAYMENT';
          })
          .submitPayment({
            clientCode: CLIENT_CODE, jcNo: jc.jcNo,
            partyName: jc.partyName||'', vehicleReg: jc.vehicleReg||'',
            gatePassOnly: false, receiptDate: rcptDate, receiptRs: rcptRs,
            modeOfPayment: mop, gatePassNo, gatePassDate: gpDate, remarks,
            submittedBy: ${JSON.stringify(auth.name)},
            submittedAt: new Date().toISOString().split('T')[0],
            sessionToken: sessionStorage.getItem('ws_token'),
          });
      }
    }
</script></body></html>`
  + getDashboardModalCode_({role:'CASHIER',sessionToken:auth.sessionToken,scriptUrl:scriptUrl,mode:'modal',clientName:auth.clientName})
  ).setTitle('Cashier Portal');
}

// -
// EDP DATA FUNCTIONS
// -

// getEDPJCList  - FIXED + SPEED OPTIMISED
//
// RULES:
//   pending - JcStatus = JC_CLOSED  (closed by advisor, not yet billed)
//   recent  - JcStatus = BILLED | PARTIAL_PAID | PAID | DELIVERED | DELIVERED_UNPAID
//             (has an invoice number in Bill tab)
//
// SPEED: single pass over billRows to build a lookup map (O(n) not O(n-))
// -
function getEDPJCList(data) {
  if (!data._internal) {
    const tok = String(data.sessionToken || '').trim();
    if (!tok || tok === 'null' || tok === 'undefined')
      return { success: false, message: 'SESSION_EXPIRED' };
    const session = validateSession_(tok, 'EDP');
    if (!session) return { success: false, message: 'SESSION_EXPIRED' };
  }

  const clientSS = getClientSS_(data.clientCode);
  if (!clientSS) return { success: false, message: 'Client sheet not found for: ' + data.clientCode };

  const jcSheet = clientSS.getSheetByName('JobCards');
  if (!jcSheet)  return { success: false, message: 'JobCards sheet not found' };

  const rows = jcSheet.getDataRange().getValues();
  if (rows.length <= 1) return { success: true, pending: [], recent: [] };

  const headers = rows[0];
  if (!headers || !headers.length) {
  return { success: false, message: 'Bill sheet has no headers' };
}
  const jcList  = rows.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    const jcStatus = String(obj['JcStatus'] || obj['Status'] || '').trim().toUpperCase();
    if (!['JC_CLOSED','BILLED','PARTIAL_PAID','PAID','DELIVERED','DELIVERED_UNPAID'].includes(jcStatus)) return null;
    return {
      jcNo:        String(obj['JcNo']        || obj['JobCardNo']      || ''),
      partyName:   String(obj['PartyName']   || obj['CustomerName']   || ''),
      mobile:      String(obj['Mobile']      || obj['CustomerMobile'] || ''),
      vehicleReg:  String(obj['VehicleReg']  || obj['VehicleNo']      || ''),
      serviceType: String(obj['ServiceType'] || ''),
      modelName:   String(obj['ModelName']   || obj['Model']          || ''),
      advisorName: String(obj['AdvisorName'] || ''),
      technician:  String(obj['Technician']  || ''),
      invoiceNo: '', invDate: '',
      oil: 0, parts: 0, labour: 0, accessories: 0, tax: 0, invoice: 0,
      amcEwInvNo: '', amcEwRs: 0, amcEwTaxRs: 0, billedBy: '', billedAt: ''
    };
  }).filter(r => r !== null && r.jcNo !== '');

  const tabs       = getClientTabNames(data.clientCode);
  const billSheet  = ensureBillTab_(clientSS, tabs.billTabName);
  const billRows   = billSheet.getDataRange().getValues();
  if (billRows.length === 0) return { success: true, pending: jcList, recent: [] };

  const billHdrs   = billRows[0]; 
  // -
// PRE-CALCULATE COLUMN INDEXES
// -
const colIndex = {
  invoiceNo: billHdrs.findIndex(h => String(h).trim() === 'Invoice No.'),
  invDate:   billHdrs.findIndex(h => String(h).trim() === 'Inv. Date'),
  invoice:   billHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)'),
  oil:       billHdrs.findIndex(h => String(h).trim() === 'Oil (Rs.)'),
  parts:     billHdrs.findIndex(h => String(h).trim() === 'Parts (Rs.)'),
  labour:    billHdrs.findIndex(h => String(h).trim() === 'Labour (Rs.)'),
  accessories: billHdrs.findIndex(h => String(h).trim() === 'Accessories (Rs.)'),
  tax:       billHdrs.findIndex(h => String(h).trim() === 'Tax Rs.'),
  billedBy:  billHdrs.findIndex(h => String(h).trim() === 'BilledBy'),
  billedAt:  billHdrs.findIndex(h => String(h).trim() === 'BilledAt')
};
  const billJcCol  = billHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const billInvCol = billHdrs.findIndex(h => String(h).trim() === 'Invoice No.');

  
// -
// BUILD BILL MAP (FAST LOOKUP)
// -
const billMap = {};
if (billJcCol !== -1 && billRows.length > 1) {
  for (let i = 1; i < billRows.length; i++) {
    const jc = String(billRows[i][billJcCol] || '').trim();
    if (!jc) continue;
    billMap[jc] = billRows[i];
  }
}
  const pending = [], recent = [];
 jcList.forEach(j => {
  const billRow = billMap[j.jcNo];

  if (billRow) {
    
j.invoiceNo   = String(billRow[colIndex.invoiceNo] || '');
j.invDate     = String(billRow[colIndex.invDate]   || '');
j.invoice     = safeNum_(billRow[colIndex.invoice]);
j.oil         = safeNum_(billRow[colIndex.oil]);
j.parts       = safeNum_(billRow[colIndex.parts]);
j.labour      = safeNum_(billRow[colIndex.labour]);
j.accessories = safeNum_(billRow[colIndex.accessories]);
j.tax         = safeNum_(billRow[colIndex.tax]);
j.amcEwInvNo  = String(billRow[colIndex.amcNo] || '');
j.amcEwRs     = safeNum_(billRow[colIndex.amcRs]);
j.amcEwTaxRs  = safeNum_(billRow[colIndex.amcTax]);
j.billedBy    = String(billRow[colIndex.billedBy] || '');
j.billedAt    = String(billRow[colIndex.billedAt] || '');

      recent.push(j);
    } else {
      pending.push(j);
    }
  });

  return { success: true, pending, recent: recent.slice(-30) };
}

function submitBilling(data) {
  const session = validateSession_(data.sessionToken, 'EDP');
  if (!session) return { success: false, message: 'SESSION_EXPIRED' };

  data.invoiceNo  = String(data.invoiceNo  || '').trim();
  data.amcEwInvNo = String(data.amcEwInvNo || '').trim();

  const clientSS = getClientSS_(data.clientCode);
  if (!clientSS) return { success: false, message: 'Client sheet not found for: ' + data.clientCode };

  const prefixCfg = getClientPrefixes_(data.clientCode);
  if (data.invoiceNo  && !data.invoiceNo.startsWith(prefixCfg.invoicePrefix))
    data.invoiceNo  = prefixCfg.invoicePrefix + '-' + data.invoiceNo;
  if (data.amcEwInvNo && !data.amcEwInvNo.startsWith(prefixCfg.amcPrefix))
    data.amcEwInvNo = prefixCfg.amcPrefix + '-' + data.amcEwInvNo;

  const tabs  = getClientTabNames(data.clientCode);
  const sheet = ensureBillTab_(clientSS, tabs.billTabName);

  const fieldMap = {
    'Invoice No.':       data.invoiceNo,
    'Inv. Date':         formatDateIndian(data.invDate),
    'Oil (Rs.)':         Number(data.oil)         || 0,
    'Parts (Rs.)':       Number(data.parts)       || 0,
    'Labour (Rs.)':      Number(data.labour)      || 0,
    'Accessories (Rs.)': Number(data.accessories) || 0,
    'Tax Rs.':           Number(data.tax)         || 0,
    'Invoice (Rs.)':     Number(data.invoice)     || 0,
    'BilledBy':          data.submittedBy         || '',
    'BilledAt':          formatDateIndian(data.submittedAt)
  };

  const billingLock = LockService.getScriptLock();
  billingLock.waitLock(10000);

  let targetRow = -1;

  try {
    // Re-read inside lock - prevents race condition
    const rows    = sheet.getDataRange().getValues();
    const headers = rows[0];

    // Duplicate check
    const invIdx = headers.findIndex(h => String(h).trim() === 'Invoice No.');
    for (let i = 1; i < rows.length; i++) {
      if (invIdx !== -1 && String(rows[i][invIdx]||'').trim() === data.invoiceNo && data.invoiceNo)
        return { success: false, message: 'Duplicate Invoice No. (server check)' };
      if (amcIdx !== -1 && String(rows[i][amcIdx]||'').trim() === data.amcEwInvNo && data.amcEwInvNo)
    }

    // Find JC row
    const jcNoCol = headers.findIndex(h => {
  const hh = String(h).trim().toLowerCase();
  return hh === 'jc no.' || hh === 'jcno';
});

const invNoCol = headers.findIndex(h => {
  const hh = String(h).trim().toLowerCase();
  return hh === 'invoice no.' || hh === 'invoice no';
});
    if (jcNoCol === -1) return { success: false, message: 'JC No. column not found in Bill tab' };

    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][jcNoCol]).trim() === String(data.jcNo).trim()) { targetRow = i; break; }
    }

    // Prevent overwrite
    if (targetRow !== -1 && invNoCol !== -1 && String(rows[targetRow][invNoCol]||'').trim())
      return { success: false, message: 'Already billed. Cannot overwrite.' };

    // Create row if not exists - pull party details from JobCards
    if (targetRow === -1) {
      const jcSheet = clientSS.getSheetByName('JobCards');
      let partyName='', mobile='', vehicleReg='', serviceType='', modelName='', advisor='';
      if (jcSheet) {
        const jcRows = jcSheet.getDataRange().getValues();
        const jcHdrs = jcRows[0];
        for (let i = 1; i < jcRows.length; i++) {
          const obj = {};
          jcHdrs.forEach((h, k) => { obj[h] = jcRows[i][k]; });
          if (String(obj['JcNo']||'').trim() === String(data.jcNo).trim()) {
            partyName   = String(obj['PartyName']   || '');
            mobile      = String(obj['Mobile']      || '');
            vehicleReg  = String(obj['VehicleReg']  || '');
            serviceType = String(obj['ServiceType'] || '');
            modelName   = String(obj['ModelName']   || '');
            advisor     = String(obj['AdvisorName'] || '');
            break;
          }
        }
      }
      const newRow = headers.map(h => {
        const hh = String(h).trim();
        if (['JC No.','JcNo'].includes(hh)) return data.jcNo;
        if (hh === 'Party Name')            return partyName;
        if (hh === 'Mobile')                return mobile;
        if (hh === 'Vehicle Reg')           return vehicleReg;
        if (hh === 'Service Type')          return serviceType;
        if (hh === 'Model Name')            return modelName;
        if (hh === 'Advisor')               return advisor;
        return '';
      });
      sheet.appendRow(newRow);
      targetRow = sheet.getLastRow() - 1;
    }

    // Write field data
    const liveHdrs = sheet.getRange(1, 1, 1, sheet.getMaxColumns()).getValues()[0];
    let maxCol = liveHdrs.length;
    Object.keys(fieldMap).forEach(f => {
      if (!liveHdrs.includes(f)) { maxCol++; sheet.getRange(1, maxCol).setValue(f); liveHdrs.push(f); }
    });
    Object.keys(fieldMap).forEach(f => {
      const c = liveHdrs.indexOf(f);
      if (c !== -1) sheet.getRange(targetRow + 1, c + 1).setValue(fieldMap[f]);
    });

  } finally {
    billingLock.releaseLock();
  }

  // After lock - status updates only
  updateCashTotalDue_(clientSS, data.clientCode, data.jcNo, Number(data.invoice) || 0);
  updateStatusAllTabs_(clientSS, data.clientCode, data.jcNo, 'BILLED');
  return { success: true, message: 'Billing saved for JC ' + data.jcNo };
}
// -
// CASHIER DATA FUNCTIONS
// -

function getCashierJCList(data) {
  if (!data._internal) {
    const session = validateSession_(data.sessionToken, 'CASHIER');
    if (!session) return { success: false, message: 'SESSION_EXPIRED' };
  }
  const clientSS = getClientSS_(data.clientCode);
  if (!clientSS) return { success: false, message: 'Client sheet not found for: ' + data.clientCode };

  const jcSheet = clientSS.getSheetByName('JobCards');
  if (!jcSheet)  return { success: false, message: 'JobCards sheet not found' };

  const jcRows    = jcSheet.getDataRange().getValues();
  if (jcRows.length <= 1) return { success: true, pending: [], paid: [] };
  const jcHeaders = jcRows[0];

  // Include ALL JCs that have a JcNo and any status
  // FIX: removed the INTAKE_OPEN/New filter - cashier should see all JCs with a valid JcNo
  
   // -
// PRE-CALCULATE COLUMN INDEXES
// -
const jcIndex = {
  jcNo:        jcHeaders.findIndex(h => ['JcNo','JobCardNo'].includes(String(h).trim())),
  partyName:   jcHeaders.findIndex(h => ['PartyName','CustomerName'].includes(String(h).trim())),
  vehicleReg:  jcHeaders.findIndex(h => ['VehicleReg','VehicleNo'].includes(String(h).trim())),
  serviceType: jcHeaders.findIndex(h => String(h).trim() === 'ServiceType'),
  advisorName: jcHeaders.findIndex(h => String(h).trim() === 'AdvisorName'),
  jcStatus:    jcHeaders.findIndex(h => ['JcStatus','Status'].includes(String(h).trim()))
};

const allJCs = jcRows.slice(1).map(row => {
  const jcNo = String(row[jcIndex.jcNo] || '').trim();
  if (!jcNo) return null;

  return {
    jcNo,
    partyName:   String(row[jcIndex.partyName] || ''),
    vehicleReg:  String(row[jcIndex.vehicleReg] || ''),
    serviceType: String(row[jcIndex.serviceType] || ''),
    advisorName: String(row[jcIndex.advisorName] || ''),
    jcStatus:    String(row[jcIndex.jcStatus] || '')
  };
}).filter(Boolean);

  const tabs = getClientTabNames(data.clientCode);

  // Build invoiceMap and invoiceNoMap
  const billSheet    = ensureBillTab_(clientSS, tabs.billTabName);
  const billLastRow = billSheet.getLastRow();
const billLastCol = billSheet.getLastColumn();
const billRows = billLastRow > 0
  ? billSheet.getRange(1, 1, billLastRow, billLastCol).getValues()
  : [];
const billHdrs = (billRows && billRows.length > 0) ? billRows[0] : [];
  const bjCol        = billHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const biCol        = billHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
  const bInvNoCol    = billHdrs.findIndex(h => String(h).trim() === 'Invoice No.');
  const invoiceMap   = {};
  const invoiceNoMap = {};
  if (bjCol !== -1 && billRows.length > 1) {
    billRows.slice(1).forEach(row => {
      const jcNo = String(row[bjCol] || '').trim();
      if (!jcNo) return;
      if (biCol     >= 0) invoiceMap[jcNo]   = safeNum_(row[biCol]);
      if (bInvNoCol >= 0) invoiceNoMap[jcNo] = String(row[bInvNoCol] || '');
    });
  }

  // Build paymentMap from PaymentLedger
  const ledger     = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);
  const ledgerLastRow = ledger.getLastRow();
const ledgerLastCol = ledger.getLastColumn();
const ledgerRows = ledgerLastRow > 0
  ? ledger.getRange(1, 1, ledgerLastRow, ledgerLastCol).getValues()
  : [];
 const ledgerHdrs = (ledgerRows && ledgerRows.length > 0) ? ledgerRows[0] : [];
// Note: empty ledger is valid - just means no payments yet, continue normally
  const lJcCol     = ledgerHdrs.findIndex(h => String(h).trim() === 'JcNo');
  const lRsCol     = ledgerHdrs.findIndex(h => String(h).trim() === 'ReceiptRs');
  const lDateCol   = ledgerHdrs.findIndex(h => String(h).trim() === 'ReceiptDate');
  const lNoCol     = ledgerHdrs.findIndex(h => String(h).trim() === 'ReceiptNo');
  const lMopCol    = ledgerHdrs.findIndex(h => String(h).trim() === 'ModeOfPayment');
  const lGpNoCol   = ledgerHdrs.findIndex(h => String(h).trim() === 'GatePassNo');
  const lGpDateCol = ledgerHdrs.findIndex(h => String(h).trim() === 'GatePassDate');
  const lGpOnlyCol = ledgerHdrs.findIndex(h => String(h).trim() === 'GatePassOnly');

  const paymentMap = {};
  if (lJcCol !== -1 && ledgerRows.length > 1) {
    ledgerRows.slice(1).forEach(row => {
      const jcNo = String(row[lJcCol] || '').trim();
      if (!jcNo) return;
      if (!paymentMap[jcNo]) paymentMap[jcNo] = { totalCollected: 0, payments: [] };
      const rs = lRsCol >= 0 ? safeNum_(row[lRsCol]) : 0;
      paymentMap[jcNo].totalCollected += rs;
      paymentMap[jcNo].payments.push({
        receiptNo:    lNoCol    >= 0 ? String(row[lNoCol]    || '') : '',
        receiptDate:  lDateCol  >= 0 ? String(row[lDateCol]  || '') : '',
        receiptRs:    rs,
        mop:          lMopCol   >= 0 ? String(row[lMopCol]   || '') : '',
        gatePassNo:   lGpNoCol  >= 0 ? String(row[lGpNoCol]  || '') : '',
        gatePassDate: lGpDateCol>= 0 ? String(row[lGpDateCol]|| '') : '',
        gatePassOnly: lGpOnlyCol>= 0 ? String(row[lGpOnlyCol]|| '') : ''
      });
    });
  }

  const pending = [], paid = [];
  allJCs.forEach(jc => {
    const invoiceRs      = invoiceMap[jc.jcNo]   || 0;
const pm = paymentMap[jc.jcNo];
const totalCollected = pm ? pm.totalCollected : 0;
const payments = pm ? pm.payments : [];

   // If JobCards already has a GAS-set status, honour it directly
    const gasStatus = normalizeModernJcStatus_(jc.jcStatus);
    let paymentStatus = 'PENDING';

    // Verify DELIVERED status has actual gate pass with date in ledger
    const hasRealGatePass = payments.some(p =>
      p.gatePassNo && p.gatePassNo.trim() && p.gatePassDate && p.gatePassDate.trim()
    );

    if (['DELIVERED','DELIVERED_UNPAID'].includes(gasStatus) && !hasRealGatePass) {
      // Downgrade - gate pass columns blank, treat as payment-only status
      paymentStatus = (invoiceRs > 0 && totalCollected >= invoiceRs) ? 'PAID'
                    : (invoiceRs > 0 && totalCollected > 0)           ? 'PARTIAL_PAID'
                    : 'PENDING';
    } else if (['DELIVERED','DELIVERED_UNPAID','PAID','PARTIAL_PAID','BILLED'].includes(gasStatus)) {
      paymentStatus = gasStatus;
    } else if (invoiceRs > 0 && totalCollected >= invoiceRs) {
      paymentStatus = 'PAID';
    } else if (invoiceRs === 0 && totalCollected > 0) {
      paymentStatus = 'ADVANCE';
    } else if (invoiceRs > 0 && totalCollected > 0) {
      paymentStatus = 'PARTIAL_PAID';
    }

// after building pm from ledger rows, add this:
// AFTER - fall back to gatePassNo alone if date is missing
const gpEntry = payments.find(p => p.gatePassNo && p.gatePassNo.trim());
const gpEntryDate = payments.find(p => p.gatePassNo && p.gatePassDate);
const entry = {
  jcNo: jc.jcNo, partyName: jc.partyName, vehicleReg: jc.vehicleReg,
  serviceType: jc.serviceType, advisorName: jc.advisorName || '',
  invoiceNo: invoiceNoMap[jc.jcNo] || '',
  // AFTER
gatePassDate: gpEntryDate ? gpEntryDate.gatePassDate : (gpEntry ? 'issued' : ''),  // ADD THIS
  invoiceRs, totalCollected, paymentStatus, payments: payments
};

// Only DELIVERED means vehicle has left. PAID still needs Gate Pass.
if (paymentStatus === 'DELIVERED') paid.push(entry);
else pending.push(entry);
  });

  return { success: true, pending, paid: paid.slice(-50) };
}

function submitPayment(data) {
  const session = validateSession_(data.sessionToken, 'CASHIER');
  if (!session) return { success: false, message: 'SESSION_EXPIRED' };
  const clientSS = getClientSS_(data.clientCode);
  if (!clientSS) return { success: false, message: 'Client sheet not found for: ' + data.clientCode };

  const tabs   = getClientTabNames(data.clientCode);
  const ledger = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);

  // Ensure GatePassNo and GatePassOnly columns exist (for existing ledgers)
  const addColIfMissing = (name) => {
    let hdrs = ledger.getRange(1, 1, 1, ledger.getLastColumn()).getValues()[0];
    if (!hdrs.includes(name)) {
      ledger.getRange(1, ledger.getLastColumn() + 1).setValue(name).setFontWeight('bold');
    }
  };
  addColIfMissing('GatePassNo');
  addColIfMissing('GatePassOnly');

  // Re-read after possible additions
  let ledgerRows = ledger.getDataRange().getValues();
  let ledgerHdrs = ledgerRows[0];

 const isGatePassOnly = data.gatePassOnly === true;
  const prefixCfg      = getClientPrefixes_(data.clientCode);

  // - declare gatePassNo early -
  let gatePassNo = '';
  if (data.gatePassNo && String(data.gatePassNo).trim()) {
    gatePassNo = String(data.gatePassNo).trim();
  }
if (isGatePassOnly && !gatePassNo)
    return { success: false, message: 'Gate Pass No. is required.' };

  // Block second gate pass if JC already has one
  if (gatePassNo) {
    const gpCheckRows = ledger.getDataRange().getValues();
    const gpCheckHdrs = gpCheckRows[0];
    const gpJcCol  = gpCheckHdrs.indexOf('JcNo');
    const gpNoCol  = gpCheckHdrs.indexOf('GatePassNo');
    if (gpJcCol !== -1 && gpNoCol !== -1 && gpCheckRows.length > 1) {
      for (let i = 1; i < gpCheckRows.length; i++) {
        if (String(gpCheckRows[i][gpJcCol]||'').trim() === String(data.jcNo).trim()
            && String(gpCheckRows[i][gpNoCol]||'').trim()) {
          return { success: false, message: 'Gate Pass already issued for JC ' + data.jcNo + '. Cannot issue again.' };
        }
      }
    }
  }

  // - MOP validation -
  let mop = String(data.modeOfPayment || '').trim();
  if (!isGatePassOnly) {
    if (!mop) return { success: false, message: 'MOP_REQUIRED' };
    if (!data.sessionToken) return { success: false, message: 'MOP_SESSION_MISSING' };

    const mopList = getCachedMOPList_(data.clientCode, data.sessionToken, 'CASHIER');

if (!mopList.length) {
  return { success: false, message: 'MOP_MASTER_ERROR' };
}

if (!mopList.includes(mop)) {
  return { success: false, message: 'INVALID_MOP: ' + mop };
}
  }

  const normH = h => String(h || '').replace(/\s+/g, '');
  let receiptNo = '';

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    ledgerRows = ledger.getDataRange().getValues();
    ledgerHdrs = ledgerRows[0];

    if (gatePassNo) {
      const gpCol = ledgerHdrs.indexOf('GatePassNo');
      if (gpCol !== -1 && ledgerRows.length > 1) {
        for (let i = 1; i < ledgerRows.length; i++) {
          if (String(ledgerRows[i][gpCol]||'').trim() === gatePassNo) {
            lock.releaseLock();
            return { success: false, message: 'Gate Pass No. ' + gatePassNo + ' already used.' };
          }
        }
      }
    }

if (!isGatePassOnly) {
      receiptNo = getNextReceiptNo_(data.clientCode, ledger, ledgerHdrs, prefixCfg.receiptPrefix);
    }

    const newRow = {
      JcNo:          data.jcNo,
      ClientCode:    data.clientCode,
      ReceiptNo:     receiptNo,
      ReceiptDate:   isGatePassOnly ? '' : formatDateIndian(data.receiptDate),
      ReceiptRs:     isGatePassOnly ? 0  : (Number(data.receiptRs) || 0),
      ModeOfPayment: isGatePassOnly ? '' : mop,
      GatePassNo:    gatePassNo,
      GatePassDate:  data.gatePassDate ? formatDateIndian(data.gatePassDate) : '',
      GatePassOnly:  isGatePassOnly ? 'YES' : '',
      Remarks:       data.remarks    || '',
      CollectedBy:   data.submittedBy,
      CollectedAt:   formatDateIndian(data.submittedAt),
      Timestamp:     new Date()
    };

    ledger.appendRow(ledgerHdrs.map(h => {
      if (newRow[h] !== undefined) return newRow[h];
      const normKey = normH(h);
      const match = Object.keys(newRow).find(k => normH(k) === normKey);
      return match !== undefined ? newRow[match] : '';
    }));

  } finally {
    lock.releaseLock();
  }

  ensureCashTabRow_(clientSS, data.clientCode, data.jcNo);

  if (gatePassNo && data.gatePassDate) {
    try { sendGatePassOwnerAlert_(data, prefixCfg, gatePassNo, receiptNo); }
    catch (mailErr) { logSecurityEvent('EMAIL_ALERT_ERROR','',{error:mailErr.toString(),jcNo:data.jcNo}); }
  }

  try {
    const tabs2      = getClientTabNames(data.clientCode);
    const billSheet2 = ensureBillTab_(clientSS, tabs2.billTabName);
    const billRows2  = billSheet2.getDataRange().getValues();
    const billHdrs2  = billRows2[0];
    const bjCol2     = billHdrs2.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
    const biCol2     = billHdrs2.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
    let invoiceRs2   = 0;
    if (bjCol2 !== -1 && biCol2 !== -1) {
      for (let i = 1; i < billRows2.length; i++) {
        if (String(billRows2[i][bjCol2]||'').trim() === String(data.jcNo).trim()) {
          invoiceRs2 = safeNum_(billRows2[i][biCol2]); break;
        }
      }
    }
    const ledger3     = ensurePaymentLedger_(clientSS, tabs2.ledgerTabName);
    const ledgerRows3 = ledger3.getDataRange().getValues();
    const ledgerHdrs3 = ledgerRows3[0];
    const lJcCol3     = ledgerHdrs3.indexOf('JcNo');
    const lRsCol3     = ledgerHdrs3.indexOf('ReceiptRs');
    let totalCollected2 = 0;
    if (lJcCol3 !== -1 && ledgerRows3.length > 1) {
      ledgerRows3.slice(1).forEach(row => {
        if (String(row[lJcCol3]||'').trim() === String(data.jcNo).trim())
          totalCollected2 += safeNum_(row[lRsCol3]);
      });
    }

    const isFullyPaid = invoiceRs2 > 0 && totalCollected2 >= invoiceRs2;
    const hasGatePass = !!gatePassNo;

    let newStatus = '';
const lGpCol3     = ledgerHdrs3.indexOf('GatePassNo');
    const lGpDate3    = ledgerHdrs3.indexOf('GatePassDate');
    let alreadyHasGP = false;
    if (lGpCol3 !== -1 && ledgerRows3.length > 1) {
      ledgerRows3.slice(1).forEach(row => {
        if (String(row[lJcCol3]||'').trim() === String(data.jcNo).trim()
            && String(row[lGpCol3]||'').trim()
            && (lGpDate3 === -1 || String(row[lGpDate3]||'').trim())) {
          alreadyHasGP = true;
        }
      });
    }
    const effectiveGP = hasGatePass || alreadyHasGP;

    if (effectiveGP) {
      newStatus = isFullyPaid ? 'DELIVERED' : 'DELIVERED_UNPAID';
    } else if (!isGatePassOnly) {
      if (invoiceRs2 > 0 && isFullyPaid)               newStatus = 'PAID';
      else if (invoiceRs2 > 0 && totalCollected2 > 0)  newStatus = 'PARTIAL_PAID';
      else if (invoiceRs2 === 0 && totalCollected2 > 0) newStatus = 'BILLED';
    }
    if (newStatus) {
      updateStatusAllTabs_(clientSS, data.clientCode, data.jcNo, newStatus);
    }
    
  } catch(statusErr) {
    logSecurityEvent('STATUS_CALC_ERROR', '', { error: statusErr.toString(), jcNo: data.jcNo });
  }

  const msg = isGatePassOnly
    ? 'Gate Pass ' + gatePassNo + ' issued for JC ' + data.jcNo
    : 'Payment '   + receiptNo  + ' recorded for JC ' + data.jcNo;
  return { success: true, message: msg, receiptNo, gatePassNo };
}

function sendGatePassOwnerAlert_(data, prefixCfg, gatePassNo, receiptNo) {
  const ownerEmail = prefixCfg.ownerEmail;
  if (!ownerEmail) return;

  const clientSS = getClientSS_(data.clientCode);
  if (!clientSS)  return;

  const tabs      = getClientTabNames(data.clientCode);
  const billSheet = ensureBillTab_(clientSS, tabs.billTabName);
  const billRows  = billSheet.getDataRange().getValues();
  const billHdrs  = billRows[0];
  const bjCol     = billHdrs.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
  const biCol     = billHdrs.findIndex(h => String(h).trim() === 'Invoice (Rs.)');
  let invoiceRs   = 0;
  if (bjCol !== -1 && biCol !== -1) {
    for (let i = 1; i < billRows.length; i++) {
      if (String(billRows[i][bjCol]||'').trim() === String(data.jcNo).trim()) {
        invoiceRs = safeNum_(billRows[i][biCol]); break;
      }
    }
  }

  const ledger     = ensurePaymentLedger_(clientSS, tabs.ledgerTabName);
  const ledgerRows = ledger.getDataRange().getValues();
  const ledgerHdrs = ledgerRows[0];
  const lJcCol     = ledgerHdrs.indexOf('JcNo');
  const lRsCol     = ledgerHdrs.indexOf('ReceiptRs');
  let totalCollected = 0;
  if (ledgerRows.length > 1) {
    ledgerRows.slice(1).forEach(row => {
      if (String(row[lJcCol]||'').trim() === String(data.jcNo).trim())
        totalCollected += safeNum_(row[lRsCol]);
    });
  }

  const outstanding = invoiceRs - totalCollected;
  if (invoiceRs > 0 && outstanding <= 0) return; // fully paid - no alert

  const subject = '- Gate Pass Issued - Outstanding Balance | ' + data.jcNo;
  const body = [
    'Dear Owner,',
    '',
    'A Gate Pass has been issued for a JC with an outstanding balance.',
    '',
    'JC No.        : ' + data.jcNo,
    'Customer      : ' + (data.partyName  || 'N/A'),
    'Vehicle       : ' + (data.vehicleReg || 'N/A'),
    'Gate Pass No. : ' + gatePassNo,
    'Gate Pass Date: ' + (data.gatePassDate || 'N/A'),
    '',
    'Invoice Amount  : -' + invoiceRs,
    'Total Collected : -' + totalCollected,
    'Outstanding     : -' + (invoiceRs > 0 ? outstanding : 'Not yet billed'),
    invoiceRs === 0 ? '- Vehicle left WITHOUT billing.' : '',
    '',
    'Cashier : ' + (data.submittedBy || 'N/A'),
    'Date    : ' + (data.submittedAt || new Date().toISOString().split('T')[0]),
    '',
    'Please follow up with the customer.',
    '- WS Register (Automated Alert)'
  ].filter(l => l !== undefined).join('\n');

  MailApp.sendEmail({ to: ownerEmail, subject, body });
}

// -
// moveToBillingSheets_ (called on Section 3 close from Android app)
// -

function moveToBillingSheets_(jcRow, headers, clientCode) {
  try {
    const clientSS = getClientSS_(clientCode);
    if (!clientSS) { logSecurityEvent('BILLING_MOVE_ERROR','',{error:'clientSheetId not found',clientCode}); return; }

    const tabs = getClientTabNames(clientCode);
    const jcNo = jcRow[headers.indexOf('JcNo')] || '';
    const fi   = (aliases) => { const idx = findHeaderColumnIndex_(headers, aliases); return idx===-1?'':String(jcRow[idx]||''); };

    const billSheet   = ensureBillTab_(clientSS, tabs.billTabName);
    const billRows    = billSheet.getDataRange().getValues();
    const billHeaders = billRows[0];
    const jcCol       = billHeaders.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
    const exists      = jcCol !== -1 && billRows.slice(1).some(r => String(r[jcCol]).trim() === String(jcNo).trim());
    if (!exists) {
      const dataMap = {
        'JC No.': jcNo, 'Party Name': fi(['PartyName','CustomerName']),
        'Mobile': fi(['Mobile','CustomerMobile']), 'Vehicle Reg': fi(['VehicleReg','VehicleNo']),
        'Service Type': fi(['ServiceType']), 'Model Name': fi(['ModelName','Model']),
        'Advisor': fi(['AdvisorName']), 'Invoice (Rs.)':'', 'Invoice No.':'', 'Inv. Date':''
      };
      billSheet.appendRow(billHeaders.map(h => dataMap[h] !== undefined ? dataMap[h] : ''));
    }

    const cashSheet   = ensureCashTab_(clientSS, tabs.cashTabName);
    const cashRows    = cashSheet.getDataRange().getValues();
    const cashHeaders = cashRows[0];
    const jcCol2      = cashHeaders.findIndex(h => ['JC No.','JcNo'].includes(String(h).trim()));
    const exists2     = jcCol2 !== -1 && cashRows.slice(1).some(r => String(r[jcCol2]).trim() === String(jcNo).trim());
    if (!exists2) {
      const cashMap = {
        'JC No.': jcNo, 'Party Name': fi(['PartyName','CustomerName']),
        'Mobile': fi(['Mobile','CustomerMobile']), 'Vehicle Reg': fi(['VehicleReg','VehicleNo']),
        'Service Type': fi(['ServiceType']), 'Model Name': fi(['ModelName','Model']),
        'Invoice (Rs.)': 0, 'Total Due Rs.': 0
      };
      cashSheet.appendRow(cashHeaders.map(h => cashMap[h] !== undefined ? cashMap[h] : ''));
    }
  } catch (e) {
    logSecurityEvent('BILLING_MOVE_ERROR', '', { error: e.toString(), clientCode });
  }
}

// -
// JC HELPERS (Android App)
// -

function getJCHeaders() {
  return ['JcNo','PartyName','Mobile','VehicleReg','ServiceType','ModelName','PlateColor','Addon_Selected',
          'Estimate','AdvisorName','AdvisorMobile',
          'ClientCode','Prefix','DmsJcNo','Technician','JcDate','FloorSupervisor','AddlEstimate',
          'AddlEstNotes','TotalEstimate','PendingReason','FinalInspection','FinalInspectionAt',
          'FinalInspectionBy','JcStatus','Section1Locked','Section2Locked','Section3Locked',
          'Section2LockedAt','Section2LockedBy','LastOverriddenBy','LastOverriddenAt','CreatedAt','Complaint'];
}

function seedModernJcHeaders_(sheet) {
  const h = getJCHeaders();
  sheet.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function getOrCreateJCSheet(ss, sheetName) {
  sheetName = String(sheetName || 'JobCards').trim();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) { sheet = ss.insertSheet(sheetName); seedModernJcHeaders_(sheet); return sheet; }
  if (sheet.getLastRow() === 0) { seedModernJcHeaders_(sheet); return sheet; }
  const fh = String(sheet.getRange(1,1).getValue()||'').replace(/\s+/g,'').toLowerCase();
  if (fh === 'jobcardno') { sheet.clearContents(); seedModernJcHeaders_(sheet); }
  return sheet;
}

function findJCRow(jcSheet, jcNo) {
  const data = jcSheet.getDataRange().getValues();
  if (data.length < 1) return { rowIndex: -1, rowData: null, headers: [] };
  const headers = data[0];
  let idCol = headers.indexOf('JcNo');
  if (idCol === -1) idCol = headers.indexOf('JobCardNo');
  if (idCol === -1) return { rowIndex: -1, rowData: null, headers };
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]) === String(jcNo)) return { rowIndex: i, rowData: data[i], headers };
  }
  return { rowIndex: -1, rowData: null, headers };
}

function detectJobCardLayout_(jcSheet) {
  const lr = jcSheet.getLastRow(); if (lr < 1) return 'MODERN';
  const headers = jcSheet.getRange(1,1,1,Math.max(jcSheet.getLastColumn(),1)).getValues()[0];
  const norm    = h => String(h||'').replace(/\s+/g,'').toLowerCase();
  const h0      = norm(headers[0]);
  if (h0 === 'jobcardno') return 'LEGACY';
  if (h0 === 'jcno')      return 'MODERN';
  const blob = headers.map(norm).join('|');
  if (blob.includes('jobcardno'))                                    return 'LEGACY';
  if (blob.includes('customername') && !blob.includes('partyname')) return 'LEGACY';
  return 'MODERN';
}

function mapSheetRowToJcDetail(r) {
  const s = v => v == null ? '' : String(v);
  const n = v => { const x = Number(v); return isNaN(x) ? 0 : x; };
  const b = v => v === true || v === 'TRUE';
  return {
    jcNo: s(r['JcNo']), partyName: s(r['PartyName']), mobile: s(r['Mobile']),
    vehicleReg: s(r['VehicleReg']), serviceType: s(r['ServiceType']), modelName: s(r['ModelName']),
    plateColor: s(r['PlateColor']),
    estimate: n(r['Estimate']),
    complaint: s(r['Complaint']), advisorName: s(r['AdvisorName']),
    advisorMobile: s(r['AdvisorMobile']), clientCode: s(r['ClientCode']), prefix: s(r['Prefix']),
    dmsJcNo: s(r['DmsJcNo']), technician: s(r['Technician']), jcDate: s(r['JcDate']),
    floorSupervisor: s(r['FloorSupervisor']), addlEstimate: n(r['AddlEstimate']),
    addlEstNotes: s(r['AddlEstNotes']), totalEstimate: n(r['TotalEstimate']),
    pendingReason: s(r['PendingReason']), finalInspection: s(r['FinalInspection']),
    finalInspectionAt: s(r['FinalInspectionAt']), finalInspectionBy: s(r['FinalInspectionBy']),
    jcStatus: normalizeModernJcStatus_(r['JcStatus']),
    section1Locked: b(r['Section1Locked']), section2Locked: b(r['Section2Locked']),
    section3Locked: b(r['Section3Locked']), section2LockedAt: s(r['Section2LockedAt']),
    section2LockedBy: s(r['Section2LockedBy']), lastOverriddenBy: s(r['LastOverriddenBy']),
    lastOverriddenAt: s(r['LastOverriddenAt']), createdAt: s(r['CreatedAt']), addons: s(r['Addon_Selected'])
  };
}

function mapLegacyRowToJcDetail_(r) {
  const s  = v => v == null ? '' : String(v);
  const n  = v => { const x = Number(v); return isNaN(x) ? 0 : x; };
  const st = legacySheetStatusToJcStatus_(r['Status']);
  return {
    jcNo: s(r['JobCardNo']), partyName: s(r['CustomerName']), mobile: s(r['CustomerMobile']),
    vehicleReg: s(r['VehicleNo']), serviceType: s(r['ServiceType']), modelName: s(r['Model']),
    plateColor: s(r['PlateColor']),
    estimate: n(r['EstimateCost']), advisorName: s(r['AdvisorName']),
    advisorMobile: '', clientCode: '', prefix: '', dmsJcNo: '', technician: '',
    jcDate: s(r['JobCardDate']), floorSupervisor: '', addlEstimate: 0, addlEstNotes: '',
    totalEstimate: n(r['EstimateCost']), pendingReason: '',
    finalInspection: st==='JC_CLOSED'?'OK':'', finalInspectionAt:'', finalInspectionBy:'',
    jcStatus: st, section1Locked: true, section2Locked: false, section3Locked: st==='JC_CLOSED',
    complaint: '', lastOverriddenBy: '', lastOverriddenAt: '', createdAt: s(r['Timestamp']||r['JobCardDate'])
  };
}

function getDropdowns(payload) {
  if (!validateClientAccess(payload.deviceId, payload.sheetId))
    return { success: false, message: 'Access denied.' };
  try {
    const ss = SpreadsheetApp.openById(payload.sheetId);
    const ms = ss.getSheetByName('Masters') || ss.getSheetByName('Master');
    if (!ms) return { success: false, message: 'Masters sheet not found' };
    const data    = ms.getDataRange().getValues();
    const headers = data[0];
    const getCol  = (cands) => {
      const idx = findHeaderColumnIndex_(headers, cands);
      return idx === -1 ? [] : data.slice(1).map(r => r[idx]).filter(v => v !== '' && v != null);
    };
    let addons = [];
    const addonsSheet = ss.getSheetByName('Addons');
    if (addonsSheet && addonsSheet.getLastRow() > 1) {
      const addonsData = addonsSheet.getDataRange().getValues();
      const addonsHeaders = addonsData[0];
      const idxId = findHeaderColumnIndex_(addonsHeaders, ['AddonID', 'Addon ID']);
      const idxCat = findHeaderColumnIndex_(addonsHeaders, ['Category']);
      const idxName = findHeaderColumnIndex_(addonsHeaders, ['AddonName', 'Addon Name']);
      const idxOrder = findHeaderColumnIndex_(addonsHeaders, ['DisplayOrder', 'Display Order']);
      const idxActive = findHeaderColumnIndex_(addonsHeaders, ['IsActive', 'Is Active']);
      
      if (idxId !== -1 && idxName !== -1) {
        addons = addonsData.slice(1).map(r => ({
          addonId: String(r[idxId] || ''),
          category: idxCat !== -1 ? String(r[idxCat] || '') : '',
          addonName: String(r[idxName] || ''),
          displayOrder: idxOrder !== -1 ? (Number(r[idxOrder]) || 0) : 0,
          isActive: idxActive !== -1 ? (String(r[idxActive]).toLowerCase() === 'true' || r[idxActive] === true) : true
        })).filter(a => a.isActive && a.addonId !== '').sort((a, b) => a.displayOrder - b.displayOrder);
      }
    } else {
      console.warn("Addons tab is missing or empty in client sheet: " + payload.sheetId);
    }

    return {
      success: true,
      serviceTypes:     getCol(['ServiceType',     'Service Type']),
      modelNames:       getCol(['ModelName',        'Model Name', 'Model']),
      technicians:      getCol(['Technician',       'Technicians']),
      pendingReasons:   getCol(['PendingReason',    'Pending Reason']),
      floorSupervisors: getCol(['FloorSupervisor',  'Floor Supervisor']),
      addons:           addons
    };
  } catch (err) { return { success: false, message: err.toString() }; }
}

function saveJC(payload) {
  if (!validateClientAccess(payload.deviceId, payload.sheetId))
    return { success: false, message: 'Access denied.' };
  const sheetId   = String(payload.sheetId   || '').trim();
  const sheetName = String(payload.sheetName || 'JobCards').trim();
  const jcData    = (payload.jcData && typeof payload.jcData === 'object' && !Array.isArray(payload.jcData)) ? payload.jcData : {};
  if (!sheetId) return { success: false, message: 'sheetId missing' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const ss      = SpreadsheetApp.openById(sheetId);
    const headers = getJCHeaders();
    const ensureCols = (sh, n) => { const c = sh.getMaxColumns(); if (c < n) sh.insertColumnsAfter(c, n - c); };
    let jobSheet  = ss.getSheetByName(sheetName);
    if (!jobSheet) {
      jobSheet = ss.insertSheet(sheetName); ensureCols(jobSheet, headers.length);
      jobSheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold'); jobSheet.setFrozenRows(1);
    } else if (jobSheet.getLastRow() === 0) {
      ensureCols(jobSheet, headers.length); jobSheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');
    } else {
      const fh = String(jobSheet.getRange(1,1).getValue()||'').replace(/\s+/g,'').toLowerCase();
      if (fh === 'jobcardno') { jobSheet.clearContents(); ensureCols(jobSheet, headers.length); jobSheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold'); }
    }

    let currentHeaders = jobSheet.getRange(1, 1, 1, jobSheet.getMaxColumns()).getValues()[0].map(h => String(h).trim());
    let addonColIndex = currentHeaders.findIndex(h => h === 'Addon_Selected');
    if (addonColIndex === -1) {
      const emptyIdx = currentHeaders.findIndex(h => h === '');
      if (emptyIdx !== -1) {
        jobSheet.getRange(1, emptyIdx + 1).setValue('Addon_Selected');
        currentHeaders[emptyIdx] = 'Addon_Selected';
      } else {
        jobSheet.insertColumnsAfter(jobSheet.getMaxColumns(), 1);
        jobSheet.getRange(1, jobSheet.getMaxColumns()).setValue('Addon_Selected');
        currentHeaders.push('Addon_Selected');
      }
      jobSheet.getRange(1, 1, 1, jobSheet.getMaxColumns()).setFontWeight('bold');
    }

    const seqNo = jobSheet.getLastRow();
    const pref  = String(jcData.prefix || 'JC').trim() || 'JC';
    const jcNo  = pref + '_' + formatDate(new Date()) + '_' + String(seqNo).padStart(4, '0');
    const map   = {
      JcNo: jcNo, PartyName: jcData.partyName||'', Mobile: jcData.mobile||'',
      VehicleReg: jcData.vehicleReg||'', ServiceType: jcData.serviceType||'',
      ModelName: jcData.modelName||'', PlateColor: jcData.plateColor||'',
      Estimate: jcData.estimate||0,
      AdvisorName: jcData.advisorName||'',
      AdvisorMobile: jcData.advisorMobile||'', ClientCode: jcData.clientCode||'',
      Prefix: jcData.prefix||'', DmsJcNo:'', Technician:'', JcDate:'',
      FloorSupervisor:'', AddlEstimate:0, AddlEstNotes:'',
      TotalEstimate: jcData.estimate||0, PendingReason:'', FinalInspection:'',
      FinalInspectionAt:'', FinalInspectionBy:'',
      JcStatus: jcData.jcStatus||'INTAKE_OPEN',
      Section1Locked: jcData.section1Locked !== false && jcData.section1Locked !== 'false',
      Section2Locked: false, Section3Locked: false,
      Section2LockedAt:'', Section2LockedBy:'', LastOverriddenBy:'', LastOverriddenAt:'',
      CreatedAt: jcData.createdAt ? new Date(jcData.createdAt) : new Date(),
      Complaint: jcData.complaint||'',
      Addon_Selected: jcData.addons||''
    };
    jobSheet.appendRow(currentHeaders.map(h => map[h] !== undefined ? map[h] : ''));
    return { success: true, jcNo, message: 'Saved successfully.' };
  } catch (err) {
    return { success: false, message: err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function updateJC(payload) {
  if (!validateClientAccess(payload.deviceId, payload.sheetId))
    return { success: false, message: 'Access denied.' };
  const { sheetId, sheetName, jcNo, updates = {}, section } = payload;
  try {
    const ss      = SpreadsheetApp.openById(sheetId);
    const jcSheet = getOrCreateJCSheet(ss, sheetName);

    let currentHeaders = jcSheet.getRange(1, 1, 1, jcSheet.getMaxColumns()).getValues()[0].map(h => String(h).trim());
    let addonColIndex = currentHeaders.findIndex(h => h === 'Addon_Selected');
    if (addonColIndex === -1) {
      const emptyIdx = currentHeaders.findIndex(h => h === '');
      if (emptyIdx !== -1) {
        jcSheet.getRange(1, emptyIdx + 1).setValue('Addon_Selected');
      } else {
        jcSheet.insertColumnsAfter(jcSheet.getMaxColumns(), 1);
        jcSheet.getRange(1, jcSheet.getMaxColumns()).setValue('Addon_Selected');
      }
      jcSheet.getRange(1, 1, 1, jcSheet.getMaxColumns()).setFontWeight('bold');
    }

    const found   = findJCRow(jcSheet, jcNo);
    if (found.rowIndex === -1) return { success: false, message: 'JC not found: ' + jcNo };

    const rowData = found.rowData.slice(), headers = found.headers;
    const setVal  = (col, val) => { const idx = headers.indexOf(col); if (idx !== -1) rowData[idx] = val; };
    const layout  = detectJobCardLayout_(jcSheet);

    if (layout === 'LEGACY') {
      if (section === 2) {
        const remIdx = headers.indexOf('Remarks'), extra = [];
        if (updates.dmsJcNo)         extra.push('DMS:'     + updates.dmsJcNo);
        if (updates.technician)      extra.push('Tech:'    + updates.technician);
        if (updates.jcDate)          extra.push('JCDate:'  + updates.jcDate);
        if (updates.floorSupervisor) extra.push('FS:'      + updates.floorSupervisor);
        if (updates.pendingReason)   extra.push('Pending:' + updates.pendingReason);
        if (extra.length && remIdx !== -1) {
          const cur = String(rowData[remIdx]||'').trim();
          rowData[remIdx] = cur ? cur + ' | ' + extra.join(' | ') : extra.join(' | ');
        }
        if (updates.totalEstimate != null && headers.indexOf('EstimateCost') !== -1)
          setVal('EstimateCost', updates.totalEstimate);
      } else if (section === 3) {
        setVal('Status', 'Closed');
      }
      jcSheet.getRange(found.rowIndex+1,1,1,rowData.length).setValues([rowData]);
      return { success: true, message: 'JC updated successfully.' };
    }

    const s1Map = {
      partyName:'PartyName', mobile:'Mobile', vehicleReg:'VehicleReg',
      serviceType:'ServiceType', modelName:'ModelName', plateColor:'PlateColor',
      estimate:'Estimate', complaint:'Complaint',
      addons:'Addon_Selected'
    };

    if (section === 1) {
      Object.keys(s1Map).forEach(k => { if (updates[k] != null) setVal(s1Map[k], updates[k]); });
      if (updates.lastOverriddenBy) {
        setVal('LastOverriddenBy', updates.lastOverriddenBy);
        setVal('LastOverriddenAt', updates.lastOverriddenAt ? new Date(updates.lastOverriddenAt) : new Date());
      }
      setVal('Section1Locked', true);
      const stIdx = headers.indexOf('JcStatus');
      if (stIdx !== -1 && normalizeModernJcStatus_(rowData[stIdx]) === 'INTAKE_OPEN') setVal('JcStatus','JC_OPEN');

    } else if (section === 2) {
      const s2Idx    = headers.indexOf('Section2Locked');
      const wasLocked = s2Idx !== -1 && truthyCell_(rowData[s2Idx]);
      const wantLock  = updates.section2Locked !== false && updates.section2Locked !== 'false';
      setVal('DmsJcNo',updates.dmsJcNo||'');        setVal('Technician',updates.technician||'');
      setVal('JcDate',updates.jcDate||'');           setVal('FloorSupervisor',updates.floorSupervisor||'');
      setVal('AddlEstimate',updates.addlEstimate||0); setVal('AddlEstNotes',updates.addlEstNotes||'');
      setVal('TotalEstimate',updates.totalEstimate||0); setVal('PendingReason',updates.pendingReason||'');
      if (wantLock) {
        setVal('Section2Locked', true);
        if (!wasLocked) { setVal('Section2LockedAt', new Date()); setVal('Section2LockedBy', updates.lockedBy||''); }
      }
      if (updates.jcStatus) setVal('JcStatus', updates.jcStatus);
      else if (wantLock && !wasLocked) setVal('JcStatus','JC_OPEN');

    } else if (section === 3) {
      setVal('FinalInspection','OK');
      setVal('FinalInspectionAt', new Date());
      setVal('FinalInspectionBy', updates.lockedBy || updates.inspectionBy || '');
      setVal('Section3Locked', true);
      setVal('JcStatus','JC_CLOSED');
      try {
        const clientCode = payload.clientCode || getClientCodeFromDevice(payload.deviceId);
        if (clientCode) moveToBillingSheets_(rowData, headers, clientCode);
      } catch (e) {
        logSecurityEvent('BILLING_MOVE_ERROR', payload.deviceId, { error: e.toString(), jcNo });
      }
    }

    jcSheet.getRange(found.rowIndex+1,1,1,rowData.length).setValues([rowData]);
    return { success: true, message: 'JC updated successfully.' };
  } catch (err) { return { success: false, message: err.toString() }; }
}

function overrideJC(payload) {
  const { sheetId, sheetName, jcNo, updates={}, overriddenBy, deviceId } = payload;
  const ss    = SpreadsheetApp.openById(MASTER_SHEET_ID);
  let serverRole = '';
  const user = getUserByDeviceId_(deviceId);
  if (user && user.isActive && user.isApproved) {
    serverRole = user.role;
  }
  if (serverRole !== 'ADMIN' && serverRole !== 'FLOOR_SUPERVISOR')
    return { success: false, message: 'Insufficient permissions.' };
  if (!validateClientAccess(deviceId, sheetId))
    return { success: false, message: 'Access denied.' };
  try {
    const jcSheet = getOrCreateJCSheet(SpreadsheetApp.openById(sheetId), sheetName);
    const found   = findJCRow(jcSheet, jcNo);
    if (found.rowIndex === -1) return { success: false, message: 'JC not found: ' + jcNo };
    const rowData = found.rowData.slice(), headers = found.headers;
    const setVal  = (col, val) => { const idx = headers.indexOf(col); if (idx !== -1) rowData[idx] = val; };
    const layout  = detectJobCardLayout_(jcSheet);
    if (layout === 'MODERN') {
      const stIdx = headers.indexOf('JcStatus');
      if (stIdx !== -1 && normalizeModernJcStatus_(rowData[stIdx]) === 'JC_CLOSED')
        return { success: false, message: 'JC is closed and cannot be overridden.' };
      Object.keys(updates).forEach(k => setVal(k, updates[k]));
      setVal('LastOverriddenBy', overriddenBy);
      setVal('LastOverriddenAt', new Date());
    } else {
      if (updates.PartyName  != null) setVal('CustomerName',   updates.PartyName);
      if (updates.Mobile     != null) setVal('CustomerMobile', updates.Mobile);
      if (updates.VehicleReg != null) setVal('VehicleNo',      updates.VehicleReg);
      if (updates.Estimate   != null) setVal('EstimateCost',   updates.Estimate);
      const remIdx = headers.indexOf('Remarks');
      if (remIdx !== -1) {
        const bits = [updates.PendingReason, updates.AddlEstNotes]
          .map(x => String(x||'').trim()).filter(Boolean);
        const cur  = String(rowData[remIdx]||'').trim();
        rowData[remIdx] = [cur, ...bits, 'Override:'+overriddenBy+'@'+new Date().toISOString()].filter(Boolean).join(' | ');
      }
    }
    jcSheet.getRange(found.rowIndex+1,1,1,rowData.length).setValues([rowData]);
    return { success: true, message: 'JC overridden successfully.' };
  } catch (err) { return { success: false, message: err.toString() }; }
}

function getJCList(payload) {
  if (!validateClientAccess(payload.deviceId, payload.sheetId))
    return { success: false, message: 'Access denied.' };
  const { sheetId, sheetName, advisorName, filterDate, filterStatus, deviceId } = payload;
  let role = 'ADVISOR';
  try {
    const user = getUserByDeviceId_(deviceId);
    if (user && user.isActive && user.isApproved) {
      role = user.role;
    }
  } catch (e) {
    // fallback to ADVISOR
  }
  try {
    const ss      = SpreadsheetApp.openById(sheetId);
    const jcSheet = getOrCreateJCSheet(ss, sheetName);
    const data    = jcSheet.getDataRange().getValues();
    if (data.length <= 1) return { success: true, jcList: [] };
    const headers = data[0];
    let rows = data.slice(1).map(row => { const obj={}; headers.forEach((h,i)=>{obj[h]=row[i];}); return obj; });
    const layout = detectJobCardLayout_(jcSheet);
    if (role === 'ADVISOR') rows = rows.filter(r => r['AdvisorName'] === advisorName);
    if (filterDate) {
      const fd = String(filterDate).trim(), isYmd = fd.includes('-') && fd.length >= 8;
      rows = rows.filter(r => {
        const d = layout==='LEGACY' ? (r['Timestamp']||r['JobCardDate']) : r['CreatedAt'];
        if (!d) return false;
        return isYmd ? formatDateYmd_(new Date(d)) === fd : formatDate(new Date(d)) === fd;
      });
    }
    if (filterStatus && filterStatus !== 'ALL' && String(filterStatus).trim()) {
      const parts = String(filterStatus).split(',').map(s=>s.trim()).filter(Boolean);
      rows = rows.filter(r => {
        const st = layout==='LEGACY' ? legacySheetStatusToJcStatus_(r['Status']) : normalizeModernJcStatus_(r['JcStatus']);
        return parts.includes(st);
      });
    }
    const summary = layout === 'LEGACY'
      ? rows.map(r => { const st=legacySheetStatusToJcStatus_(r['Status']); return {jcNo:r['JobCardNo'],partyName:r['CustomerName'],mobile:r['CustomerMobile'],vehicleReg:r['VehicleNo'],serviceType:r['ServiceType'],modelName:r['Model'],estimate:Number(r['EstimateCost'])||0,totalEstimate:Number(r['EstimateCost'])||0,jcStatus:st,finalInspection:st==='JC_CLOSED'?'OK':'',advisorName:r['AdvisorName'],pendingReason:'',createdAt:r['Timestamp']||r['JobCardDate'],dmsJcNo:'',technician:'',section2Locked:false,section3Locked:st==='JC_CLOSED'}; })
      : rows.map(r => ({jcNo:r['JcNo'],partyName:r['PartyName'],mobile:r['Mobile'],vehicleReg:r['VehicleReg'],serviceType:r['ServiceType'],modelName:r['ModelName'],estimate:Number(r['Estimate'])||0,totalEstimate:Number(r['TotalEstimate'])||0,jcStatus:normalizeModernJcStatus_(r['JcStatus']),finalInspection:r['FinalInspection'],advisorName:r['AdvisorName'],pendingReason:r['PendingReason'],createdAt:r['CreatedAt'],dmsJcNo:r['DmsJcNo'],technician:r['Technician'],section2Locked:r['Section2Locked']===true||r['Section2Locked']==='true',section3Locked:r['Section3Locked']===true||r['Section3Locked']==='true'}));
    return { success: true, jcList: summary };
  } catch (err) { return { success: false, message: err.toString() }; }
}

function getJCDetail(payload) {
  if (!validateClientAccess(payload.deviceId, payload.sheetId))
    return { success: false, message: 'Access denied.' };
  const { sheetId, sheetName, jcNo } = payload;
  try {
    const ss      = SpreadsheetApp.openById(sheetId);
    const jcSheet = getOrCreateJCSheet(ss, sheetName);
    const found   = findJCRow(jcSheet, jcNo);
    if (!found.rowData) return { success: false, message: 'JC not found' };
    const obj = {}; found.headers.forEach((h,i) => { obj[h] = found.rowData[i]; });
    const layout = detectJobCardLayout_(jcSheet);
    return { success: true, jc: layout==='LEGACY' ? mapLegacyRowToJcDetail_(obj) : mapSheetRowToJcDetail(obj) };
  } catch (err) { return { success: false, message: err.toString() }; }
}

function submitJobCard(data) {
  if (!data || !data.sheetId) return json({ success: false, message: 'sheetId missing' });
  const ss = SpreadsheetApp.openById(data.sheetId);
  let jobSheet = ss.getSheetByName('JobCards');
  if (!jobSheet) {
    jobSheet = ss.insertSheet('JobCards');
    jobSheet.appendRow(['JobCardNo','JobCardDate','VehicleNo','Make','Model','PlateColor','EstimateCost',
                        'CustomerName','CustomerMobile','ServiceType','Remarks','Timestamp','AdvisorName','Status','Odometer']);
  }
  
  const headers = jobSheet.getRange(1, 1, 1, jobSheet.getMaxColumns()).getValues()[0].map(h => String(h).trim());
  
  const map = {
    'JobCardNo': data.jobCardNo || '',
    'JobCardDate': data.jobCardDate || new Date(),
    'VehicleNo': (data.vehicleNo || '').toUpperCase(),
    'Make': 'Toyota',
    'Model': data.model || '',
    'PlateColor': data.plateColor || '',
    'EstimateCost': Number(data.estimateCost) || 0,
    'CustomerName': data.customerName || '',
    'CustomerMobile': data.customerMobile || '',
    'ServiceType': data.serviceType || '',
    'Remarks': data.remarks || '',
    'Timestamp': new Date(),
    'AdvisorName': data.advisorName || '',
    'Status': 'New',
    'Odometer': data.odometer || ''
  };
  
  const rowData = headers.map(h => map[h] !== undefined ? map[h] : '');
  jobSheet.appendRow(rowData);
  
  return json({ success: true, jobCardNo: data.jobCardNo, message: 'Job Card saved successfully' });
}

// -
// DEBUG / TEST HELPERS
// -

function debug_EDPList_final() {
  const CLIENT_CODE = 'VTOYOTA';
  Logger.log('=== EDP Debug ===');
  try {
    const result = getEDPJCList({ clientCode: CLIENT_CODE, _internal: true });
    Logger.log('Success: '  + result.success);
    Logger.log('Pending: '  + (result.pending||[]).length);
    Logger.log('Recent: '   + (result.recent ||[]).length);
    if (!result.success) Logger.log('Error: ' + result.message);
    (result.pending||[]).forEach(j => Logger.log('PENDING: '+j.jcNo+' | '+j.partyName));
    (result.recent ||[]).forEach(j => Logger.log('RECENT:  '+j.jcNo+' | '+j.invoiceNo));
  } catch(e) { Logger.log('EXCEPTION: '+e.toString()); Logger.log('STACK: '+e.stack); }
}

function debug_CashierList_final() {
  const CLIENT_CODE = 'VTOYOTA';
  Logger.log('=== Cashier Debug ===');
  try {
    const result = getCashierJCList({ clientCode: CLIENT_CODE, _internal: true });
    Logger.log('Success: '  + result.success);
    Logger.log('Pending: '  + (result.pending||[]).length);
    Logger.log('Paid: '     + (result.paid   ||[]).length);
    if (!result.success) Logger.log('Error: ' + result.message);
    (result.pending||[]).slice(0,3).forEach(j => Logger.log('PENDING: '+j.jcNo+' | '+j.partyName+' | -'+j.invoiceRs));
  } catch(e) { Logger.log('EXCEPTION: '+e.toString()); Logger.log('STACK: '+e.stack); }
}

// -
// OTP LOGIN SYSTEM
// -

/**
 * Step 1: User submits email
 * Silently ignores unknown emails (no feedback to attacker)
 * Returns { success: true } always - never reveals if email exists
 */
function requestOTP(email) {
  email = String(email || '').toLowerCase().trim();
  if (!email || !email.includes('@')) {
    return { success: false, message: 'Invalid email format.' };
  }

  logSecurityEvent('OTP_REQUESTED', email, {});

  const cache   = CacheService.getScriptCache();
  const rfKey   = 'otp_rf_' + email.replace(/[^a-z0-9]/g, '_');
  const rfCount = parseInt(cache.get(rfKey) || '0');
  if (rfCount >= 5) {
    logSecurityEvent('OTP_RATE_LIMITED', email, {});
    return { success: true }; // silent block
  }
  cache.put(rfKey, String(rfCount + 1), 3600);

  const ss   = SpreadsheetApp.openById(MASTER_SHEET_ID);
  const rows = ss.getSheetByName('PortalUsers').getDataRange().getValues();
  // FIX: was 'hdrs' for map but then 'headers' for findIndex - unify to hdrs
  const hdrs      = rows[0].map(h => String(h||'').trim().toLowerCase());
  const colEmail  = hdrs.indexOf('email');
  const colActive = hdrs.findIndex(h => h === 'isactive'); // FIX
  const colName   = hdrs.indexOf('name');

  let found = false, userName = '';
  for (let i = 1; i < rows.length; i++) {
    const rowEmail = String(rows[i][colEmail]||'').toLowerCase().trim();
    if (rowEmail !== email) continue;
    const isActive = rows[i][colActive];
    if (isActive !== true && String(isActive).toUpperCase().trim() !== 'TRUE') continue;
    found    = true;
    userName = String(rows[i][colName]||'').trim() || email;
    break;
  }

  if (!found) {
    logSecurityEvent('OTP_EMAIL_NOT_FOUND', email, {});
    return { success: true }; // silent block
  }

  const otp    = String(Math.floor(100000 + Math.random() * 900000));
  const otpKey = 'otp_' + email.replace(/[^a-z0-9]/g, '_');
  const attKey = 'otp_att_' + email.replace(/[^a-z0-9]/g, '_');
  cache.put(otpKey, otp, 600);
  cache.put(attKey, '0', 600);

  try {
    MailApp.sendEmail({
      to:      email,
      subject: 'WS Register - Your Login OTP',
      body: [
        'Hello ' + userName + ',',
        '',
        'Your One-Time Password (OTP) for WS Register Portal:',
        '',
        '  ' + otp,
        '',
        'This OTP is valid for 10 minutes only.',
        'Do not share this OTP with anyone.',
        '',
        'If you did not request this, ignore this email.',
        '',
        '- WS Register Security System'
      ].join('\n')
    });
    logSecurityEvent('OTP_SENT', email, {});
  } catch(mailErr) {
    logSecurityEvent('OTP_MAIL_ERROR', email, { error: mailErr.toString() });
    return { success: false, message: 'Failed to send OTP. Contact admin.' };
  }

  return { success: true };
}



function generateSessionToken_() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';
  for (let i = 0; i < 64; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}
/**
 * Step 2: User submits OTP
 * Returns session token valid for 8 hours if correct
 */
function verifyOTP(email, otp, requiredRole) {
  email = String(email || '').toLowerCase().trim();
  otp   = String(otp   || '').trim();

  if (!email || !otp) {
    return { success: false, message: 'Email and OTP are required.' };
  }

  const cache  = CacheService.getScriptCache();
  const otpKey = 'otp_'     + email.replace(/[^a-z0-9]/g, '_');
  const attKey = 'otp_att_' + email.replace(/[^a-z0-9]/g, '_');

  // Check attempt count - max 5 wrong OTP attempts
  const attempts = parseInt(cache.get(attKey) || '0');
  if (attempts >= 5) {
    logSecurityEvent('OTP_MAX_ATTEMPTS', email, {});
    cache.remove(otpKey); // Invalidate OTP after 5 wrong attempts
    return { success: false, message: 'Too many attempts. Request a new OTP.' };
  }

  const storedOtp = cache.get(otpKey);
  if (!storedOtp) {
    logSecurityEvent('OTP_EXPIRED', email, {});
    return { success: false, message: 'OTP expired. Please request a new one.' };
  }

  if (storedOtp !== otp) {
    cache.put(attKey, String(attempts + 1), 600);
    logSecurityEvent('OTP_WRONG', email, { attempt: attempts + 1 });
    return { success: false, message: 'Incorrect OTP. ' + (4 - attempts) + ' attempts remaining.' };
  }

  // OTP correct - clear it immediately (one-time use)
  cache.remove(otpKey);
  cache.remove(attKey);

  // Verify email has correct role in PortalUsers
  const auth = checkPortalAccessByEmail_(email, requiredRole);
  if (!auth.allowed) {
    logSecurityEvent('OTP_ROLE_MISMATCH', email, { requiredRole });
    return { success: false, message: 'Access denied for this portal.' };
  }

  // Generate session token
const sessionToken = generateSessionToken_();
const sessionKey   = 'sess_' + sessionToken;

// -
// FIX: STORE sessionToken + FIX DATE FORMAT
// -
const sessionObj = {
  sessionToken: sessionToken,                       // - ADD THIS
  email: String(email).trim().toLowerCase(),        // - NORMALIZE
  role: requiredRole,
  clientCode: auth.clientCode,
  clientName: auth.clientName,
  location: auth.location,
  name: auth.name,
  createdAt: new Date().getTime(),                  // - FIX TYPE
  lastAccess: new Date().getTime()
};

const sessionData = JSON.stringify(sessionObj);

cache.put(sessionKey, sessionData, 10800); // 10800 = 3 hours

  // Update LastLogin in PortalUsers
  updateLastLogin_(email);

  logSecurityEvent('LOGIN_SUCCESS', email, { role: requiredRole, clientCode: auth.clientCode });

  return {
    success:      true,
    sessionToken,
    name:         auth.name,
    clientCode:   auth.clientCode,
    clientName:   auth.clientName,
    location:     auth.location,
    email
  };
}

/**
 * Validates session token on every portal data call
 */
function validateSession_(sessionToken, requiredRole) {
  if (!sessionToken) return null;

  const cache      = CacheService.getScriptCache();
  const sessionKey = 'sess_' + sessionToken;
  const raw        = cache.get(sessionKey);
  if (!raw) return null;

  try {
    const session = JSON.parse(raw);

    if (session.role !== requiredRole) return null;

    const now = new Date().getTime();

    // - HARD EXPIRY: 3 hours from login -
    const HARD_LIMIT = 3 * 60 * 60 * 1000; // 3 hours
    const created    = Number(session.createdAt) || 0;
    if (created && (now - created > HARD_LIMIT)) {
      cache.remove(sessionKey);
      if (session.role === 'CASHIER') {
        const userKey = 'active_sess_' + session.clientCode + '_' +
                        String(session.email).trim().toLowerCase();
        cache.remove(userKey);
      }
      return null;
    }

    // - IDLE TIMEOUT: 40 minutes from last access -
    const IDLE_LIMIT = 40 * 60 * 1000; // 40 minutes
    const lastAccess = Number(session.lastAccess) || 0;
    if (lastAccess && (now - lastAccess > IDLE_LIMIT)) {
      cache.remove(sessionKey);
      if (session.role === 'CASHIER') {
        const userKey = 'active_sess_' + session.clientCode + '_' +
                        String(session.email).trim().toLowerCase();
        cache.remove(userKey);
      }
      return null;
    }

    // - CASHIER: SINGLE SESSION ENFORCEMENT -
    if (session.role === 'CASHIER') {
      const userKey = 'active_sess_' + session.clientCode + '_' +
                      String(session.email).trim().toLowerCase();
      const activeToken = cache.get(userKey);
      if (activeToken && session.sessionToken && activeToken !== session.sessionToken) {
        cache.remove(sessionKey);
        return null;
      }
    }

    // - SLIDING WINDOW: refresh last access -
    session.lastAccess = now;
    cache.put(sessionKey, JSON.stringify(session), 10800); // 3 hour max TTL
    return session;

  } catch(e) {
    return null;
  }
} // closes validateSession_

function updateLastLogin_(email) {
  try {
    const ss    = SpreadsheetApp.openById(MASTER_SHEET_ID);
    const sheet = ss.getSheetByName('PortalUsers');
    const rows  = sheet.getDataRange().getValues();
    const hdrs  = rows[0].map(h => String(h||'').trim().toLowerCase());
    const colEmail = hdrs.indexOf('email');
    let   colLast  = hdrs.indexOf('lastlogin');
    if (colLast === -1) {
      colLast = hdrs.length;
      sheet.getRange(1, colLast + 1).setValue('LastLogin').setFontWeight('bold');
    }
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][colEmail]||'').toLowerCase().trim() === email) {
        sheet.getRange(i + 1, colLast + 1).setValue(new Date());
        break;
      }
    }
  } catch(e) { /* non-critical */ }
}

/**
 * Logout - invalidates session
 */
function logoutSession(sessionToken) {
  if (!sessionToken) return;
  const cache = CacheService.getScriptCache();
  cache.remove('sess_' + sessionToken);
}
function serveLoginPage_(role) {
const color     = role === 'CASHIER' ? '#0F6E56' : '#185FA5';
  const title     = role === 'CASHIER' ? 'Cashier Portal' : 'EDP Billing Portal';
  const roleJson  = JSON.stringify(role);
  const scriptUrl = ScriptApp.getService().getUrl();

  return HtmlService.createHtmlOutput(`<!DOCTYPE html><html><head>
  <title>WS Register - Login</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;background:#f0f4f8;
         display:flex;align-items:center;justify-content:center;min-height:100vh}
    .card{background:white;border-radius:14px;padding:40px 36px;width:100%;
          max-width:420px;box-shadow:0 8px 32px rgba(0,0,0,.12);
          border-top:6px solid ${color}}
    .logo{text-align:center;margin-bottom:24px}
    .logo-icon{font-size:44px}
    .logo-title{font-size:22px;font-weight:700;color:${color};margin-top:6px}
    .logo-sub{font-size:13px;color:#888;margin-top:2px}
    .step{display:none}
    .step.active{display:block}
    label{font-size:12px;color:#666;font-weight:600;display:block;margin-bottom:5px}
    input{width:100%;padding:12px 14px;border:1px solid #ddd;border-radius:8px;
          font-size:14px;transition:border-color .2s;outline:none}
    input:focus{border-color:${color}}
    input.err{border-color:#d32f2f;background:#fff8f8}
    .btn{width:100%;padding:13px;background:${color};color:white;border:none;
         border-radius:8px;font-size:15px;font-weight:700;cursor:pointer;
         margin-top:16px;transition:opacity .2s}
    .btn:disabled{opacity:.5;cursor:not-allowed}
    .btn-link{background:none;border:none;color:${color};font-size:12px;
              cursor:pointer;text-decoration:underline;margin-top:10px;
              display:block;text-align:center;padding:4px}
    .msg{font-size:12px;margin-top:10px;min-height:18px;text-align:center}
    .msg.err{color:#d32f2f}
    .msg.ok{color:#2e7d32}
    .otp-hint{font-size:12px;color:#888;text-align:center;margin-top:8px;
              background:#f5f5f5;padding:8px;border-radius:6px}
    .timer{font-size:12px;color:#f57f17;font-weight:bold;margin-top:8px;
           text-align:center}
    .divider{border:none;border-top:1px solid #eee;margin:20px 0}
    .otp-inputs{display:flex;gap:8px;justify-content:center;margin:12px 0}
    .otp-inputs input{width:48px;text-align:center;font-size:22px;font-weight:700;
                      padding:10px 0;letter-spacing:0}
  </style></head><body>
  <div class="card">
    <div class="logo">
      <div class="logo-icon">-</div>
      <div class="logo-title">WS Register</div>
      <div class="logo-sub">${title}</div>
    </div>

    <!-- STEP 1: Email -->
    <div class="step active" id="step1">
      <label>Your Email Address</label>
      <input type="email" id="emailInput" placeholder="you@example.com"
             onkeydown="if(event.key==='Enter')sendOTP()">
      <button class="btn" id="sendBtn" onclick="sendOTP()">Send OTP -</button>
      <div class="msg err" id="msg1"></div>
    </div>

    <!-- STEP 2: OTP -->
    <div class="step" id="step2">
      <div class="otp-hint">OTP sent to <b id="emailDisplay"></b><br>
        Check your inbox. Valid for <b>10 minutes</b>.</div>
      <br>
      <label>Enter 6-Digit OTP</label>
      <div class="otp-inputs">
  <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o1" oninput="otpInput(this,'o2')" onkeydown="otpBack(event,this,'')">
        <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o2" oninput="otpInput(this,'o3')" onkeydown="otpBack(event,this,'o1')">
        <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o3" oninput="otpInput(this,'o4')" onkeydown="otpBack(event,this,'o2')">
        <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o4" oninput="otpInput(this,'o5')" onkeydown="otpBack(event,this,'o3')">
        <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o5" oninput="otpInput(this,'o6')" onkeydown="otpBack(event,this,'o4')">
        <input type="tel" inputmode="numeric" pattern="[0-9]*" maxlength="1" id="o6" oninput="otpInput(this,'')"   onkeydown="otpBack(event,this,'o5')">
      </div>
      <button class="btn" id="verifyBtn" onclick="verifyOTP()">Verify & Login</button>
      <div class="msg err" id="msg2"></div>
      <div class="timer" id="timer"></div>
      <button class="btn-link" id="resendBtn" onclick="resendOTP()" style="display:none">
        Resend OTP
      </button>
      <button class="btn-link" onclick="goBack()">- Use different email</button>
    </div>

    <!-- STEP 3: Loading -->
    <div class="step" id="step3">
      <div style="text-align:center;padding:20px;color:#666">
        <div style="font-size:36px;margin-bottom:12px">-</div>
        <div>Signing you in...</div>
      </div>
    </div>
  </div>

  <script>
    const ROLE = ${roleJson};
    let countdown, timerSecs = 600;

    // OTP input - auto advance
    function otpInput(el, nextId) {
      el.value = el.value.replace(/[^0-9]/g, '').slice(-1);
      if (el.value && nextId) document.getElementById(nextId).focus();
      if (!nextId && el.value) verifyOTP();
    }
    function otpBack(e, el, prevId) {
      if (e.key === 'Backspace' && !el.value && prevId)
        document.getElementById(prevId).focus();
    }

    function getOTP() {
      return ['o1','o2','o3','o4','o5','o6']
        .map(id => document.getElementById(id).value.trim()).join('');
    }

    function startTimer() {
      timerSecs = 600;
      clearInterval(countdown);
      const timerEl   = document.getElementById('timer');
      const resendBtn = document.getElementById('resendBtn');
      resendBtn.style.display = 'none';
      countdown = setInterval(() => {
        timerSecs--;
        const m = Math.floor(timerSecs / 60);
        const s = timerSecs % 60;
        timerEl.textContent = 'OTP expires in ' + m + ':' + String(s).padStart(2,'0');
        if (timerSecs <= 0) {
          clearInterval(countdown);
          timerEl.textContent = 'OTP expired. Please resend.';
          timerEl.style.color = '#d32f2f';
          resendBtn.style.display = 'block';
        }
      }, 1000);
    }

    function sendOTP() {
      const email = document.getElementById('emailInput').value.trim();
      const msg   = document.getElementById('msg1');
      const btn   = document.getElementById('sendBtn');
      if (!email || !email.includes('@')) {
        document.getElementById('emailInput').classList.add('err');
        msg.textContent = 'Please enter a valid email address.';
        return;
      }
      document.getElementById('emailInput').classList.remove('err');
      msg.textContent = '';
      btn.disabled = true; btn.textContent = 'Sending...';

      google.script.run
        .withSuccessHandler(function(res) {
          if (res.success) {
            document.getElementById('emailDisplay').textContent = email;
            document.getElementById('step1').classList.remove('active');
            document.getElementById('step2').classList.add('active');
            document.getElementById('o1').focus();
            startTimer();
          } else {
            msg.textContent = res.message || 'Error sending OTP.';
            btn.disabled = false; btn.textContent = 'Send OTP -';
          }
        })
        .withFailureHandler(function(err) {
          msg.textContent = 'Server error. Please try again.';
          btn.disabled = false; btn.textContent = 'Send OTP -';
        })
        .requestOTP(email);
    }

    function verifyOTP() {
      const email = document.getElementById('emailInput').value.trim();
      const otp   = getOTP();
      const msg   = document.getElementById('msg2');
      const btn   = document.getElementById('verifyBtn');
      if (otp.length < 6) { msg.textContent = 'Enter all 6 digits.'; return; }
      msg.textContent = '';
      btn.disabled = true; btn.textContent = 'Verifying...';

      google.script.run
.withSuccessHandler(function(res) {
  if (res.success) {
    clearInterval(countdown);
    sessionStorage.setItem('ws_token',      res.sessionToken);
    sessionStorage.setItem('ws_name',       res.name);
    sessionStorage.setItem('ws_email',      res.email);
    sessionStorage.setItem('ws_clientCode', res.clientCode);
    document.getElementById('step2').classList.remove('active');
    document.getElementById('step3').classList.add('active');
    // Pass token in URL only for initial shell load - shell strips it immediately
const page = ROLE.toLowerCase();
window.top.location.href = ${JSON.stringify(scriptUrl)} + '?page=' + page + '&t=' + encodeURIComponent(res.sessionToken);         } else {
            msg.textContent = res.message || 'Verification failed.';
            btn.disabled = false; btn.textContent = 'Verify & Login';
            ['o1','o2','o3','o4','o5','o6'].forEach(id => {
              const el = document.getElementById(id);
              el.value = ''; el.classList.add('err');
            });
            document.getElementById('o1').focus();
          }
        })
        .withFailureHandler(function(err) {
          msg.textContent = 'Server error. Please try again.';
          btn.disabled = false; btn.textContent = 'Verify & Login';
        })
        .verifyOTP(email, otp, ROLE);
    }

    function resendOTP() {
  clearInterval(countdown);
  // Reset OTP fields and errors
  ['o1','o2','o3','o4','o5','o6'].forEach(id => {
    const el = document.getElementById(id);
    el.value = '';
    el.classList.remove('err');
  });
  document.getElementById('msg2').textContent = '';
  document.getElementById('timer').textContent = '';
  document.getElementById('resendBtn').style.display = 'none';

  // Re-enable send button and go back to trigger a fresh OTP
  const btn = document.getElementById('sendBtn');
  btn.disabled = false;
  btn.textContent = 'Send OTP -';

  // Directly call sendOTP - user stays on step2 view but
  // we briefly need step1 active so sendOTP can read emailInput
  document.getElementById('step2').classList.remove('active');
  document.getElementById('step1').classList.add('active');
  // Small delay so DOM settles, then send
  setTimeout(sendOTP, 50);
}

    function goBack() {
      clearInterval(countdown);
      document.getElementById('step2').classList.remove('active');
      document.getElementById('step1').classList.add('active');
      document.getElementById('msg1').textContent = '';
      document.getElementById('sendBtn').disabled = false;
      document.getElementById('sendBtn').textContent = 'Send OTP -';
    }
  </script></body></html>`).setTitle('WS Register - Login');
}


// -
// DASHBOARD UI - shared modal / full-page code generator
// -

/**
 * Generates the complete Dashboard HTML + CSS + JS.
 * Called from both portal HTML functions (modal mode) and the standalone page (fullpage mode).
 * Client-side JS intentionally avoids template literals so the returned string
 * is safe to interpolate inside an outer GAS template literal.
 *
 * @param {Object} cfg  { role, sessionToken, scriptUrl, mode:'modal'|'fullpage', clientName }
 * @returns {string}  Raw HTML+CSS+JS block
 */
function getDashboardModalCode_(cfg) {
  var role = cfg.role || 'EDP';
  var token = cfg.sessionToken || '';
  var sUrl = cfg.scriptUrl || '';
  var isFull = cfg.mode === 'fullpage';
  var cName = cfg.clientName || '';
  var accent = role === 'CASHIER' ? '#0F6E56' : '#185FA5';

  // - CSS -
  var css = '<style>';
  if (!isFull) {
    css += '.dash-ov{position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.55);z-index:9999;display:none}';
    css += '.dash-ov.open{display:flex;align-items:flex-start;justify-content:center;padding:16px 0}';
  }
  css += '.dash-m{background:#fff;' + (isFull ? '' : 'border-radius:10px;') + 'width:' + (isFull ? '100%' : '96%') + ';'
       + (isFull ? 'min-height:100vh;' : 'max-width:1200px;max-height:94vh;')
       + 'display:flex;flex-direction:column;' + (isFull ? '' : 'box-shadow:0 8px 40px rgba(0,0,0,.3);') + '}';
  css += '.dash-hdr{padding:12px 20px;border-bottom:1px solid #e0e0e0;display:flex;justify-content:space-between;align-items:center;flex-shrink:0;background:' + accent + ';color:#fff;' + (isFull ? '' : 'border-radius:10px 10px 0 0;') + '}';
  css += '.dash-hdr h2{font-size:17px;margin:0;font-weight:600}';
  css += '.dash-x{background:none;border:none;font-size:22px;cursor:pointer;color:rgba(255,255,255,.7);padding:4px 8px;line-height:1}.dash-x:hover{color:#fff}';
  css += '.dash-dr{padding:8px 16px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;border-bottom:1px solid #f0f0f0;flex-shrink:0;background:#fafafa}';
  css += '.dash-db{padding:4px 12px;border-radius:14px;font-size:11px;cursor:pointer;border:1px solid #ddd;background:#fff;color:#555;font-family:inherit}';
  css += '.dash-db.act{background:' + accent + ';color:white;border-color:' + accent + '}';
  css += '.dash-db:hover:not(.act){border-color:' + accent + ';color:' + accent + '}';
  css += '.dash-cst{display:inline-flex;gap:4px;align-items:center}';
  css += '.dash-cst input[type=date]{padding:3px 6px;border:1px solid #ddd;border-radius:4px;font-size:11px}';
  css += '.dash-cst button{padding:4px 10px;border-radius:4px;background:' + accent + ';color:white;border:none;font-size:11px;cursor:pointer;font-family:inherit}';
  css += '.dash-dc{padding:4px 12px;border-radius:14px;font-size:11px;cursor:pointer;border:1px solid #ff9800;background:#fff8e1;color:#e65100;margin-left:auto;font-family:inherit}';
  css += '.dash-dc:hover{background:#ff9800;color:white}';
  css += '.dash-tabs{display:flex;border-bottom:2px solid #e0e0e0;flex-shrink:0;padding:0 16px;background:#fff}';
  css += '.dash-tb{padding:8px 14px;cursor:pointer;font-size:12px;font-weight:600;border:none;border-bottom:3px solid transparent;color:#888;background:none;font-family:inherit}';
  css += '.dash-tb.act{color:' + accent + ';border-bottom-color:' + accent + '}';
  css += '.dash-body{padding:14px 16px;overflow-y:auto;flex:1}';
  css += '.dash-cds{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}';
  css += '.dash-cd{background:linear-gradient(135deg,#f0f4f8,#e8eef4);border-radius:8px;padding:10px 14px;flex:1;min-width:120px}';
  css += '.dash-cd .dl{font-size:9px;color:#888;text-transform:uppercase;letter-spacing:.5px}';
  css += '.dash-cd .dv{font-size:17px;font-weight:700;color:#1a1a1a;margin:2px 0}';
  css += '.dash-cd .ds{font-size:10px;color:#666}';
  css += '.dt{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px}';
  css += '.dt th{background:#f5f5f5;padding:6px 8px;text-align:left;font-size:10px;color:#666;border-bottom:2px solid #e0e0e0;white-space:nowrap;text-transform:uppercase;letter-spacing:.3px}';
  css += '.dt td{padding:5px 8px;border-bottom:1px solid #f0f0f0}';
  css += '.dt tr:hover td{background:#fafafa}';
  css += '.dt .tr td{font-weight:700;background:#eef2f7!important}';
  css += '.dt .ar{text-align:right;font-variant-numeric:tabular-nums}';
  css += '.dt .zz{color:#ccc}';
  css += '.dash-bw{background:#fff3e0;border:1px solid #ffe0b2;border-radius:6px;padding:10px 14px;font-size:12px;color:#e65100;margin-bottom:12px}';
  css += '.dash-bo{background:#e8f5e9;border:1px solid #a5d6a7;border-radius:6px;padding:10px 14px;font-size:12px;color:#1b5e20;margin-bottom:12px}';
  css += '.dash-ld{text-align:center;padding:50px 20px;color:#888;font-size:14px}';
  css += '.dash-err{text-align:center;padding:30px 20px;color:#d32f2f}';
  css += '.dash-retry{padding:8px 20px;background:' + accent + ';color:white;border:none;border-radius:4px;cursor:pointer;font-size:13px;margin-top:10px;font-family:inherit}';
  css += '.dash-ft{padding:6px 16px;border-top:1px solid #f0f0f0;text-align:center;font-size:10px;color:#bbb;flex-shrink:0}';
  css += '.dash-ft a{color:#bbb;text-decoration:none}.dash-ft a:hover{color:#666}';
  css += '.dash-sec{margin-bottom:16px}';
  css += '.dash-sec h3{font-size:13px;font-weight:600;color:#333;margin-bottom:8px;padding-bottom:4px;border-bottom:2px solid ' + accent + '}';
  css += '.dash-csum{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#555;margin-bottom:14px;padding:8px 12px;background:#f9f9f9;border-radius:6px}';
  css += '.dw{color:#e65100;font-weight:bold}.dcr{color:#d32f2f;font-weight:bold}.tdy{background:#e3f2fd!important}';
  css += '@media(max-width:768px){.dash-m{width:100%;max-height:100vh;border-radius:0}.dash-hdr{border-radius:0}.dash-cds{flex-direction:column}.dash-cd{min-width:auto}}';
  css += '</style>';

  // - HTML -
  var html = '';
  if (!isFull) html += '<div id="dashOverlay" class="dash-ov">';
  html += '<div class="dash-m">';
  html += '<div class="dash-hdr"><h2>\u{1F4CA} Dashboard' + (cName ? ' \u2014 ' + cName : '') + '</h2>';
  if (!isFull) html += '<button class="dash-x" onclick="closeDashboard()">\u2715</button>';
  html += '</div>';
  // Date row
  html += '<div class="dash-dr" id="dashDateRow">';
  html += '<button class="dash-db act" data-p="today" onclick="dPeriod(this)">Today</button>';
  html += '<button class="dash-db" data-p="yesterday" onclick="dPeriod(this)">Yesterday</button>';
  html += '<button class="dash-db" data-p="week" onclick="dPeriod(this)">This Week</button>';
  html += '<button class="dash-db" data-p="month" onclick="dPeriod(this)">This Month</button>';
  html += '<div class="dash-cst"><input type="date" id="dFrom"><input type="date" id="dTo"><button onclick="dCustom()">Go</button></div>';
  html += '<button class="dash-dc" onclick="doDayClose()">\u2709 Day Close</button>';
  html += '</div>';
  // Tabs
  html += '<div class="dash-tabs" id="dashTabs">';
  html += '<button class="dash-tb act" data-t="cashier" onclick="dTab(this)">Collections</button>';
  html += '<button class="dash-tb" data-t="unpaid" onclick="dTab(this)">Delivered Unpaid</button>';
  html += '<button class="dash-tb" data-t="edp" onclick="dTab(this)">Service Summary</button>';
  html += '<button class="dash-tb" data-t="advisor" onclick="dTab(this)">Advisor Summary</button>';
  html += '<button class="dash-tb" data-t="trend" onclick="dTab(this)">Daily Trend</button>';
  html += '</div>';
  // Body + footer
  html += '<div class="dash-body" id="dashBody"><div class="dash-ld">Loading\u2026</div></div>';
  html += '<div class="dash-ft"><a href="' + sUrl + '?page=refresh&t=' + token + '" target="_blank" title="Sync sheet reports">\u21BB Sync Sheets</a></div>';
  html += '</div>';
  if (!isFull) html += '</div>';

  // - JS (client-side - NO backticks allowed) -
  var js = '<script>';
  js += 'var _dRole=' + JSON.stringify(role) + ';';
  js += 'var _dToken=' + JSON.stringify(token) + ';';
  js += 'var _dData=null;var _dTab="cashier";';

  // open / close
  js += 'function openDashboard(){';
  js += '  document.getElementById("dashOverlay").classList.add("open");';
  js += '  if(!_dData) dPeriod(document.querySelector("[data-p=today]"));';
  js += '}';
  js += 'function closeDashboard(){';
  js += '  document.getElementById("dashOverlay").classList.remove("open");';
  js += '}';

  // date period
  js += 'function dPeriod(btn){';
  js += '  if(!btn)return;var p=btn.getAttribute("data-p");';
  js += '  document.querySelectorAll(".dash-db[data-p]").forEach(function(b){b.classList.remove("act")});';
  js += '  btn.classList.add("act");';
  js += '  var now=new Date();var f,t;';
  js += '  if(p==="today"){f=t=new Date(now)}';
  js += '  else if(p==="yesterday"){f=t=new Date(now);f.setDate(f.getDate()-1)}';
js += '  else if(p==="week"){f=new Date(now.getFullYear(),now.getMonth(),now.getDate()-now.getDay());t=new Date(now)}';
js += '  else if(p==="month"){f=new Date(now.getFullYear(),now.getMonth(),1);t=new Date(now.getFullYear(),now.getMonth(),now.getDate())}';
  js += '  _loadDash(_fd(f),_fd(t));';
  js += '}';
  js += 'function dCustom(){';
  js += '  var fi=document.getElementById("dFrom").value;var ti=document.getElementById("dTo").value;';
  js += '  if(!fi||!ti){alert("Select both From and To dates");return}';
  js += '  document.querySelectorAll(".dash-db[data-p]").forEach(function(b){b.classList.remove("act")});';
  js += '  _loadDash(fi,ti);';
  js += '}';

  // tab switch
  js += 'function dTab(btn){';
  js += '  _dTab=btn.getAttribute("data-t");';
  js += '  document.querySelectorAll(".dash-tb").forEach(function(b){b.classList.remove("act")});';
  js += '  btn.classList.add("act");if(_dData)_renderTab();';
  js += '}';

  // helpers
  js += 'function _fd(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}';
js += 'function _fc(n){';
js += '  var num=Math.round(Number(n)||0);';
js += '  if(num<0)return "-"+_fc(-num);';
js += '  var s=String(num);';
js += '  if(s.length<=3)return s;';
js += '  var last3=s.slice(-3);';
js += '  var rest=s.slice(0,-3);';
js += '  var r="";';
js += '  for(var i=rest.length-1,c=0;i>=0;i--,c++){';
js += '    if(c>0&&c%2===0)r=","+r;';
js += '    r=rest[i]+r;';
js += '  }';
js += '  return r+","+last3;';
js += '}';
  js += 'function _fr(n){if(!n&&n!==0)return "\u2014";return "\u20B9"+_fc(n)}';

  // data loader
  js += 'function _loadDash(from,to){';
  js += '  document.getElementById("dashBody").innerHTML=\'<div class="dash-ld">\u23F3 Loading dashboard data\u2026</div>\';';
  js += '  google.script.run';
  js += '    .withSuccessHandler(function(r){';
  js += '      if(!r||!r.success){document.getElementById("dashBody").innerHTML=\'<div class="dash-err">\u26A0 \'+(r&&r.message?r.message:"Load failed")+\'<br><button class="dash-retry">Retry</button></div>\';return}';
  js += '      _dData=r;_renderTab();';
  js += '    })';
  js += '    .withFailureHandler(function(e){';
  js += '      document.getElementById("dashBody").innerHTML=\'<div class="dash-err">\u26A0 Server error: \'+(e?e.message:"unknown")+\'<br><button class="dash-retry">Retry</button></div>\';';
  js += '    })';
  js += '    .getDashboardData(_dRole,_dToken,from,to);';
  js += '}';

  // event delegation for retry button
  js += 'document.addEventListener("click",function(e){';
  js += '  if(e.target&&e.target.classList.contains("dash-retry"))dPeriod(document.querySelector("[data-p=today]"));';
  js += '});';

  // - TAB RENDERER -
  js += 'function _renderTab(){';
  js += '  var d=_dData;var h="";';
  js += '  if(_dTab==="cashier")h=_rColl(d);';
  js += '  else if(_dTab==="unpaid")h=_rUnpaid(d);';
  js += '  else if(_dTab==="edp")h=_rSvc(d);';
  js += '  else if(_dTab==="advisor")h=_rAdv(d);';
  js += '  else if(_dTab==="trend")h=_rTrend(d);';
  js += '  document.getElementById("dashBody").innerHTML=h;';
  js += '}';

  // - Collections Tab -
  js += 'function _rColl(d){';
  js += '  var c=d.cashier.collections;var h="";';
  // summary cards
  js += '  h+="<div class=\\"dash-cds\\">";';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Total Collected</div><div class=\\"dv\\">"+_fr(c.totalAmount)+"</div><div class=\\"ds\\">"+c.totalReceipts+" receipts</div></div>";';
  js += '  var cashM=c.byMOP["Cash"]||c.byMOP["CASH"]||{amount:0,count:0};';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Cash</div><div class=\\"dv\\">"+_fr(cashM.amount)+"</div><div class=\\"ds\\">"+cashM.count+" receipts</div></div>";';
  js += '  var dA=0,dC=0;["GooglePay","UPI","PhonePe","GPAY","Google Pay"].forEach(function(m){var v=c.byMOP[m];if(v){dA+=v.amount;dC+=v.count}});';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Digital</div><div class=\\"dv\\">"+_fr(dA)+"</div><div class=\\"ds\\">"+dC+" receipts</div></div>";';
  js += '  var oA=c.totalAmount-cashM.amount-dA;var oC=c.totalReceipts-cashM.count-dC;';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Cheque/NEFT/Card</div><div class=\\"dv\\">"+_fr(Math.max(0,oA))+"</div><div class=\\"ds\\">"+Math.max(0,oC)+" receipts</div></div>";';
  js += '  h+="</div>";';
  // matrix
  js += '  var mx=d.cashier.matrix;';
  js += '  h+="<div class=\\"dash-sec\\"><h3>Collections Matrix</h3>";';
  js += '  h+="<table class=\\"dt\\"><tr><th>MOP</th><th class=\\"ar\\">Service</th><th class=\\"ar\\">OTC</th><th class=\\"ar\\">Claim</th><th class=\\"ar\\">Total</th></tr>";';
  js += '  (mx.rows||[]).forEach(function(r){';
  js += '    h+="<tr><td>"+r.mop+"</td>";';
  js += '    h+="<td class=\\"ar "+(r.Service?"":"zz")+"\\">"+_fr(r.Service)+"</td>";';
  js += '    h+="<td class=\\"ar "+(r.OTC?"":"zz")+"\\">"+_fr(r.OTC)+"</td>";';
  js += '    h+="<td class=\\"ar "+(r.Claim?"":"zz")+"\\">"+_fr(r.Claim)+"</td>";';
  js += '    h+="<td class=\\"ar\\"><b>"+_fr(r.total)+"</b></td></tr>";';
  js += '  });';
  js += '  var ct=mx.columnTotals||{};';
  js += '  h+="<tr class=\\"tr\\"><td>TOTAL</td><td class=\\"ar\\">"+_fr(ct.Service)+"</td><td class=\\"ar\\">"+_fr(ct.OTC)+"</td><td class=\\"ar\\">"+_fr(ct.Claim)+"</td><td class=\\"ar\\"><b>"+_fr(ct.grandTotal)+"</b></td></tr>";';
  js += '  h+="</table></div>";';
  // category summary
  js += '  var bc=c.byCategory||{};';
  js += '  h+="<div class=\\"dash-csum\\">";';
  js += '  h+="<span>Service: "+(bc.Service?bc.Service.count:0)+" receipts</span>";';
  js += '  h+="<span>OTC: "+(bc.OTC?bc.OTC.count:0)+" receipts</span>";';
  js += '  h+="<span>Claim: "+(bc.Claim?bc.Claim.count:0)+" receipts</span>";';
  js += '  h+="<span><b>Total: "+c.totalReceipts+" receipts</b></span>";';
  js += '  h+="</div>";';
  js += '  return h;';
  js += '}';

  // - Unpaid Tab -
  js += 'function _rUnpaid(d){';
  js += '  var u=d.cashier.unpaid||{};var h="";';
  js += '  if(!u.count||u.count===0){return "<div class=\\"dash-bo\\">\u2713 All delivered vehicles are fully paid</div>"}';
  js += '  h+="<div class=\\"dash-bw\\">\u26A0 "+u.count+" vehicles delivered with outstanding balance \u2014 Total: "+_fr(u.totalOutstanding)+"</div>";';
  js += '  h+="<table class=\\"dt\\"><tr><th>JC No</th><th>Customer</th><th>Vehicle</th><th class=\\"ar\\">Invoice</th><th class=\\"ar\\">Collected</th><th class=\\"ar\\">Balance</th><th>Gate Pass</th><th>Days</th></tr>";';
  js += '  (u.list||[]).forEach(function(r){';
  js += '    var dc=r.daysOutstanding>7?"dcr":r.daysOutstanding>3?"dw":"";';
  js += '    h+="<tr><td>"+r.jcNo+"</td><td>"+r.customer+"</td><td>"+r.vehicleReg+"</td>";';
  js += '    h+="<td class=\\"ar\\">"+_fr(r.invoiceAmount)+"</td><td class=\\"ar\\">"+_fr(r.collectedAmount)+"</td>";';
  js += '    h+="<td class=\\"ar\\"><b>"+_fr(r.balance)+"</b></td>";';
  js += '    h+="<td>"+String(r.gatePassDate||"")+"</td><td class=\\""+dc+"\\">"+r.daysOutstanding+"</td></tr>";';
  js += '  });';
  js += '  h+="</table>";return h;';
  js += '}';

  // - Service Summary Tab -
  js += 'function _rSvc(d){';
  js += '  var rows=d.edp.serviceSummary||[];var h="";';
  js += '  h+="<div class=\\"dash-sec\\"><h3>Service Summary</h3>";';
  js += '  h+="<table class=\\"dt\\"><tr><th>Service Type</th><th class=\\"ar\\">JCs</th><th class=\\"ar\\">Billed</th><th class=\\"ar\\">GP</th><th class=\\"ar\\">Oil</th><th class=\\"ar\\">Parts</th><th class=\\"ar\\">Labour</th><th class=\\"ar\\">Total \u20B9</th></tr>";';
  js += '  var t={j:0,b:0,g:0,o:0,p:0,l:0,i:0};';
  js += '  rows.forEach(function(r){';
  js += '    h+="<tr><td>"+r.serviceType+"</td><td class=\\"ar\\">"+r.jcs+"</td><td class=\\"ar\\">"+r.billed+"</td><td class=\\"ar\\">"+r.gatePass+"</td>";';
  js += '    h+="<td class=\\"ar\\">"+_fr(r.oil)+"</td><td class=\\"ar\\">"+_fr(r.parts)+"</td><td class=\\"ar\\">"+_fr(r.labour)+"</td>";';
  js += '    h+="<td class=\\"ar\\"><b>"+_fr(r.totalInvoice)+"</b></td></tr>";';
  js += '    t.j+=r.jcs;t.b+=r.billed;t.g+=r.gatePass;t.o+=r.oil;t.p+=r.parts;t.l+=r.labour;t.i+=r.totalInvoice;';
  js += '  });';
  js += '  h+="<tr class=\\"tr\\"><td>TOTAL</td><td class=\\"ar\\">"+t.j+"</td><td class=\\"ar\\">"+t.b+"</td><td class=\\"ar\\">"+t.g+"</td>";';
  js += '  h+="<td class=\\"ar\\">"+_fr(t.o)+"</td><td class=\\"ar\\">"+_fr(t.p)+"</td><td class=\\"ar\\">"+_fr(t.l)+"</td>";';
  js += '  h+="<td class=\\"ar\\">"+_fr(t.a)+"</td><td class=\\"ar\\">"+_fr(t.v)+"</td><td class=\\"ar\\">"+_fr(t.m)+"</td>";';
  js += '  h+="<td class=\\"ar\\">"+_fr(t.x)+"</td><td class=\\"ar\\"><b>"+_fr(t.i)+"</b></td></tr>";';
  js += '  h+="</table></div>";return h;';
  js += '}';

  // - Advisor Summary Tab -
  js += 'function _rAdv(d){';
  js += '  var rows=(d.edp.advisorSummary||[]).slice();var h="";';
  js += '  rows.sort(function(a,b){return b.invoiceAmount-a.invoiceAmount});';
  js += '  h+="<div class=\\"dash-sec\\"><h3>Advisor Summary</h3>";';
  js += '  h+="<table class=\\"dt\\"><tr><th>Advisor</th><th class=\\"ar\\">Billed</th><th class=\\"ar\\">GP</th><th class=\\"ar\\">Invoice \u20B9</th><th class=\\"ar\\">Collected \u20B9</th><th class=\\"ar\\">Outstanding \u20B9</th></tr>";';
  js += '  var t={b:0,g:0,i:0,c:0,o:0};';
  js += '  rows.forEach(function(r){';
  js += '    h+="<tr><td>"+r.advisor+"</td><td class=\\"ar\\">"+r.billed+"</td><td class=\\"ar\\">"+r.gatePass+"</td>";';
  js += '    h+="<td class=\\"ar\\">"+_fr(r.invoiceAmount)+"</td><td class=\\"ar\\">"+_fr(r.collectedAmount)+"</td>";';
  js += '    h+="<td class=\\"ar "+(r.outstandingAmount>0?"dw":"")+"\\">"+_fr(r.outstandingAmount)+"</td></tr>";';
  js += '    t.b+=r.billed;t.g+=r.gatePass;t.i+=r.invoiceAmount;t.c+=r.collectedAmount;t.o+=r.outstandingAmount;';
  js += '  });';
  js += '  h+="<tr class=\\"tr\\"><td>TOTAL</td><td class=\\"ar\\">"+t.b+"</td><td class=\\"ar\\">"+t.g+"</td>";';
  js += '  h+="<td class=\\"ar\\">"+_fr(t.i)+"</td><td class=\\"ar\\">"+_fr(t.c)+"</td><td class=\\"ar\\">"+_fr(t.o)+"</td></tr>";';
  js += '  h+="</table></div>";return h;';
  js += '}';

  // - Daily Trend Tab -
  js += 'function _rTrend(d){';
  js += '  var rows=d.edp.dailyTrend||[];var dc=d.edp.dayClose||{};var h="";';
  // day close cards
  js += '  h+="<div class=\\"dash-sec\\"><h3>Today Summary</h3><div class=\\"dash-cds\\">";';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Billed Today</div><div class=\\"dv\\">"+_fr(dc.billedToday?dc.billedToday.amount:0)+"</div><div class=\\"ds\\">"+(dc.billedToday?dc.billedToday.count:0)+" invoices</div></div>";';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Collected Today</div><div class=\\"dv\\">"+_fr(dc.collectedToday?dc.collectedToday.amount:0)+"</div></div>";';
  js += '  if(dc.topAdvisor){h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Top Advisor</div><div class=\\"dv\\">"+dc.topAdvisor.name+"</div><div class=\\"ds\\">"+_fr(dc.topAdvisor.amount)+"</div></div>"}';
  js += '  h+="<div class=\\"dash-cd\\"><div class=\\"dl\\">Pending Billing</div><div class=\\"dv\\">"+(dc.pendingBilling||0)+"</div><div class=\\"ds\\">JCs closed, not billed</div></div>";';
  js += '  h+="</div></div>";';
  // trend table
  js += '  var sorted=rows.slice().sort(function(a,b){return new Date(b.date)-new Date(a.date)});';
  js += '  var today=_fd(new Date());';
  js += '  h+="<div class=\\"dash-sec\\"><h3>Daily Trend</h3>";';
  js += '  h+="<table class=\\"dt\\"><tr><th>Date</th><th class=\\"ar\\">JCs Billed</th><th class=\\"ar\\">Billed \u20B9</th><th class=\\"ar\\">Collected \u20B9</th><th class=\\"ar\\">Outstanding \u20B9</th></tr>";';
  js += '  sorted.forEach(function(r){';
  js += '    var isTdy=r.date===today;var out=r.billedAmount-r.collectedAmount;';
  js += '    h+="<tr class=\\""+(isTdy?"tdy":"")+"\\"><td>"+r.date+"</td><td class=\\"ar\\">"+r.jcsBilled+"</td>";';
  js += '    h+="<td class=\\"ar\\">"+_fr(r.billedAmount)+"</td><td class=\\"ar\\">"+_fr(r.collectedAmount)+"</td>";';
  js += '    h+="<td class=\\"ar "+(out>0?"dw":"")+"\\">"+_fr(Math.max(0,out))+"</td></tr>";';
  js += '  });';
  js += '  h+="</table></div>";return h;';
  js += '}';

  // - Day Close Email -
  js += 'function doDayClose(){';
  js += '  if(!_dData){alert("Load dashboard first");return}';
  js += '  if(!confirm("Send Day Close email report for today?"))return;';
  js += '  google.script.run';
  js += '    .withSuccessHandler(function(r){';
  js += '      if(r&&r.success)alert("\u2713 "+r.message);else alert("Error: "+(r?r.message:"Unknown"));';
  js += '    })';
  js += '    .withFailureHandler(function(e){alert("Server error: "+(e?e.message:"unknown"))})';
  js += '    .sendDayCloseEmail(_dRole,_dToken,_fd(new Date()));';
  js += '}';

  // auto-load for fullpage mode
  if (isFull) {
    js += 'window.onload=function(){dPeriod(document.querySelector("[data-p=today]"))};';
  }

  js += '</script>';

  return css + html + js;
}

// -
// DASHBOARD - Full Page Route Handler
// -

function serveDashboardPage_(e) {
  var token = (e && e.parameter && e.parameter.t) ? e.parameter.t : '';
  var role  = (e && e.parameter && e.parameter.role) ? e.parameter.role.toUpperCase() : '';

  // Allow: ADMIN, EDP, MANAGER.  Reject: CASHIER and unknown.
  var allowedRoles = ['ADMIN', 'EDP', 'MANAGER'];
  if (!role || allowedRoles.indexOf(role) === -1) {
    return accessDeniedPage('', 'ROLE_NOT_ALLOWED');
  }

  var session = validateSession_(token, role);
  if (!session) {
    return serveLoginPage_('EDP');   // fallback to EDP login
  }

  logSecurityEvent('DASHBOARD_PAGE', session.email, { role: role });
  return serveDashboardHTML_(session, token, role);
}

function serveDashboardHTML_(session, token, role) {
  var scriptUrl = ScriptApp.getService().getUrl();
  var codeBlock = getDashboardModalCode_({
    role:         role,
    sessionToken: token,
    scriptUrl:    scriptUrl,
    mode:         'fullpage',
    clientName:   session.clientName
  });

  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html><head>'
    + '<title>WS Register \u2014 Dashboard</title>'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,sans-serif;background:#f5f5f5}</style>'
    + '</head><body>' + codeBlock + '</body></html>'
  ).setTitle('WS Register \u2014 Dashboard');
}

// -
// DASHBOARD - Day Close Email Sender
// -

function sendDayCloseEmail(role, sessionToken, dateStr) {
  try {
    var session = validateSession_(sessionToken, role);
    if (!session) return { success: false, message: 'SESSION_EXPIRED' };
    const dedupKey   = 'dayclose_' + session.clientCode + '_' + dateStr;
    const dedupCache = CacheService.getScriptCache();
    if (dedupCache.get(dedupKey)) {
      return { success: false, message: 'Day close already sent for ' + dateStr + '. Check your inbox.' };
    }
    dedupCache.put(dedupKey, '1', 86400);

    var prefixes = getClientPrefixes_(session.clientCode);
    var recipients = [prefixes.ownerEmail, session.email].filter(Boolean);
    if (!recipients.length) return { success: false, message: 'No email recipients configured' };
    var to = recipients.join(',');

    // Re-use getDashboardData for today's numbers
    var data = getDashboardData(role, sessionToken, dateStr, dateStr);
    if (!data || !data.success) return { success: false, message: 'Data load failed for email' };

    var coll   = (data.cashier || {}).collections || {};
    var unpaid = (data.cashier || {}).unpaid     || {};
    var dc     = (data.edp     || {}).dayClose   || {};
    var isEDP  = role === 'EDP' || role === 'ADMIN' || role === 'MANAGER';

    var subPfx = isEDP ? 'EDP Day Close' : 'Day Close Report';
    var subject = 'WS Register \u2014 ' + subPfx + ' | ' + session.clientName + ' | ' + dateStr;

    var lines = [
      'Day Close Report \u2014 ' + session.clientName,
      'Date: ' + dateStr,
      'Generated by: ' + session.name + ' (' + session.email + ')',
      ''
    ];

    // Collections section (always included)
    lines.push('\u2550\u2550 COLLECTIONS \u2550\u2550');
    lines.push('Total: \u20B9' + (coll.totalAmount || 0) + ' (' + (coll.totalReceipts || 0) + ' receipts)');
    var byMOP = coll.byMOP || {};
    Object.keys(byMOP).forEach(function(m) {
      lines.push('  ' + m + ': \u20B9' + byMOP[m].amount + ' (' + byMOP[m].count + ')');
    });
    lines.push('');
    var byCat = coll.byCategory || {};
    Object.keys(byCat).forEach(function(cat) {
      lines.push('  ' + cat + ': \u20B9' + byCat[cat].amount + ' (' + byCat[cat].count + ' receipts)');
    });
    lines.push('');

    // Unpaid section
    lines.push('\u2550\u2550 DELIVERED UNPAID \u2550\u2550');
    lines.push('Vehicles: ' + (unpaid.count || 0) + '  |  Outstanding: \u20B9' + (unpaid.totalOutstanding || 0));
    lines.push('');

    // EDP billing section (if applicable)
    if (isEDP) {
      lines.push('\u2550\u2550 BILLING \u2550\u2550');
      lines.push('Billed Today: \u20B9' + (dc.billedToday ? dc.billedToday.amount : 0)
        + ' (' + (dc.billedToday ? dc.billedToday.count : 0) + ' invoices)');
      if (dc.topAdvisor) lines.push('Top Advisor: ' + dc.topAdvisor.name + ' (\u20B9' + dc.topAdvisor.amount + ')');
      lines.push('Pending Billing: ' + (dc.pendingBilling || 0) + ' JCs');
      if (dc.serviceBreakdown && dc.serviceBreakdown.length) {
        lines.push('');
        lines.push('Service Breakdown:');
        dc.serviceBreakdown.forEach(function(s) {
          lines.push('  ' + s.type + ': ' + s.count + ' bills, \u20B9' + s.amount);
        });
      }
    }

    lines.push('');
    lines.push('\u2014 WS Register (Automated Day Close Report)');

    MailApp.sendEmail({ to: to, subject: subject, body: lines.join('\n') });
    logSecurityEvent('DAY_CLOSE_SENT', session.email, { role: role, to: to, date: dateStr });
    return { success: true, message: 'Day Close email sent to ' + to };
  } catch (err) {
    logSecurityEvent('DAY_CLOSE_ERROR', '', { error: err.toString() });
    return { success: false, message: err.toString() };
  }
}

function getDashboardData(role, sessionToken, fromDate, toDate) {
  try {
 
    // - 1. VALIDATE SESSION -
    const session = validateSession_(sessionToken, role);
    if (!session) return { success: false, message: 'SESSION_EXPIRED' };
 
    const clientSS = getClientSS_(session.clientCode);
    if (!clientSS) return { success: false, message: 'CLIENT_NOT_FOUND' };
 
    const tz    = Session.getScriptTimeZone();
    const today = new Date();
 
    const from = new Date(fromDate || today);
    const to   = new Date(toDate   || today);
    from.setHours(0, 0, 0, 0);
    to.setHours(23, 59, 59, 999);
 
    // - 2. HELPERS (defined ONCE, before any use) -
    const safeNum = safeNum_;
 
    const inRange = d => {
      if (!d) return false;
      const dt = (d instanceof Date) ? d : parseIndianDate_(String(d));
      if (!dt || isNaN(dt.getTime())) return false;
      return dt >= from && dt <= to;
    };
 
    const fmtYmd = d => {
      if (!d) return null;
      const dt = (d instanceof Date) ? d : parseIndianDate_(String(d));
      if (!dt || isNaN(dt.getTime())) return null;
      return Utilities.formatDate(dt, tz, 'yyyy-MM-dd');
    };
 
    // - 3. LOAD DATA -
    const cashierData = getCashierJCList({
      sessionToken, clientCode: session.clientCode, _internal: true
    });
    const edpData = getEDPJCList({
      sessionToken, clientCode: session.clientCode, _internal: true
    });
 
    if (!cashierData.success || !edpData.success) {
      return { success: false, message: 'DATA_LOAD_FAILED' };
    }
 
    const jcList  = [...(cashierData.pending || []), ...(cashierData.paid || [])];
    const edpList = [...(edpData.pending || []),     ...(edpData.recent  || [])];
 
    // O(1) lookup: jcNo - cashier entry (payments + gatePassDate)
    const jcMap = {};
    jcList.forEach(j => { jcMap[j.jcNo] = j; });
 
    // - 4. jcCreatedMap - JCs opened per service type in date range -
    // Uses inRange (defined above) - no ordering bug
    const jcCreatedMap = {};
    try {
      const jcSheet = clientSS.getSheetByName('JobCards');
      if (jcSheet) {
        const jcRows = jcSheet.getDataRange().getValues();
        const jcHdrs = jcRows[0];
        const stCol  = jcHdrs.indexOf('ServiceType');
        const dtCol  = jcHdrs.indexOf('CreatedAt');
        if (stCol !== -1 && dtCol !== -1 && jcRows.length > 1) {
          jcRows.slice(1).forEach(row => {
            if (!inRange(row[dtCol])) return;
            const svc = String(row[stCol] || 'Unknown').trim();
            jcCreatedMap[svc] = (jcCreatedMap[svc] || 0) + 1;
          });
        }
      }
    } catch(e) { /* non-critical - jcs column will show 0 */ }
 
    // - 5. CASHIER - COLLECTIONS + MATRIX -
    const byMOP      = {};
    const byCategory = {
      Service: { amount: 0, count: 0 },
      OTC:     { amount: 0, count: 0 },
      Claim:   { amount: 0, count: 0 }
    };
    const matrixMap  = {};
    let totalAmount   = 0;
    let totalReceipts = 0;
 
    jcList.forEach(j => {
      (j.payments || []).forEach(p => {
        if (p.gatePassOnly === 'YES') return;
        if (!inRange(p.receiptDate))  return;
 
        const amt = safeNum(p.receiptRs);
        const mop = String(p.mop || p.modeOfPayment || '').trim() || 'UNKNOWN';
        const st  = String(j.serviceType || '').toUpperCase();
 
        const category = st === 'OTC' ? 'OTC' : st === 'BR' ? 'Claim' : 'Service';
 
        if (!byMOP[mop])      byMOP[mop]      = { amount: 0, count: 0 };
        if (!matrixMap[mop])  matrixMap[mop]   = { Service: 0, OTC: 0, Claim: 0, total: 0 };
 
        byMOP[mop].amount          += amt;
        byMOP[mop].count           += 1;
        byCategory[category].amount += amt;
        byCategory[category].count  += 1;
        matrixMap[mop][category]    += amt;
        matrixMap[mop].total        += amt;
        totalAmount   += amt;
        totalReceipts += 1;
      });
    });
 
    const matrixRows = Object.keys(matrixMap).map(mop => ({
      mop,
      Service: matrixMap[mop].Service,
      OTC:     matrixMap[mop].OTC,
      Claim:   matrixMap[mop].Claim,
      total:   matrixMap[mop].total
    }));
 
    const columnTotals = {
      Service:    byCategory.Service.amount,
      OTC:        byCategory.OTC.amount,
      Claim:      byCategory.Claim.amount,
      grandTotal: totalAmount
    };
 
    // - 6. UNPAID - delivered but balance > 0 (no date filter) -
    const unpaidList = [];
    jcList.forEach(j => {
      const invoice = safeNum(j.invoiceRs || j.invoice || j.invoiceAmount);
      let collected = 0;
      (j.payments || []).forEach(p => {
        if (p.gatePassOnly !== 'YES') collected += safeNum(p.receiptRs);
      });
      const balance = invoice - collected;
      const gpDate  = j.gatePassDate || null;
      if (balance <= 0 || !gpDate || gpDate === 'issued') return;
      const gp = parseIndianDate_(String(gpDate));
      if (!gp || isNaN(gp.getTime())) return;
      const days = Math.floor((today - gp) / (1000 * 60 * 60 * 24));
      unpaidList.push({
        jcNo:            j.jcNo,
        customer:        j.partyName || '',
        vehicleReg:      j.vehicleReg,
        invoiceAmount:   invoice,
        collectedAmount: collected,
        balance,
        gatePassDate:    gpDate,
        daysOutstanding: days
      });
    });
    unpaidList.sort((a, b) => b.balance - a.balance);
 
    const unpaid = {
      count:            unpaidList.length,
      totalOutstanding: unpaidList.reduce((s, x) => s + x.balance, 0),
      list:             unpaidList
    };
 
    // - 7. SERVICE SUMMARY -
    const serviceSummaryMap = {};
 
    edpList.forEach(j => {
      const invDate = j.invDate || j.invoiceDate || '';
      if (!invDate || !inRange(invDate)) return;
 
      const type = String(j.serviceType || 'Unknown').trim();
      if (!serviceSummaryMap[type]) {
        serviceSummaryMap[type] = {
          serviceType: type, jcs: 0, billed: 0, gatePass: 0,
          oil: 0, parts: 0, labour: 0, accessories: 0,
          tax: 0, totalInvoice: 0
        };
      }
 
      const row         = serviceSummaryMap[type];
      const cashierRef  = jcMap[j.jcNo];
 
      row.billed       += 1;
      row.totalInvoice += safeNum(j.invoice || j.invoiceRs);
      row.oil          += safeNum(j.oil);
      row.parts        += safeNum(j.parts);
      row.labour       += safeNum(j.labour);
      row.accessories  += safeNum(j.accessories);
      row.tax          += safeNum(j.tax);
 
      if (cashierRef && cashierRef.gatePassDate) {
        if (cashierRef.gatePassDate === 'issued' || inRange(cashierRef.gatePassDate)) {
          row.gatePass += 1;
        }
      }
    });
 
    // Backfill jcs from actual CreatedAt
    Object.keys(serviceSummaryMap).forEach(type => {
      serviceSummaryMap[type].jcs = jcCreatedMap[type] || 0;
    });
    // Add service types that had new JCs but zero billings this period
    Object.keys(jcCreatedMap).forEach(type => {
      if (!serviceSummaryMap[type]) {
        serviceSummaryMap[type] = {
          serviceType: type, jcs: jcCreatedMap[type], billed: 0, gatePass: 0,
          oil: 0, parts: 0, labour: 0, accessories: 0,
          tax: 0, totalInvoice: 0
        };
      } else {
        serviceSummaryMap[type].jcs = jcCreatedMap[type];
      }
    });
 
    // - 8. ADVISOR SUMMARY -
    const advisorMap = {};
 
    edpList.forEach(j => {
      const invDate = j.invDate || j.invoiceDate || '';
      if (!invDate || !inRange(invDate)) return;
 
      const advisor = String(j.advisorName || '').trim() || 'Unknown';
      if (!advisorMap[advisor]) {
        advisorMap[advisor] = {
          advisor, billed: 0, gatePass: 0,
          invoiceAmount: 0, collectedAmount: 0, outstandingAmount: 0
        };
      }
 
      const row          = advisorMap[advisor];
      const invoice      = safeNum(j.invoice || j.invoiceRs);
      const cashierEntry = jcMap[j.jcNo];
 
      row.billed        += 1;
      row.invoiceAmount += invoice;
 
      if (cashierEntry && cashierEntry.gatePassDate) {
        if (cashierEntry.gatePassDate === 'issued' || inRange(cashierEntry.gatePassDate)) {
          row.gatePass += 1;
        }
      }
 
      let collected = 0;
      if (cashierEntry && Array.isArray(cashierEntry.payments)) {
        cashierEntry.payments.forEach(p => {
          if (p.gatePassOnly !== 'YES') collected += safeNum(p.receiptRs);
        });
      }
      row.collectedAmount   += collected;
      const balance          = invoice - collected;
      row.outstandingAmount += balance > 0 ? balance : 0;
    });
 
    const advisorSummary = Object.values(advisorMap);
 
    // - 9. DAILY TREND -
    const trendMap = {};
 
    edpList.forEach(j => {
      const invDate = j.invDate || j.invoiceDate || '';
      const key     = fmtYmd(invDate);
      if (!key || !inRange(invDate)) return;
      if (!trendMap[key]) trendMap[key] = { date: key, billedAmount: 0, collectedAmount: 0, jcsBilled: 0 };
      trendMap[key].billedAmount += safeNum(j.invoice || j.invoiceRs);
      trendMap[key].jcsBilled   += 1;
    });
 
    jcList.forEach(j => {
      (j.payments || []).forEach(p => {
        if (p.gatePassOnly === 'YES') return;
        const key = fmtYmd(p.receiptDate);
        if (!key || !inRange(p.receiptDate)) return;
        if (!trendMap[key]) trendMap[key] = { date: key, billedAmount: 0, collectedAmount: 0, jcsBilled: 0 };
        trendMap[key].collectedAmount += safeNum(p.receiptRs);
      });
    });
 
    const dailyTrend = Object.values(trendMap).sort((a, b) => new Date(a.date) - new Date(b.date));
 
    // - 10. DAY CLOSE - today's summary -
    const todayStr          = Utilities.formatDate(today, tz, 'yyyy-MM-dd');
    let billedTodayCount    = 0;
    let billedTodayAmount   = 0;
    let collectedTodayAmount = 0;
    let pendingBilling      = 0;
    const serviceBreakdownMap = {};
    const advisorMapDC        = {};
 
    edpList.forEach(j => {
      const invDate       = j.invDate || j.invoiceDate || '';
      const invDateParsed = (invDate instanceof Date) ? invDate : parseIndianDate_(String(invDate));
      if (!invDateParsed || isNaN(invDateParsed.getTime())) {
        pendingBilling += 1;   // closed but not billed
        return;
      }
      if (Utilities.formatDate(invDateParsed, tz, 'yyyy-MM-dd') !== todayStr) return;
 
      const advisor     = String(j.advisorName || '').trim() || 'Unknown';
      const serviceType = String(j.serviceType  || 'Unknown').trim();
      const invoice     = safeNum(j.invoice || j.invoiceRs);
 
      billedTodayCount  += 1;
      billedTodayAmount += invoice;
 
      if (!serviceBreakdownMap[serviceType])
        serviceBreakdownMap[serviceType] = { type: serviceType, count: 0, amount: 0 };
      serviceBreakdownMap[serviceType].count  += 1;
      serviceBreakdownMap[serviceType].amount += invoice;
 
      if (!advisorMapDC[advisor]) advisorMapDC[advisor] = { name: advisor, amount: 0 };
      advisorMapDC[advisor].amount += invoice;
    });
 
    jcList.forEach(j => {
      (j.payments || []).forEach(p => {
        if (p.gatePassOnly === 'YES') return;
        const parsedRDate = parseIndianDate_(String(p.receiptDate || ''));
        if (!parsedRDate || isNaN(parsedRDate.getTime())) return;
        if (Utilities.formatDate(parsedRDate, tz, 'yyyy-MM-dd') === todayStr) {
          collectedTodayAmount += safeNum(p.receiptRs);
        }
      });
    });
 
    const topAdvisor = Object.values(advisorMapDC).sort((a, b) => b.amount - a.amount)[0] || null;
 
    const dayClose = {
      billedToday:      { count: billedTodayCount, amount: billedTodayAmount },
      collectedToday:   { amount: collectedTodayAmount },
      serviceBreakdown: Object.values(serviceBreakdownMap),
      topAdvisor,
      pendingBilling
    };
 
    // - 11. RETURN -
    return {
      success: true,
      meta: {
        clientName:  session.clientName,
        fromDate:    Utilities.formatDate(from, tz, 'dd-MM-yyyy'),
        toDate:      Utilities.formatDate(to,   tz, 'dd-MM-yyyy'),
        generatedAt: new Date().toISOString(),
        userEmail:   session.email,
        role
      },
      cashier: {
        collections: { totalAmount, totalReceipts, byMOP, byCategory },
        matrix:      { rows: matrixRows, columnTotals },
        unpaid
      },
      edp: {
        serviceSummary: Object.values(serviceSummaryMap),
        advisorSummary,
        dailyTrend,
        dayClose
      }
    };
 
  } catch (err) {
    logSecurityEvent('DASHBOARD_ERROR', '', { error: err.toString(), stack: err.stack || '' });
    return { success: false, message: err.message || err.toString() };
  }

}
function setupReportRefreshTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'runScheduledReportRefresh')
      ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runScheduledReportRefresh')
    .timeBased()
    .everyHours(1)
    .create();
  Logger.log('Report refresh trigger created. Check Triggers panel.');
}

function runScheduledReportRefresh() {
  try {
    const ss      = SpreadsheetApp.openById(MASTER_SHEET_ID);
    const clients = ss.getSheetByName('Clients').getDataRange().getValues();
    const ccols   = resolveClientsColumnIndices_(clients[0]);
    for (let i = 1; i < clients.length; i++) {
      const clientCode = String(clients[i][ccols.colClientCode] || '').trim();
      if (!clientCode) continue;
      try {
        const clientSS = getClientSS_(clientCode);
        if (clientSS) refreshReports_(clientSS, clientCode);
      } catch(e) {
        logSecurityEvent('SCHEDULED_RPT_ERR', '', { clientCode, error: e.toString() });
      }
    }
  } catch(e) {
    logSecurityEvent('SCHEDULED_RPT_FATAL', '', { error: e.toString() });
  }
}

// -
// ANDROID DASHBOARD - Secure Bridge (deviceId-based auth)
// -

/**
 * Validates an Android device session from the Users sheet.
 * Returns a session-like object or null if invalid.
 * Columns: [0]=deviceId, [1]=name, [2]=mobile, [3]=clientCode, [4]=location, [5]=isApproved, [6]=role
 */
function validateAndroidSession_(deviceId) {
  const user = getUserByDeviceId_(deviceId);
  if (!user || !user.isActive || !user.isApproved) return null;

  const clientCode = user.clientCode;
  const role       = user.role;
  const name       = user.name;
  const mobile     = user.mobile;
  const location   = user.location;
  const ss         = SpreadsheetApp.openById(MASTER_SHEET_ID);

    // Resolve clientName from Clients sheet
    let clientName = clientCode;
    try {
      const clientData = ss.getSheetByName('Clients').getDataRange().getValues();
      const ccols      = resolveClientsColumnIndices_(clientData[0]);
      for (let j = 1; j < clientData.length; j++) {
        if (String(clientData[j][ccols.colClientCode] || '').trim() === clientCode) {
          clientName = String(clientData[j][ccols.colClientName] || '').trim() || clientCode;
          break;
        }
      }
    } catch(e) { /* use clientCode as fallback */ }

    return { deviceId, name, mobile, clientCode, clientName, location, role };
}

/**
 * getDashboardDataAndroid - Android endpoint for dashboard data.
 * Uses deviceId auth (NOT portal session tokens).
 * Wraps existing getDashboardData() with:
 *   - CacheService (5-min TTL)
 *   - Server-side ADVISOR filtering
 *
 * Input: { action, deviceId, fromDate, toDate }
 */
function getDashboardDataAndroid(data) {
  try {
    // - 1. VALIDATE DEVICE SESSION -
    const session = validateAndroidSession_(data.deviceId);
    if (!session) {
      logSecurityEvent('DASHBOARD_ANDROID_DENIED', data.deviceId, {});
      return { success: false, message: 'SESSION_EXPIRED' };
    }

    const { clientCode, role, name } = session;
    const fromDate = data.fromDate || '';
    const toDate   = data.toDate   || '';

    // - 2. CHECK CACHE -
    const cache    = CacheService.getScriptCache();
    const cacheKey = 'dash_android_' + clientCode + '_' + role + '_' + name + '_' + fromDate + '_' + toDate;
    const cached   = cache.get(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.success) return parsed;
      } catch(e) { /* cache corrupt, regenerate */ }
    }

    // - 3. LOAD DATA - reuse internal logic from getDashboardData -
    //    We call getCashierJCList and getEDPJCList with _internal:true
    //    (these skip portal-token check, require only clientCode)
    //    This is the SAME pattern used by getDashboardData() itself (line 4387-4392).
    //    The security boundary is enforced by validateAndroidSession_ above.
    const cashierData = getCashierJCList({ clientCode: clientCode, _internal: true });
    const edpData     = getEDPJCList({ clientCode: clientCode, _internal: true });

    if (!cashierData.success || !edpData.success) {
      return { success: false, message: 'DATA_LOAD_FAILED' };
    }

    // Build the dashboard using existing getDashboardData logic
    // We create a temporary portal session so getDashboardData can run
    const tempToken = 'android_' + data.deviceId + '_' + Date.now();
    const tempSession = {
      sessionToken: tempToken,
      name:         session.name,
      email:        session.name + '@android',
      role:         role === 'ADVISOR' ? 'ADMIN' : role, // getDashboardData checks role via validateSession_
      clientCode:   clientCode,
      clientName:   session.clientName,
      location:     session.location,
      createdAt:    new Date().getTime(),
      lastAccess:   new Date().getTime()
    };

    // Store temp session so validateSession_ succeeds
    const sessRole = tempSession.role;
    cache.put('sess_' + tempToken, JSON.stringify(tempSession), 120); // 2-min temp

    // Call existing getDashboardData (unchanged)
    const result = getDashboardData(sessRole, tempToken, fromDate, toDate);

    // Clean up temp session immediately
    cache.remove('sess_' + tempToken);

    if (!result || !result.success) {
      return result || { success: false, message: 'DASHBOARD_FAILED' };
    }

    // - 4. ADVISOR FILTERING (server-side, mandatory) -
    if (role === 'ADVISOR') {
      const advisorName = name;

      // Filter advisorSummary to only this advisor
      if (result.edp && result.edp.advisorSummary) {
        result.edp.advisorSummary = result.edp.advisorSummary.filter(
          a => String(a.advisor || '').trim().toLowerCase() === advisorName.toLowerCase()
        );
      }

      // Filter unpaid list to only this advisor's JCs
      if (result.cashier && result.cashier.unpaid && result.cashier.unpaid.list) {
        // We need advisor info - cross-reference with edpList
        const myJcNos = new Set();
        try {
          const clientSS = getClientSS_(clientCode);
          if (clientSS) {
            const jcSheet = clientSS.getSheetByName('JobCards');
            if (jcSheet) {
              const jcRows = jcSheet.getDataRange().getValues();
              const hdrs   = jcRows[0];
              const jcCol  = hdrs.indexOf('JcNo');
              const advCol = hdrs.indexOf('AdvisorName');
              if (jcCol !== -1 && advCol !== -1) {
                jcRows.slice(1).forEach(row => {
                  if (String(row[advCol] || '').trim().toLowerCase() === advisorName.toLowerCase()) {
                    myJcNos.add(String(row[jcCol] || '').trim());
                  }
                });
              }
            }
          }
        } catch(e) { /* best effort */ }

        result.cashier.unpaid.list = result.cashier.unpaid.list.filter(
          u => myJcNos.has(String(u.jcNo || '').trim())
        );
        result.cashier.unpaid.count = result.cashier.unpaid.list.length;
        result.cashier.unpaid.totalOutstanding = result.cashier.unpaid.list.reduce(
          (s, x) => s + (x.balance || 0), 0
        );
      }
    }

    // Override meta with Android session info
    result.meta = result.meta || {};
    result.meta.role = role;

    // - 5. CACHE SUCCESSFUL RESPONSE (5-minute TTL) -
    try {
      const jsonStr = JSON.stringify(result);
      if (jsonStr.length < 90000) { // CacheService limit ~100KB
        cache.put(cacheKey, jsonStr, 300); // 5 minutes
      }
    } catch(e) { /* cache write failed, non-critical */ }

    logSecurityEvent('DASHBOARD_ANDROID_OK', data.deviceId, { role, clientCode });
    return result;

  } catch (err) {
    logSecurityEvent('DASHBOARD_ANDROID_ERROR', data.deviceId, { error: err.toString() });
    return { success: false, message: err.toString() };
  }
}

/**
 * cancelJobCard - Admin-only Job Card cancellation.
 * Uses deviceId auth. Enforces status eligibility on server.
 *
 * Input: { action, deviceId, clientCode, jcNo, reason }
 */
function cancelJobCard(data) {
  try {
    // - 1. VALIDATE - must be ADMIN -
    const session = validateAndroidSession_(data.deviceId);
    if (!session) {
      logSecurityEvent('CANCEL_JC_DENIED', data.deviceId, { reason: 'SESSION_EXPIRED' });
      return { success: false, message: 'SESSION_EXPIRED' };
    }
    if (session.role !== 'ADMIN') {
      logSecurityEvent('CANCEL_JC_DENIED', data.deviceId, { reason: 'NOT_ADMIN', role: session.role });
      return { success: false, message: 'Only ADMIN can cancel Job Cards.' };
    }

    const jcNo   = String(data.jcNo || '').trim();
    const reason = String(data.reason || '').trim();
    if (!jcNo)   return { success: false, message: 'JC number is required.' };
    if (!reason) return { success: false, message: 'Cancellation reason is required.' };

    // - 2. FIND JC AND CHECK STATUS -
    const clientCode = data.clientCode || session.clientCode;
    const clientSS   = getClientSS_(clientCode);
    if (!clientSS) return { success: false, message: 'Client sheet not found.' };

    const jcSheet = clientSS.getSheetByName('JobCards');
    if (!jcSheet) return { success: false, message: 'JobCards sheet not found.' };

    const rows    = jcSheet.getDataRange().getValues();
    const headers = rows[0];
    const jcCol   = headers.indexOf('JcNo');
    const stCol   = headers.indexOf('JcStatus');
    if (jcCol === -1 || stCol === -1) {
      return { success: false, message: 'Sheet schema error: JcNo or JcStatus column missing.' };
    }

    let targetRow = -1;
    let currentStatus = '';
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][jcCol] || '').trim() === jcNo) {
        targetRow     = i;
        currentStatus = String(rows[i][stCol] || '').trim().toUpperCase();
        break;
      }
    }
    if (targetRow === -1) return { success: false, message: 'JC not found: ' + jcNo };

    // - 3. STATUS ELIGIBILITY CHECK -
    const CANCELLABLE = [
      'INTAKE_OPEN', 'JC_OPEN', 'JC_CLOSED',
      'INTAKE', 'JOB_CARD_CREATED', 'IN_PROGRESS', 'READY',
      'OPEN', 'CLOSED', 'NEW'
    ];
    const NON_CANCELLABLE = [
      'BILLED', 'PARTIAL_PAID', 'PAID', 'DELIVERED', 'DELIVERED_UNPAID', 'CANCELLED'
    ];

    if (NON_CANCELLABLE.includes(currentStatus)) {
      return {
        success: false,
        message: 'Cannot cancel JC with status: ' + currentStatus + '. Only pre-billing JCs can be cancelled.'
      };
    }
    if (!CANCELLABLE.includes(currentStatus)) {
      return {
        success: false,
        message: 'Unknown status: ' + currentStatus + '. Cannot proceed with cancellation.'
      };
    }

    // - 4. UPDATE STATUS + AUDIT FIELDS -
    // Update JcStatus
    jcSheet.getRange(targetRow + 1, stCol + 1).setValue('CANCELLED');

    // Add/update audit columns
    const ensureCol = (colName) => {
      let idx = headers.indexOf(colName);
      if (idx === -1) {
        idx = headers.length;
        headers.push(colName);
        jcSheet.getRange(1, idx + 1).setValue(colName).setFontWeight('bold');
      }
      return idx;
    };

    const cancelledByCol = ensureCol('CancelledBy');
    const cancelledAtCol = ensureCol('CancelledAt');
    const cancelReasonCol = ensureCol('CancelReason');

    jcSheet.getRange(targetRow + 1, cancelledByCol + 1).setValue(session.name);
    jcSheet.getRange(targetRow + 1, cancelledAtCol + 1).setValue(new Date());
    jcSheet.getRange(targetRow + 1, cancelReasonCol + 1).setValue(reason);

    // - 5. UPDATE STATUS ACROSS ALL TABS -
    try {
      updateStatusAllTabs_(clientSS, clientCode, jcNo, 'CANCELLED');
    } catch(e) {
      logSecurityEvent('CANCEL_TAB_SYNC_ERR', data.deviceId, { jcNo, error: e.toString() });
    }

    // - 6. CLEAR DASHBOARD CACHE -
    try {
      const cache = CacheService.getScriptCache();
      // Invalidate all cached dashboard data for this client
      // We can't enumerate keys, so we'll rely on TTL expiry (5 min)
      // But clear the most likely key patterns
      const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
      ['ADMIN', 'FLOOR_SUPERVISOR', 'ADVISOR'].forEach(r => {
        cache.remove('dash_android_' + clientCode + '_' + r + '_' + session.name + '_' + today + '_' + today);
        cache.remove('dash_android_' + clientCode + '_' + r + '_' + session.name + '__');
      });
    } catch(e) { /* non-critical */ }

    logSecurityEvent('CANCEL_JC_OK', data.deviceId, {
      jcNo, reason, cancelledBy: session.name, previousStatus: currentStatus
    });

    return { success: true, message: 'Job Card ' + jcNo + ' has been cancelled.' };

  } catch (err) {
    logSecurityEvent('CANCEL_JC_ERROR', data.deviceId, { error: err.toString() });
    return { success: false, message: err.toString() };
  }
}