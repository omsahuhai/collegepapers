import React from 'react';

export default function AdminSectionSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading admin view" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div className="skeleton-line" style={{ width: '130px', height: '12px', marginBottom: '0.5rem' }} />
          <div className="skeleton-line" style={{ width: '240px', height: '26px' }} />
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <div className="skeleton-line" style={{ width: '96px', height: '34px' }} />
          <div className="skeleton-line" style={{ width: '96px', height: '34px' }} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="skeleton-card" style={{ height: '104px' }} />
        ))}
      </div>
      <div className="skeleton-card" style={{ height: '240px' }} />
    </div>
  );
}
