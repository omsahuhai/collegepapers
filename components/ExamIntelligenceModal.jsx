"use client";

import React, { useState, useEffect } from 'react';
import PassTomorrowModal from './PassTomorrowModal';

export default function ExamIntelligenceModal({ paper, onClose }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [expandedQuestion, setExpandedQuestion] = useState(null);
  const [showPassTomorrow, setShowPassTomorrow] = useState(false);

  const institutionId = paper?.institution_id || '';
  const category = String(paper?.student_category || paper?._category || 'regular').toLowerCase();

  useEffect(() => {
    if (!paper?.id) return;
    async function fetchIntelligence() {
      try {
        const params = new URLSearchParams({
          paper_id: paper.id,
          institution: institutionId,
          category,
        });
        const res = await fetch(`/api/ai/paper-analysis?${params.toString()}`);
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || 'Failed to fetch AI analysis');
        }
        const json = await res.json();
        setData(json);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchIntelligence();
  }, [paper?.id, institutionId, category]);

  if (!paper) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      backdropFilter: 'blur(4px)',
      zIndex: 100000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div style={{
        background: 'var(--surface-card)',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '800px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        border: '1px solid var(--border-crisp)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid var(--border-crisp)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'var(--surface-elevated)'
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <svg width="20" height="20" fill="none" stroke="var(--accent-cyan)" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              AI Exam Intelligence
            </h3>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {paper.subject_name} • {paper.examination_session}
            </p>
          </div>
          <button onClick={onClose} style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            padding: '0.5rem',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '3rem 0', gap: '1rem' }}>
              <div className="spinner" style={{
                width: '40px', height: '40px', border: '3px solid var(--border-highlight)',
                borderTopColor: 'var(--accent-cyan)', borderRadius: '50%', animation: 'spin 1s linear infinite'
              }}></div>
              <p style={{ color: 'var(--text-secondary)' }}>Analyzing paper structure and syllabus mapping...</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : error ? (
            <div style={{ color: 'var(--accent-orange)', textAlign: 'center', padding: '2rem' }}>
              <p>Error: {error}</p>
            </div>
          ) : data && data.ready === false ? (
            <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-secondary)' }}>
              <p style={{ fontSize: '1rem', fontWeight: 500, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
                {data.message || 'Pre-computed AI analysis is not ready for this paper yet.'}
              </p>
              <p style={{ fontSize: '0.85rem', margin: 0 }}>
                Background extraction runs automatically after paper publication. Please check back shortly.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              
              <button 
                onClick={() => setShowPassTomorrow(true)}
                style={{
                  width: '100%', padding: '1.25rem', background: 'linear-gradient(135deg, var(--accent-cyan), var(--accent-primary))',
                  color: '#fff', border: 'none', borderRadius: '12px', fontSize: '1.2rem', fontWeight: 'bold',
                  cursor: 'pointer', boxShadow: '0 4px 15px rgba(42, 161, 152, 0.4)',
                  display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.75rem',
                  transition: 'transform 0.2s, box-shadow 0.2s'
                }}
                onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 6px 20px rgba(42, 161, 152, 0.6)'; }}
                onMouseOut={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 15px rgba(42, 161, 152, 0.4)'; }}
              >
                🚀 Pass Tomorrow&apos;s Exam
              </button>

              {/* Intelligence Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
                <div style={{
                  padding: '1.25rem', background: 'var(--surface-elevated)', borderRadius: '12px',
                  border: '1px solid var(--border-highlight)'
                }}>
                  <h4 style={{ margin: '0 0 1rem 0', fontSize: '0.95rem', color: 'var(--text-secondary)' }}>Syllabus Weightage Heatmap</h4>
                  {Object.entries(data?.intelligence?.syllabus_weightage || {}).map(([unit, rawWeight]) => {
                    const weight = typeof rawWeight === 'object' && rawWeight !== null
                      ? Number(rawWeight.percentage ?? rawWeight.weight ?? 0)
                      : Number(rawWeight || 0);
                    const bounded = Math.max(0, Math.min(100, Number.isFinite(weight) ? weight : 0));
                    return (
                      <div key={unit} style={{ marginBottom: '0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.25rem' }}>
                          <span>{unit}</span>
                          <span style={{ fontWeight: 600, color: 'var(--accent-cyan)' }}>{bounded}%</span>
                        </div>
                        <div style={{ height: '6px', background: 'var(--border-crisp)', borderRadius: '3px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${bounded}%`, background: 'var(--accent-cyan)', borderRadius: '3px' }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{
                  padding: '1.25rem', background: 'var(--surface-elevated)', borderRadius: '12px',
                  border: '1px solid var(--border-crisp)'
                }}>
                  <h4 style={{ margin: '0 0 1rem 0', fontSize: '0.95rem', color: 'var(--text-secondary)' }}>High-Yield Key Topics</h4>
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {Object.entries(data?.intelligence?.topic_frequency || {}).map(([topic, freq], i) => {
                      const count = typeof freq === 'object' && freq !== null
                        ? (freq.question_count ?? freq.count ?? '')
                        : freq;
                      return (
                        <li key={i} style={{ 
                          fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem',
                          background: 'var(--surface-elevated)', padding: '0.5rem 0.75rem', borderRadius: '6px'
                        }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ color: 'var(--accent-amber)' }}>★</span> {topic}
                          </span>
                          {count !== '' && count !== null && (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{count}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              {/* Questions Section */}
              <div>
                <h4 style={{ fontSize: '1.1rem', margin: '0 0 1rem 0', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-crisp)' }}>
                  Interactive Question Resolver
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {(data?.questions || []).map((q, idx) => {
                    const isExpanded = expandedQuestion === idx;
                    const marksLabel = q.marks !== null && q.marks !== undefined ? `${q.marks} Marks` : 'Unmarked';
                    return (
                      <div key={q.id || idx} style={{ 
                        border: '1px solid var(--border-crisp)', 
                        borderRadius: '8px', 
                        overflow: 'hidden' 
                      }}>
                        <button 
                          onClick={() => setExpandedQuestion(isExpanded ? null : idx)}
                          style={{
                            width: '100%', textAlign: 'left', padding: '1rem',
                            background: isExpanded ? 'var(--surface-elevated)' : 'transparent',
                            border: 'none', cursor: 'pointer', display: 'flex',
                            flexDirection: 'column', gap: '0.5rem'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'var(--border-crisp)', borderRadius: '4px' }}>{q.section_label || 'General'}</span>
                              <span style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'var(--border-highlight)', color: 'var(--accent-cyan)', borderRadius: '4px' }}>{q.question_type || 'Question'}</span>
                              <span style={{ fontSize: '0.75rem', padding: '2px 6px', background: 'var(--border-crisp)', borderRadius: '4px' }}>{marksLabel}</span>
                            </div>
                            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                          <div style={{ fontSize: '0.95rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                            {q.question_number ? `${q.question_number}. ` : ''}{q.question_text}
                          </div>
                        </button>
                        
                        {isExpanded && (
                          <div style={{ padding: '1rem', borderTop: '1px solid var(--border-crisp)', background: 'var(--bg-obsidian)' }}>
                            <div style={{ marginBottom: '0.5rem', fontSize: '0.8rem', color: 'var(--accent-amber)', fontWeight: 600 }}>
                              TARGET UNIT: {q.unit_reference || 'General'}
                            </div>
                            <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                              {Array.isArray(q.topic_tags) && q.topic_tags.length > 0 ? (
                                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  {q.topic_tags.map((tag, tagIdx) => (
                                    <span key={tagIdx} style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-elevated)', border: '1px solid var(--border-crisp)' }}>
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p style={{ margin: 0 }}>No topic tags recorded for this question.</p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {showPassTomorrow && (
        <PassTomorrowModal paper={paper} onClose={() => setShowPassTomorrow(false)} />
      )}
    </div>
  );
}
