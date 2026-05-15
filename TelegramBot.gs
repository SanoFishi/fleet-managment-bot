// ============================================================
//  Fleet Management System — TelegramBot.gs
//  Query bot: any authorized user can send a truck number
//  and instantly receive its live status, driver, location,
//  ETA and comments from the fleet management spreadsheet.
//
//  Access control: admin approves users via a separate sheet.
// ============================================================

// Store all sensitive values in Script Properties
const TELEGRAM_TOKEN = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
const SHEET_ID       = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
const SHEET_NAMES    = ['Midwest', 'D1', 'D2', 'LH', 'City', 'Spare'];

// ─── WEBHOOK HANDLER ────────────────────────────────────────

/**
 * Telegram webhook entry point.
 * Handles /start, /request_access, and truck number queries.
 */
function doPost(e) {
  try {
    const contents = JSON.parse(e.postData.contents);
    const message  = contents.message;
    if (!message?.chat?.id) return;

    const chatId   = message.chat.id;
    const username = message.from?.username || 'unknown';
    const text     = message.text || '';
    const entities = message.entities || [];

    // /start command
    const isStart = text.startsWith('/start') ||
      entities.some(en => en.type === 'bot_command' &&
        text.substring(en.offset, en.offset + en.length) === '/start');

    if (isStart) {
      sendTelegram(chatId, `👋 Welcome!\nTo request access, type /request_access`);
      return;
    }

    // /request_access — adds user to pending access list
    if (text.toLowerCase() === '/request_access') {
      addAccessRequest(chatId, username);
      sendTelegram(chatId, `📩 Access request submitted.\nAdmin will review it soon.`);
      return;
    }

    // All other commands require approved access
    if (!isUserApproved(chatId)) {
      sendTelegram(chatId, `⛔ Access denied.\nSend /request_access to ask for permission.`);
      return;
    }

    // Extract truck number from message (digits only)
    const truckNumber = text.replace(/\D/g, '');
    if (!truckNumber) {
      sendTelegram(chatId, '🚛 Please enter a valid truck number (e.g. 562)');
      return;
    }

    // Search all division sheets for the truck
    const spreadsheet = SpreadsheetApp.openById(SHEET_ID);
    let found = false;

    for (const name of SHEET_NAMES) {
      const tab = spreadsheet.getSheetByName(name);
      if (!tab) continue;

      const data = tab.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (data[i][0]?.toString().trim() !== truckNumber) continue;

        // Found — send full status card
        const reply = `
🚚 *Truck ${truckNumber}* info:
👨‍✈️ Driver: ${data[i][1] || '–'}
📌 Status: ${data[i][2] || '–'}
🌍 Location: ${data[i][3] || '–'}
⏱ ETA: ${data[i][4] || '–'}
🛠 Comments: ${data[i][5] || '–'}
🕐 Last Updated: ${data[i][6] || '–'}
📂 Sheet: ${name}`.trim();

        sendTelegram(chatId, reply);
        found = true;
        break;
      }
      if (found) break;
    }

    if (!found) {
      sendTelegram(chatId, `❌ Truck *${truckNumber}* not found in any division.`);
    }

  } catch (err) {
    Logger.log('doPost error: ' + err);
  }
}

// ─── ACCESS CONTROL ─────────────────────────────────────────

/**
 * Check if a user's chat ID is in the approved list.
 * Approved users have '✅' in col C of the chat_ids sheet.
 */
function isUserApproved(chatId) {
  const sheet = SpreadsheetApp.openById(
    PropertiesService.getScriptProperties().getProperty('ACCESS_SHEET_ID')
  ).getSheetByName('chat_ids');

  const data = sheet.getDataRange().getValues();
  return data.some(row =>
    row[0]?.toString() === chatId.toString() && row[2] === '✅'
  );
}

/**
 * Add a new access request to the chat_ids sheet (pending review).
 * Admin manually sets col C to '✅' to approve.
 */
function addAccessRequest(chatId, username) {
  const sheet = SpreadsheetApp.openById(
    PropertiesService.getScriptProperties().getProperty('ACCESS_SHEET_ID')
  ).getSheetByName('chat_ids');

  const existing = sheet.getDataRange().getValues().map(r => r[0]?.toString());
  if (!existing.includes(chatId.toString())) {
    sheet.appendRow([chatId, '@' + username, '❌', '']);
  }
}

/**
 * Runs on a time trigger — notifies newly approved users.
 * Once notified, marks col D as '✅' to avoid duplicate messages.
 */
function checkForApprovedUsers() {
  const sheet = SpreadsheetApp.openById(
    PropertiesService.getScriptProperties().getProperty('ACCESS_SHEET_ID')
  ).getSheetByName('chat_ids');

  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();

  data.forEach(([chatId, username, access, notified], i) => {
    if (access === '✅' && notified !== '✅') {
      sendTelegram(chatId,
        `✅ Access granted.\nYou can now use the bot.\nSend a truck number like *562* to get status info.`
      );
      sheet.getRange(i + 2, 4).setValue('✅'); // mark as notified
    }
  });
}

// ─── TELEGRAM HELPER ────────────────────────────────────────

function sendTelegram(chatId, message) {
  UrlFetchApp.fetch(
    `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
    method:      'post',
    contentType: 'application/json',
    payload:     JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'Markdown' }),
    muteHttpExceptions: true,
  });
}
