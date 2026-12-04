// src/components/dinner/Countdown.js
// "2 days, 4 hours left." The absolute deadline (in the event's timezone) is
// always rendered by the server; the relative part only appears after mount,
// so server and client HTML match and a page left open keeps counting.

import { useEffect, useState } from 'react';
import { formatDateTime, timeLeft } from './format';

export default function Countdown({ iso, timeZone, closedText = 'The deadline has passed.' }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const left = now === null ? null : timeLeft(iso, now);
  return (
    <p className="dn-countdown">
      <span className="dn-countdown-abs">By {formatDateTime(iso, timeZone)}</span>
      {left !== null && <span className="dn-countdown-rel">{left ? `${left} left` : closedText}</span>}
    </p>
  );
}
