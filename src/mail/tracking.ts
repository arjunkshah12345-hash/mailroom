import type { Database } from "bun:sqlite";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getSetting, setSetting } from "../db";

export function trackingSecret(db: Database): string {
  let s = getSetting(db, "tracking_secret");
  if (!s) {
    s = randomBytes(32).toString("hex");
    setSetting(db, "tracking_secret", s);
  }
  return s;
}

export function sig(secret: string, ...parts: string[]) {
  return createHmac("sha256", secret).update(parts.join("\n")).digest("base64url").slice(0, 22);
}

export function checkSig(secret: string, given: string, ...parts: string[]) {
  const want = Buffer.from(sig(secret, ...parts));
  const got = Buffer.from(given);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Rewrites http(s) links to go through the click tracker. Leaves mailto:, anchors and unsubscribe links alone. */
export function addClickTracking(html: string, base: string, emailId: string, secret: string) {
  return html.replace(/(<a\b[^>]*?\bhref\s*=\s*)(["'])(https?:\/\/[^"']+)\2/gi, (whole, pre: string, q: string, url: string) => {
    if (/unsubscribe/i.test(url)) return whole;
    const decoded = url.replaceAll("&amp;", "&");
    const tracked = `${base}/t/c/${emailId}?u=${encodeURIComponent(decoded)}&s=${sig(secret, emailId, decoded)}`;
    return `${pre}${q}${tracked.replaceAll("&", "&amp;")}${q}`;
  });
}

export function addOpenPixel(html: string, base: string, emailId: string, secret: string) {
  const img = `<img src="${base}/t/o/${emailId}/${sig(secret, emailId)}.gif" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${img}</body>`) : html + img;
}
