import { useEffect, useRef, useState } from "react";

export const REPO = "https://github.com/arjunkshah12345-hash/mailroom";

/** Adds `.in` to every `.reveal` element as it scrolls into view. */
export function useRevealAll() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/** True once the element has been on screen. */
export function useInView<T extends Element>(margin = "0px") {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { rootMargin: margin });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [margin]);
  return [ref, seen] as const;
}

/** Steps a counter forward on an interval while `active`. */
export function useTicker(active: boolean, ms: number, max: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((v) => (v + 1) % max), ms);
    return () => clearInterval(id);
  }, [active, ms, max]);
  return n;
}

export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy(text: string) {
      void navigator.clipboard?.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1400);
    },
  };
}
