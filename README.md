# Fleet Management & Communication System

A real-time fleet tracking and communication platform built for a Canadian transportation company — replacing phone chains, scattered emails, and manual GPS lookups with instant Telegram notifications and an on-demand query bot.

**Live system used daily across multiple departments.**

---

## The Problem

Before this system, keeping everyone informed about truck status required:
- Calling multiple people to find out where a truck is
- Manually checking the GPS system separately
- Information passed through 3-4 people before reaching the right person
- No single source of truth for truck availability

## The Solution

A Google Sheets-based operational dashboard connected to:
1. **Samsara GPS API** — live location and driver data, auto-updated every 15-20 minutes
2. **Telegram notifications** — instant broadcast to all departments when a truck status changes
3. **Telegram query bot** — anyone can type a truck number and get its full status card instantly

---

## Architecture

```
Fleet Manager updates status in Google Sheets
              │
              ▼
    installableOnEdit() trigger
              │
    ┌─────────┴──────────┐
    │                    │
    ▼                    ▼
Timestamp updated    Telegram notification
in col G (auto)      sent to fleet channel
                     with truck, status,
                     ETA, comment, sheet

──────────────────────────────────────────

Samsara GPS API  ──► updateAllDivisionsFromSamsara()
(every 15-20 min)    Updates all sheets:
                     • Col B: Driver name
                     • Col D: Live location
                           (clickable Maps link)

──────────────────────────────────────────

User sends truck number to Telegram bot
              │
              ▼
         doPost() webhook
              │
         Access check
              │
    Search all division sheets
              │
              ▼
    Status card sent to user:
    Driver / Status / Location /
    ETA / Comments / Last Updated
```

---

## Files

| File | Description |
|------|-------------|
| `FleetTracker.gs` | onEdit trigger, Samsara GPS sync, status → Telegram broadcast |
| `TelegramBot.gs` | Webhook handler, truck query, access control system |

---

## Spreadsheet Structure

Each division has its own sheet tab (Midwest, D1, D2, LH, City, Spare):

| Col | Field | Updated by |
|-----|-------|------------|
| A | Truck number | Manual (static) |
| B | Driver name | Samsara API (auto) |
| C | Status | Fleet Manager |
| D | Live location | Samsara API (auto, Maps link) |
| E | ETA | Fleet Manager |
| F | Comment | Fleet Manager |
| G | Last updated | Auto-timestamp on edit |

---

## Status Values & Notifications

| Status | Telegram emoji | Meaning |
|--------|---------------|---------|
| `in use` | ✅ | Truck is active and available |
| `out of service` | ⚠️ | Truck is down |
| `safety in process` | ⚠️ | Safety inspection underway |
| `safety this month` | 🟠 | Safety inspection due this month |

---

## Tech Stack

- **Platform:** Google Apps Script (serverless)
- **GPS:** Samsara Fleet API — live vehicle locations + driver assignments
- **Messaging:** Telegram Bot API (channel broadcast + query bot)
- **Data:** Google Sheets (multi-tab, per division)
- **Triggers:** installableOnEdit + time-based (every 15 min for GPS sync)

---

## Setup

### Script Properties

| Key | Value |
|-----|-------|
| `TELEGRAM_TOKEN` | Bot token from @BotFather |
| `TELEGRAM_CHANNEL_ID` | Fleet notification channel ID |
| `SHEET_ID` | Main fleet spreadsheet ID |
| `ACCESS_SHEET_ID` | Access control spreadsheet ID |
| `SAMSARA_TOKEN` | Samsara API token |

### Triggers
- `installableOnEdit` → On spreadsheet edit
- `updateAllDivisionsFromSamsara` → Every 15 minutes
- `checkForApprovedUsers` → Every 10 minutes

### Bot webhook
```
https://api.telegram.org/botYOUR_TOKEN/setWebhook?url=YOUR_APPS_SCRIPT_URL
```

---

## Business Impact

- Eliminated cross-department phone chains for truck status updates
- All stakeholders notified instantly when any truck status changes
- Any team member can query any truck's live status in seconds
- GPS locations auto-update — no manual lookup required
- Reduced miscommunication and delays caused by outdated information
