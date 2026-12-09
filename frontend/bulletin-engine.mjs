/**
 * 公告公开投影引擎（浏览器与 dev server 共用，不依赖 DOM）。
 *
 * 规则：
 *  1. 只允许已经获准的排版：P / EM / STRONG / BR；其余标签只保留其公开子内容。
 *  2. 标注为编辑区的配图说明（figcaption、data-editor-only、editor-caption 等）
 *     整段剔除：既不占公开字数，也不进入访客公告响应。
 *  3. 公开字数按当班已经生效的上限计算；超限时只允许整段省略明确标为
 *     “可单独省略”的段落，绝不截断已获准的正文。
 */

export const ALLOWED_TAGS = ['P', 'EM', 'STRONG', 'BR'];
const ALLOWED = new Set(ALLOWED_TAGS);
const VOID_TAGS = new Set(['BR', 'IMG', 'HR', 'WBR']);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE']);

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text) {
  return text.replace(/&(#x?[0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]*);/g, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (Number.isFinite(code)) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseAttrs(raw) {
  const attrs = Object.create(null);
  const pattern = /([A-Za-z_:][A-Za-z0-9_:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match;
  while ((match = pattern.exec(raw))) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = decodeEntities(value);
  }
  return attrs;
}

function tokenize(html) {
  const tokens = [];
  let index = 0;
  while (index < html.length) {
    const lt = html.indexOf('<', index);
    if (lt < 0) {
      tokens.push({ type: 'text', text: html.slice(index) });
      break;
    }
    if (lt > index) tokens.push({ type: 'text', text: html.slice(index, lt) });
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      index = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt + 2);
      index = end < 0 ? html.length : end + 1;
      continue;
    }
    let cursor = lt + 1;
    let quote = null;
    while (cursor < html.length) {
      const char = html[cursor];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
      cursor += 1;
    }
    if (cursor >= html.length) {
      tokens.push({ type: 'text', text: html.slice(lt) });
      break;
    }
    const raw = html.slice(lt + 1, cursor);
    index = cursor + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().split(/[\s/]/)[0].toLowerCase();
      if (name) tokens.push({ type: 'close', name });
      continue;
    }
    const selfClosing = /\/\s*$/.test(raw);
    const body = selfClosing ? raw.replace(/\/\s*$/, '') : raw;
    const match = body.match(/^([A-Za-z][A-Za-z0-9-]*)\s*([\s\S]*)$/);
    if (!match) continue;
    tokens.push({
      type: 'open',
      name: match[1].toLowerCase(),
      attrs: parseAttrs(match[2]),
      selfClosing,
    });
  }
  return tokens;
}

function makeNode(name, attrs, children, parent) {
  return { type: 'element', name, attrs: attrs ?? Object.create(null), children, parent };
}

function buildTree(tokens) {
  const root = { type: 'root', name: '#root', attrs: Object.create(null), children: [], parent: null };
  const stack = [root];
  for (const token of tokens) {
    const parent = stack[stack.length - 1];
    if (token.type === 'text') {
      if (token.text) {
        parent.children.push({ type: 'text', text: decodeEntities(token.text), parent });
      }
      continue;
    }
    if (token.type === 'open') {
      // 浏览器把 <p> 的下一个 <p> 视作隐式闭合，这里保持同样的段落边界。
      if (token.name === 'p') {
        while (stack.length > 1 && stack[stack.length - 1].name === 'p') stack.pop();
      }
      const target = stack[stack.length - 1];
      const node = makeNode(token.name, token.attrs, [], target);
      target.children.push(node);
      if (!token.selfClosing && !VOID_TAGS.has(token.name.toUpperCase())) stack.push(node);
      continue;
    }
    let depth = stack.length - 1;
    while (depth > 0 && stack[depth].name !== token.name) depth -= 1;
    if (depth > 0) stack.length = depth;
  }
  return root;
}

function attr(node, name) {
  return node.attrs?.[name] ?? '';
}

function hasAttr(node, name) {
  return Object.prototype.hasOwnProperty.call(node.attrs ?? {}, name);
}

function truthyAttr(node, name) {
  if (!hasAttr(node, name)) return false;
  const value = String(attr(node, name)).trim().toLowerCase();
  return value !== 'false' && value !== '0' && value !== 'no';
}

function anyTruthy(node, names) {
  return names.some((name) => truthyAttr(node, name));
}

/** 标注为编辑区 / 配图说明的节点：整段剔除，不计数、不下发。 */
export function isEditorOnlyNode(node) {
  if (node.type !== 'element') return false;
  const name = node.name.toUpperCase();
  if (name === 'FIGCAPTION' || name === 'CAPTION') return true;
  if (anyTruthy(node, ['data-editor-only', 'data-editor', 'data-private', 'data-internal'])) return true;

  const role = `${attr(node, 'data-role')} ${attr(node, 'data-kind')} ${attr(node, 'data-section')}`.toLowerCase();
  if (/caption|editor|internal|private|说明|编辑/.test(role)) return true;

  const audience = `${attr(node, 'data-audience')} ${attr(node, 'data-visibility')} ${attr(node, 'data-publish')}`.toLowerCase();
  if (/editor|internal|private|编辑/.test(audience)) return true;

  const classes = attr(node, 'class').toLowerCase();
  return /editor-only|editor-note|editor-caption|figure-caption|image-caption|caption|编辑|说明/.test(classes);
}

/** 明确标为“可单独省略”的段落（或内联片段）。 */
export function isOptionalNode(node) {
  if (node.type !== 'element') return false;
  if (anyTruthy(node, ['data-optional', 'data-omittable', 'data-can-omit', 'data-omit'])) return true;
  const flags = `${attr(node, 'data-publish')} ${attr(node, 'data-role')} ${attr(node, 'data-kind')}`.toLowerCase();
  if (/optional|omittable|可省略/.test(flags)) return true;
  return /optional|omittable|可省略/.test(attr(node, 'class').toLowerCase());
}

/**
 * 把编辑稿树转成公开渲染树。
 * 编辑区节点整棵剪掉；白名单外的标签只保留公开子内容。
 */
function buildRenderable(node) {
  if (node.type === 'text') return [{ type: 'text', text: node.text }];
  if (node.type === 'element') {
    if (isEditorOnlyNode(node) || SKIP_TAGS.has(node.name.toUpperCase())) return [];
    const name = node.name.toUpperCase();
    const optional = isOptionalNode(node);
    if (name === 'BR') return [{ type: 'element', name: 'BR', optional, children: [] }];
    const children = [];
    for (const child of node.children) children.push(...buildRenderable(child));
    if (!ALLOWED.has(name)) {
      if (optional) return [{ type: 'group', name: 'GROUP', optional: true, children }];
      return children;
    }
    if (!children.length) return [];
    return [{ type: 'element', name, optional, children }];
  }
  const children = [];
  for (const child of node.children) children.push(...buildRenderable(child));
  return children;
}

function assignParents(nodes, parent) {
  for (const node of nodes) {
    node.parent = parent;
    if (node.type !== 'text' && node.children) assignParents(node.children, node);
  }
  return nodes;
}

function collectText(node) {
  if (node.type === 'text') return node.text;
  if (node.type === 'element' && node.name === 'BR') return '';
  return node.children.map(collectText).join('');
}

function pruneEmpty(nodes) {
  const result = [];
  for (const node of nodes) {
    if (node.type === 'element' && node.name !== 'BR') {
      node.children = pruneEmpty(node.children);
      if (!node.children.length) continue;
    }
    result.push(node);
  }
  return result;
}

function collectOptionalNodes(nodes, out = []) {
  for (const node of nodes) {
    if (node.optional) out.push(node);
    else if (node.type !== 'text' && node.children) collectOptionalNodes(node.children, out);
  }
  return out;
}

function removeNode(node) {
  if (!node.parent) return false;
  const index = node.parent.children.indexOf(node);
  if (index < 0) return false;
  node.parent.children.splice(index, 1);
  return true;
}

function serialize(nodes, withNewlines) {
  let html = '';
  let text = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      html += escapeHtml(node.text);
      text += node.text;
      continue;
    }
    if (node.type === 'element' && node.name === 'BR') {
      html += '<br>';
      if (withNewlines) text += '\n';
      continue;
    }
    const tag = node.type === 'element' ? node.name.toLowerCase() : null;
    if (tag) html += `<${tag}>`;
    const inner = serialize(node.children, withNewlines);
    html += inner.html;
    text += inner.text;
    if (tag) html += `</${tag}>`;
    if (tag === 'p' && withNewlines && text && !text.endsWith('\n')) text += '\n';
  }
  return { html, text };
}

/** 公开字数：只数正文，去掉空白；标签与换行不占字。 */
export function countChars(text) {
  return Array.from(String(text ?? '').replace(/\s/g, '')).length;
}

/** 收集所有编辑区节点的说明文字，用于“编辑稿 vs 公告响应”对照。 */
export function collectEditorOnly(root) {
  const items = [];
  function walk(node) {
    if (node.type === 'element') {
      if (isEditorOnlyNode(node) || SKIP_TAGS.has(node.name.toUpperCase())) {
        const text = collectText(node).replace(/\s+/g, ' ').trim();
        if (text) items.push({ tag: node.name.toUpperCase(), text, chars: countChars(text) });
        return;
      }
      for (const child of node.children) walk(child);
      return;
    }
    if (node.type === 'root') for (const child of node.children) walk(child);
  }
  walk(root);
  return items;
}

/** 原稿全文（包含编辑区说明，供核对使用）。 */
export function fullText(html) {
  const tree = buildTree(tokenize(String(html ?? '')));
  const text = serialize(
    [{ type: 'group', name: 'GROUP', optional: false, children: tree.children }],
    true,
  ).text;
  return text.replace(/\n{2,}/g, '\n').trim();
}

/**
 * 生成公告公开投影。
 * @param {string} html 编辑稿全文（可含编辑区配图说明、可省略段落）
 * @param {number} limit 当班已经生效的公开字数上限
 * @param {{omitOptional?: boolean}} options
 */
export function projectBulletin(html, limit, options = {}) {
  const omitOptional = options.omitOptional !== false;
  const rawLimit = limit === null || limit === undefined ? Infinity : Number(limit);
  const max = Number.isFinite(rawLimit) ? Math.max(0, Math.floor(rawLimit)) : Infinity;

  const tree = buildTree(tokenize(String(html ?? '')));
  const editorOnly = collectEditorOnly(tree);
  const root = { type: 'root', name: '#root', attrs: Object.create(null), children: [], parent: null };
  root.children = pruneEmpty(buildRenderable(tree));
  assignParents(root.children, root);

  const render = () => serialize(pruneEmpty(root.children), true);
  const initial = render();
  const fullChars = countChars(initial.text);
  const omitted = [];

  if (fullChars > max && omitOptional) {
    // 只整段省略明确标注的段落；从后往前，绝不切已获准的正文。
    let optionalNodes = collectOptionalNodes(root.children);
    let chars = fullChars;
    while (chars > max && optionalNodes.length) {
      const candidate = optionalNodes.pop();
      if (!candidate.parent) continue;
      const candidateText = collectText(candidate).replace(/\s+/g, ' ').trim();
      if (!candidateText) continue;
      if (!removeNode(candidate)) continue;
      omitted.unshift({ text: candidateText, chars: countChars(candidateText) });
      root.children = pruneEmpty(root.children);
      assignParents(root.children, root);
      chars = countChars(render().text);
      optionalNodes = collectOptionalNodes(root.children);
    }
  }

  const rendered = render();
  const chars = countChars(rendered.text);
  return {
    html: rendered.html,
    text: rendered.text.replace(/\n+/g, '\n').trim(),
    chars,
    fullChars,
    limit: max,
    fits: chars <= max,
    omitted,
    omittedChars: omitted.reduce((sum, item) => sum + item.chars, 0),
    editorOnly,
    editorOnlyChars: editorOnly.reduce((sum, item) => sum + item.chars, 0),
    editorOnlyExcluded: editorOnly.map((item) => item.text),
  };
}

/** 访客 DOM 快照（可直接对照编辑稿与公告响应）。 */
export function visitorDom(projection, articleId = 'visitor-bulletin') {
  return (
    `<article id="${articleId}" aria-label="访客公告"` +
    ` data-chars="${projection.chars}" data-limit="${projection.limit}"` +
    ` data-fits="${projection.fits}">${projection.html}</article>`
  );
}
