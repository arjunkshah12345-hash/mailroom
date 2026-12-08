import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const RULES: [RegExp, string][] = [
  [/^(\/\/.*|#.*)/, "text-ascii-comment"],
  [/^("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/, "text-[#ffb27a]"],
  [/^\b(import|from|const|await|new|export|async|function|return|if|curl|bun|git|cd|docker|compose|up)\b/, "text-signal-2"],
  [/^\b(true|false|null|\d+)\b/, "text-[#7fd6c2]"],
  [/^(-[A-Za-z-]+)/, "text-[#7fd6c2]"],
  [/^([A-Z_]{3,}(?==))/, "text-signal"],
];

function highlightLine(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = line;
  let plain = "";
  let k = 0;
  while (rest.length) {
    let hit = false;
    for (const [re, cls] of RULES) {
      const m = rest.match(re);
      if (m) {
        if (plain) out.push(plain), (plain = "");
        out.push(
          <span key={k++} className={cls}>
            {m[0]}
          </span>,
        );
        rest = rest.slice(m[0].length);
        hit = true;
        break;
      }
    }
    if (!hit) {
      plain += rest[0];
      rest = rest.slice(1);
    }
  }
  if (plain) out.push(plain);
  return out;
}

export function Code({ code, className, diff = false }: { code: string; className?: string; diff?: boolean }) {
  return (
    <pre className={cn("overflow-x-auto font-mono text-[13px] leading-[1.75] text-foreground/90", className)}>
      {code.split("\n").map((line, i) => {
        const sign = diff ? line[0] : "";
        const body = diff ? line.slice(1) : line;
        return (
          <div
            key={i}
            className={cn(
              "px-5",
              sign === "+" && "bg-signal/10 shadow-[inset_2px_0_0_var(--signal)]",
              sign === "-" && "bg-white/[0.03] text-foreground/40 line-through decoration-white/20",
            )}
          >
            {diff && <span className="mr-3 select-none text-ascii-comment">{sign === " " ? " " : sign}</span>}
            {highlightLine(body) }
            {body === "" && " "}
          </div>
        );
      })}
    </pre>
  );
}
