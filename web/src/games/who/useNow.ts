import { useEffect, useState } from 'react';
import { serverNow } from '../../room/clock';

/** The server's time, four times a second: buttons that come and go, and the countdown. */
export function useNow(): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}
