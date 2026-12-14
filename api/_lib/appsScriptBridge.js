/**
 * Server-only client for the Google Apps Script Sheets/Drive bridge.
 * The bridge token must never be sent to browser code.
 */

const MAX_CONCURRENT_BRIDGE_REQUESTS = 4;
let activeBridgeRequests = 0;
const waitingBridgeRequests = [];

async function acquireBridgeSlot() {
  if (activeBridgeRequests < MAX_CONCURRENT_BRIDGE_REQUESTS) {
    activeBridgeRequests++;
  } else {
    await new Promise((resolve) => waitingBridgeRequests.push(resolve));
  }
  return () => {
    const next = waitingBridgeRequests.shift();
    if (next) next();
    else activeBridgeRequests--;
  };
}

function requiredSetting(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

async function invokeBridge(operation, params = {}) {
  const releaseSlot = await acquireBridgeSlot();
  try {
    const url = requiredSetting('APPS_SCRIPT_BRIDGE_URL');
    const token = requiredSetting('APPS_SCRIPT_BRIDGE_TOKEN');

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: JSON.stringify({ token, operation, params })
      });
    } catch (err) {
      throw new Error(`Could not reach the Apps Script bridge: ${err.message}`);
    }

    const text = await response.text();
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      const pageText = text
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
      let reason = 'Google returned an unexpected response';
      const compactText = pageText.replace(/[\s\u200B-\u200D]/g, '');
      if (compactText.includes('មិនទទួលបានការអនុញ្ញាត') || /permission to access the requested document/i.test(pageText)) {
        reason = 'Google denied document access. Check that the Apps Script deployment runs as the deploying account and that account can edit the spreadsheet and target tab';
      } else if (/too many simultaneous|service invoked too many times|quota exceeded|rate limit|try again later/i.test(pageText)) {
        reason = 'Google Apps Script is busy or has reached a request limit';
      } else if (/you do not have permission|authorization is required|access denied|PERMISSION_DENIED|<title>sign in/i.test(text)) {
        reason = 'Google reported a permission or authorization problem';
      } else if (/script function not found|script completed but did not return/i.test(text)) {
        reason = 'Google reported a script entry point error';
      } else if (/unable to open the file|file you have requested does not exist/i.test(text)) {
        reason = 'Google could not open the web app response';
      }

      throw new Error(`Apps Script bridge failed (HTTP ${response.status}): ${reason}.`);
    }

    if (!response.ok || result.ok !== true) {
      throw new Error(result.error || `Apps Script bridge request failed (HTTP ${response.status}).`);
    }

    return result.data;
  } finally {
    releaseSlot();
  }
}

function apiMethod(operation) {
  return async (params = {}) => ({ data: await invokeBridge(operation, params) });
}

let sheetsClient = null;
let driveClient = null;

function getSheetsClient() {
  if (!sheetsClient) {
    sheetsClient = {
      spreadsheets: {
        get: apiMethod('sheets.spreadsheets.get'),
        batchUpdate: apiMethod('sheets.spreadsheets.batchUpdate'),
        values: {
          get: apiMethod('sheets.spreadsheets.values.get'),
          batchGet: apiMethod('sheets.spreadsheets.values.batchGet'),
          update: apiMethod('sheets.spreadsheets.values.update'),
          append: apiMethod('sheets.spreadsheets.values.append'),
          batchUpdate: apiMethod('sheets.spreadsheets.values.batchUpdate'),
          clear: apiMethod('sheets.spreadsheets.values.clear')
        }
      }
    };
  }
  return sheetsClient;
}

function getDriveClient() {
  if (!driveClient) {
    driveClient = {
      files: {
        create: apiMethod('drive.files.create'),
        list: apiMethod('drive.files.list')
      },
      permissions: {
        create: apiMethod('drive.permissions.create')
      }
    };
  }
  return driveClient;
}

module.exports = { getSheetsClient, getDriveClient };
