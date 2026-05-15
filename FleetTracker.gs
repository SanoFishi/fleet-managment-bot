// ============================================================
//  Fleet Management System — FleetTracker.gs
//  Real-time truck status tracking with Samsara GPS integration.
//  Status changes trigger instant Telegram notifications to all
//  stakeholders across departments.
// ============================================================

// Departments/divisions tracked in separate sheets
const ALLOWED_SHEETS = ['Midwest', 'D1', 'D2', 'LH', 'City', 'Spare'];

// Store as Script Property: TELEGRAM_CHANNEL_ID
const TELEGRAM_CHANNEL_ID = PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHANNEL_ID');

// Store as Script Property: ACCESS_SHEET_ID
const ACCESS_SHEET_ID = PropertiesService.getScriptProperties().getProperty('ACCESS_SHEET_ID');

// ─── ON EDIT TRIGGER ────────────────────────────────────────

/**
 * Installable onEdit trigger — fires on every cell change.
 *
 * Watches columns:
 *   C (col 3) — Status
 *   E (col 5) — ETA
 *   F (col 6) — Comment
 *
 * When Status (col C) changes to a valid value:
 *   → Broadcasts a formatted Telegram notification to the fleet channel
 *
 * When any watched column changes:
 *   → Updates "Last Updated" timestamp in col G (America/Toronto)
 */
function installableOnEdit(e) {
  const sheet     = e.range.getSheet();
  const sheetName = sheet.getName();

  // Only process fleet division sheets
  if (!ALLOWED_SHEETS.includes(sheetName)) return;

  const editedColumn  = e.range.getColumn();
  const row           = e.range.getRow();
  const columnsToWatch = [3, 5, 6]; // Status, ETA, Comment
  const statusColumn   = 3;

  // Update "Last Updated" timestamp whenever a watched column changes
  if (columnsToWatch.includes(editedColumn) && row > 1) {
    const now = Utilities.formatDate(new Date(), 'America/Toronto', 'yyyy-MM-dd hh:mm a');
    sheet.getRange(row, 7).setValue(now); // col G
  }

  // Broadcast Telegram notification when Status changes
  if (editedColumn === statusColumn && row > 1) {
    const status = sheet.getRange(row, statusColumn).getValue().toString().toLowerCase();

    const validStatuses = ['out of service', 'safety in process', 'in use', 'safety this month'];
    if (!validStatuses.includes(status)) return;

    const truck   = sheet.getRange(row, 1).getValue(); // col A — truck number
    const eta     = sheet.getRange(row, 5).getValue(); // col E — ETA
    const comment = sheet.getRange(row, 6).getValue(); // col F — comment

    // Build notification message based on status
    let message = '';

    if (status === 'out of service') {
      message = `
⚠️ Truck *${truck}* is marked *OUT OF SERVICE*.
🕒 ETA: ${eta}
📝 Comment: ${comment}
📄 Sheet: ${sheetName}`.trim();

    } else if (status === 'safety in process') {
      message = `
⚠️ Truck *${truck}* is marked *SAFETY IN PROCESS*.
🕒 ETA: ${eta}
📝 Comment: ${comment}
📄 Sheet: ${sheetName}`.trim();

    } else if (status === 'in use') {
      message = `
✅ Truck *${truck}* is marked *READY TO GO (in use)*.
🕒 ETA: ${eta}
📝 Comment: ${comment}
📄 Sheet: ${sheetName}`.trim();

    } else if (status === 'safety this month') {
      message = `
🟠 Truck *${truck}* is marked *SAFETY THIS MONTH*.
🕒 ETA: ${eta}
📝 Comment: ${comment}
📄 Sheet: ${sheetName}`.trim();
    }

    sendTelegram(TELEGRAM_CHANNEL_ID, message);
  }
}

// ─── SAMSARA GPS SYNC ───────────────────────────────────────

/**
 * Syncs live GPS location and driver assignments from Samsara API
 * across all division sheets.
 *
 * For each truck in each sheet:
 *   - Looks up the vehicle in Samsara by truck number (name)
 *   - Updates col B: assigned driver name
 *   - Updates col D: live location as a clickable Google Maps hyperlink
 *
 * Runs on a time-based trigger (every 15-20 minutes).
 * Script Property required: SAMSARA_TOKEN
 */
function updateAllDivisionsFromSamsara() {
  const API_TOKEN = PropertiesService.getScriptProperties().getProperty('SAMSARA_TOKEN');

  // Fetch all vehicles from Samsara
  const vehiclesResp = UrlFetchApp.fetch('https://api.samsara.com/fleet/vehicles', {
    method:  'get',
    headers: { 'Authorization': 'Bearer ' + API_TOKEN },
    muteHttpExceptions: true,
  });
  const vehiclesData = JSON.parse(vehiclesResp.getContentText()).data;

  // Fetch live GPS locations for all vehicles
  const locationResp = UrlFetchApp.fetch('https://api.samsara.com/fleet/vehicles/locations', {
    method:  'get',
    headers: { 'Authorization': 'Bearer ' + API_TOKEN },
    muteHttpExceptions: true,
  });
  const locationData = JSON.parse(locationResp.getContentText()).data;

  // Build a vehicle ID → formatted address map
  const locationMap = {};
  for (const loc of locationData) {
    const id      = String(loc.id);
    const address = loc.location?.reverseGeo?.formattedLocation;
    if (id && address) locationMap[id] = address;
  }

  // Update each division sheet
  for (const name of ALLOWED_SHEETS) {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
    if (!sheet) continue;

    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      const truckNumber = data[i][0]?.toString().trim();
      if (!truckNumber) continue;

      // Match truck by name in Samsara
      const vehicle = vehiclesData.find(v => v.name === truckNumber);
      if (!vehicle) continue;

      const driverName = vehicle.staticAssignedDriver?.name || '–';
      const rawAddress = locationMap[String(vehicle.id)] || '–';

      // Col B — Driver name
      sheet.getRange(i + 1, 2).setValue(driverName);

      // Col D — Location as styled Google Maps hyperlink
      let emoji = '📍';
      if (rawAddress.includes('YOUR_YARD_ADDRESS')) emoji = '🏠'; // home base

      const mapsUrl     = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(rawAddress);
      const displayText = `${emoji} ${rawAddress}`;

      const cell = sheet.getRange(i + 1, 4);
      cell.setFormula(`=HYPERLINK("${mapsUrl}", "${displayText}")`);
      cell.setFontWeight('bold');
      cell.setFontColor('#4aaff2');
      cell.setBackground('#f2f0f4');
      cell.setFontFamily('Lato');
      cell.setFontSize(10);
    }
  }
}

// ─── TELEGRAM HELPER ────────────────────────────────────────

function sendTelegram(chatId, message) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  const url   = `https://api.telegram.org/bot${token}/sendMessage`;

  UrlFetchApp.fetch(url, {
    method:      'post',
    contentType: 'application/json',
    payload:     JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'Markdown' }),
    muteHttpExceptions: true,
  });
}
