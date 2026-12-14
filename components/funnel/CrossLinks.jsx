import React from 'react';
import Link from 'next/link';

export default function CrossLinks({ title, links = [] }) {
  if (!Array.isArray(links) || links.length === 0) return null;

  return (
    <nav
      aria-label={title}
      style={{
        marginTop: '1.75rem',
        paddingTop: '1.25rem',
        borderTop: '1px solid var(--border-crisp)',
      }}
    >
      <p
        style={{
          fontSize: '0.78rem',
          fontWeight: 700,
          color: 'var(--text-secondary)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginBottom: '0.7rem',
        }}
      >
        {title}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
        {links.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.38rem 0.72rem',
              borderRadius: '999px',
              border: '1px solid var(--border-crisp)',
              background: 'var(--surface-elevated)',
              fontSize: '0.82rem',
              color: 'var(--text-primary)',
            }}
          >
            <span>{item.label}</span>
            {item.meta ? (
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>
                ({item.meta})
              </span>
            ) : null}
          </Link>
        ))}
      </div>
    </nav>
  );
}
