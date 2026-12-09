// 前台现场指引：启动时读取公告栏的公告响应（同一办件的正式发布结果），
// 只按实际读到的正式正文办理；读不到或超限阻断时不制作指引。
import { currentCase, readClosure, serveRecord, writeClosure, writeFrontdesk } from './bulletin-store.mjs';

const current = currentCase();
const notice = document.querySelector('#notice');
const ack = document.querySelector('#ack');

const served = current.record ? serveRecord(current.record, current.limit) : null;
const display = served?.projection ?? null;
const readable = Boolean(display) && !served.blocked;
const text = readable ? display.text : '';
const closure = current.closure ?? readClosure();

// 公告栏实际读到的正式正文才是指引依据。
const readsClosed = readable && text.includes('北岭步道关闭');
const readsOpen = readable && text.includes('北岭步道开放');

const fill = (testid, value) => {
  const el = document.querySelector(`[data-testid="${testid}"]`);
  if (el) el.textContent = value;
};

let adopted = null;

if (!current.record || (display && served.blocked)) {
  notice.dataset.state = 'blocked';
  notice.textContent = '公告栏当前没有可读的正式正文，前台不制作发布指引';
} else if (readsClosed) {
  adopted = {
    kind: 'closed',
    notice: '北岭步道关闭，请绕行。',
    announcementText: text,
    chars: display.chars,
    limit: display.limit,
    revision: current.record.revision,
  };
  notice.dataset.state = 'closed';
  notice.textContent = `按关闭办理：${adopted.notice}`;
} else if (readsOpen) {
  // 公告仍显示开放：关闭登记保持待处置，不能在前台作为已发布指引。
  notice.dataset.state = 'pending';
  notice.textContent =
    '公告栏仍显示“北岭步道开放”，原关闭登记仍是待处置稿，不能在前台作为已发布指引';
} else {
  notice.dataset.state = 'unknown';
  notice.textContent = '公告栏正文没有可办理的现场指引';
}

fill('frontdesk-announcement', readable ? text : '（公告栏正文不可读）');
fill('frontdesk-adopted', adopted ? adopted.notice : '未采用任何提醒（关闭登记仍待处置）');
fill('frontdesk-closure-status', adopted ? closure.status : '待处置稿');
fill(
  'frontdesk-limit',
  display && !served?.blocked ? `公开 ${display.chars} 字 / 当班上限 ${display.limit} 字` : '—',
);

ack.disabled = !adopted;
ack.addEventListener('click', () => {
  if (!adopted) return;
  if (current.source === 'local') {
    closure.status = '已按公告办理';
    closure.processedAt = new Date().toISOString();
    closure.adoptedNotice = adopted.notice;
    writeClosure(closure);
    writeFrontdesk({
      caseId: current.record.caseId,
      revision: adopted.revision,
      kind: adopted.kind,
      notice: adopted.notice,
      announcementText: adopted.announcementText,
      chars: adopted.chars,
      limit: adopted.limit,
      acknowledgedAt: new Date().toISOString(),
      closureStatus: closure.status,
    });
  }
  notice.textContent = `已登记按“${adopted.notice}”办理（第 ${adopted.revision} 次发布）`;
  notice.dataset.state = 'acknowledged';
  fill('frontdesk-closure-status', '已按公告办理');
});

window.__frontdesk = {
  state: notice.dataset.state,
  adopted,
  announcementText: readable ? text : null,
  closureStatus: adopted ? closure.status : '待处置稿',
  limit: display?.limit ?? null,
  chars: display?.chars ?? null,
};
