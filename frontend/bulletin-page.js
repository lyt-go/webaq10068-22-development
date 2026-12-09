// 公告栏：接班人/值班人从这里读取正式发布结果。
import { currentCase, serveRecord } from './bulletin-store.mjs';

const current = currentCase();
const article = document.querySelector('#bulletin');
const meta = document.querySelector('#meta');
const blocked = document.querySelector('#blocked');
const source = document.querySelector('#source');

source.textContent = current.source === 'handoff' ? '读取来源：交接链接中的同一办件' : '读取来源：本浏览器已发布办件';

if (!current.record) {
  article.innerHTML = '<p data-testid="published-empty">暂无正式发布的公告</p>';
  article.setAttribute('data-testid', 'bulletin');
  article.setAttribute('data-empty', 'true');
  meta.textContent = '';
} else {
  const served = serveRecord(current.record, current.limit);
  const display = served.projection;
  const record = current.record;
  article.setAttribute('data-revision', String(record.revision));
  article.setAttribute('data-chars', String(display.chars));
  article.setAttribute('data-limit', String(display.limit));
  article.setAttribute('data-fits', String(display.chars <= display.limit));
  article.setAttribute('data-blocked', String(served.blocked));
  article.setAttribute('data-testid', 'bulletin');

  if (served.blocked) {
    article.innerHTML = '<p data-blocked="true">当前上限下没有可展示的正式正文</p>';
    blocked.hidden = false;
    blocked.textContent = `已阻断：公开正文 ${display.chars} 字超过当前当班上限 ${display.limit} 字，访客不会收到这段正文`;
  } else {
    article.innerHTML = display.html;
  }

  meta.textContent =
    `第 ${record.revision} 次正式发布 · 公开 ${display.chars} 字 / 当班上限 ${display.limit} 字` +
    (display.omitted?.length ? ` · 已整段省略 ${display.omitted.map((item) => `「${item.text}」`).join('、')}` : '') +
    ` · 原稿全文 ${record.draftChars} 字`;
}

// 供自动化核对读取：公告响应（与访客收到的内容一致）。
window.__bulletinResponse = current.record
  ? serveRecord(current.record, current.limit)
  : { exists: false, blocked: false, projection: null };
