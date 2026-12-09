// 接班核对：另一个浏览器通过交接链接读取同一办件，
// 对照编辑原稿全文、公告响应（访客实际收到的正文）、前台采用的确切提醒与 DOM。
import { visitorDom } from './bulletin-engine.mjs';
import { buildHandoff, currentCase, encodeHandoff, serveRecord } from './bulletin-store.mjs';

const current = currentCase();
const payload = current.payload ?? buildHandoff();

const set = (id, value) => {
  const el = document.querySelector(`[data-testid="${id}"]`);
  if (el) el.textContent = value;
};

set(
  'review-source',
  current.source === 'handoff'
    ? '读取来源：交接链接（另一浏览器，同一办件）'
    : '读取来源：本浏览器本地办件',
);

const record = current.record;
const served = record ? serveRecord(record, current.limit) : null;
const readable = Boolean(served?.projection) && !served.blocked;
const display = served?.projection ?? null;

set('review-draft-fulltext', record ? record.draftFullText : '没有发布记录');
set('review-draft-chars', record ? `${record.draftChars} 字（含编辑区说明）` : '—');
set('review-limit', `${current.limit} 字`);
set('review-published-limit', record ? `${record.limit} 字` : '—');
set('review-visitor-text', readable ? display.text : '（当前不可读）');
set('review-visitor-chars', readable ? `${display.chars} 字（上限 ${display.limit} 字）` : '—');
set(
  'review-editor-only',
  record
    ? `未下发；编辑区说明 ${record.projection.editorOnlyChars} 字（${record.projection.editorOnlyExcluded.join('；') || '无'}）`
    : '—',
);
set(
  'review-frontdesk',
  payload.frontdesk
    ? `${payload.frontdesk.notice}（第 ${payload.frontdesk.revision} 次发布采用）`
    : `前台尚未采用指引（关闭登记：${payload.closure?.status ?? '待处置稿'}）`,
);

if (readable) {
  const dom = visitorDom(display);
  const el = document.querySelector('[data-testid="review-dom"]');
  el.innerHTML = `<code>${dom.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code>`;
}

const verdict = [];
if (record) {
  verdict.push(
    readable && display.chars <= display.limit
      ? '访客正文未超过当班上限'
      : '访客正文超过上限或不可读',
  );
  const excluded = record.projection.editorOnlyExcluded;
  if (!excluded.length) verdict.push('原稿没有编辑区说明');
  else if (readable && excluded.every((text) => !display.text.includes(text))) {
    verdict.push('编辑区说明未进入访客正文');
  } else {
    verdict.push('编辑区说明混入了访客正文');
  }
  verdict.push(
    payload.frontdesk?.notice
      ? `前台已按“${payload.frontdesk.notice}”采用`
      : `前台未采用提醒（关闭登记：${payload.closure?.status ?? '待处置稿'}）`,
  );
}
set('review-verdict', verdict.join('；') || '没有可核对的发布记录');

const links = [
  ['link-bulletin', '/bulletin.html'],
  ['link-frontdesk', '/frontdesk.html'],
  ['link-desk', '/desk.html'],
];
const token = encodeHandoff(payload);
for (const [id, page] of links) {
  document.querySelector(`[data-testid="${id}"]`).href = `${page}#case=${token}`;
}

window.__review = { current, payload, served };
