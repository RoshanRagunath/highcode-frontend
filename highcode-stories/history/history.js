const historyBody = document.getElementById('historyBody');
const refreshBtn = document.getElementById('refreshBtn');
const filterBtns = document.querySelectorAll('.filter-btn');
const sumUploads = document.getElementById('sumUploads');
const sumEpics = document.getElementById('sumEpics');
const sumStories = document.getElementById('sumStories');
const sumLast = document.getElementById('sumLast');

let allRows = [];
let currentFilter = 'all';
let currentPage = 1;
const PAGE_SIZE = 15;

async function loadHistory() {
  historyBody.innerHTML = '<p class="muted">Loading history…</p>';
  try {
    const response = await fetch('/api/history');
    if (!response.ok) {
      historyBody.innerHTML = '<p class="muted">Failed to load history (HTTP ' + response.status + ').</p>';
      return;
    }
    const payload = await response.json();
    allRows = (payload.rows || []).slice().sort((a, b) => {
      const ta = new Date(a.timestamp || 0).getTime();
      const tb = new Date(b.timestamp || 0).getTime();
      return tb - ta;
    });
    renderSummary(allRows);
    currentPage = 1;
    renderView(false);
  } catch (err) {
    historyBody.innerHTML = '<p class="muted">Failed to load history: ' + (err.message || err) + '</p>';
  }
}

function filterRows(rows) {
  if (currentFilter === 'all') return rows;
  return rows.filter(r => (r.status || '').toLowerCase() === currentFilter);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Issues shown before the "+N" expand/collapse toggle. Rows with more than this
// many issues collapse to the first MAX_KEYS + "+N" (expandable on click).
const MAX_KEYS = 8;

function renderSummary(rows) {
  let epics = 0, stories = 0;
  for (const row of rows) {
    epics += row.epic_count || 0;
    stories += row.story_count || 0;
  }
  sumUploads.textContent = rows.length;
  sumEpics.textContent = epics;
  sumStories.textContent = stories;
  sumLast.textContent = rows.length ? formatDate(rows[0].timestamp) : '–';
}

function parseDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

// One-line date/time used in the summary "Last run" cell
function formatDate(iso) {
  const d = parseDate(iso);
  if (!d) return '-';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' · ' + hh + ':' + min;
}

// Split date + time for the "When" column
function formatWhen(iso) {
  const d = parseDate(iso);
  if (!d) return { date: '-', time: '' };
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return {
    date: dd + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(),
    time: hh + ':' + min,
  };
}

// Render the current filter + page: the table for this page, plus the pager.
function renderView(scrollUp) {
  const rows = filterRows(allRows);
  historyBody.innerHTML = '';

  if (rows.length === 0) {
    historyBody.innerHTML = '<p class="muted">No uploads match this filter.</p>';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);

  historyBody.appendChild(buildTable(pageRows));
  if (rows.length > PAGE_SIZE) {
    historyBody.appendChild(buildPager(rows.length, totalPages, start, pageRows.length));
  }

  if (scrollUp) {
    const anchor = document.querySelector('.history-toolbar');
    if (anchor) {
      const top = anchor.getBoundingClientRect().top + window.scrollY - 90;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }
}

function buildPager(total, totalPages, start, count) {
  const from = start + 1;
  const to = start + count;
  const wrap = document.createElement('div');
  wrap.className = 'pager';
  wrap.innerHTML =
    '<div class="pager-info">Showing ' + from + '–' + to + ' of ' + total + '</div>' +
    '<div class="pager-controls">' +
      '<button type="button" class="btn-quiet pager-btn" data-page="prev"' + (currentPage <= 1 ? ' disabled' : '') + '>← Prev</button>' +
      '<span class="pager-status">Page ' + currentPage + ' of ' + totalPages + '</span>' +
      '<button type="button" class="btn-quiet pager-btn" data-page="next"' + (currentPage >= totalPages ? ' disabled' : '') + '>Next →</button>' +
    '</div>';
  wrap.querySelector('[data-page="prev"]').addEventListener('click', () => {
    if (currentPage > 1) { currentPage--; renderView(true); }
  });
  wrap.querySelector('[data-page="next"]').addEventListener('click', () => {
    if (currentPage < totalPages) { currentPage++; renderView(true); }
  });
  return wrap;
}

// Build the inner HTML of an Issues cell, collapsed (first MAX_KEYS + "+N")
// or expanded (all keys + "– less"). `links` is an array of {key, url}.
function issuesInner(links, expanded) {
  if (!links.length) return '<span class="keys-none">–</span>';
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

// One delegated handler for every "+N" / "– less" toggle in the table.
historyBody.addEventListener('click', (e) => {
  const btn = e.target.closest('.keys-toggle');
  if (!btn) return;
  const cell = btn.closest('.col-issues');
  if (!cell) return;
  let links = [];
  try { links = JSON.parse(cell.dataset.keys || '[]').map(o => ({ key: o.k, url: o.u })); } catch (_) {}
  cell.innerHTML = issuesInner(links, btn.dataset.act === 'expand');
});

function buildTable(rows) {
  const table = document.createElement('table');
  table.className = 'history-table';
  table.innerHTML =
    '<thead><tr>' +
      '<th class="col-when">When</th>' +
      '<th class="col-file">File</th>' +
      '<th class="col-status">Status</th>' +
      '<th class="col-counts">Counts<span class="th-sub">epics / stories</span></th>' +
      '<th class="col-issues">Issues</th>' +
      '<th class="col-source">Source</th>' +
    '</tr></thead>';
  const tbody = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');
    const when = formatWhen(row.timestamp);

    const issueLinks = (row.issues_detail || row.issue_keys || [])
      .map(it => {
        if (typeof it === 'string') return { key: it, url: 'https://fizor.atlassian.net/browse/' + it };
        return it;
      })
      .filter(x => x && x.key);

    const keysHtml = issuesInner(issueLinks, false);
    const keysData = escapeHtml(JSON.stringify(issueLinks.map(it => ({ k: it.key, u: it.url || '#' }))));

    const epicCount = row.epic_count || 0;
    const storyCount = row.story_count || 0;
    const countsHtml =
      '<span class="count-cell">' +
        '<span class="' + (epicCount ? '' : 'zero') + '">' + epicCount + '</span>' +
        '<span class="sep">/</span>' +
        '<span class="' + (storyCount ? '' : 'zero') + '">' + storyCount + '</span>' +
      '</span>';

    const fileType = row.file_type
      ? '<div><span class="file-type">' + escapeHtml(row.file_type) + '</span></div>'
      : '';

    const status = row.status || '';
    const statusHtml = status
      ? '<span class="status-pill ' + escapeHtml(status) + '"><span class="dot"></span>' + escapeHtml(status) + '</span>'
      : '<span class="keys-none">–</span>';

    const sourceHtml = row.confluence_page_url
      ? '<a class="source-link" href="' + escapeHtml(row.confluence_page_url) + '" target="_blank" rel="noopener">Confluence ↗</a>'
      : '<span class="source-none">–</span>';

    tr.innerHTML =
      '<td class="col-when"><div class="when-date">' + escapeHtml(when.date) + '</div>' +
        (when.time ? '<div class="when-time">' + escapeHtml(when.time) + '</div>' : '') + '</td>' +
      '<td class="col-file"><div class="file-name">' + escapeHtml(row.filename || '-') + '</div>' + fileType + '</td>' +
      '<td class="col-status">' + statusHtml + '</td>' +
      '<td class="col-counts">' + countsHtml + '</td>' +
      '<td class="col-issues" data-keys="' + keysData + '">' + keysHtml + '</td>' +
      '<td class="col-source">' + sourceHtml + '</td>';
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  return table;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

filterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    filterBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    currentPage = 1;
    renderView(false);
  });
});

refreshBtn.addEventListener('click', loadHistory);

loadHistory();
