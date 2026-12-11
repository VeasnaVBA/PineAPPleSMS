const {
  getResourceConfig,
  getWorkspaceResources
} = require('./_lib/resources');
const {
  getSheetId: getSystemWorkspaceId,
  listRecords,
  batchUpsertRecords
} = require('./_lib/sheets');
const legacySheets = require('./_lib/legacy-sheets');
const { extractSheetId } = require('./_lib/drive');
const { supabaseRequest, queryString } = require('./_lib/supabase');
const { getAuthenticatedUser, sendJson } = require('./_lib/auth');

function htmlPage() {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PineAPPleSMS database migration</title><style>body{font:16px system-ui;background:#f5f6f8;color:#171717;margin:0;padding:32px}.card{max-width:720px;margin:8vh auto;background:#fff;border:1px solid #ddd;border-radius:16px;padding:28px;box-shadow:0 8px 32px #0001}h1{margin-top:0}button{background:#171717;color:white;border:0;border-radius:8px;padding:12px 18px;font-size:16px;cursor:pointer}button:disabled{opacity:.5;cursor:wait}progress{width:100%;height:18px;margin:18px 0}#status{white-space:pre-wrap;color:#555;min-height:2em}.note{background:#f3f7ff;border-radius:8px;padding:12px}</style></head><body><main class="card"><h1>Move PineAPPleSMS data to Supabase</h1><p>This copies account and school records from Google Sheets into your Supabase database. It does not change or delete your Google Sheets. Each step can be retried safely.</p><p class="note">Keep the Google Sheets variables available in this Preview deployment until the copy finishes. Use this page only for the Preview app and keep a backup of your Sheets.</p><button id="start">Start data migration</button><progress id="progress" max="1" value="0"></progress><div id="status">Ready when you are.</div></main><script>const button=document.getElementById("start"),bar=document.getElementById("progress"),status=document.getElementById("status");button.addEventListener("click",async()=>{button.disabled=true;status.textContent="Starting…";try{let result;let safety=0;do{const response=await fetch("/api/migrate",{method:"POST",credentials:"include"});result=await response.json();if(!response.ok)throw new Error(result.error||"Migration failed.");bar.max=Math.max(1,result.total||1);bar.value=result.completed||0;status.textContent=result.done?"Migration complete. Copied "+(result.completed||0)+" of "+(result.total||0)+" data groups.":("Copied "+(result.completed||0)+" of "+(result.total||0)+" data groups. Working on "+(result.current||"next group")+"…");safety++;if(safety>1000)throw new Error("Stopped after 1,000 steps. Reload this page to continue.");}while(!result.done);button.textContent="Migration complete";}catch(error){status.textContent="Stopped: "+error.message;button.disabled=false;}});</script></body></html>';
}

function sendHtml(res, status, html) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}

async function buildTargets() {
  const masterSheetId = legacySheets.getSheetId();
  const systemWorkspaceId = getSystemWorkspaceId();
  const systemConfigs = [
    getResourceConfig('users'),
    getResourceConfig('activity_logs')
  ].filter(Boolean);
  const workspaceConfigs = getWorkspaceResources();
  const targets = [];

  for (const config of systemConfigs) {
    targets.push({
      workspaceId: systemWorkspaceId,
      sourceSheetId: masterSheetId,
      config
    });
  }

  targets.push(...workspaceConfigs.map((config) => ({
    workspaceId: systemWorkspaceId,
    sourceSheetId: masterSheetId,
    config
  })));

  const users = await listRecords(getResourceConfig('users'), systemWorkspaceId);
  const sources = new Map();
  for (const user of users) {
    const source = extractSheetId(user.sheetId);
    if (!source || source === masterSheetId || source === systemWorkspaceId) continue;
    if (source.startsWith('workspace_')) continue;
    sources.set(source, source);
  }

  for (const [workspaceId, sourceSheetId] of sources) {
    for (const config of workspaceConfigs) {
      targets.push({ workspaceId, sourceSheetId, config });
    }
  }
  return targets;
}

async function readMigrationMarks() {
  const query = queryString({ select: 'workspace_id,resource' });
  const rows = await supabaseRequest('app_migrations?' + query);
  return new Set((Array.isArray(rows) ? rows : []).map((row) => row.workspace_id + '|' + row.resource));
}

async function saveMigrationMark(target, count) {
  const query = queryString({ on_conflict: 'workspace_id,resource' });
  await supabaseRequest('app_migrations?' + query, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{
      workspace_id: target.workspaceId,
      resource: target.config.name,
      completed_at: new Date().toISOString(),
      row_count: count
    }])
  });
}

async function handlePost(res) {
  const targets = await buildTargets();
  const marks = await readMigrationMarks();
  const completed = targets.filter((target) => marks.has(target.workspaceId + '|' + target.config.name)).length;
  const target = targets.find((item) => !marks.has(item.workspaceId + '|' + item.config.name));
  if (!target) {
    return sendJson(res, 200, { done: true, completed, total: targets.length });
  }

  const records = await legacySheets.listRecords(target.config, target.sourceSheetId);
  await batchUpsertRecords(target.config, records, target.workspaceId);
  await saveMigrationMark(target, records.length);

  return sendJson(res, 200, {
    done: false,
    completed: completed + 1,
    total: targets.length,
    current: target.config.name
  });
}

module.exports = async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { error: 'Log in to the Preview app as an administrator first.' });
    if (String(user.role || '').toUpperCase() !== 'ADMIN') {
      return sendJson(res, 403, { error: 'Only an administrator can run the data migration.' });
    }

    if (req.method === 'GET') return sendHtml(res, 200, htmlPage());
    if (req.method === 'POST') return await handlePost(res);
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error('Supabase migration error:', err);
    return sendJson(res, 500, { error: err.message || 'Migration failed.' });
  }
};