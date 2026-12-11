const crypto = require('crypto');
const { deleteWorkspaceRecords } = require('./sheets');

function extractSheetId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : raw;
}

async function provisionUserWorkspaceSheet({ username, role, sheetId = '' }) {
  const cleanRole = String(role || '').trim().toUpperCase();
  const existingWorkspace = extractSheetId(sheetId);
  if (existingWorkspace) {
    return { sheetId: existingWorkspace, created: false, warning: null };
  }
  if (cleanRole === 'ADMIN') {
    return { sheetId: '', created: false, warning: null };
  }
  return {
    sheetId: 'workspace_' + crypto.randomUUID(),
    created: true,
    warning: null
  };
}

async function deleteUserWorkspaceSheet(workspaceId) {
  const workspace = extractSheetId(workspaceId);
  if (!workspace || workspace === 'system') return false;
  await deleteWorkspaceRecords(workspace);
  return true;
}

module.exports = {
  extractSheetId,
  provisionUserWorkspaceSheet,
  deleteUserWorkspaceSheet
};