/**
 * Interview Scheduler for Google Sheets
 * 100% AI-generated, 100% human-directed.
 * Directed and iterated by Yordhan Fitrians Akhmad B. based on real HR pain points —
 * refined repeatedly for business fit, user experience, and workflow comfort.
 * Published as a generic, reusable template. Configure everything via the ⚙️ Setup menu.
 */

/**
 * ════════════════════════════════════════════════════════════════════
 *  INTERVIEW SCHEDULER — Google Apps Script (generic template)
 * ════════════════════════════════════════════════════════════════════
 *
 *  WHAT IT DOES
 *    Turns a Google Sheet into an interview-scheduling console: one click
 *    creates Google Calendar invitations (with optional guests + a Meet link)
 *    for the rows you tick, writes a per-row status back, and can auto-fill
 *    Candidate Name / Email / LinkedIn from a linked CV file via OCR.
 *
 *  NO SECRETS IN CODE
 *    All environment-specific values (organization name, coordinator email,
 *    sheet tab names) are entered once through the ⚙️ Setup menu and stored in
 *    PropertiesService. Nothing identifying is hardcoded. Drive folder links
 *    live in a "Sources" tab in the sheet, never in the code.
 *
 *  COLUMN ORDER IS FLEXIBLE
 *    Columns are located by their HEADER TEXT in row 1, not by position.
 *    Reorder columns freely. Renamed a header? Update the HDR keyword lists.
 *
 *  REQUIRED ADVANCED SERVICES (Extensions → Apps Script → Services (+)):
 *    • Calendar API  — events with OPTIONAL guests + a Meet link
 *    • Drive API     — CV parsing (OCR)
 *
 *  SETUP (one-time):
 *    1. Extensions → Apps Script → paste this file → Save.
 *    2. Add the two Advanced Services above.
 *    3. Reload the sheet → the "🎯 Interview Scheduler" menu appears.
 *    4. Run ⚙️ Setup — Configure Settings, then 🔧 Install / Repair Columns.
 *    5. First run prompts for authorization → click Allow.
 *
 *  TIME HANDLING
 *    Events are created at the exact wall-clock time shown in the sheet, in the
 *    SPREADSHEET's timezone (File → Settings). The time is read from the cell's
 *    displayed text to avoid the classic 1899-epoch minute-drift bug.
 *
 *  ROW SELECTION (safe by design)
 *    Tick the checkbox in the "Process?" column for rows you want.
 *    Create Interview Invitation(s) acts on TICKED rows ONLY; on success the
 *    checkbox auto-unticks and "Status" shows "✅ Created (date)".
 */

// ════════════════════════════════════════════════════════════════════
//  CONFIG LAYER — Script Properties (set via the ⚙️ Setup menu)
// ════════════════════════════════════════════════════════════════════

// Property keys (safe to publish — these are just key NAMES, not values).
const CFG_KEYS = {
  COMPANY_NAME  : 'CFG_COMPANY_NAME',
  HR_EMAIL      : 'CFG_HR_EMAIL',
  SCHED_SHEET   : 'CFG_SCHED_SHEET',
  SRC_SHEET     : 'CFG_SRC_SHEET',
  OCR_LANGUAGE  : 'CFG_OCR_LANGUAGE',
};

// Generic, non-identifying defaults. Real values are supplied by the user
// through the ⚙️ Setup dialog and stored in Script Properties.
const CFG_DEFAULTS = {
  companyName : 'Company',
  hrEmail     : 'user@example.com',
  schedSheet  : 'Scheduler',
  srcSheet    : 'Sources',
  ocrLanguage : 'en',
};

/** Reads the runtime configuration (defaults overridden by Script Properties). */
function getConfig_() {
  var p = PropertiesService.getScriptProperties();
  return {
    companyName : p.getProperty(CFG_KEYS.COMPANY_NAME) || CFG_DEFAULTS.companyName,
    hrEmail     : p.getProperty(CFG_KEYS.HR_EMAIL)     || CFG_DEFAULTS.hrEmail,
    schedSheet  : p.getProperty(CFG_KEYS.SCHED_SHEET)  || CFG_DEFAULTS.schedSheet,
    srcSheet    : p.getProperty(CFG_KEYS.SRC_SHEET)    || CFG_DEFAULTS.srcSheet,
    ocrLanguage : p.getProperty(CFG_KEYS.OCR_LANGUAGE) || CFG_DEFAULTS.ocrLanguage,
  };
}

/** Writes configuration values. Only provided (non-null) fields are updated. */
function saveConfig_(cfg) {
  var p = PropertiesService.getScriptProperties();
  if (cfg.companyName != null) p.setProperty(CFG_KEYS.COMPANY_NAME, String(cfg.companyName).trim());
  if (cfg.hrEmail     != null) p.setProperty(CFG_KEYS.HR_EMAIL,     String(cfg.hrEmail).trim());
  if (cfg.schedSheet  != null) p.setProperty(CFG_KEYS.SCHED_SHEET,  String(cfg.schedSheet).trim());
  if (cfg.srcSheet    != null) p.setProperty(CFG_KEYS.SRC_SHEET,    String(cfg.srcSheet).trim());
  if (cfg.ocrLanguage != null) p.setProperty(CFG_KEYS.OCR_LANGUAGE, String(cfg.ocrLanguage).trim());
}

// Public wrappers for the Setup dialog (callable via google.script.run).
function getSetupConfig()      { return getConfig_(); }
function saveSetupConfig(cfg)  { saveConfig_(cfg); return 'Settings saved.'; }

// ─── User-editable content stored in Script Properties (not secrets) ──
const PROP = {
  TEMPLATE      : 'CAL_DESCRIPTION_TEMPLATE',
  TITLE_TEMPLATE: 'CAL_TITLE_TEMPLATE',
  FEEDBACK_URL  : 'HIRING_FEEDBACK_URL',
};

// ════════════════════════════════════════════════════════════════════
//  HEADER MATCHING  (columns resolved by HEADER TEXT, not position)
//    Neutral, industry-agnostic headers. Rename freely, then update
//    the keyword lists so the resolver can still find each field.
// ════════════════════════════════════════════════════════════════════
const HDR = {
  DATE        : ['interview date', 'date'],
  HOUR        : ['interview hour', 'hour', 'time'],
  DURATION    : ['duration'],
  STAGE       : ['interview stage', 'stage'],
  POSITION    : ['position applied', 'position', 'role'],
  INTERVIEWERS: ['interviewers', 'interviewer'],
  ASSIGNMENT  : ['assignment', 'take home', 'tha'],
  CV_LINK     : ['cv link', 'resume link', 'cv', 'resume'],
  NAME        : ['candidate name', 'name (parsed)', 'name'],
  EMAIL       : ['email'],
  LINKEDIN    : ['linkedin', 'profile'],
  CAL_TITLE   : ['calendar title'],
  PROCESS     : ['process'],
  STATUS      : ['status'],
  EVENT_ID    : ['event id', 'eventid'],
};

// Friendly header text used in "missing column" error messages.
const HDR_LABEL = {
  DATE        : 'Interview Date',
  HOUR        : 'Interview Time',
  DURATION    : 'Duration (minutes)',
  STAGE       : 'Interview Stage',
  POSITION    : 'Role',
  INTERVIEWERS: 'Interviewers',
  ASSIGNMENT  : 'Assignment Link (optional)',
  CV_LINK     : 'CV / Resume Link',
  NAME        : 'Candidate Name',
  EMAIL       : 'Email',
  LINKEDIN    : 'LinkedIn / Profile',
  CAL_TITLE   : 'Calendar Title (Automated)',
  PROCESS     : 'Process? ☑',
  STATUS      : 'Status',
  EVENT_ID    : 'Event ID',
};

// Canonical header text written by Setup when a management column is missing.
const HDR_CANON = {
  CAL_TITLE : 'Calendar Title (Automated)',
  PROCESS   : 'Process? ☑',
  STATUS    : 'Status',
  EVENT_ID  : 'Event ID',
};

/** Reads row 1 and returns a map { LOGICAL_KEY : 1-based column index }. */
function _resolveCols(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return {};
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var norm = headers.map(function(h) {
    return (h || '').toString().toLowerCase().replace(/\s+/g, ' ').trim();
  });

  var map = {};
  var taken = {};   // prevents two keys grabbing the same column
  Object.keys(HDR).forEach(function(key) {
    var kws = HDR[key], found = false;
    for (var w = 0; w < kws.length && !found; w++) {
      for (var c = 0; c < norm.length && !found; c++) {
        if (!taken[c] && norm[c].indexOf(kws[w]) === 0) {
          map[key] = c + 1;
          taken[c] = true;
          found = true;
        }
      }
    }
  });
  return map;
}

/** Returns the friendly labels of any required keys not found in the col map. */
function _missingCols(col, keys) {
  return keys.filter(function(k) { return !col[k]; })
             .map(function(k) { return HDR_LABEL[k] || k; });
}

/** Converts a 1-based column number to its A1 letter(s): 1→A, 27→AA. */
function _colLetter(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// ════════════════════════════════════════════════════════════════════
//  ① MENU
// ════════════════════════════════════════════════════════════════════
function onOpen() {
  var ui = SpreadsheetApp.getUi();

  var editingMenu = ui.createMenu('✏️  Editing & Setup')
    .addItem('🔧  Install / Repair Columns',           'setupSheet')
    .addItem('👁️  Preview Calendar Description',        'previewCalendarDescription')
    .addItem('📝  Edit Calendar Description Template',  'editCalendarTemplate')
    .addItem('🔗  Edit Feedback Form Link',            'editFeedbackUrl')
    .addItem('🏷️  Edit Calendar Title Template',        'editCalendarTitleTemplate')
    .addItem('🔍  Parse CV Info (Blank Cells Only)',    'triggerParseCVInfo');

  var driveMenu = ui.createMenu('📂  Open Drive Databases')
    .addItem('📁  CV / Resume Database', 'openCVDrive')
    .addItem('📝  Assignment Folder',    'openAssignmentDrive');

  ui.createMenu('🎯 Interview Scheduler')
    .addItem('📅  Create Interview Invitation(s)', 'triggerCreateInvitations')
    .addSeparator()
    .addItem('⚙️  Setup — Configure Settings',     'openSetup')
    .addSeparator()
    .addSubMenu(editingMenu)
    .addSubMenu(driveMenu)
    .addSeparator()
    .addItem('ℹ️   About', 'showAbout')
    .addToUi();
}

// ════════════════════════════════════════════════════════════════════
//  ①a ⚙️ SETUP — CONFIGURE SETTINGS (dialog)
// ════════════════════════════════════════════════════════════════════
function openSetup() {
  var html =
    '<html><head><style>' +
      '*{box-sizing:border-box;margin:0;padding:0}' +
      'body{font-family:Arial,sans-serif;font-size:13px;padding:20px;background:#fafafa}' +
      'h3{color:#1a73e8;margin-bottom:6px}' +
      '.sub{font-size:11px;color:#777;margin-bottom:16px;line-height:1.6}' +
      'label{font-size:12px;font-weight:bold;color:#444;display:block;margin:12px 0 4px}' +
      '.hint{font-size:10.5px;color:#999;font-weight:normal}' +
      'input{width:100%;padding:9px;font-size:13px;border:1px solid #ccc;border-radius:4px}' +
      'input:focus{outline:2px solid #1a73e8;border-color:transparent}' +
      '.bar{display:flex;align-items:center;justify-content:space-between;margin-top:18px}' +
      '.status{font-size:11px;color:#555;min-height:16px}' +
      '.btns{display:flex;gap:8px}' +
      'button{padding:8px 16px;border:none;border-radius:4px;cursor:pointer;font-size:12.5px}' +
      'button.ghost{background:#fff;border:1px solid #ccc;color:#555}' +
      'button.primary{background:#1a73e8;color:#fff;font-weight:bold}' +
    '</style></head><body>' +
    '<h3>⚙️ Setup — Configure Settings</h3>' +
    '<p class="sub">Stored privately in Script Properties — never written into the code. ' +
    'Configure once; all features read these at runtime.</p>' +

    '<label>Organization name <span class="hint">(shown in titles &amp; descriptions)</span></label>' +
    '<input type="text" id="companyName" placeholder="Company" />' +

    '<label>Coordinator / HR email <span class="hint">(contact point in invitations)</span></label>' +
    '<input type="email" id="hrEmail" placeholder="user@example.com" />' +

    '<label>Scheduler tab name <span class="hint">(the sheet holding the rows)</span></label>' +
    '<input type="text" id="schedSheet" placeholder="Scheduler" />' +

    '<label>Sources tab name <span class="hint">(holds Drive folder links)</span></label>' +
    '<input type="text" id="srcSheet" placeholder="Sources" />' +

    '<label>OCR language code <span class="hint">(CV parsing, e.g. en, id, es)</span></label>' +
    '<input type="text" id="ocrLanguage" placeholder="en" />' +

    '<div class="bar">' +
      '<span class="status" id="st"></span>' +
      '<div class="btns">' +
        '<button class="ghost" onclick="google.script.host.close()">Cancel</button>' +
        '<button class="primary" onclick="doSave()">💾 Save Settings</button>' +
      '</div>' +
    '</div>' +
    '<scr' + 'ipt>' +
      'var F=["companyName","hrEmail","schedSheet","srcSheet","ocrLanguage"],st=document.getElementById("st");' +
      'google.script.run.withSuccessHandler(function(c){F.forEach(function(k){if(c[k])document.getElementById(k).value=c[k];});}).getSetupConfig();' +
      'function doSave(){' +
        'var o={};F.forEach(function(k){o[k]=document.getElementById(k).value;});' +
        'if(o.hrEmail&&o.hrEmail.indexOf("@")<0){st.textContent="❌ Enter a valid email";return;}' +
        'st.textContent="Saving…";' +
        'google.script.run' +
          '.withSuccessHandler(function(m){st.textContent="✅ "+m;setTimeout(function(){google.script.host.close();},800);})' +
          '.withFailureHandler(function(e){st.textContent="❌ "+e.message;})' +
          '.saveSetupConfig(o);}' +
    '</scr' + 'ipt>' +
    '</body></html>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setTitle('Setup').setWidth(500).setHeight(470),
    '⚙️ Setup'
  );
}

// ════════════════════════════════════════════════════════════════════
//  ①b INSTALL / REPAIR COLUMNS   (safe to re-run)
// ════════════════════════════════════════════════════════════════════
function setupSheet() {
  var ui    = SpreadsheetApp.getUi();
  var cfg   = getConfig_();
  var sheet = _sheet(cfg.schedSheet);
  if (!sheet) { ui.alert('Sheet "' + cfg.schedSheet + '" not found. Set the correct tab name in ⚙️ Setup.'); return; }

  var ROWS = 1000; // how many rows to pre-arm with checkboxes / formula

  var before = _resolveCols(sheet);
  var willAdd = ['CAL_TITLE', 'PROCESS', 'STATUS', 'EVENT_ID']
    .filter(function(k) { return !before[k]; })
    .map(function(k) { return HDR_CANON[k]; });

  var addNote = willAdd.length
    ? 'New columns to be added at the right: ' + willAdd.join(', ') + '.\n\n'
    : 'All management columns already exist — they will be refreshed in place.\n\n';

  var confirm = ui.alert(
    '🔧 Install / Repair Columns',
    'Columns are matched by their header text, so their position does not matter.\n\n' +
    addNote +
    'This will:\n' +
    '  • Ensure the headers exist: "Calendar Title (Automated)", "Process? ☑", "Status", "Event ID".\n' +
    '  • Put a live title formula in the "Calendar Title (Automated)" column.\n' +
    '  • Put checkboxes in the "Process? ☑" column.\n\n' +
    'Your data columns are NOT modified. Proceed?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) return;

  ['CAL_TITLE', 'PROCESS', 'STATUS', 'EVENT_ID'].forEach(function(key) {
    var col = _resolveCols(sheet);
    if (!col[key]) sheet.getRange(1, sheet.getLastColumn() + 1).setValue(HDR_CANON[key]);
  });

  var col = _resolveCols(sheet);

  ['CAL_TITLE', 'PROCESS', 'STATUS', 'EVENT_ID'].forEach(function(key) {
    if (col[key]) sheet.getRange(1, col[key]).setFontWeight('bold').setWrap(true).setVerticalAlignment('middle');
  });

  if (col.CAL_TITLE && col.DATE && col.STAGE && col.POSITION) {
    sheet.getRange(2, col.CAL_TITLE, ROWS - 1, 1).clearContent();
    sheet.getRange(2, col.CAL_TITLE).setFormula(_titleFormula(col, getTitleTemplate()));
    sheet.setColumnWidth(col.CAL_TITLE, 300);
  } else {
    ui.alert('Note',
      'Could not install the title formula because one of these headers is missing:\n' +
      'Interview Date, Interview Stage, Role.\n\n' +
      'The checkbox/status columns were still set up. Fix those headers and re-run.',
      ui.ButtonSet.OK);
  }

  if (col.PROCESS) {
    var cbRange = sheet.getRange(2, col.PROCESS, ROWS - 1, 1);
    cbRange.setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
    cbRange.setHorizontalAlignment('center');
    sheet.setColumnWidth(col.PROCESS, 90);
  }
  if (col.STATUS) sheet.setColumnWidth(col.STATUS, 200);

  ui.alert(
    '✅ Setup Complete',
    'Management columns are ready (found by header, wherever they sit).\n\n' +
    'Next steps:\n' +
    '  1. Tick the checkbox in the "Process?" column for each row to schedule.\n' +
    '  2. Run 🎯 Interview Scheduler → 📅 Create Interview Invitation(s).\n\n' +
    'Only ticked rows are processed.',
    ui.ButtonSet.OK
  );
}

// ════════════════════════════════════════════════════════════════════
//  ② TEMPLATES & FEEDBACK URL — persistent, user-editable settings
//     (public functions are called from HTML dialogs via google.script.run)
// ════════════════════════════════════════════════════════════════════

function getTemplate() {
  return PropertiesService.getScriptProperties().getProperty(PROP.TEMPLATE)
      || buildDefaultTemplate();
}

function getTitleTemplate() {
  return PropertiesService.getScriptProperties().getProperty(PROP.TITLE_TEMPLATE)
      || buildDefaultTitleTemplate();
}

function getFeedbackUrl() {
  return PropertiesService.getScriptProperties().getProperty(PROP.FEEDBACK_URL)
      || '(no feedback URL set — go to 🔗 Edit Feedback Form Link)';
}

function saveTemplate(text) {
  PropertiesService.getScriptProperties().setProperty(PROP.TEMPLATE, text);
}

/** Persists the title template AND refreshes the sheet formula so preview == title. */
function saveTitleTemplate(text) {
  PropertiesService.getScriptProperties().setProperty(PROP.TITLE_TEMPLATE, (text || '').trim());
  return refreshTitleFormula();
}

function saveFeedbackUrl(url) {
  PropertiesService.getScriptProperties().setProperty(PROP.FEEDBACK_URL, url);
}

/**
 * Default TITLE template. Only column-backed placeholders are allowed so the
 * sheet formula and the created event title stay byte-identical:
 *   {{STAGE}}  {{POSITION}}  {{NAME}}   ({{NAME}} → "Candidate" when blank)
 */
function buildDefaultTitleTemplate() {
  return getConfig_().companyName + ' {{STAGE}} — {{POSITION}} — {{NAME}}';
}

/**
 * Default description template (HTML). Google Calendar renders a subset of HTML
 * (<b>, <i>, <u>, <a>, <br>) in event descriptions created via the Calendar API.
 *
 * PLACEHOLDERS: {{NAME}} {{POSITION}} {{STAGE}} {{DATE}} {{TIME}} {{DURATION}}
 *   {{EMAIL}} {{LINKEDIN}} {{CV}} {{ASSIGNMENT}} {{HR_EMAIL}} {{FEEDBACK_URL}} {{COMPANY}}
 */
function buildDefaultTemplate() {
  return [
    '🤝 <b>{{COMPANY}} {{STAGE}} — {{POSITION}}</b>',
    '',
    'Hi {{NAME}}! 👋',
    '',
    'Thank you for applying for the <b>{{POSITION}}</b> role at {{COMPANY}}. This is an official invitation from our team for the <b>{{STAGE}}</b> session.',
    '',
    '─────────────────────────',
    '<b>📅 INTERVIEW SCHEDULE</b>',
    'Date: {{DATE}}',
    'Time: {{TIME}} <i>(please check your local timezone in the calendar invite)</i>',
    'Duration: {{DURATION}} minutes',
    'Stage: {{STAGE}}',
    '',
    '─────────────────────────',
    '<b>👤 CANDIDATE PROFILE</b>',
    'Name: {{NAME}}',
    'Email: {{EMAIL}}',
    'LinkedIn: {{LINKEDIN}}',
    'CV / Resume: {{CV}}',
    'Assignment: {{ASSIGNMENT}}',
    '',
    '─────────────────────────',
    '<b>📌 RULES &amp; PREPARATION</b> <i>(please read before joining)</i>',
    '✅ Join on time — the session starts at {{TIME}} sharp. Late arrivals may not be accommodated.',
    '✅ Keep your video camera <b>ON</b> throughout the entire session.',
    '✅ Use professional language and conduct at all times.',
    '✅ Be in a quiet, well-lit space with minimal distractions.',
    '✅ Come prepared — review the role description and your submitted documents.',
    '',
    '─────────────────────────',
    '<b>⚠️ IMPORTANT NOTICE</b>',
    'If you experience any technical issues or need to reschedule, please contact us immediately: <b>{{HR_EMAIL}}</b>',
    'Please <b>do not</b> cancel or reschedule directly through this calendar without notifying us first.',
    '',
    '─────────────────────────',
    '<b>📝 FOR INTERVIEWERS</b>',
    'Please submit the Feedback Form within <b>2 hours</b> after the session ends: {{FEEDBACK_URL}}',
    'If you have any issues, notify us immediately at: {{HR_EMAIL}}',
    '',
    '—',
    '{{COMPANY}}',
    'Recruitment Team | {{HR_EMAIL}}',
  ].join('<br>');
}

/**
 * Converts the TITLE template into an ARRAYFORMULA for the sheet's
 * "Calendar Title (Automated)" column, using the CURRENT column letters.
 * Output is byte-identical to _calTitle().
 */
function _titleFormula(col, template) {
  var keyOf = { '{{STAGE}}': 'STAGE', '{{POSITION}}': 'POSITION', '{{NAME}}': 'NAME' };
  var parts = template.split(/(\{\{[A-Z_]+\}\})/g);
  var pieces = [];
  parts.forEach(function(tok) {
    if (tok === '') return;
    if (keyOf[tok]) {
      var key = keyOf[tok];
      var c = col[key];
      if (!c) { pieces.push('""'); return; }
      var L = _colLetter(c);
      if (key === 'NAME') pieces.push('IF(' + L + '2:' + L + '="","Candidate",' + L + '2:' + L + ')');
      else                pieces.push(L + '2:' + L);
    } else {
      pieces.push('"' + tok.replace(/"/g, '""') + '"');   // literal text
    }
  });
  var dL = _colLetter(col.DATE);
  return '=ARRAYFORMULA(IF(' + dL + '2:' + dL + '="","",' + pieces.join('&') + '))';
}

/** Rewrites the title-column formula from the current title template. */
function refreshTitleFormula() {
  var cfg = getConfig_();
  var sheet = _sheet(cfg.schedSheet);
  if (!sheet) return 'Saved (sheet not found — formula not refreshed).';
  var col = _resolveCols(sheet);
  if (!col.CAL_TITLE) return 'Saved (no "Calendar Title (Automated)" column — run Install / Repair).';
  if (!col.DATE || !col.STAGE || !col.POSITION) {
    return 'Saved (missing Date/Stage/Role columns — preview not refreshed).';
  }
  var ROWS = 1000;
  sheet.getRange(2, col.CAL_TITLE, ROWS - 1, 1).clearContent();
  sheet.getRange(2, col.CAL_TITLE).setFormula(_titleFormula(col, getTitleTemplate()));
  return 'Saved & preview refreshed.';
}

// ════════════════════════════════════════════════════════════════════
//  ③ DESCRIPTION BUILDER
// ════════════════════════════════════════════════════════════════════
function buildDescription(row, sched) {
  var cfg     = getConfig_();
  var dateTxt = (sched && sched.dateText) || '—';
  var timeTxt = (sched && sched.timeText) || '—';

  return getTemplate()
    .replace(/\{\{NAME\}\}/g,         row.name       || '(name not available)')
    .replace(/\{\{POSITION\}\}/g,     row.position   || '—')
    .replace(/\{\{STAGE\}\}/g,        row.stage      || '—')
    .replace(/\{\{DATE\}\}/g,         dateTxt)
    .replace(/\{\{TIME\}\}/g,         timeTxt)
    .replace(/\{\{DURATION\}\}/g,     String(row.duration || 60))
    .replace(/\{\{EMAIL\}\}/g,        row.email      || '(not provided)')
    .replace(/\{\{LINKEDIN\}\}/g,     row.linkedin   || '(not provided)')
    .replace(/\{\{CV\}\}/g,           row.cvLink     || '(not uploaded)')
    .replace(/\{\{ASSIGNMENT\}\}/g,   row.assignment || '(not applicable)')
    .replace(/\{\{HR_EMAIL\}\}/g,     cfg.hrEmail)
    .replace(/\{\{FEEDBACK_URL\}\}/g, getFeedbackUrl())
    .replace(/\{\{COMPANY\}\}/g,      cfg.companyName);
}

// ════════════════════════════════════════════════════════════════════
//  ④ CREATE INTERVIEW INVITATIONS
// ════════════════════════════════════════════════════════════════════
function triggerCreateInvitations() {
  var ui    = SpreadsheetApp.getUi();
  var cfg   = getConfig_();
  var sheet = _sheet(cfg.schedSheet);
  if (!sheet) { ui.alert('Sheet "' + cfg.schedSheet + '" not found. Set it in ⚙️ Setup.'); return; }

  var col = _resolveCols(sheet);
  var missing = _missingCols(col,
    ['DATE', 'HOUR', 'DURATION', 'STAGE', 'POSITION', 'INTERVIEWERS', 'PROCESS', 'STATUS', 'EVENT_ID']);
  if (missing.length) {
    ui.alert('Missing columns',
      'These required headers were not found in row 1:\n\n  • ' + missing.join('\n  • ') +
      '\n\nRename your headers to match, or run 🔧 Install / Repair Columns.',
      ui.ButtonSet.OK);
    return;
  }

  if (typeof Calendar === 'undefined' || !Calendar.Events) {
    ui.alert('Calendar API not enabled',
      'This tool needs the Advanced Calendar Service.\n\n' +
      'Enable it: Extensions → Apps Script → Services (+) → Calendar API → Add.\n' +
      'Then run this again.',
      ui.ButtonSet.OK);
    return;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) { ui.alert('No data rows found. Fill in the sheet first.'); return; }

  var lastCol  = sheet.getLastColumn();
  var data     = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var displays = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  var ready = [], incomplete = [], duplicate = [], tickedCount = 0;

  data.forEach(function(r, i) {
    if (r[col.PROCESS - 1] !== true) return;
    tickedCount++;

    var rowNum = i + 2;
    var status = _s(r[col.STATUS - 1]);
    if (status.indexOf('✅') === 0) { duplicate.push({ rowNum: rowNum, r: r, i: i }); return; }

    var hasRequired = r[col.DATE-1] && r[col.HOUR-1] && r[col.DURATION-1]
                   && r[col.STAGE-1] && r[col.POSITION-1] && r[col.INTERVIEWERS-1];
    if (!hasRequired) { incomplete.push({ rowNum: rowNum, r: r, i: i }); return; }

    ready.push({ rowNum: rowNum, r: r, i: i });
  });

  if (tickedCount === 0) {
    ui.alert('No rows selected',
      'No checkboxes are ticked in the "Process?" column.\n\n' +
      'Tick the row(s) to schedule, then run again.\n\n' +
      'No checkboxes? Run 🔧 Install / Repair Columns first.',
      ui.ButtonSet.OK);
    return;
  }

  incomplete.forEach(function(p) {
    sheet.getRange(p.rowNum, col.STATUS)
         .setValue('⚠️ Skipped — missing Date/Time/Duration/Stage/Role/Interviewers');
  });

  if (!ready.length) {
    var why = [];
    if (incomplete.length) why.push('  • ' + incomplete.length + ' row(s) missing required fields (see Status).');
    if (duplicate.length)  why.push('  • ' + duplicate.length + ' row(s) already show "✅ Created". Clear Status to recreate.');
    ui.alert('Nothing to schedule',
      'You ticked ' + tickedCount + ' row(s), but none can be scheduled:\n\n' + why.join('\n'),
      ui.ButtonSet.OK);
    return;
  }

  var lines = ready.map(function(p, i) {
    var row   = _rowObj(p.r, col);
    var sched = _schedule(p.r[col.DATE-1], displays[p.i][col.HOUR - 1], row.duration);
    var title = _calTitle(row.stage, row.position, row.name);
    return '  ' + (i+1) + '. ' + title + '\n       ' + sched.dateText + ' • ' + sched.timeText;
  }).join('\n');

  var extra = '';
  if (incomplete.length) extra += '\n⚠️ ' + incomplete.length + ' ticked row(s) skipped — missing required fields (marked in Status).';
  if (duplicate.length)  extra += '\n⛔ ' + duplicate.length + ' ticked row(s) skipped — already created (clear Status to recreate).';

  var resp = ui.alert('⚠️  FINAL CONFIRMATION',
    'About to create ' + ready.length + ' Google Calendar event(s):\n\n' +
    lines + '\n\n' +
    'Invitations go to all listed interviewers + the candidate (if the Email column is filled).\n' +
    'Interviewers marked "- optional" become OPTIONAL guests. A Meet link is attached.\n' +
    'This cannot be undone automatically.' + extra + '\n\nProceed?',
    ui.ButtonSet.YES_NO);
  if (resp !== ui.Button.YES) { ui.alert('Cancelled — no events created.'); return; }

  var tz       = _sheetTz();
  var nowStamp = Utilities.formatDate(new Date(), tz, 'dd MMM yyyy HH:mm');
  var ok = 0, fail = 0;

  ready.forEach(function(p) {
    try {
      var row    = _rowObj(p.r, col);
      var sched  = _schedule(p.r[col.DATE-1], displays[p.i][col.HOUR - 1], row.duration);
      var title  = _calTitle(row.stage, row.position, row.name);
      var desc   = buildDescription(row, sched);
      var guests = _attendees(row.interviewers, row.email);

      var eventResource = {
        summary       : title,
        description   : desc,
        start         : { dateTime: sched.startIso, timeZone: tz },
        end           : { dateTime: sched.endIso,   timeZone: tz },
        attendees     : guests,
        reminders     : { useDefault: true },
        conferenceData: {
          createRequest: {
            requestId: Utilities.getUuid(),
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      };

      var ev = Calendar.Events.insert(eventResource, 'primary', {
        sendUpdates          : 'all',
        conferenceDataVersion: 1,
      });

      sheet.getRange(p.rowNum, col.STATUS).setValue('✅ Created ' + nowStamp);
      sheet.getRange(p.rowNum, col.EVENT_ID).setValue(ev.id);
      sheet.getRange(p.rowNum, col.PROCESS).setValue(false);
      ok++;
    } catch (e) {
      sheet.getRange(p.rowNum, col.STATUS).setValue('❌ Error: ' + e.message);
      fail++;
    }
  });

  var msg = '✅ ' + ok + ' event(s) created and invitations sent.';
  if (fail) msg += '\n❌ ' + fail + ' failed — see the Status column (those rows stay ticked so you can retry).';
  msg += '\n\nSuccessful rows were auto-unticked.';
  ui.alert('Done', msg, ui.ButtonSet.OK);
}

// ════════════════════════════════════════════════════════════════════
//  ⑤ EDIT CALENDAR DESCRIPTION TEMPLATE (rich text: bold / italic)
// ════════════════════════════════════════════════════════════════════
function editCalendarTemplate() {
  var chips = ['NAME','POSITION','STAGE','DATE','TIME','DURATION',
               'EMAIL','LINKEDIN','CV','ASSIGNMENT','HR_EMAIL','FEEDBACK_URL','COMPANY'];

  var html =
    '<html><head><style>' +
      '*{box-sizing:border-box;margin:0;padding:0}' +
      'body{font-family:Arial,sans-serif;font-size:13px;padding:16px;background:#fafafa}' +
      'h3{color:#1a73e8;margin-bottom:4px}' +
      '.sub{font-size:11px;color:#777;margin-bottom:10px;line-height:1.5}' +
      '.ref{font-size:11px;font-weight:bold;color:#444;margin:8px 0 5px}' +
      '.chips{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px}' +
      '.chip{background:#e8f0fe;color:#1a73e8;padding:3px 9px;border-radius:12px;' +
            'font-size:11px;font-family:monospace;cursor:pointer;border:none}' +
      '.chip:hover{background:#c5d8fd}' +
      '.toolbar{display:flex;gap:6px;margin-bottom:8px}' +
      '.tb{width:34px;height:30px;border:1px solid #ccc;background:#fff;border-radius:5px;cursor:pointer;font-size:14px}' +
      '.tb:hover{background:#eef3ff}' +
      '.tb.b{font-weight:bold}.tb.i{font-style:italic}.tb.u{text-decoration:underline}' +
      '#ed{width:100%;height:330px;background:#fff;border:1px solid #ccc;border-radius:4px;' +
          'padding:12px;overflow:auto;font-size:12.5px;line-height:1.6}' +
      '#ed:focus{outline:2px solid #1a73e8;border-color:transparent}' +
      '.bar{display:flex;align-items:center;justify-content:space-between;margin-top:10px}' +
      '.status{font-size:11px;color:#555;min-height:16px}' +
      '.btns{display:flex;gap:8px}' +
      'button.action{padding:7px 14px;border:none;border-radius:4px;cursor:pointer;font-size:12.5px}' +
      'button.ghost{background:#fff;border:1px solid #ccc;color:#555}' +
      'button.primary{background:#1a73e8;color:#fff;font-weight:bold}' +
    '</style></head><body>' +
    '<h3>📝 Edit Calendar Description Template</h3>' +
    '<p class="sub">Select text and use <b>B</b>/<i>I</i>/<u>U</u> to format. Click a placeholder chip to insert it at the cursor.<br>' +
    'Bold &amp; italic render inside the Google Calendar event. Saved to Script Properties for all future invitations.</p>' +
    '<div class="toolbar">' +
      '<button class="tb b" title="Bold"   onmousedown="fmt(event,\'bold\')">B</button>' +
      '<button class="tb i" title="Italic" onmousedown="fmt(event,\'italic\')">I</button>' +
      '<button class="tb u" title="Underline" onmousedown="fmt(event,\'underline\')">U</button>' +
    '</div>' +
    '<p class="ref">Insert placeholder:</p>' +
    '<div class="chips">' +
      chips.map(function(k){ return '<button class="chip" onmousedown="insChip(event,\'{{' + k + '}}\')">{{' + k + '}}</button>'; }).join('') +
    '</div>' +
    '<div id="ed" contenteditable="true">Loading…</div>' +
    '<div class="bar">' +
      '<span class="status" id="st"></span>' +
      '<div class="btns">' +
        '<button class="action ghost" onclick="resetDef()">↺ Reset to Default</button>' +
        '<button class="action ghost" onclick="google.script.host.close()">Cancel</button>' +
        '<button class="action primary" onclick="doSave()">💾 Save Template</button>' +
      '</div>' +
    '</div>' +
    '<scr' + 'ipt>' +
      'var ed=document.getElementById("ed"),st=document.getElementById("st");' +
      'try{document.execCommand("styleWithCSS",false,false);}catch(e){}' +
      'function looksHtml(t){return /<[a-z][^>]*>/i.test(t);}' +
      'function load(v){ed.innerHTML=looksHtml(v)?v:(v||"").replace(/\\n/g,"<br>");}' +
      'google.script.run.withSuccessHandler(load).getTemplate();' +
      'function fmt(e,cmd){e.preventDefault();ed.focus();document.execCommand(cmd,false,null);}' +
      'function insChip(e,p){e.preventDefault();ed.focus();document.execCommand("insertText",false,p);}' +
      'function normalize(h){' +
        'h=h.replace(/<div><br\\s*\\/?><\\/div>/gi,"<br>");' +
        'h=h.replace(/<\\/div>\\s*<div>/gi,"<br>");' +
        'h=h.replace(/<div[^>]*>/gi,"<br>").replace(/<\\/div>/gi,"");' +
        'h=h.replace(/<p[^>]*>/gi,"").replace(/<\\/p>/gi,"<br>");' +
        'h=h.replace(/<strong>/gi,"<b>").replace(/<\\/strong>/gi,"</b>");' +
        'h=h.replace(/<em>/gi,"<i>").replace(/<\\/em>/gi,"</i>");' +
        'h=h.replace(/<span[^>]*>/gi,"").replace(/<\\/span>/gi,"");' +
        'h=h.replace(/<b(\\s[^>]*)?>/gi,"<b>").replace(/<i(\\s[^>]*)?>/gi,"<i>").replace(/<u(\\s[^>]*)?>/gi,"<u>");' +
        'h=h.replace(/&nbsp;/gi," ");' +
        'h=h.replace(/^(<br>\\s*)+/i,"");' +
        'return h;}' +
      'function doSave(){' +
        'st.textContent="Saving…";' +
        'google.script.run' +
          '.withSuccessHandler(function(){st.textContent="✅ Saved!";setTimeout(function(){google.script.host.close();},700);})' +
          '.withFailureHandler(function(e){st.textContent="❌ "+e.message;})' +
          '.saveTemplate(normalize(ed.innerHTML));}' +
      'function resetDef(){' +
        'if(!confirm("Reset to the default template? Your current edits will be lost."))return;' +
        'google.script.run.withSuccessHandler(function(v){load(v);st.textContent="Reset to default (not yet saved).";}).buildDefaultTemplate();}' +
    '</scr' + 'ipt>' +
    '</body></html>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setTitle('Edit Template').setWidth(780).setHeight(640),
    '📝 Calendar Description Template'
  );
}

// ════════════════════════════════════════════════════════════════════
//  ⑤b EDIT CALENDAR TITLE TEMPLATE
// ════════════════════════════════════════════════════════════════════
function editCalendarTitleTemplate() {
  var chips = ['STAGE', 'POSITION', 'NAME'];
  var html =
    '<html><head><style>' +
      '*{box-sizing:border-box;margin:0;padding:0}' +
      'body{font-family:Arial,sans-serif;font-size:13px;padding:20px;background:#fafafa}' +
      'h3{color:#1a73e8;margin-bottom:6px}' +
      '.sub{font-size:11px;color:#777;margin-bottom:14px;line-height:1.6}' +
      'code{background:#f1f3f4;padding:1px 5px;border-radius:3px;font-size:11px}' +
      '.ref{font-size:11px;font-weight:bold;color:#444;margin-bottom:5px}' +
      '.chips{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:12px}' +
      '.chip{background:#e8f0fe;color:#1a73e8;padding:3px 9px;border-radius:12px;' +
            'font-size:11px;font-family:monospace;cursor:pointer;border:none}' +
      '.chip:hover{background:#c5d8fd}' +
      'input{width:100%;padding:10px;font-size:13px;font-family:monospace;border:1px solid #ccc;border-radius:4px}' +
      'input:focus{outline:2px solid #1a73e8;border-color:transparent}' +
      '.prev{font-size:11px;color:#333;margin-top:8px;background:#fff;border:1px solid #eee;border-radius:4px;padding:8px}' +
      '.bar{display:flex;align-items:center;justify-content:space-between;margin-top:14px}' +
      '.status{font-size:11px;color:#555;min-height:16px}' +
      '.btns{display:flex;gap:8px}' +
      'button{padding:8px 14px;border:none;border-radius:4px;cursor:pointer;font-size:12.5px}' +
      'button.ghost{background:#fff;border:1px solid #ccc;color:#555}' +
      'button.primary{background:#1a73e8;color:#fff;font-weight:bold}' +
    '</style></head><body>' +
    '<h3>🏷️ Edit Calendar Title Template</h3>' +
    '<p class="sub">Builds the event title and the live preview in the "Calendar Title (Automated)" column.<br>' +
    'Only these column-backed placeholders are allowed (so the preview always matches the real title). ' +
    '<code>{{NAME}}</code> shows <code>Candidate</code> when the name is still blank.</p>' +
    '<p class="ref">Insert placeholder:</p>' +
    '<div class="chips">' +
      chips.map(function(k){ return '<button class="chip" onmousedown="ins(event,\'{{' + k + '}}\')">{{' + k + '}}</button>'; }).join('') +
    '</div>' +
    '<input type="text" id="tpl" placeholder="Loading…" oninput="renderPrev()" />' +
    '<div class="prev" id="prev"></div>' +
    '<div class="bar">' +
      '<span class="status" id="st"></span>' +
      '<div class="btns">' +
        '<button class="ghost" onclick="resetDef()">↺ Reset to Default</button>' +
        '<button class="ghost" onclick="google.script.host.close()">Cancel</button>' +
        '<button class="primary" onclick="doSave()">💾 Save Title</button>' +
      '</div>' +
    '</div>' +
    '<scr' + 'ipt>' +
      'var tpl=document.getElementById("tpl"),st=document.getElementById("st"),prev=document.getElementById("prev");' +
      'google.script.run.withSuccessHandler(function(v){tpl.value=v;renderPrev();}).getTitleTemplate();' +
      'function ins(e,p){e.preventDefault();' +
        'var s=tpl.selectionStart,en=tpl.selectionEnd,t=tpl.value;' +
        'tpl.value=t.slice(0,s)+p+t.slice(en);tpl.selectionStart=tpl.selectionEnd=s+p.length;tpl.focus();renderPrev();}' +
      'function renderPrev(){' +
        'var s=tpl.value' +
          '.replace(/\\{\\{STAGE\\}\\}/g,"HR Interview")' +
          '.replace(/\\{\\{POSITION\\}\\}/g,"General Executive")' +
          '.replace(/\\{\\{NAME\\}\\}/g,"Jane Doe");' +
        'prev.textContent="Preview:  "+s;}' +
      'function doSave(){' +
        'if(!tpl.value.trim()){st.textContent="❌ Title cannot be empty";return;}' +
        'st.textContent="Saving…";' +
        'google.script.run' +
          '.withSuccessHandler(function(m){st.textContent="✅ "+m;setTimeout(function(){google.script.host.close();},900);})' +
          '.withFailureHandler(function(e){st.textContent="❌ "+e.message;})' +
          '.saveTitleTemplate(tpl.value);}' +
      'function resetDef(){' +
        'google.script.run.withSuccessHandler(function(v){tpl.value=v;renderPrev();st.textContent="Reset to default (not yet saved).";}).buildDefaultTitleTemplate();}' +
    '</scr' + 'ipt>' +
    '</body></html>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setTitle('Edit Title Template').setWidth(560).setHeight(320),
    '🏷️ Calendar Title Template'
  );
}

// ════════════════════════════════════════════════════════════════════
//  ⑥ EDIT FEEDBACK FORM LINK
// ════════════════════════════════════════════════════════════════════
function editFeedbackUrl() {
  var html =
    '<html><head><style>' +
      '*{box-sizing:border-box;margin:0;padding:0}' +
      'body{font-family:Arial,sans-serif;font-size:13px;padding:20px;background:#fafafa}' +
      'h3{color:#1a73e8;margin-bottom:6px}' +
      '.sub{font-size:11px;color:#777;margin-bottom:18px;line-height:1.6}' +
      'code{background:#f1f3f4;padding:1px 5px;border-radius:3px;font-size:11px}' +
      'label{font-size:12px;font-weight:bold;color:#444;display:block;margin-bottom:6px}' +
      'input{width:100%;padding:10px;font-size:13px;font-family:monospace;border:1px solid #ccc;border-radius:4px}' +
      'input:focus{outline:2px solid #1a73e8;border-color:transparent}' +
      '.bar{display:flex;align-items:center;justify-content:space-between;margin-top:14px}' +
      '.status{font-size:11px;color:#555;min-height:16px}' +
      '.btns{display:flex;gap:8px}' +
      'button{padding:8px 16px;border:none;border-radius:4px;cursor:pointer;font-size:12.5px}' +
      'button.ghost{background:#fff;border:1px solid #ccc;color:#555}' +
      'button.primary{background:#1a73e8;color:#fff;font-weight:bold}' +
    '</style></head><body>' +
    '<h3>🔗 Edit Feedback Form Link</h3>' +
    '<p class="sub">Inserted as <code>{{FEEDBACK_URL}}</code> in the calendar description.<br>' +
    'Change it whenever you create a new feedback form — no code editing needed.</p>' +
    '<label for="url">Feedback Form URL</label>' +
    '<input type="url" id="url" placeholder="https://example.com/feedback" />' +
    '<div class="bar">' +
      '<span class="status" id="st"></span>' +
      '<div class="btns">' +
        '<button class="ghost" onclick="google.script.host.close()">Cancel</button>' +
        '<button class="primary" onclick="doSave()">💾 Save Link</button>' +
      '</div>' +
    '</div>' +
    '<scr' + 'ipt>' +
      'var inp=document.getElementById("url"),st=document.getElementById("st");' +
      'google.script.run.withSuccessHandler(function(v){if(v&&v.indexOf("http")===0)inp.value=v;}).getFeedbackUrl();' +
      'function doSave(){' +
        'var v=inp.value.trim();' +
        'if(!v||v.indexOf("http")!==0){st.textContent="❌ Enter a valid URL (must start with http)";return;}' +
        'st.textContent="Saving…";' +
        'google.script.run' +
          '.withSuccessHandler(function(){st.textContent="✅ Saved!";setTimeout(function(){google.script.host.close();},700);})' +
          '.withFailureHandler(function(e){st.textContent="❌ "+e.message;})' +
          '.saveFeedbackUrl(v);}' +
    '</scr' + 'ipt>' +
    '</body></html>';

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(html).setTitle('Feedback Link').setWidth(520).setHeight(240),
    '🔗 Feedback Form Link'
  );
}

// ════════════════════════════════════════════════════════════════════
//  ⑦ PREVIEW CALENDAR DESCRIPTION
// ════════════════════════════════════════════════════════════════════
function previewCalendarDescription() {
  var sample = {
    stage       : '[Interview Stage]',
    position    : '[Role]',
    name        : '[Candidate Name]',
    email       : 'user@example.com',
    linkedin    : 'https://example.com/in/candidate',
    cvLink      : 'https://example.com/cv',
    assignment  : 'https://example.com/assignment',
    interviewers: '',
    duration    : 60,
  };
  var sampleSched = { dateText: 'Saturday, 01 August 2026', timeText: '10:00' };
  var descHtml = buildDescription(sample, sampleSched);
  var titleTxt = _calTitle(sample.stage, sample.position, sample.name);

  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(
      '<style>' +
      'body{font-family:Arial,sans-serif;font-size:12px;padding:16px;background:#f5f5f5;margin:0}' +
      '.title{background:#e8f0fe;border:1px solid #c5d8fd;border-radius:6px;padding:10px 12px;' +
             'font-weight:bold;color:#174ea6;margin-bottom:12px}' +
      '.box{background:#fff;border:1px solid #ddd;border-radius:6px;padding:16px;' +
           'line-height:1.65;overflow:auto;max-height:430px}' +
      'h3{margin:0 0 4px;color:#1a73e8}' +
      'p{font-size:11px;color:#888;margin:0 0 12px;line-height:1.5}' +
      '</style>' +
      '<h3>👁️ Calendar Preview</h3>' +
      '<p>Generic sample shown. Actual values are filled from each row at event creation.<br>' +
      'Edit via: <b>Editing &amp; Setup → Edit Calendar Description / Title Template</b></p>' +
      '<div class="title">📌 Title: ' + titleTxt.replace(/</g,'&lt;') + '</div>' +
      '<div class="box">' + descHtml + '</div>'
    ).setTitle('Preview').setWidth(750).setHeight(600),
    '📋 Calendar Preview'
  );
}

// ════════════════════════════════════════════════════════════════════
//  ⑧ OPEN DRIVE FOLDERS  (links live in the "Sources" tab, not in code)
// ════════════════════════════════════════════════════════════════════
function openCVDrive() {
  _openUrl(_driveUrl('CV Database') || _driveUrl('Resume') || _driveUrl('CV'), 'CV / Resume Database');
}

function openAssignmentDrive() {
  _openUrl(_driveUrl('Assignment') || _driveUrl('Take Home'), 'Assignment Folder');
}

/** Scans the Sources tab for the first Drive folder URL near a given label text. */
function _driveUrl(label) {
  var sheet = _sheet(getConfig_().srcSheet);
  if (!sheet) return null;
  var vals = sheet.getDataRange().getValues();
  for (var i = 0; i < vals.length; i++) {
    for (var j = 0; j < vals[i].length; j++) {
      if ((vals[i][j] || '').toString().toLowerCase().indexOf(label.toLowerCase()) > -1) {
        for (var di = 0; di <= 3; di++) {
          var row = vals[i + di];
          if (!row) continue;
          for (var k = 0; k < row.length; k++) {
            var s = (row[k] || '').toString();
            if (s.indexOf('https://drive.google.com') === 0) return s;
          }
        }
      }
    }
  }
  return null;
}

function _openUrl(url, title) {
  if (!url) {
    SpreadsheetApp.getUi().alert(
      'URL not found for "' + title + '".\n\n' +
      'Add the Drive folder link in the "Sources" tab, in a row at/below its section label.'
    );
    return;
  }
  var esc = url.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(
      '<scr' + 'ipt>window.open(\'' + esc + '\',\'_blank\');google.script.host.close();</scr' + 'ipt>' +
      '<style>body{font-family:Arial,sans-serif;padding:20px;text-align:center;color:#555;}</style>' +
      '<p>🔗 Opening <strong>' + title + '</strong>…</p>' +
      '<p style="font-size:11px">Not opening? <a href="' + url + '" target="_blank">Click here</a></p>'
    ).setWidth(430).setHeight(90), title);
}

// ════════════════════════════════════════════════════════════════════
//  ⑨ PARSE CV INFO (BLANK CELLS ONLY)
//
//  DEMONSTRATION LOGIC — the extractor below uses generic, example
//  heuristics (a couple of common label patterns + a "looks like a name"
//  fallback, plus standard email / profile-URL patterns). This is a
//  SIMPLIFIED example, not a production parser. Whoever adapts this should
//  supply their own field mapping / patterns for their real CV format.
// ════════════════════════════════════════════════════════════════════
function triggerParseCVInfo() {
  var ui    = SpreadsheetApp.getUi();
  var cfg   = getConfig_();
  var sheet = _sheet(cfg.schedSheet);
  if (!sheet) { ui.alert('Sheet not found. Set the tab name in ⚙️ Setup.'); return; }

  var col = _resolveCols(sheet);
  var missing = _missingCols(col, ['CV_LINK', 'NAME', 'EMAIL', 'LINKEDIN']);
  if (missing.length) {
    ui.alert('Missing columns',
      'These headers were not found in row 1:\n\n  • ' + missing.join('\n  • ') +
      '\n\nRename your headers to match so the parser knows where to write.',
      ui.ButtonSet.OK);
    return;
  }

  var last = sheet.getLastRow();
  if (last < 2) { ui.alert('No data rows found.'); return; }

  var lastCol = sheet.getLastColumn();
  var data    = sheet.getRange(2, 1, last - 1, lastCol).getValues();

  var hasProcess = !!col.PROCESS;
  var anyTicked  = hasProcess && data.some(function(r) { return r[col.PROCESS - 1] === true; });

  var todo = [];
  data.forEach(function(r, i) {
    if (anyTicked && r[col.PROCESS - 1] !== true) return;
    var url = _s(r[col.CV_LINK - 1]);
    var nm  = _s(r[col.NAME - 1]);
    var em  = _s(r[col.EMAIL - 1]);
    var li  = _s(r[col.LINKEDIN - 1]);
    if (url && url.indexOf('drive.google.com') > -1 && (!nm || !em || !li)) {
      todo.push({ rowNum: i + 2, url: url, missingName: !nm, missingEmail: !em, missingLI: !li });
    }
  });

  if (!todo.length) {
    ui.alert('Nothing to parse',
      (anyTicked
        ? 'None of the ticked rows have a CV link with blank Name/Email/Profile.'
        : 'All blank fields are already filled, or no Google Drive CV links found.'),
      ui.ButtonSet.OK);
    return;
  }

  var scopeNote = anyTicked
    ? 'Scope: ' + todo.length + ' TICKED row(s) with a CV link and blank fields.'
    : 'No rows ticked → processing ALL ' + todo.length + ' row(s) with a CV link and blank fields.\n' +
      '(Tip: tick specific rows in "Process?" to limit the scope.)';

  var go = ui.alert('🔍 Parse CV Info',
    scopeNote + '\n\n' +
    'Only blank cells are filled — existing values are never overwritten.\n\n' +
    '⚠️  Requirements:\n' +
    '  • Drive API enabled: Extensions → Apps Script → Services (+) → Drive API → Add\n' +
    '  • Extraction is best-effort (demo heuristics) — verify results afterward.\n\n' +
    'Proceed?', ui.ButtonSet.YES_NO);
  if (go !== ui.Button.YES) return;

  var ok = 0, errs = [];
  todo.forEach(function(t) {
    try {
      var fid = _fileId(t.url);
      if (!fid) throw new Error('Cannot extract file ID from URL');
      var txt = _ocrText(fid);
      if (t.missingName)  { var n = _inferName(txt);     if (n) sheet.getRange(t.rowNum, col.NAME).setValue(n); }
      if (t.missingEmail) { var e = _inferEmail(txt);    if (e) sheet.getRange(t.rowNum, col.EMAIL).setValue(e); }
      if (t.missingLI)    { var l = _inferLinkedIn(txt); if (l) sheet.getRange(t.rowNum, col.LINKEDIN).setValue(l); }
      ok++;
    } catch (e) {
      errs.push('Row ' + t.rowNum + ': ' + e.message);
    }
  });

  var msg = '✅ Processed ' + ok + ' row(s). Please verify the extracted values!';
  if (errs.length) msg += '\n\n⚠️ Errors:\n' + errs.join('\n');
  ui.alert('Parse Complete', msg, ui.ButtonSet.OK);
}

/**
 * Extracts text from a Drive file (Google Doc → direct; PDF/image → OCR).
 * Works with BOTH Advanced Drive Service versions (v3 create / v2 insert).
 */
function _ocrText(fileId) {
  var file = DriveApp.getFileById(fileId);
  if (file.getMimeType() === MimeType.GOOGLE_DOCS) {
    return DocumentApp.openById(fileId).getBody().getText();
  }
  if (typeof Drive === 'undefined' || !Drive.Files) {
    throw new Error('Drive API not enabled. Services (+) → Drive API → Add.');
  }

  var blob     = file.getBlob();
  var tempName = '__ocr_tmp_' + Date.now();
  var lang     = getConfig_().ocrLanguage || 'en';
  var created;

  if (typeof Drive.Files.create === 'function') {
    created = Drive.Files.create(
      { name: tempName, mimeType: 'application/vnd.google-apps.document' },
      blob, { ocrLanguage: lang }
    );
  } else if (typeof Drive.Files.insert === 'function') {
    created = Drive.Files.insert(
      { title: tempName, mimeType: 'application/vnd.google-apps.document' },
      blob, { convert: true, ocr: true, ocrLanguage: lang }
    );
  } else {
    throw new Error('Neither Drive.Files.create nor Drive.Files.insert is available.');
  }

  var docId = created.id;
  if (!docId) throw new Error('Conversion returned no file ID.');
  try {
    return DocumentApp.openById(docId).getBody().getText();
  } finally {
    try { DriveApp.getFileById(docId).setTrashed(true); } catch (_) {}
  }
}

function _fileId(url) {
  var m = url.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : null;
}

// --- Demonstration extractors (replace with your own for production) ---
function _inferName(text) {
  // Example label patterns only — extend for your real CV layout/language.
  var patterns = [
    /(?:full\s*name\s*[:：])\s*([^\n\r]+)/i,
    /^name\s*[:：]\s*([^\n\r]+)/im,
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = text.match(patterns[i]);
    if (m) return m[1].trim().split(/[\n\r]/)[0].trim();
  }
  var lines = text.split('\n').slice(0, 15);
  for (var j = 0; j < lines.length; j++) {
    var l = lines[j].trim();
    if (l.length >= 5 && l.length < 60 && /^[A-Z][a-zA-Z]+([ ,.][A-Z][a-zA-Z]+)+$/.test(l)) return l;
  }
  return null;
}

function _inferEmail(text) {
  var m = text.match(/[\w.+'-]+@[\w.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : null;
}

function _inferLinkedIn(text) {
  // Generic profile-URL pattern; adapt to whatever profile service you use.
  var m = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%-]+/i);
  if (!m) return null;
  return m[0].indexOf('http') === 0 ? m[0] : 'https://' + m[0];
}

// ════════════════════════════════════════════════════════════════════
//  ⑩ ABOUT
// ════════════════════════════════════════════════════════════════════
function showAbout() {
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutput(
      '<style>' +
      'body{font-family:Arial,sans-serif;padding:20px;color:#333;line-height:1.6}' +
      'h3{color:#1a73e8;margin:0 0 6px}ul{padding-left:20px}' +
      'b{display:block;margin:12px 0 4px}' +
      '.note{font-size:11px;color:#777;margin-top:10px}' +
      '.foot{font-size:11px;color:#bbb;margin-top:16px;border-top:1px solid #eee;padding-top:12px}' +
      '</style>' +
      '<h3>🎯 Interview Scheduler</h3>' +
      '<p style="color:#555;margin:0 0 12px">A generic, reusable Google Sheets tool for scheduling interviews.</p>' +
      '<b>Features</b><ul>' +
        '<li>📅 Schedule TICKED rows only — never touches all rows automatically</li>' +
        '<li>✅ Per-row Status (Created / Error) + auto-untick after success</li>' +
        '<li>🏷️ Editable calendar TITLE template (live column preview stays in sync)</li>' +
        '<li>📝 Editable description template with bold / italic (rich text)</li>' +
        '<li>👥 "- optional" interviewers become optional guests; Meet link attached</li>' +
        '<li>🔗 Editable feedback link + ⚙️ Setup config — no code changes needed</li>' +
        '<li>🧭 Columns found by header text — reorder freely</li>' +
      '</ul>' +
      '<b>Requirements (Extensions → Apps Script → Services)</b><ul>' +
        '<li>Calendar API — optional guests + Meet link</li>' +
        '<li>Drive API — CV parsing (OCR)</li>' +
      '</ul>' +
      '<p class="note">100% AI-generated, 100% human-directed. ' +
      'Directed and iterated by Yordhan Fitrians Akhmad B. Published as a generic template — ' +
      'configure everything via ⚙️ Setup.</p>' +
      '<div class="foot">Generic template — no organization data included.</div>'
    ).setWidth(470).setHeight(430), 'About'
  );
}

// ════════════════════════════════════════════════════════════════════
//  SHARED HELPERS
// ════════════════════════════════════════════════════════════════════

function _sheet(name) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
function _s(v)        { return v ? v.toString().trim() : ''; }

function _rowObj(r, col) {
  return {
    stage       : _s(r[col.STAGE - 1]),
    position    : _s(r[col.POSITION - 1]),
    interviewers: _s(r[col.INTERVIEWERS - 1]),
    assignment  : col.ASSIGNMENT ? _s(r[col.ASSIGNMENT - 1]) : '',
    cvLink      : col.CV_LINK    ? _s(r[col.CV_LINK - 1])    : '',
    name        : col.NAME       ? _s(r[col.NAME - 1])       : '',
    email       : col.EMAIL      ? _s(r[col.EMAIL - 1])      : '',
    linkedin    : col.LINKEDIN   ? _s(r[col.LINKEDIN - 1])   : '',
    duration    : r[col.DURATION - 1] || 60,
  };
}

/** The spreadsheet's own timezone — the frame in which the user typed the times. */
function _sheetTz() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

function _pad(n) { return (n < 10 ? '0' : '') + n; }

/**
 * Builds start/end datetimes from a date cell + a TIME DISPLAY STRING.
 * Reading the display string avoids the 1899-epoch Local-Mean-Time drift you
 * get from reading a time-only cell as a Date. Returns ISO wall-clock strings
 * to send to the Calendar API alongside the sheet's timeZone.
 */
function _schedule(dateVal, hourDisplay, durationMin) {
  var tz = _sheetTz();

  var Y, Mo, D;
  if (dateVal instanceof Date) {
    Y  = parseInt(Utilities.formatDate(dateVal, tz, 'yyyy'), 10);
    Mo = parseInt(Utilities.formatDate(dateVal, tz, 'MM'),   10);
    D  = parseInt(Utilities.formatDate(dateVal, tz, 'dd'),   10);
  } else {
    var d2 = new Date(dateVal);
    Y = d2.getFullYear(); Mo = d2.getMonth() + 1; D = d2.getDate();
  }

  var h = 0, m = 0;
  var mt = (hourDisplay || '').toString().match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (mt) {
    h = parseInt(mt[1], 10);
    m = parseInt(mt[2], 10);
    var ap = (mt[3] || '').toUpperCase();
    if (ap === 'PM' && h !== 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
  }

  var startTotal  = h * 60 + m;
  var endTotal    = startTotal + Number(durationMin || 60);
  var dayCarry    = Math.floor(endTotal / 1440);
  var endMinOfDay = ((endTotal % 1440) + 1440) % 1440;
  var endH = Math.floor(endMinOfDay / 60);
  var endM = endMinOfDay % 60;

  var startDateStr = Y + '-' + _pad(Mo) + '-' + _pad(D);
  var startIso     = startDateStr + 'T' + _pad(h) + ':' + _pad(m) + ':00';

  var scriptTz   = Session.getScriptTimeZone();
  var endBase    = new Date(Y, Mo - 1, D + dayCarry, 12, 0, 0);
  var endDateStr = Utilities.formatDate(endBase, scriptTz, 'yyyy-MM-dd');
  var endIso     = endDateStr + 'T' + _pad(endH) + ':' + _pad(endM) + ':00';

  var disp     = new Date(Y, Mo - 1, D, 12, 0, 0);
  var dateText = Utilities.formatDate(disp, scriptTz, 'EEEE, dd MMMM yyyy');
  var timeText = _pad(h) + ':' + _pad(m);

  return { startIso: startIso, endIso: endIso, dateText: dateText, timeText: timeText };
}

/**
 * Parses the Interviewers cell into a Calendar-API attendee list.
 * A "- optional" (or the word "optional") after an email marks THAT email
 * optional. The candidate email is added as a required attendee.
 *
 * Example cell:
 *   host@example.com
 *   panelist@example.com - optional
 * → [{email:'host@example.com'}, {email:'panelist@example.com', optional:true}]
 */
function _attendees(interviewers, candidateEmail) {
  var s  = (interviewers || '').toString().replace(/\r/g, '\n');
  var re = /[\w.+'-]+@[\w.-]+\.[a-zA-Z]{2,}/g;
  var matches = [], m;
  while ((m = re.exec(s)) !== null) {
    matches.push({ email: m[0].toLowerCase(), start: m.index, end: re.lastIndex });
  }

  var out = [], seen = {};
  for (var i = 0; i < matches.length; i++) {
    var segEnd  = (i + 1 < matches.length) ? matches[i + 1].start : s.length;
    var between = s.substring(matches[i].end, segEnd).toLowerCase();
    var optional = between.indexOf('optional') > -1;
    var email = matches[i].email;
    if (seen[email]) continue;
    seen[email] = true;
    var att = { email: email };
    if (optional) att.optional = true;
    out.push(att);
  }

  if (candidateEmail && candidateEmail.indexOf('@') > -1) {
    var ce = candidateEmail.toLowerCase();
    if (!seen[ce]) out.push({ email: ce });
  }
  return out;
}

/** Uses the editable TITLE template; output matches the sheet formula exactly. */
function _calTitle(stage, position, name) {
  return getTitleTemplate()
    .replace(/\{\{STAGE\}\}/g,    stage    || '')
    .replace(/\{\{POSITION\}\}/g, position || '')
    .replace(/\{\{NAME\}\}/g,     name     || 'Candidate');
}

// ════════════════════════════════════════════════════════════════════
//  NOTE: The title-column formula is installed automatically by
//  🔧 Install / Repair Columns — you never paste it by hand. For reference,
//  with the default title template it writes (letters depend on your layout):
//    =ARRAYFORMULA(IF(A2:A="","","Company "&D2:D&" — "&E2:E&IF(I2:I=""," — Candidate"," — "&I2:I)))
// ════════════════════════════════════════════════════════════════════
