// src/components/dinner/StatusPill.js
// A short status label. Colour is never the only signal: the text says it.

export default function StatusPill({ tone = 'neutral', children }) {
  return <span className={`dn-pill dn-pill--${tone}`}>{children}</span>;
}
