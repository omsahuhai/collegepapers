'use client';

import React, { useMemo, useRef, useState } from 'react';
import styles from '../../../../styles/admin/admin.module.css';
import {
  createEditDraftFromInstitution,
  INSTITUTION_TYPE_META,
  isRelationshipCurrentlyActive,
  RELATIONSHIP_TYPE_META,
  resolveAutonomousIndicator,
  todayIsoDate,
} from './institutionHelpers.js';
import SafeDeleteModal from '../curriculum/SafeDeleteModal.jsx';
import LogoCropUploader from './LogoCropUploader.jsx';
import {
  CreateInstitutionWizard,
  EditInstitutionWizard,
  RelationshipWizard,
} from './InstitutionWizards.jsx';

const TYPE_FILTER_OPTIONS = [
  { value: '', label: 'All Types' },
  { value: 'university', label: 'Universities' },
  { value: 'affiliated_college', label: 'Affiliated Colleges' },
  { value: 'autonomous_college', label: 'Autonomous Colleges' },
];

function TypeBadge({ type }) {
  const meta = INSTITUTION_TYPE_META[type] || {
    label: type,
    badgeClass: 'typeBadgeUniversity',
  };
  return <span className={`${styles.typeBadge} ${styles[meta.badgeClass]}`}>{meta.label}</span>;
}

function getInstitutionInitials(name) {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

function InstitutionLogoThumb({ institution, size = 36 }) {
  const dimensionStyle = { width: `${size}px`, height: `${size}px` };
  if (institution?.logo_url) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={institution.logo_url}
        alt={`${institution.name || 'Institution'} logo`}
        className={styles.instLogoThumb}
        style={dimensionStyle}
        loading="lazy"
      />
    );
  }
  return (
    <span
      className={styles.instLogoFallback}
      style={dimensionStyle}
      aria-hidden="true"
    >
      {getInstitutionInitials(institution?.short_name || institution?.name || institution?.code)}
    </span>
  );
}

function LogoUploadModal({ institution, onClose, onSaved }) {
  const [stagedFile, setStagedFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleUploadSave() {
    if (!stagedFile) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('institution_id', institution.id);
      formData.append('file', stagedFile);

      const res = await fetch('/api/admin/institutions/logo', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed uploading institution logo.');
        return;
      }
      await onSaved(`Updated logo for "${institution.name}".`);
    } catch {
      setErrorMsg('Network error while uploading institution logo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLogo() {
    if (!institution.logo_url) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/institutions/logo?institution_id=${encodeURIComponent(institution.id)}`,
        { method: 'DELETE' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed removing institution logo.');
        return;
      }
      await onSaved(`Removed logo for "${institution.name}".`);
    } catch {
      setErrorMsg('Network error while removing institution logo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={styles.wizardCard}
      role="dialog"
      aria-label={`Manage logo for ${institution.name}`}
    >
      <div className={styles.panelCardHeader}>
        <div>
          <h2 className={styles.panelCardTitle}>
            {institution.logo_url ? 'Change Institution Logo' : 'Add Institution Logo'}:{' '}
            {institution.name}
          </h2>
          <p className={styles.panelCardSubtitle}>
            Upload a PNG, JPEG, or WebP image (max 51,200 bytes / 50 KiB, zero compression) with
            optional 1:1 square crop.
          </p>
        </div>
        <button type="button" className={styles.smallBtn} onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          {errorMsg}
        </div>
      ) : null}

      <LogoCropUploader
        currentLogoUrl={institution.logo_url}
        institutionName={institution.name}
        stagedFile={stagedFile}
        removeMarked={false}
        onSelectFile={setStagedFile}
        disabled={busy}
        idPrefix={`modal-logo-${institution.id}`}
      />

      <div className={styles.wizardFooter}>
        <div>
          {institution.logo_url ? (
            <button
              type="button"
              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
              onClick={handleRemoveLogo}
              disabled={busy}
            >
              {busy ? 'Working...' : 'Remove Logo'}
            </button>
          ) : null}
        </div>
        <div className={styles.actionRow}>
          <button type="button" className={styles.secondaryBtn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={handleUploadSave}
            disabled={!stagedFile || busy}
          >
            {busy ? 'Uploading...' : 'Upload & Save Logo'}
          </button>
        </div>
      </div>
    </section>
  );
}

function ReadOnlyInstitutionView({
  institution,
  relationships,
  dependenciesById,
}) {
  if (!institution) {
    return (
      <div className={styles.alertError}>
        No institution is currently linked to your admin account. Contact the founder to assign an
        institution scope.
      </div>
    );
  }

  const deps = dependenciesById?.[institution.id] || {};
  const autonomy = resolveAutonomousIndicator(institution, relationships);

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      <div className={styles.infoBanner} role="status">
        <div className={styles.infoBannerTitle}>Read-Only Institution Scope</div>
        <p className={styles.infoBannerText}>
          You are viewing <strong>{institution.name}</strong> in read-only mode. Creating
          institutions, changing institutional metadata, or editing university affiliations is
          restricted to the founder (<code>super_admin</code>) to prevent ripple effects across
          shared academic schemes and published papers. Contact the founder if any details need to
          be updated.
        </p>
      </div>

      <section className={styles.panelCard} aria-label="Assigned institution profile">
        <div className={styles.panelCardHeader}>
          <div className={styles.instNameCell}>
            <InstitutionLogoThumb institution={institution} size={48} />
            <div>
              <h2 className={styles.panelCardTitle}>{institution.name}</h2>
              <p className={styles.panelCardSubtitle}>
                Code <code>{institution.code}</code> · {autonomy.label} ({autonomy.detail})
              </p>
            </div>
          </div>
          <div className={styles.actionRow}>
            <TypeBadge type={institution.institution_type} />
            <span
              className={`${styles.statusBadge} ${
                institution.is_active ? styles.statusActive : styles.statusRevoked
              }`}
            >
              {institution.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>

        <div className={styles.profileGrid}>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Short Name</span>
            <span className={styles.profileValue}>{institution.short_name || '—'}</span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Location</span>
            <span className={styles.profileValue}>
              {[institution.district, institution.state, institution.country_code]
                .filter(Boolean)
                .join(', ')}
            </span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Website</span>
            <span className={styles.profileValue}>{institution.website_url || '—'}</span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Campus Address</span>
            <span className={styles.profileValue}>{institution.address || '—'}</span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Published / Total Papers</span>
            <span className={styles.profileValue}>
              {deps.publishedPapers ?? 0} published / {deps.totalPapers ?? 0} total
            </span>
          </div>
          <div className={styles.profileItem}>
            <span className={styles.profileLabel}>Offerings & Authority Schemes</span>
            <span className={styles.profileValue}>
              {deps.offerings ?? 0} offering(s) · {deps.authoritySchemes ?? 0} scheme(s)
            </span>
          </div>
        </div>
      </section>

      <section className={styles.panelCard} aria-label="Institution relationships">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Affiliation & History</h2>
            <p className={styles.panelCardSubtitle}>
              Relationships involving {institution.short_name || institution.name}.
            </p>
          </div>
        </div>

        {relationships.length === 0 ? (
          <div className={styles.emptyState}>
            No affiliation or successor relationships recorded for this institution.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Parent Institution</th>
                  <th>Relationship</th>
                  <th>Child Institution</th>
                  <th>Validity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {relationships.map((rel) => {
                  const active = isRelationshipCurrentlyActive(rel);
                  return (
                    <tr key={rel.id}>
                      <td>
                        <strong>{rel.parent?.name || rel.parent_institution_id}</strong>
                        <div className={styles.metaSubtext}>{rel.parent?.code || ''}</div>
                      </td>
                      <td>
                        <span className={styles.depChip}>
                          {RELATIONSHIP_TYPE_META[rel.relationship_type]?.label ||
                            rel.relationship_type}
                        </span>
                      </td>
                      <td>
                        <strong>{rel.child?.name || rel.child_institution_id}</strong>
                        <div className={styles.metaSubtext}>{rel.child?.code || ''}</div>
                      </td>
                      <td>
                        {rel.valid_from} → {rel.valid_until || 'Ongoing'}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            active ? styles.statusActive : styles.statusRevoked
                          }`}
                        >
                          {active ? 'Active' : 'Ended / Future'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function InstitutionsManager({
  readOnly = false,
  initialInstitutions = [],
  initialRelationships = [],
  initialDependenciesById = {},
}) {
  const [allInstitutions, setAllInstitutions] = useState(initialInstitutions);
  const [filteredInstitutions, setFilteredInstitutions] = useState(initialInstitutions);
  const [relationships, setRelationships] = useState(initialRelationships);
  const [dependenciesById, setDependenciesById] = useState(initialDependenciesById);

  const [typeFilter, setTypeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [isLoadingFilter, setIsLoadingFilter] = useState(false);
  const searchTimerRef = useRef(null);

  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [editingInstitution, setEditingInstitution] = useState(null);
  const [logoTargetInstitution, setLogoTargetInstitution] = useState(null);
  const [deleteInstitutionTarget, setDeleteInstitutionTarget] = useState(null);
  const [relationshipMode, setRelationshipMode] = useState(null); // null | { mode: 'create' } | { mode: 'edit', relationship }

  const [confirmEndRelId, setConfirmEndRelId] = useState(null);
  const [confirmRemoveRelId, setConfirmRemoveRelId] = useState(null);
  const [busyRelId, setBusyRelId] = useState(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const stats = useMemo(() => {
    const source = allInstitutions;
    return {
      total: source.length,
      universities: source.filter((i) => i.institution_type === 'university').length,
      affiliated: source.filter((i) => i.institution_type === 'affiliated_college').length,
      autonomous: source.filter((i) => i.institution_type === 'autonomous_college').length,
      relationships: relationships.length,
    };
  }, [allInstitutions, relationships]);

  async function fetchDirectory({ nextType = typeFilter, nextQuery = searchQuery, refreshAll = false } = {}) {
    setIsLoadingFilter(true);
    try {
      const params = new URLSearchParams();
      if (nextType) params.set('type', nextType);
      if (nextQuery.trim()) params.set('q', nextQuery.trim());
      const queryString = params.toString();
      const filteredUrl = queryString
        ? `/api/admin/institutions?${queryString}`
        : '/api/admin/institutions';

      const [filteredRes, fullRes] = await Promise.all([
        fetch(filteredUrl, { cache: 'no-store' }),
        refreshAll || !queryString
          ? queryString
            ? fetch('/api/admin/institutions', { cache: 'no-store' })
            : null
          : Promise.resolve(null),
      ]);

      const filteredJson = await filteredRes.json().catch(() => ({}));
      if (filteredRes.ok) {
        setFilteredInstitutions(filteredJson.institutions || []);
        setRelationships(filteredJson.relationships || []);
        setDependenciesById(filteredJson.dependenciesById || {});
        if (!queryString) {
          setAllInstitutions(filteredJson.institutions || []);
        }
      } else if (filteredJson.error) {
        setErrorMsg(filteredJson.error);
      }

      if (fullRes) {
        const fullJson = await fullRes.json().catch(() => ({}));
        if (fullRes.ok) {
          setAllInstitutions(fullJson.institutions || []);
        }
      }
    } catch {
      setErrorMsg('Failed to refresh institution directory.');
    } finally {
      setIsLoadingFilter(false);
    }
  }

  function handleSelectType(nextType) {
    setTypeFilter(nextType);
    fetchDirectory({ nextType, nextQuery: searchQuery });
  }

  function handleSearchChange(event) {
    const nextValue = event.target.value;
    setSearchQuery(nextValue);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      fetchDirectory({ nextType: typeFilter, nextQuery: nextValue });
    }, 240);
  }

  async function handleCreated(created) {
    setShowCreateWizard(false);
    setSuccessMsg(`Created institution "${created.name}" (${created.code}).`);
    setErrorMsg('');
    await fetchDirectory({ refreshAll: true });
  }

  async function handleUpdated(updated) {
    setEditingInstitution(null);
    setSuccessMsg(`Saved profile changes for "${updated.name}".`);
    setErrorMsg('');
    await fetchDirectory({ refreshAll: true });
  }

  async function handleRelationshipSaved(saved) {
    setRelationshipMode(null);
    setSuccessMsg(`Saved ${saved.relationship_type} relationship record.`);
    setErrorMsg('');
    await fetchDirectory({ refreshAll: true });
  }

  async function handleEndRelationshipToday(rel) {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyRelId(rel.id);
    try {
      const today = todayIsoDate();
      const res = await fetch('/api/admin/relationships', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: rel.id,
          valid_until: today,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to end relationship.');
        return;
      }
      setConfirmEndRelId(null);
      setSuccessMsg(`Ended relationship effective ${today}.`);
      await fetchDirectory({ refreshAll: true });
    } catch {
      setErrorMsg('Network error while ending relationship.');
    } finally {
      setBusyRelId(null);
    }
  }

  async function handleRemoveRelationship(relId) {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyRelId(relId);
    try {
      const res = await fetch('/api/admin/relationships', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: relId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to remove relationship.');
        return;
      }
      setConfirmRemoveRelId(null);
      setSuccessMsg('Removed institutional relationship record.');
      await fetchDirectory({ refreshAll: true });
    } catch {
      setErrorMsg('Network error while removing relationship.');
    } finally {
      setBusyRelId(null);
    }
  }

  if (readOnly) {
    return (
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <div className={styles.heroCard}>
          <div className={styles.heroTop}>
            <span className={styles.activePill}>Active · Institution Scope</span>
          </div>
          <h1 className={styles.heroTitle}>Institutions &amp; Affiliations</h1>
          <p className={styles.heroDesc}>
            Inspect your assigned institution profile, live paper counts, and university
            affiliation history.
          </p>
        </div>

        <ReadOnlyInstitutionView
          institution={initialInstitutions[0] || null}
          relationships={relationships}
          dependenciesById={dependenciesById}
        />
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: '1.35rem' }}>
      <div className={styles.heroCard}>
        <div className={styles.heroTop}>
          <span className={styles.activePill}>Active · Super Admin</span>
        </div>
        <h1 className={styles.heroTitle}>Institutions &amp; Colleges</h1>
        <p className={styles.heroDesc}>
          Guided creation and editing for universities, affiliated colleges, autonomous colleges,
          and time-bounded institutional relationships. Structural edits check published papers and
          authority dependencies automatically.
        </p>

        <div className={styles.actionRow}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              setEditingInstitution(null);
              setLogoTargetInstitution(null);
              setRelationshipMode(null);
              setShowCreateWizard((prev) => !prev);
            }}
          >
            {showCreateWizard ? 'Close Create Wizard' : '+ Add Institution'}
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              setShowCreateWizard(false);
              setEditingInstitution(null);
              setLogoTargetInstitution(null);
              setRelationshipMode({ mode: 'create' });
            }}
            disabled={allInstitutions.length < 2}
          >
            + Add Relationship
          </button>
        </div>

        <div className={styles.statsRow}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.total}</div>
            <div className={styles.statCaption}>Total Institutions</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.universities}</div>
            <div className={styles.statCaption}>Universities</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.affiliated}</div>
            <div className={styles.statCaption}>Affiliated Colleges</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.autonomous}</div>
            <div className={styles.statCaption}>Autonomous Colleges</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{stats.relationships}</div>
            <div className={styles.statCaption}>Relationships</div>
          </div>
        </div>
      </div>

      {errorMsg ? (
        <div className={styles.alertError} role="alert">
          {errorMsg}
        </div>
      ) : null}
      {successMsg ? (
        <div className={styles.alertSuccess} role="status">
          {successMsg}
        </div>
      ) : null}

      {showCreateWizard ? (
        <CreateInstitutionWizard
          onClose={() => setShowCreateWizard(false)}
          onCreated={handleCreated}
        />
      ) : null}

      {editingInstitution ? (
        <EditInstitutionWizard
          key={editingInstitution.id}
          institution={editingInstitution}
          dependencies={dependenciesById[editingInstitution.id] || {}}
          initialDraft={createEditDraftFromInstitution(editingInstitution)}
          onClose={() => setEditingInstitution(null)}
          onUpdated={handleUpdated}
        />
      ) : null}

      {relationshipMode ? (
        <RelationshipWizard
          key={relationshipMode.relationship?.id || 'new-relationship'}
          institutions={allInstitutions}
          existingRelationship={relationshipMode.relationship || null}
          onClose={() => setRelationshipMode(null)}
          onSaved={handleRelationshipSaved}
        />
      ) : null}

      {logoTargetInstitution ? (
        <LogoUploadModal
          key={logoTargetInstitution.id}
          institution={logoTargetInstitution}
          onClose={() => setLogoTargetInstitution(null)}
          onSaved={async (msg) => {
            setLogoTargetInstitution(null);
            setSuccessMsg(msg);
            setErrorMsg('');
            await fetchDirectory({ refreshAll: true });
          }}
        />
      ) : null}

      {deleteInstitutionTarget ? (
        <SafeDeleteModal
          target={deleteInstitutionTarget}
          onClose={() => setDeleteInstitutionTarget(null)}
          onDeleted={async () => {
            setDeleteInstitutionTarget(null);
            setSuccessMsg('Institution permanently deleted.');
            await fetchDirectory({ refreshAll: true });
          }}
        />
      ) : null}

      <section className={styles.panelCard} aria-label="Institutions directory">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Institution Directory</h2>
            <p className={styles.panelCardSubtitle}>
              {isLoadingFilter
                ? 'Refreshing institutions...'
                : `Showing ${filteredInstitutions.length} of ${allInstitutions.length} institution(s).`}
            </p>
          </div>
        </div>

        <div className={styles.filterToolbar}>
          <div className={styles.filterPills} role="group" aria-label="Filter by institution type">
            {TYPE_FILTER_OPTIONS.map((option) => (
              <button
                key={option.value || 'all'}
                type="button"
                className={`${styles.filterPill} ${
                  typeFilter === option.value ? styles.filterPillActive : ''
                }`}
                onClick={() => handleSelectType(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            className={styles.searchInput}
            aria-label="Search institutions by name, code, or district"
            placeholder="Search name, short name, code, district..."
            value={searchQuery}
            onChange={handleSearchChange}
          />
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            <span>Show inactive</span>
          </label>
        </div>

        {filteredInstitutions.filter((inst) => showInactive || inst.is_active).length === 0 ? (
          <div className={styles.emptyState}>
            No institutions match your active type filter or search query.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Institution</th>
                  <th>Type &amp; Autonomy</th>
                  <th>Location</th>
                  <th>Dependencies</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInstitutions
                  .filter((inst) => showInactive || inst.is_active)
                  .map((inst) => {
                  const deps = dependenciesById[inst.id] || {};
                  const autonomy = resolveAutonomousIndicator(inst, relationships);
                  return (
                    <tr key={inst.id}>
                      <td>
                        <div className={styles.instNameCell}>
                          <InstitutionLogoThumb institution={inst} />
                          <div>
                            <strong>{inst.name}</strong>
                            <div className={styles.metaSubtext}>
                              <code>{inst.code}</code>
                              {inst.short_name ? ` · ${inst.short_name}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'grid', gap: '0.35rem', justifyItems: 'start' }}>
                          <TypeBadge type={inst.institution_type} />
                          {autonomy.isAutonomous ? (
                            <span className={styles.autonomousBadge}>{autonomy.label}</span>
                          ) : (
                            <span className={styles.metaSubtext}>{autonomy.detail}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span>
                          {[inst.district, inst.state].filter(Boolean).join(', ') || inst.state}
                        </span>
                        <div className={styles.metaSubtext}>{inst.country_code}</div>
                      </td>
                      <td>
                        <div className={styles.depList}>
                          <span className={styles.depChip}>
                            Papers: {deps.publishedPapers ?? 0}/{deps.totalPapers ?? 0}
                          </span>
                          <span className={styles.depChip}>Offerings: {deps.offerings ?? 0}</span>
                          <span className={styles.depChip}>
                            Schemes: {deps.authoritySchemes ?? 0}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            inst.is_active ? styles.statusActive : styles.statusRevoked
                          }`}
                        >
                          {inst.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          {!readOnly ? (
                            <button
                              type="button"
                              className={styles.smallBtn}
                              onClick={() => {
                                setShowCreateWizard(false);
                                setEditingInstitution(null);
                                setRelationshipMode(null);
                                setDeleteInstitutionTarget(null);
                                setLogoTargetInstitution(inst);
                              }}
                            >
                              {inst.logo_url ? 'Change Logo' : 'Add Logo'}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={styles.smallBtnPrimary}
                            onClick={() => {
                              setShowCreateWizard(false);
                              setLogoTargetInstitution(null);
                              setRelationshipMode(null);
                              setEditingInstitution(inst);
                            }}
                          >
                            Edit
                          </button>
                          {!inst.is_active && !readOnly ? (
                            <button
                              type="button"
                              className={styles.smallBtn}
                              onClick={async () => {
                                const res = await fetch('/api/admin/institutions', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ id: inst.id, is_active: true }),
                                });
                                if (res.ok) {
                                  setSuccessMsg(`Reactivated ${inst.name}.`);
                                  await fetchDirectory({ refreshAll: true });
                                }
                              }}
                            >
                              Reactivate
                            </button>
                          ) : null}
                          {!readOnly ? (
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                              onClick={() =>
                                setDeleteInstitutionTarget({
                                  endpoint: '/api/admin/institutions',
                                  id: inst.id,
                                  entityLabel: 'Institution',
                                  expectedName: inst.name,
                                })
                              }
                            >
                              Delete
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.panelCard} aria-label="Institution relationships">
        <div className={styles.panelCardHeader}>
          <div>
            <h2 className={styles.panelCardTitle}>Institutional Relationships</h2>
            <p className={styles.panelCardSubtitle}>
              Time-bounded parent university and college links, plus autonomous successor
              transitions.
            </p>
          </div>
          <button
            type="button"
            className={styles.smallBtnPrimary}
            onClick={() => {
              setShowCreateWizard(false);
              setEditingInstitution(null);
              setRelationshipMode({ mode: 'create' });
            }}
            disabled={allInstitutions.length < 2}
          >
            + Add Relationship
          </button>
        </div>

        {relationships.length === 0 ? (
          <div className={styles.emptyState}>
            No institutional relationships recorded yet. Use Add Relationship to link colleges to a
            parent university or record an autonomous transition.
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.adminTable}>
              <thead>
                <tr>
                  <th>Parent Institution</th>
                  <th>Relationship</th>
                  <th>Child Institution</th>
                  <th>Validity</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {relationships.map((rel) => {
                  const active = isRelationshipCurrentlyActive(rel);
                  const isBusy = busyRelId === rel.id;
                  return (
                    <tr key={rel.id}>
                      <td>
                        <strong>{rel.parent?.name || rel.parent_institution_id}</strong>
                        <div className={styles.metaSubtext}>
                          <code>{rel.parent?.code || ''}</code>
                        </div>
                      </td>
                      <td>
                        <span className={styles.depChip}>
                          {RELATIONSHIP_TYPE_META[rel.relationship_type]?.label ||
                            rel.relationship_type}
                        </span>
                      </td>
                      <td>
                        <strong>{rel.child?.name || rel.child_institution_id}</strong>
                        <div className={styles.metaSubtext}>
                          <code>{rel.child?.code || ''}</code>
                        </div>
                      </td>
                      <td>
                        {rel.valid_from} → {rel.valid_until || 'Ongoing'}
                      </td>
                      <td>
                        <span
                          className={`${styles.statusBadge} ${
                            active ? styles.statusActive : styles.statusRevoked
                          }`}
                        >
                          {active ? 'Active' : 'Ended / Scheduled'}
                        </span>
                      </td>
                      <td>
                        <div className={styles.actionRow}>
                          <button
                            type="button"
                            className={styles.smallBtn}
                            onClick={() => {
                              setShowCreateWizard(false);
                              setEditingInstitution(null);
                              setRelationshipMode({ mode: 'edit', relationship: rel });
                            }}
                            disabled={isBusy}
                          >
                            Edit
                          </button>

                          {active && !rel.valid_until && rel.valid_from < todayIsoDate() ? (
                            confirmEndRelId === rel.id ? (
                              <button
                                type="button"
                                className={styles.smallBtnPrimary}
                                onClick={() => handleEndRelationshipToday(rel)}
                                disabled={isBusy}
                              >
                                Confirm End Today
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={styles.smallBtn}
                                onClick={() => {
                                  setConfirmRemoveRelId(null);
                                  setConfirmEndRelId(rel.id);
                                }}
                                disabled={isBusy}
                              >
                                End Today
                              </button>
                            )
                          ) : null}

                          {confirmRemoveRelId === rel.id ? (
                            <button
                              type="button"
                              className={styles.smallBtnDanger}
                              onClick={() => handleRemoveRelationship(rel.id)}
                              disabled={isBusy}
                            >
                              Confirm Remove
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={styles.smallBtnDanger}
                              onClick={() => {
                                setConfirmEndRelId(null);
                                setConfirmRemoveRelId(rel.id);
                              }}
                              disabled={isBusy}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
