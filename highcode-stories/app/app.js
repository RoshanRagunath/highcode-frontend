const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.md', '.markdown'];
const HISTORY_PREVIEW_ROWS = 5;
// Issues shown before the "+N" expand/collapse toggle in the preview table.
const MAX_KEYS = 8;

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const browseBtn = document.getElementById('browseBtn');
const statusEl = document.getElementById('status');
const resultsEl = document.getElementById('results');
const resultsBody = document.getElementById('resultsBody');
const historyBody = document.getElementById('historyBody');
const refreshBtn = document.getElementById('refreshBtn');
const demoToggle = document.getElementById('demoToggle');

function getExtension(name) {
  const lower = name.toLowerCase();
  const idx = lower.lastIndexOf('.');
  return idx === -1 ? '' : lower.slice(idx);
}

function showStatus(text, kind) {
  statusEl.hidden = false;
  statusEl.className = 'status ' + (kind || '');
  statusEl.textContent = '';
  if (kind === 'working') {
    const spinner = document.createElement('span');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    statusEl.appendChild(spinner);
  }
  const label = document.createElement('span');
  label.textContent = text;
  statusEl.appendChild(label);
}

function setBusy(busy) {
  dropzone.classList.toggle('is-busy', busy);
  dropzone.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function hideResults() {
  resultsEl.hidden = true;
  resultsBody.innerHTML = '';
}

function renderResults(payload) {
  resultsEl.hidden = false;
  resultsBody.innerHTML = '';

  if (payload.confluence_page_url) {
    const meta = document.createElement('p');
    meta.className = 'source-link';
    let html = 'Original file in Confluence: <a href="' + escapeHtml(payload.confluence_page_url) + '" target="_blank" rel="noopener">view page</a>';
    if (payload.confluence_attachment_url) {
      html += ' &middot; <a href="' + escapeHtml(payload.confluence_attachment_url) + '" target="_blank" rel="noopener">download attachment</a>';
    }
    meta.innerHTML = html;
    resultsBody.appendChild(meta);
  } else if (payload.confluence_status && payload.confluence_status !== 'success' && payload.confluence_status !== 'unknown') {
    const meta = document.createElement('p');
    meta.className = 'source-link muted';
    meta.textContent = 'Confluence upload ' + payload.confluence_status + '.';
    resultsBody.appendChild(meta);
  }

  const issues = payload.issues || [];
  if (issues.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No issues created.';
    resultsBody.appendChild(empty);
    return;
  }
  const list = document.createElement('ul');
  list.className = 'issue-list';
  for (const issue of issues) {
    const li = document.createElement('li');
    const badge = document.createElement('span');
    badge.className = 'badge ' + (issue.type === 'epic' ? 'epic' : 'story');
    badge.textContent = issue.type;
    const link = document.createElement('a');
    if (issue.url) {
      link.href = issue.url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    link.textContent = issue.key || '(not created)';
    const summary = document.createElement('span');
    summary.className = 'summary';
    summary.textContent = issue.summary || '';
    li.appendChild(badge);
    li.appendChild(link);
    li.appendChild(summary);
    list.appendChild(li);
  }
  resultsBody.appendChild(list);
}

async function readDocxAsMarkdown(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await window.mammoth.extractRawText({ arrayBuffer });
  return result.value;
}

async function uploadFile(file) {
  hideResults();
  const ext = getExtension(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    showStatus('Unsupported file type. Use PDF, DOCX or Markdown.', 'error');
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    showStatus('File is larger than 10 MB. Trim the document and try again.', 'error');
    return;
  }

  setBusy(true);
  try {
    await runUpload(file, ext);
  } finally {
    setBusy(false);
  }
}

async function runUpload(file, ext) {
  let payloadFile = file;
  let payloadName = file.name;

  if (ext === '.docx') {
    showStatus('Converting DOCX to text in the browser…', 'working');
    try {
      const text = await readDocxAsMarkdown(file);
      payloadFile = new File([text], file.name.replace(/\.docx$/i, '.md'), { type: 'text/markdown' });
      payloadName = payloadFile.name;
    } catch (err) {
      showStatus('Failed to read the DOCX file: ' + (err.message || err), 'error');
      return;
    }
  }

  const isDemo = !!(demoToggle && demoToggle.checked);
  const demoNote = isDemo ? ' (demo → RN sandbox)' : '';

  showStatus('Uploading ' + payloadName + ' (' + Math.round(payloadFile.size / 1024) + ' KB)…' + demoNote, 'working');

  const fd = new FormData();
  fd.append('file', payloadFile, payloadName);

  const headers = {};
  if (isDemo) headers['x-stories-mode'] = 'demo';

  let response, payload;
  try {
    response = await fetch('/api/ingest', {
      method: 'POST',
      headers,
      body: fd
    });
    payload = await response.json();
  } catch (err) {
    showStatus('Network error: ' + (err.message || err), 'error');
    return;
  }

  if (!response.ok && response.status !== 200) {
    const msg = (payload && payload.error_message) || (payload && payload.message) || ('HTTP ' + response.status);
    showStatus('Upload failed: ' + msg, 'error');
    return;
  }

  const status = payload.status || 'success';

  // Async backend: n8n responds 202 immediately and processes in the background,
  // then emails the results. There is no synchronous issue list to show.
  if (status === 'processing' || response.status === 202) {
    showStatus(
      payloadName + ' received — we’re creating your Jira tickets' + (isDemo ? ' in the RN sandbox' : '') + ' in the background. ' +
      'You’ll get an email when they’re ready (usually a minute or two), and the upload will appear in your history below.',
      'success'
    );
    hideResults();
    loadHistory();
    return;
  }

  const issueCount = (payload.issues || []).length;
  const summaryText =
    status === 'success'
      ? 'Created ' + issueCount + ' issue(s): ' + (payload.epic_count || 0) + ' epic(s) and ' + (payload.story_count || 0) + ' story(ies).'
      : status === 'partial'
        ? 'Partial result: ' + (payload.error_message || 'see details below.')
        : 'Upload finished with errors: ' + (payload.error_message || 'unknown.');
  showStatus(summaryText, status);
  renderResults(payload);
  loadHistory();
}

async function loadHistory() {
  historyBody.innerHTML = '<p class="muted">Loading history…</p>';
  try {
    const response = await fetch('/api/history');
    if (response.status === 403) {
      historyBody.innerHTML = '<p class="muted">Your uploads will show up here once a Jira project is assigned to you.</p>';
      return;
    }
    if (!response.ok) {
      historyBody.innerHTML = '<p class="muted">Failed to load history (HTTP ' + response.status + ').</p>';
      return;
    }
    const payload = await response.json();
    renderHistory(payload.rows || []);
  } catch (err) {
    historyBody.innerHTML = '<p class="muted">Failed to load history: ' + (err.message || err) + '</p>';
  }
}

function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return dd + '/' + mm + '/' + yyyy + ' ' + hh + ':' + min;
}

// Issues cell, collapsed (first MAX_KEYS + "+N") or expanded (all + "– less").
function issuesInner(links, expanded) {
  if (!links.length) return '<span class="muted">–</span>';
  const shown = expanded ? links : links.slice(0, MAX_KEYS);
  const chips = shown
    .map(it => '<a href="' + (it.url || '#') + '" target="_blank" rel="noopener">' + escapeHtml(it.key) + '</a>')
    .join('');
  let toggle = '';
  const extra = links.length - MAX_KEYS;
  if (!expanded && extra > 0) {
    toggle = '<button type="button" class="keys-more keys-toggle" data-act="expand" aria-expanded="false" title="Show all ' +
      links.length + ' issues">+' + extra + '</button>';
  } else if (expanded && links.length > MAX_KEYS) {
    toggle = '<button type="button" class="keys-more keys-toggle" data-act="collapse" aria-expanded="true" title="Show fewer">– less</button>';
  }
  return '<div class="keys-list' + (expanded ? ' expanded' : '') + '">' + chips + toggle + '</div>';
}

// One delegated handler for every "+N" / "– less" toggle in the preview table.
historyBody.addEventListener('click', (e) => {
  const btn = e.target.closest('.keys-toggle');
  if (!btn) return;
  const cell = btn.closest('.issues-cell');
  if (!cell) return;
  let links = [];
  try { links = JSON.parse(cell.dataset.keys || '[]').map(o => ({ key: o.k, url: o.u })); } catch (_) {}
  cell.innerHTML = issuesInner(links, btn.dataset.act === 'expand');
});

function renderHistory(rows) {
  if (rows.length === 0) {
    historyBody.innerHTML = '<p class="muted">No uploads yet.</p>';
    return;
  }
  rows = rows.slice().sort((a, b) => {
    const ta = new Date(a.timestamp || 0).getTime();
    const tb = new Date(b.timestamp || 0).getTime();
    return tb - ta;
  }).slice(0, HISTORY_PREVIEW_ROWS);

  const table = document.createElement('table');
  table.className = 'recent-table';
  table.innerHTML =
    '<thead><tr><th>When</th><th>File</th><th>Status</th><th>Counts</th><th>Issues</th><th>Source</th></tr></thead>';
  const tbody = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');
    const when = formatDate(row.timestamp);
    const issueLinks = (row.issues_detail || row.issue_keys || [])
      .map(it => {
        if (typeof it === 'string') return { key: it, url: 'https://fizor.atlassian.net/browse/' + it };
        return it;
      })
      .filter(x => x && x.key);

    const keysHtml = issuesInner(issueLinks, false);
    const keysData = escapeHtml(JSON.stringify(issueLinks.map(it => ({ k: it.key, u: it.url || '#' }))));

    const confluenceHtml = row.confluence_page_url
      ? '<a href="' + escapeHtml(row.confluence_page_url) + '" target="_blank" rel="noopener">Confluence</a>'
      : '<span class="muted">–</span>';

    tr.innerHTML =
      '<td>' + escapeHtml(when) + '</td>' +
      '<td>' + escapeHtml(row.filename || '-') + ' <span class="muted">(' + escapeHtml(row.file_type || '') + ')</span></td>' +
      '<td><span class="status-pill ' + escapeHtml(row.status || '') + '">' + escapeHtml(row.status || '') + '</span></td>' +
      '<td>' + (row.epic_count || 0) + ' / ' + (row.story_count || 0) + '<div class="muted">epics / stories</div></td>' +
      '<td class="issues-cell" data-keys="' + keysData + '">' + keysHtml + '</td>' +
      '<td>' + confluenceHtml + '</td>';
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  historyBody.innerHTML = '';
  historyBody.appendChild(table);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

dropzone.addEventListener('click', e => {
  if (e.target === browseBtn) return;
  fileInput.click();
});
dropzone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
browseBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });

['dragenter', 'dragover'].forEach(evt =>
  dropzone.addEventListener(evt, e => { e.preventDefault(); dropzone.classList.add('dragover'); })
);
['dragleave', 'drop'].forEach(evt =>
  dropzone.addEventListener(evt, e => { e.preventDefault(); dropzone.classList.remove('dragover'); })
);
dropzone.addEventListener('drop', e => {
  const file = e.dataTransfer.files[0];
  if (file) uploadFile(file);
});
fileInput.addEventListener('change', e => {
  const file = e.target.files[0];
  if (file) uploadFile(file);
  e.target.value = '';
});
refreshBtn.addEventListener('click', loadHistory);

window.whoami.then(user => {
  if (!user) return;
  const lede = document.getElementById('projectLede');
  if (user.unmapped) {
    document.getElementById('unmappedNotice').hidden = false;
    dropzone.classList.add('is-busy');
    dropzone.setAttribute('aria-disabled', 'true');
  } else if (user.jira_key && lede) {
    lede.innerHTML = 'the <strong>' + escapeHtml(user.jira_key) + '</strong> Jira project';
  }
});

loadHistory();
