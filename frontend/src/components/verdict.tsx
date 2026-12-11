import { CircleAlert, CircleCheck, Hand, Info, OctagonX } from "lucide-react";
import { statusTone } from "@/lib/events";
import { cn } from "@/lib/utils";

const TONE: Record<string, { className: string; Icon: typeof CircleCheck }> = {
  blocked: { className: "bg-verdict-block-soft text-verdict-block", Icon: OctagonX },
  review: { className: "bg-verdict-ask-soft text-verdict-ask", Icon: Hand },
  guidance: { className: "bg-verdict-guide-soft text-verdict-guide", Icon: Info },
  allowed: { className: "bg-verdict-ok-soft text-verdict-ok", Icon: CircleCheck },
};

/** A verdict with its colour and icon; the text always says it, so colour is never the only signal. */
export function VerdictBadge({ status, className }: { status: string; className?: string }) {
  const tone = TONE[statusTone(status)] ?? { className: TONE.allowed.className, Icon: CircleAlert };
  const { Icon } = tone;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tone.className,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {status}
    </span>
  );
}
