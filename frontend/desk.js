import { fullText, projectBulletin } from './bulletin-engine.mjs';
import { renderBulletin } from './bulletin.js';
import {
  OLD_DRAFT,
  NEW_DRAFT,
  ensureSeed,
  publishDraft,
  readDraft,
  readHistory,
  readLimit,
  readLimitHistory,
  readRecord,
  resetDemo,
  serveRecord,
  writeDraft,
  writeLimit,
  handoffUrl,
} from './bulletin-store.mjs';

ensureSeed();

const draft = document.querySelector('#draft');
const article = document.querySelector('#published');
const previewArticle = document.querySelector('#preview');
const previewProjection = document.querySelector('#preview-projection');
const previewOmitted = document.querySelector('#preview-omitted');
const limitInput = document.querySelector('#limit');
const status = document.querySelector('#status');
const confirmView = document.querySelector('#confirm');
const projectionView = document.querySelector('#projection');
const revisionView = document.querySelector('#revision');
const draftInfo = document.querySelector('#draft-info');
const limitTrace = document.querySelector('#limit-trace');
const historyView = document.querySelector('#history');
const omittedHint = document.querySelector('#omitted');
const publishedNote = document.querySelector('#published-note');
const handoffView = document.querySelector('#handoff-url');

// 打开发布记录时固定的编辑稿；提交按这份原稿，后代输入的改动不回写“已打开的发布记录”。
let openedDraft = null;

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function projectionJson(projection) {
  return (
    '<code data-testid="projection-json">' +
    escapeHtml(
      JSON.stringify({
        chars: projection.chars,
        fullChars: projection.fullChars,
        limit: projection.limit,
        fits: projection.fits,
        omitted: projection.omitted,
        editorOnlyChars: projection.editorOnlyChars,
        editorOnlyExcluded: projection.editorOnlyExcluded,
      }),
    ) +
    '</code>'
  );
}

function refreshLimitChrome() {
  limitInput.value = String(readLimit());
}

function renderRecord() {
  refreshLimitChrome();
  const record = readRecord();
  const limit = readLimit();

  const history = readHistory();
  historyView.innerHTML = history.length
    ? '<h3>可核对的历史发布</h3><ul>' +
      history
        .map(
          (item) =>
            `<li data-testid="history-${item.revision}">第 ${item.revision} 次：原稿全文「${escapeHtml(
              item.draftFullText,
            )}」（${item.draftChars} 字），公开正文 ${item.projection.chars} 字 / 当时上限 ${
              item.limit
            } 字，编辑区说明 ${item.projection.editorOnlyChars ?? 0} 字未下发</li>`,
        )
        .join('') +
      '</ul>'
    : '没有更早的发布记录';

  limitTrace.textContent = `上限变更：${
    readLimitHistory()
      .map((item) => `${item.limit} 字（${item.note}）`)
      .join(' → ') || '无记录'
  }`;

  if (!record) {
    revisionView.textContent = '还没有发布记录';
    article.replaceChildren();
    projectionView.innerHTML = '';
    omittedHint.textContent = '';
    draftInfo.textContent = '';
    return;
  }

  const served = serveRecord(record, limit);
  const stored = record.projection;
  const display = served.projection;

  revisionView.textContent =
    `第 ${record.revision} 次正式发布（${String(record.publishedAt).slice(0, 16).replace('T', ' ')}）：` +
    `发布时当班上限 ${record.limit} 字，公开正文 ${stored.chars} 字，原稿全文 ${record.draftChars} 字` +
    `（编辑区说明 ${stored.editorOnlyChars} 字不进入）`;

  draftInfo.textContent = `原稿全文：${record.draftFullText}`;
  publishedNote.textContent = '已正式发布的公告（访客视图）。';
  article.setAttribute('data-source', 'published');

  // 已发布简报只放访客实际收到的正文；超限状态用阻断态展示，绝不下发超限正文。
  if (served.blocked) {
    article.setAttribute('data-chars', String(display.chars));
    article.setAttribute('data-limit', String(display.limit));
    article.setAttribute('data-fits', 'false');
    article.setAttribute('data-revision', String(record.revision));
    article.innerHTML = '<p data-blocked="true">当前上限下没有可展示的正式正文</p>';
    omittedHint.textContent =
      `当前当班上限 ${display.limit} 字；原发布正文 ${display.chars} 字，超出上限且无可单独省略段，已阻断展示`;
  } else {
    article.setAttribute('data-chars', String(display.chars));
    article.setAttribute('data-limit', String(display.limit));
    article.setAttribute('data-fits', String(display.fits));
    article.setAttribute('data-revision', String(record.revision));
    article.innerHTML = display.html;
    omittedHint.textContent = display.omitted?.length
      ? `当前展示已整段省略：${display.omitted.map((item) => `「${item.text}」`).join('、')}（共 ${display.omittedChars} 字）`
      : '没有省略任何段落';
  }
  projectionView.innerHTML = projectionJson(display);
  const json = projectionView.querySelector('[data-testid="projection-json"]');
  if (json) json.setAttribute('data-blocked', String(served.blocked));
}

function openDraft() {
  draft.value = readDraft();
  openedDraft = draft.value;
  status.textContent =
    `已打开发布记录：原稿全文 ${fullText(openedDraft).length} 字（含编辑区说明）；` +
    `按当班上限 ${readLimit()} 字的公开投影见预览`;
  previewDraft(openedDraft);
}

function previewDraft(html) {
  const limit = readLimit();
  const projection = projectBulletin(html, limit);
  renderBulletin(previewArticle, html, limit);
  previewProjection.innerHTML = projectionJson(projection);
  previewOmitted.textContent = projection.fits
    ? projection.omitted.length
      ? `按上限已整段省略：${projection.omitted.map((item) => `「${item.text}」`).join('、')}（共 ${projection.omittedChars} 字）`
      : '没有省略任何段落'
    : `公开正文 ${projection.chars} 字超出当班上限 ${limit} 字，不能发布`;
}

/** 保存后把编辑稿按当班上限投影到“已发布简报”视图，只展示访客可见正文。 */
function showSavedDraft(html) {
  const limit = readLimit();
  renderBulletin(article, html, limit);
  article.setAttribute('data-source', 'saved-draft');
  publishedNote.textContent =
    `当前显示的是编辑稿按当班上限 ${limit} 字的投影，尚未正式发布；编辑区说明与可省略段不进入。`;
}

document.querySelector('#open').addEventListener('click', openDraft);

document.querySelector('#save').addEventListener('click', () => {
  writeDraft(draft.value);
  const limit = readLimit();
  const projection = projectBulletin(draft.value, limit);
  status.textContent = projection.fits
    ? `已保存编辑稿；按当班上限 ${limit} 字生成公开正文 ${projection.chars} 字（编辑区说明 ${projection.editorOnlyChars} 字不进入）`
    : `已保存编辑稿；公开正文 ${projection.chars} 字超出当班上限 ${limit} 字，发布前需有可单独省略的段落`;
  previewDraft(draft.value);
  showSavedDraft(draft.value);
});

document.querySelector('#publish').addEventListener('click', () => {
  // 编辑仍按已打开的发布记录提交：正文取打开时的原文，上限取当班已经生效的上限。
  const source = openedDraft ?? readDraft();
  const limit = readLimit();
  const result = publishDraft(source, limit, { openedLimit: limit });
  if (!result.ok) {
    status.textContent = result.message;
    confirmView.textContent = '未发布';
    previewArticle.setAttribute('data-chars', String(result.projection.chars));
    previewArticle.setAttribute('data-limit', String(result.projection.limit));
    previewArticle.setAttribute('data-fits', 'false');
    previewArticle.innerHTML = '<p data-blocked="true">超出当班上限，未发布</p>';
    previewProjection.innerHTML = projectionJson(result.projection);
    previewOmitted.textContent = '';
    return;
  }
  status.textContent =
    `已正式发布第 ${result.record.revision} 次：原稿全文 ${result.record.draftChars} 字，` +
    `公开正文 ${result.projection.chars} 字 / 当班上限 ${result.projection.limit} 字`;
  confirmView.textContent = `发布成功：第 ${result.record.revision} 次，公开 ${result.projection.chars} 字 / 上限 ${result.projection.limit} 字`;
  renderRecord();
});

document.querySelector('#limit-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = Number(document.querySelector('#limit-new').value);
  const result = writeLimit(value, '值班登记新的公开字数上限');
  if (!result.ok) {
    status.textContent = result.message;
    return;
  }
  status.textContent = `当班上限已登记为 ${result.limit} 字（之前 ${result.previous} 字）；此后发布与访客投影均以 ${result.limit} 字为准`;
  renderRecord();
});

document.querySelector('#reset').addEventListener('click', () => {
  resetDemo();
  location.reload();
});

document.querySelector('#use-old').addEventListener('click', () => {
  draft.value = OLD_DRAFT;
  writeDraft(OLD_DRAFT);
  openedDraft = OLD_DRAFT;
  status.textContent = `编辑稿已换回六字旧稿「北岭步道开放」；按当班上限核对后发布`;
  previewDraft(OLD_DRAFT);
});

document.querySelector('#use-new').addEventListener('click', () => {
  draft.value = NEW_DRAFT;
  writeDraft(NEW_DRAFT);
  openedDraft = NEW_DRAFT;
  status.textContent = `编辑稿已换为九字新稿「北岭步道关闭 / 请绕行」；后一句可单独省略`;
  previewDraft(NEW_DRAFT);
});

document.querySelector('#handoff').addEventListener('click', () => {
  handoffView.value = handoffUrl('/review.html');
});

refreshLimitChrome();
renderRecord();
openDraft();
