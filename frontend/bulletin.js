// 把编辑稿渲染成“已发布简报”：先做公开投影，再落地到 DOM。
// 编辑区配图说明不计数、不下发；正文超出当班上限时只整段省略明确可单独省略的段落，
// 仍超限则渲染阻断态，绝不下发超过上限的正文。
import { projectBulletin } from './bulletin-engine.mjs';
import { readLimit } from './bulletin-store.mjs';

export function renderBulletin(article, text, limit = readLimit()) {
  const projection = projectBulletin(text, limit);
  article.setAttribute('data-chars', String(projection.chars));
  article.setAttribute('data-limit', String(projection.limit));
  article.setAttribute('data-fits', String(projection.fits));
  article.setAttribute('data-editor-only-chars', String(projection.editorOnlyChars));
  if (!projection.fits) {
    article.setAttribute('data-blocked', 'true');
    article.innerHTML = '<p data-blocked="true">公开正文超出当班上限，不能展示</p>';
  } else {
    article.removeAttribute('data-blocked');
    article.innerHTML = projection.html;
  }
  return projection;
}

export { projectBulletin };
