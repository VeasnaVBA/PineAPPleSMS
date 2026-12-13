/**
 * Server-only client for the Google Apps Script Sheets/Drive bridge.
 * The bridge token must never be sent to browser code.
 */

function requiredSetting(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

async function invokeBridge(operation, params = {}) {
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
    let reason = 'Google did not return JSON';
    if (/you do not have permission|authorization is required|access denied|PERMISSION_DENIED/i.test(text)) {
      reason = 'Google reported a permission or authorization error';
    } else if (/script function not found|script completed but did not return/i.test(text)) {
      reason = 'Google reported a script entry point error';
    } else if (/unable to open the file|file you have requested does not exist/i.test(text)) {
      reason = 'Google could not open the web app response';
    }

    // The HTML error page can contain request or spreadsheet details.
    throw new Error(`Apps Script bridge failed (HTTP ${response.status}): ${reason}.`);
  }

  if (!response.ok || result.ok !== true) {
    throw new Error(result.error || `Apps Script bridge request failed (HTTP ${response.status}).`);
  }

  return result.data;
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
