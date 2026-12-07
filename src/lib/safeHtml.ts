const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * FAQ answers are edited in the admin dashboard and shown as HTML. Keep only
 * <a href> to site paths, https or mailto, plus <b>/<strong>/<i>/<em>/<br>;
 * every other tag and attribute is dropped.
 */
export function safeHtml(input: string): string {
  return String(input ?? "").replace(/<[^>]*>?/g, (tag) => {
    const close = /^<\s*\//.test(tag);
    const name = (/^<\s*\/?\s*([a-zA-Z]+)/.exec(tag)?.[1] || "").toLowerCase();
    if (["b", "strong", "i", "em"].includes(name)) return close ? `</${name}>` : `<${name}>`;
    if (name === "br") return "<br>";
    if (name === "a") {
      if (close) return "</a>";
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const h = (href?.[1] ?? href?.[2] ?? href?.[3] ?? "").trim();
      if (/^(\/(?!\/)|https:\/\/|mailto:)/i.test(h)) {
        const ext = /^https:/i.test(h) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeAttr(h)}"${ext}>`;
      }
      return "<a>";
    }
    return "";
  });
}
