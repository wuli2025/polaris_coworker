import { renderMd } from '../core/md';
// The existing renderer keeps its API and path recognition. Only its DOM sink is hardened.
const allowed = new Set('P BR HR H1 H2 H3 H4 H5 H6 STRONG EM DEL S CODE PRE BLOCKQUOTE UL OL LI TABLE THEAD TBODY TR TH TD A IMG DETAILS SUMMARY SPAN DIV INPUT'.split(' '));
const discard = new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM TEMPLATE LINK META BASE'.split(' '));
const cache = new Map<string, string>();
export function safeMarkdown(source: string): string {
  const cached = cache.get(source); if (cached !== undefined) return cached;
  const doc = new DOMParser().parseFromString(renderMd(source), 'text/html');
  function clean(parent: Element) {
    for (const el of Array.from(parent.children)) {
      if (discard.has(el.tagName)) { el.remove(); continue; }
      clean(el);
      if (!allowed.has(el.tagName)) { el.replaceWith(...Array.from(el.childNodes)); continue; }
      const href = el.getAttribute('href'), src = el.getAttribute('src'), path = el.getAttribute('data-path');
      const checked = el.hasAttribute('checked');
      for (const a of Array.from(el.attributes)) el.removeAttribute(a.name);
      if (el.tagName === 'A') {
        if (path && !/^(?:javascript|data|vbscript):/i.test(path)) { el.setAttribute('data-path', path); el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); }
        else if (href && /^(https?:\/\/|mailto:|tel:|#)/i.test(href)) { el.setAttribute('href', href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      }
      if (el.tagName === 'IMG') {
        if (src && /^https?:\/\//i.test(src)) { el.setAttribute('src', src); el.setAttribute('loading', 'lazy'); el.setAttribute('referrerpolicy', 'no-referrer'); el.setAttribute('alt', '图片'); }
        else el.remove();
      }
      if (el.tagName === 'INPUT') { el.setAttribute('type', 'checkbox'); el.setAttribute('disabled', ''); if (checked) el.setAttribute('checked', ''); }
    }
  }
  clean(doc.body);
  const html = doc.body.innerHTML;
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  cache.set(source, html); return html;
}
/** Only explicitly delimited, host-provided thinking text is collapsible; never infer it. */
export function splitReasoning(text: string): { body: string; reasoning: string } {
  let reasoning = '';
  const body = text.replace(/<think>([\s\S]*?)(?:<\/think>|$)/gi, (_all, part: string) => { reasoning += part; return ''; });
  return { body, reasoning: reasoning.trim() };
}
