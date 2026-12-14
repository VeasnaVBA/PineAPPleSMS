const { verifyRequestAuth, sendJson } = require('./_lib/auth');
const { RESOURCES, getWorkspaceResources } = require('./_lib/resources');
const { getSheetId, listRecords, batchListRecords } = require('./_lib/sheets');
const { extractSheetId } = require('./_lib/drive');

function selectTeacherRecords(workspace, user) {
  const linked = row => row.userId === user.id || row.accountId === user.id;
  workspace.teachers = workspace.teachers.filter(linked);
  const profileIds = new Set([user.id, ...workspace.teachers.map(row => row.id)]);
  workspace.classes = workspace.classes.filter(row => linked(row) || profileIds.has(row.teacherId) ||
    row.id === user.classId || row.id === user.assignedClassId);
  const classes = new Set(workspace.classes.map(row => row.id));
  for (const table of ['students', 'groups', 'registration_queue', 'attendance', 'scores']) {
    workspace[table] = workspace[table].filter(row => classes.has(row.classId));
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'GET required.' });
  const session = verifyRequestAuth(req);
  if (!session) return sendJson(res, 401, { error: 'Sign in to download your workspace.' });
  try {
    const master = getSheetId();
    const users = await listRecords(RESOURCES.users, master);
    const user = users.find(row => row.id === session.id);
    if (!user || String(user.status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return sendJson(res, 403, { error: 'An active account is required.' });
    }
    const role = String(user.role).trim().toUpperCase();
    const workspaceId = extractSheetId(user.sheetId) || master;
    if (role !== 'ADMIN' && role !== 'TEACHER' && workspaceId === master) {
      return sendJson(res, 409, { error: 'Ask an admin to assign your personal workspace sheet before downloading.' });
    }
    if (!/^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(user.passwordHash || '')) {
      return sendJson(res, 409, { error: 'Reset your account password before downloading.' });
    }
    const configs = getWorkspaceResources().filter(config => config.readRoles.includes(role));
    const preferenceTables = ['settings', 'card_settings', 'report_settings'];
    const [workspace, adminSettings] = await Promise.all([
      batchListRecords(configs, workspaceId),
      batchListRecords(preferenceTables.map(key => RESOURCES[key]), master)
    ]);
    if (role === 'TEACHER' && workspaceId === master) selectTeacherRecords(workspace, user);
    workspace.academicYears = workspace.academic_years;
    delete workspace.academic_years;
    for (const table of preferenceTables) {
      const key = table === 'report_settings' ? 'reportKey' : 'key';
      const effective = new Map(adminSettings[table].map(row => [row[key], row]));
      for (const row of workspace[table]) {
        if (row.key !== 'role_permissions' || !effective.has(row.key)) effective.set(row[key], row);
      }
      workspace[table] = [...effective.values()];
    }
    const account = Object.fromEntries(RESOURCES.users.columns.map(key => [key, user[key]]));
    return sendJson(res, 200, { format: 'smartschool-personal-v1', exportedAt: new Date().toISOString(), account, adminSettings, workspace });
  } catch (error) {
    console.error('Personal workspace export failed', error.message);
    return sendJson(res, 500, { error: 'Could not download the workspace from Google Sheets.' });
  }
};
