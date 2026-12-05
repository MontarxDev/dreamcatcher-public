import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { MOTION, prefersReducedMotion } from "@/lib/motion";

/**
 * Show `value` immediately, then only publish later changes after `delay`
 * of quiet — so a counter never ticks on each keystroke.
 */
export function useSettledNumber(value: number, delay = MOTION.settle): number {
  const [shown, setShown] = useState(value);
  const ready = useRef(false);
  useEffect(() => {
    if (!ready.current) {
      ready.current = true;
      setShown(value);
      return;
    }
    const t = window.setTimeout(() => setShown(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return shown;
}

/** Tabular number that slides once when the settled value changes. */
export function CalmCount({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const shown = useSettledNumber(value);
  const [tick, setTick] = useState(false);
  const skip = useRef(true);
  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      return;
    }
    if (prefersReducedMotion()) return;
    setTick(true);
    const t = window.setTimeout(() => setTick(false), MOTION.fast);
    return () => window.clearTimeout(t);
  }, [shown]);
  return (
    <span className={cn("dc-nums inline-block", tick && "dc-num-tick", className)}>
      {shown.toLocaleString("en-US")}
    </span>
  );
}
