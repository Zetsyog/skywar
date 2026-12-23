import { useEffect, useState } from "react";

/** The wall clock, updated every second, or every `intervalMs` */
export function useClock(intervalMs = 1000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => {
            setNow(Date.now());
        }, intervalMs);
        return () => {
            clearInterval(timer);
        };
    }, [intervalMs]);
    return now;
}
