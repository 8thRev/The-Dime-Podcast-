// src/components/dinner/EventFacts.js
// A label/value list for event and venue facts. Rows with no value are
// dropped rather than rendered as a blank.

export default function EventFacts({ items, className = '' }) {
  const rows = items.filter(([, value]) => value !== null && value !== undefined && value !== '' && value !== false);
  if (rows.length === 0) return null;
  return (
    <dl className={`dn-facts ${className}`.trim()}>
      {rows.map(([label, value]) => (
        <div key={label} className="dn-fact">
          <dt className="eyebrow">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
