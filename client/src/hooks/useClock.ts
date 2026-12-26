import { useEffect, useState } from "react";

/** The wall clock, updated every second, or every `intervalMs`, while `running` */
export function useClock(intervalMs = 1000, running = true): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => {
            setNow(Date.now());
        }, intervalMs);
        return () => {
            clearInterval(timer);
        };
    }, [intervalMs, running]);
    return now;
}
