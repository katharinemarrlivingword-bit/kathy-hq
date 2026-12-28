/* Lightweight, locally evaluated Tiny workflows. No external services. */
(() => {
  const dueOrder = (entries, dueKey) => [...entries].sort(([aid,a],[bid,b]) =>
    (dueKey(a.inboxDue) || '9999-12-31').localeCompare(dueKey(b.inboxDue) || '9999-12-31') ||
    (a.edited || 0)-(b.edited || 0) || aid.localeCompare(bid));
  const splitDump = text => String(text).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const formatClock = seconds => String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  Object.defineProperty(globalThis,'TinyRules',{value:Object.freeze({dueOrder,splitDump,formatClock}),configurable:true});
})();
