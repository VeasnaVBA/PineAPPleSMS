/**
 * PineAPPleSMS Google Sheets bridge.
 *
 * Deploy as a web app that executes as the deploying account. Set the
 * BRIDGE_TOKEN script property before deploying. The Node/Vercel backend
 * sends this token server-to-server; never put it in browser code.
 */

function doGet() {
  return json_({ ok: true, service: 'PineAPPleSMS Sheets bridge' });
}

function doPost(e) {
  try {
    var request = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var expectedToken = PropertiesService.getScriptProperties().getProperty('BRIDGE_TOKEN') || '';
    if (!secureEquals_(String(request.token || ''), expectedToken)) {
      return json_({ ok: false, error: 'Unauthorized bridge request.' });
    }

    var data = dispatch_(String(request.operation || ''), request.params || {});
    return json_({ ok: true, data: data === undefined ? null : data });
  } catch (error) {
    console.error(error);
    return json_({
      ok: false,
      error: error && error.message ? String(error.message) : 'Bridge request failed.'
    });
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function secureEquals_(actual, expected) {
  if (!actual || !expected || actual.length !== expected.length) return false;
  var mismatch = 0;
  for (var i = 0; i < actual.length; i++) {
    mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return mismatch === 0;
}

function dispatch_(operation, params) {
  switch (operation) {
    case 'sheets.spreadsheets.get':
      return getSpreadsheetInfo_(params);
    case 'sheets.spreadsheets.batchUpdate':
      return batchUpdateSpreadsheet_(params);
    case 'sheets.spreadsheets.values.get':
      return { values: readValues_(params.spreadsheetId, params.range) };
    case 'sheets.spreadsheets.values.batchGet':
      return {
        valueRanges: (params.ranges || []).map(function (range) {
          return { values: readValues_(params.spreadsheetId, range) };
        })
      };
    case 'sheets.spreadsheets.values.update':
      return writeValues_(params.spreadsheetId, params.range, params.requestBody && params.requestBody.values);
    case 'sheets.spreadsheets.values.append':
      return appendValues_(params.spreadsheetId, params.range, params.requestBody && params.requestBody.values);
    case 'sheets.spreadsheets.values.batchUpdate':
      return batchWriteValues_(params);
    case 'sheets.spreadsheets.values.clear':
      return clearValues_(params.spreadsheetId, params.range);
    case 'drive.files.create':
      return createSpreadsheet_(params);
    case 'drive.files.list':
      return listDriveFiles_(params);
    case 'drive.permissions.create':
      return shareFile_(params);
    default:
      throw new Error('Unsupported bridge operation: ' + operation);
  }
}

function getSpreadsheetInfo_(params) {
  var spreadsheet = SpreadsheetApp.openById(requireSpreadsheetId_(params.spreadsheetId));
  return {
    sheets: spreadsheet.getSheets().map(function (sheet) {
      return { properties: { sheetId: sheet.getSheetId(), title: sheet.getName() } };
    })
  };
}

function batchUpdateSpreadsheet_(params) {
  var spreadsheet = SpreadsheetApp.openById(requireSpreadsheetId_(params.spreadsheetId));
  var requests = (params.requestBody && params.requestBody.requests) || [];
  var replies = [];

  requests.forEach(function (request) {
    if (request.addSheet) {
      var title = String(request.addSheet.properties && request.addSheet.properties.title || '');
      if (title && !spreadsheet.getSheetByName(title)) {
        spreadsheet.insertSheet(title);
      }
      replies.push({});
      return;
    }

    if (request.deleteDimension) {
      var range = request.deleteDimension.range || {};
      if (range.dimension !== 'ROWS') {
        throw new Error('The bridge only supports deleting sheet rows.');
      }
      var sheet = spreadsheet.getSheets().filter(function (item) {
        return item.getSheetId() === Number(range.sheetId);
      })[0];
      if (!sheet) throw new Error('The target sheet tab was not found.');
      var startIndex = Number(range.startIndex || 0);
      var endIndex = Number(range.endIndex || startIndex + 1);
      if (endIndex > startIndex) {
        sheet.deleteRows(startIndex + 1, endIndex - startIndex);
      }
      replies.push({});
      return;
    }

    throw new Error('Unsupported spreadsheet batch operation.');
  });

  return { replies: replies };
}

function readValues_(spreadsheetId, a1Range) {
  var target = resolveRange_(spreadsheetId, a1Range);
  var sheet = target.sheet;
  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (!lastRow || !lastColumn || lastRow < target.startRow || lastColumn < target.startColumn) return [];

  var endRow = target.endRow || lastRow;
  var endColumn = target.endColumn || lastColumn;
  endRow = Math.min(endRow, lastRow);
  endColumn = Math.min(endColumn, lastColumn);
  if (endRow < target.startRow || endColumn < target.startColumn) return [];

  var values = sheet.getRange(
    target.startRow,
    target.startColumn,
    endRow - target.startRow + 1,
    endColumn - target.startColumn + 1
  ).getDisplayValues();

  return trimValues_(values);
}

function writeValues_(spreadsheetId, a1Range, values) {
  var rows = normalizeValues_(values);
  if (!rows.length) return { updatedRows: 0 };
  var target = resolveRange_(spreadsheetId, a1Range);
  var width = rows.reduce(function (max, row) { return Math.max(max, row.length); }, 0);
  if (!width) return { updatedRows: 0 };
  rows = rows.map(function (row) {
    var padded = row.slice();
    while (padded.length < width) padded.push('');
    return padded;
  });
  target.sheet.getRange(target.startRow, target.startColumn, rows.length, width).setValues(rows);
  return { updatedRows: rows.length, updatedColumns: width };
}

function appendValues_(spreadsheetId, a1Range, values) {
  var rows = normalizeValues_(values);
  if (!rows.length) return { updatedRows: 0 };
  var target = resolveRange_(spreadsheetId, a1Range);
  var width = rows.reduce(function (max, row) { return Math.max(max, row.length); }, 0);
  if (!width) return { updatedRows: 0 };
  rows = rows.map(function (row) {
    var padded = row.slice();
    while (padded.length < width) padded.push('');
    return padded;
  });
  var startRow = Math.max(1, target.sheet.getLastRow() + 1);
  target.sheet.getRange(startRow, target.startColumn, rows.length, width).setValues(rows);
  return { updatedRows: rows.length, updatedColumns: width };
}

function batchWriteValues_(params) {
  var data = (params.requestBody && params.requestBody.data) || [];
  var updatedRows = 0;
  data.forEach(function (item) {
    var result = writeValues_(params.spreadsheetId, item.range, item.values);
    updatedRows += result.updatedRows || 0;
  });
  return { totalUpdatedRows: updatedRows };
}

function clearValues_(spreadsheetId, a1Range) {
  var target = resolveRange_(spreadsheetId, a1Range);
  var lastRow = target.sheet.getLastRow();
  var lastColumn = target.sheet.getLastColumn();
  if (lastRow >= target.startRow && lastColumn >= target.startColumn) {
    var endRow = target.endRow || lastRow;
    var endColumn = target.endColumn || lastColumn;
    target.sheet.getRange(
      target.startRow,
      target.startColumn,
      Math.min(endRow, lastRow) - target.startRow + 1,
      Math.min(endColumn, lastColumn) - target.startColumn + 1
    ).clearContent();
  }
  return {};
}

function resolveRange_(spreadsheetId, a1Range) {
  var spreadsheet = SpreadsheetApp.openById(requireSpreadsheetId_(spreadsheetId));
  var source = String(a1Range || '');
  var separator = source.lastIndexOf('!');
  if (separator < 0) throw new Error('Invalid sheet range.');
  var tabName = source.slice(0, separator).replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'");
  var a1 = source.slice(separator + 1);
  var sheet = spreadsheet.getSheetByName(tabName);
  if (!sheet) throw new Error('Sheet tab "' + tabName + '" does not exist.');

  var pieces = a1.split(':');
  var start = parseCellRef_(pieces[0] || 'A1');
  var end = pieces.length > 1 ? parseCellRef_(pieces[1] || '') : start;
  return {
    sheet: sheet,
    startRow: start.row || 1,
    startColumn: start.column || 1,
    endRow: end.row || 0,
    endColumn: end.column || 0
  };
}

function parseCellRef_(value) {
  var match = String(value || '').trim().match(/^([A-Za-z]*)(\d*)$/);
  if (!match) throw new Error('Invalid cell range: ' + value);
  return {
    column: match[1] ? columnNumber_(match[1]) : 0,
    row: match[2] ? Number(match[2]) : 0
  };
}

function columnNumber_(letters) {
  var number = 0;
  String(letters).toUpperCase().split('').forEach(function (character) {
    number = number * 26 + character.charCodeAt(0) - 64;
  });
  return number;
}

function normalizeValues_(values) {
  if (!Array.isArray(values)) return [];
  return values.map(function (row) {
    return (Array.isArray(row) ? row : [row]).map(function (value) {
      if (value === undefined || value === null) return '';
      if (typeof value === 'string' && value.charAt(0) === '=') return "'" + value;
      return value;
    });
  });
}

function trimValues_(values) {
  while (values.length && values[values.length - 1].every(function (value) { return value === ''; })) {
    values.pop();
  }
  return values.map(function (row) {
    var copy = row.slice();
    while (copy.length && copy[copy.length - 1] === '') copy.pop();
    return copy;
  });
}

function requireSpreadsheetId_(value) {
  var id = String(value || '').trim();
  if (!id) throw new Error('Spreadsheet ID is required.');
  return id;
}

function createSpreadsheet_(params) {
  var metadata = (params.requestBody || {});
  var spreadsheet = SpreadsheetApp.create(String(metadata.name || 'PineAPPleSMS Workspace'));
  var file = DriveApp.getFileById(spreadsheet.getId());
  var parents = metadata.parents || [];
  if (parents.length) {
    var folder = DriveApp.getFolderById(String(parents[0]));
    folder.addFile(file);
    try {
      DriveApp.getRootFolder().removeFile(file);
    } catch (error) {
      console.warn('Could not remove created sheet from Drive root:', error.message);
    }
  }
  return { id: spreadsheet.getId() };
}

function listDriveFiles_(params) {
  var query = String(params.q || '');
  var nameMatch = query.match(/name\s*=\s*'((?:\\'|[^'])*)'/);
  if (!nameMatch) return { files: [] };
  var name = nameMatch[1].replace(/\\'/g, "'");
  var files = DriveApp.getFilesByName(name);
  var results = [];
  while (files.hasNext()) {
    var file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS && !file.isTrashed()) {
      results.push({ id: file.getId(), name: file.getName() });
    }
  }
  return { files: results };
}

function shareFile_(params) {
  var metadata = params.requestBody || {};
  var file = DriveApp.getFileById(requireSpreadsheetId_(params.fileId));
  if (metadata.emailAddress) {
    if (String(metadata.role || '').toLowerCase() === 'reader') {
      file.addViewer(String(metadata.emailAddress));
    } else {
      file.addEditor(String(metadata.emailAddress));
    }
  }
  return {};
}
