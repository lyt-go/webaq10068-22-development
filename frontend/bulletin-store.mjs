// 公告办件的本地持久化：编辑稿、正式发布结果、当班公开字数上限、关闭登记、前台采用记录。
// 所有页面共用同一个 localStorage 命名空间；跨浏览器核对走 #case= 交接包。
import { countChars, fullText, projectBulletin } from './bulletin-engine.mjs';

export const KEYS = {
  draft: 'field-bulletin',
  limit: 'field-bulletin:limit',
  limitHistory: 'field-bulletin:limit-history',
  record: 'field-bulletin:broadcast',
  closure: 'field-bulletin:closure',
  frontdesk: 'field-bulletin:frontdesk',
};

export const CASE_ID = '北岭步道-20261209';

// 旧稿：公开正文 6 字，配图说明标为编辑区（不计数、不下发）。
export const OLD_DRAFT =
  '<p>北岭步道开放</p>' +
  '<figcaption data-editor-only>配图说明：步道入口，仅编辑可见</figcaption>';

// 新稿：已核准 9 字，分为 6 字的「北岭步道关闭」和 3 字的「请绕行」，后一句可单独省略。
export const NEW_DRAFT =
  '<p>北岭步道关闭</p>' +
  '<p data-optional>请绕行</p>' +
  '<figcaption data-editor-only>配图说明：施工围挡，仅编辑可见</figcaption>';

export const INITIAL_LIMIT = 8;
export const ORIGINAL_LIMIT = 12;

function hasStorage() {
  return typeof window !== 'undefined' && Boolean(window.localStorage);
}

function readRaw(key) {
  if (!hasStorage()) return null;
  return window.localStorage.getItem(key);
}

function readJson(key) {
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  if (hasStorage()) window.localStorage.setItem(key, JSON.stringify(value));
}

function isoAt(offsetMs) {
  return new Date(Date.now() + offsetMs).toISOString();
}

export function publicProjection(projection) {
  return {
    html: projection.html,
    text: projection.text,
    chars: projection.chars,
    fullChars: projection.fullChars,
    limit: projection.limit,
    fits: projection.fits,
    omitted: projection.omitted,
    omittedChars: projection.omittedChars,
    editorOnly: projection.editorOnly,
    editorOnlyChars: projection.editorOnlyChars,
    editorOnlyExcluded: projection.editorOnlyExcluded,
  };
}

/** 首次打开的示例：旧公告 6 字正式发布（当时上限 12），当班上限已收紧为 8，关闭登记待处置。 */
export function ensureSeed() {
  if (!hasStorage()) return;
  if (readRaw(KEYS.limit) === null) {
    window.localStorage.setItem(KEYS.limit, String(INITIAL_LIMIT));
    writeJson(KEYS.limitHistory, [
      { limit: ORIGINAL_LIMIT, at: isoAt(-3 * 24 * 3600 * 1000), note: '原版面公开字数上限' },
      { limit: INITIAL_LIMIT, at: isoAt(-2 * 3600 * 1000), note: '新稿发布前当班收紧' },
    ]);
  }
  if (!readJson(KEYS.record)) {
    const projection = projectBulletin(OLD_DRAFT, ORIGINAL_LIMIT);
    writeJson(KEYS.record, {
      caseId: CASE_ID,
      revision: 1,
      draft: OLD_DRAFT,
      draftFullText: fullText(OLD_DRAFT),
      draftChars: countChars(fullText(OLD_DRAFT)),
      limit: ORIGINAL_LIMIT,
      projection: publicProjection(projection),
      publishedAt: isoAt(-24 * 3600 * 1000),
      openedLimit: null,
      history: [],
    });
  }
  if (readRaw(KEYS.draft) === null) {
    window.localStorage.setItem(KEYS.draft, OLD_DRAFT);
  }
  if (!readJson(KEYS.closure)) {
    writeJson(KEYS.closure, {
      id: 'closure-1',
      text: '北岭步道关闭',
      status: '待处置稿',
      source: '接班编辑在另一处核准的九字新稿（后一句已标可单独省略）',
      updatedAt: isoAt(-60 * 60 * 1000),
    });
  }
}

export function readDraft() {
  ensureSeed();
  return readRaw(KEYS.draft) ?? OLD_DRAFT;
}

export function writeDraft(draft) {
  ensureSeed();
  if (hasStorage()) window.localStorage.setItem(KEYS.draft, String(draft ?? ''));
}

/** 当班已经生效的公开字数上限。 */
export function readLimit() {
  ensureSeed();
  const value = Number(readRaw(KEYS.limit));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : INITIAL_LIMIT;
}

export function readLimitHistory() {
  ensureSeed();
  const history = readJson(KEYS.limitHistory);
  return Array.isArray(history) ? history : [];
}

/** 值班登记新的公开字数上限：只影响此后的发布与访客投影，不回写已发布结果。 */
export function writeLimit(limit, note = '当班登记') {
  ensureSeed();
  const next = Math.floor(Number(limit));
  if (!Number.isFinite(next) || next <= 0) {
    return { ok: false, message: '公开字数上限应为正整数' };
  }
  const previous = readLimit();
  if (hasStorage()) window.localStorage.setItem(KEYS.limit, String(next));
  if (previous !== next) {
    const history = readLimitHistory();
    history.push({ limit: next, from: previous, at: new Date().toISOString(), note });
    writeJson(KEYS.limitHistory, history);
  }
  return { ok: true, limit: next, previous };
}

export function readRecord() {
  ensureSeed();
  return readJson(KEYS.record);
}

export function readHistory() {
  const record = readRecord();
  return Array.isArray(record?.history) ? record.history : [];
}

/**
 * 一条发布记录在当前当班上限下可展示的公开结果。
 * 已发布记录的正文超出当前上限时，重新裁剪/阻断，绝不下发超限正文。
 */
export function serveRecord(record, limit = readLimit()) {
  if (!record) {
    return { exists: false, blocked: false, projection: null, source: 'none', stored: null };
  }
  const stored = record.projection;
  if (stored && record.limit === limit && stored.chars <= limit && stored.fits) {
    return { exists: true, blocked: false, projection: stored, source: 'published', stored };
  }
  const projection = publicProjection(projectBulletin(record.draft, limit));
  if (!projection.fits) {
    return { exists: true, blocked: true, projection, source: 'blocked', stored };
  }
  return { exists: true, blocked: false, projection, source: 'reprojected', stored };
}

/**
 * 正式发布：按当班已经生效的上限投影，并把编辑原稿全文一并留存。
 * 超出上限且没有可整段省略的段落时拒绝发布，绝不截断已获准正文。
 */
export function publishDraft(draft, limit = readLimit(), options = {}) {
  ensureSeed();
  const projection = projectBulletin(draft, limit);
  if (!projection.fits) {
    return {
      ok: false,
      projection: publicProjection(projection),
      message:
        `公开正文 ${projection.chars} 字，超出当班上限 ${limit} 字；` +
        '已获准的正文不能截断，且没有可单独省略的段落，未发布',
    };
  }
  const previous = readRecord();
  const archived = previous
    ? [
        {
          revision: previous.revision,
          draft: previous.draft,
          draftFullText: previous.draftFullText,
          draftChars: previous.draftChars,
          limit: previous.limit,
          projection: previous.projection,
          publishedAt: previous.publishedAt,
        },
        ...(Array.isArray(previous.history) ? previous.history : []),
      ].slice(0, 20)
    : [];
  const record = {
    caseId: previous?.caseId ?? CASE_ID,
    revision: (previous?.revision ?? 0) + 1,
    draft: String(draft ?? ''),
    draftFullText: fullText(draft),
    draftChars: countChars(fullText(draft)),
    limit,
    projection: publicProjection(projection),
    publishedAt: new Date().toISOString(),
    openedLimit: options.openedLimit ?? previous?.limit ?? null,
    history: archived,
  };
  writeJson(KEYS.record, record);
  writeDraft(record.draft);
  return { ok: true, record, projection: record.projection };
}

export function readClosure() {
  ensureSeed();
  return readJson(KEYS.closure) ?? {
    id: 'closure-1',
    text: '北岭步道关闭',
    status: '待处置稿',
    source: '接班编辑在另一处核准的九字新稿',
    updatedAt: null,
  };
}

export function writeClosure(closure) {
  ensureSeed();
  writeJson(KEYS.closure, closure);
}

export function readFrontdesk() {
  ensureSeed();
  return readJson(KEYS.frontdesk);
}

export function writeFrontdesk(value) {
  ensureSeed();
  writeJson(KEYS.frontdesk, value);
}

/** 恢复示例：旧公告 6 字（上限 12 发布）、当班上限 8、关闭登记待处置、前台未采用。 */
export function resetDemo() {
  if (!hasStorage()) return;
  for (const key of Object.values(KEYS)) window.localStorage.removeItem(key);
  ensureSeed();
}

/** 交接包：让另一个浏览器读取同一办件的原稿、发布结果与前台提醒。 */
export function buildHandoff() {
  ensureSeed();
  return {
    v: 1,
    caseId: readRecord()?.caseId ?? CASE_ID,
    exportedAt: new Date().toISOString(),
    limit: readLimit(),
    limitHistory: readLimitHistory(),
    record: readRecord(),
    draft: readDraft(),
    closure: readClosure(),
    frontdesk: readFrontdesk(),
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function encodeHandoff(payload) {
  return bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function decodeHandoff(token) {
  try {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(new TextDecoder().decode(base64ToBytes(padded)));
    return payload && payload.v === 1 ? payload : null;
  } catch {
    return null;
  }
}

/** 页面里读取 #case= 交接包；没有或无效时返回 null，页面照常用本地办件。 */
export function readHandoff() {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const token = params.get('case');
  return token ? decodeHandoff(token) : null;
}

export function handoffUrl(page, payload = buildHandoff()) {
  const url = new URL(page, window.location.href);
  url.hash = `case=${encodeHandoff(payload)}`;
  return url.href;
}

/** 统一读取当前办件：优先生效交接包，否则读本地。 */
export function currentCase() {
  const handoff = readHandoff();
  if (handoff) {
    return {
      source: 'handoff',
      limit: handoff.limit,
      limitHistory: handoff.limitHistory ?? [],
      record: handoff.record,
      draft: handoff.draft,
      closure: handoff.closure,
      frontdesk: handoff.frontdesk,
      payload: handoff,
    };
  }
  return {
    source: 'local',
    limit: readLimit(),
    limitHistory: readLimitHistory(),
    record: readRecord(),
    draft: readDraft(),
    closure: readClosure(),
    frontdesk: readFrontdesk(),
    payload: null,
  };
}
