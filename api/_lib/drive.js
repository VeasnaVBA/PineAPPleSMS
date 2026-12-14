/**
 * Per-User Google Drive Workspace Provisioner
 * - Creates or initializes a dedicated Google Sheet (SchoolWorkspace_<username>)
 * - Shares created sheets with OWNER_GMAIL (default: veasnawbforwork@gmail.com)
 * - Initializes all workspace tabs and headers automatically
 */
const { getWorkspaceResources } = require('./resources');
const { getDriveClient, ensureTabsAndHeaders } = require('./sheets');

const DEFAULT_OWNER_GMAIL = 'veasnawbforwork@gmail.com';

function extractSheetId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : raw;
}

async function findUserWorkspaceSheet(username) {
  const drive = getDriveClient();
  const escapedName = `SchoolWorkspace_${String(username || '').trim().replace(/'/g, "\\'")}`;
  const result = await drive.files.list({
    q: `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
    fields: 'files(id,name)',
    pageSize: 20,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true
  });
  const matches = result.data.files || [];
  return matches.length === 1 ? matches[0].id : '';
}

async function provisionUserWorkspaceSheet({ username, role, sheetId = '' }) {
  const cleanRole = String(role || '').trim().toUpperCase();
  const cleanSheetId = extractSheetId(sheetId);

  // 1. If a sheetId was explicitly provided, initialize all workspace tabs on it
  if (cleanSheetId) {
    await ensureTabsAndHeaders(cleanSheetId, getWorkspaceResources());
    return { sheetId: cleanSheetId, created: false, warning: null };
  }

  // 2. ADMIN accounts use the central SHEET_ID by default
  if (cleanRole === 'ADMIN') {
    return { sheetId: '', created: false, warning: null };
  }

  // 3. Try auto-creating a dedicated spreadsheet in Google Drive
  try {
    const drive = getDriveClient();
    const folderId = process.env.DRIVE_FOLDER_ID ? String(process.env.DRIVE_FOLDER_ID).trim() : '';
    const ownerGmail = (process.env.OWNER_GMAIL || DEFAULT_OWNER_GMAIL).trim();

    const fileMetadata = {
      name: `SchoolWorkspace_${String(username || 'user').trim()}`,
      mimeType: 'application/vnd.google-apps.spreadsheet'
    };
    if (folderId) {
      fileMetadata.parents = [folderId];
    }

    const createdFile = await drive.files.create({
      requestBody: fileMetadata,
      fields: 'id',
      supportsAllDrives: true
    });

    const newSheetId = createdFile.data?.id;
    if (!newSheetId) {
      throw new Error('Google Drive did not return a spreadsheet ID.');
    }

    // Share with owner Gmail so the user can view/manage it in their Google Drive
    if (ownerGmail) {
      try {
        await drive.permissions.create({
          fileId: newSheetId,
          supportsAllDrives: true,
          requestBody: {
            type: 'user',
            role: 'writer',
            emailAddress: ownerGmail
          }
        });
      } catch (shareErr) {
        console.warn(`Could not share sheet ${newSheetId} with ${ownerGmail}:`, shareErr.message);
      }
    }

    await ensureTabsAndHeaders(newSheetId, getWorkspaceResources());
    return { sheetId: newSheetId, created: true, warning: null };
  } catch (err) {
    console.warn(`[Drive] Auto-create workspace sheet skipped for @${username}:`, err.message);
    return {
      sheetId: '',
      created: false,
      warning: `Could not auto-create Drive file (${err.message}). Create a Google Sheet accessible to the Apps Script account, then paste its Sheet ID in the user's profile.`
    };
  }
}

module.exports = {
  DEFAULT_OWNER_GMAIL,
  extractSheetId,
  findUserWorkspaceSheet,
  provisionUserWorkspaceSheet
};
