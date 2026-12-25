import { useEffect, useState } from 'react';

/** O instante atual, reavaliado a cada [intervalMs]: para "toca em 25 min" não envelhecer. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
