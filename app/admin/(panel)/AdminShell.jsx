'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import ThemeToggle from '../../../components/ThemeToggle';
import { ADMIN_NAV_ITEMS } from '../../../lib/admin/constants.js';
import styles from '../../../styles/admin/admin.module.css';

function NavIcon({ href }) {
  const common = {
    className: styles.navIcon,
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (href) {
    case '/admin':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case '/admin/papers':
      return <svg {...common}><path d="M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6M9 16h6" /></svg>;
    case '/admin/institutions':
      return <svg {...common}><path d="M3 9l9-5 9 5M4 10h16M6 11v7m6-7v7m6-7v7M3 20h18" /></svg>;
    case '/admin/curriculum':
      return <svg {...common}><path d="M4 5h6a2 2 0 0 1 2 2v13a3 3 0 0 0-3-3H4z M20 5h-6a2 2 0 0 0-2 2m0 13a3 3 0 0 1 3-3h5V5" /></svg>;
    case '/admin/feature-flags':
      return <svg {...common}><path d="M5 21V4m0 1c5-4 9 3 14 0v9c-5 3-9-4-14 0" /></svg>;
    case '/admin/edit':
      return (
        <svg {...common}>
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
          <path d="M8 7h8M8 11h6" />
        </svg>
      );
    case '/admin/ai':
      return (
        <svg {...common}>
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
        </svg>
      );
    case '/admin/analytics':
      return (
        <svg {...common}>
          <path d="M3 3v18h18" />
          <path d="M7 16l4-5 4 3 5-7" />
        </svg>
      );
    case '/admin/audit':
      return (
        <svg {...common}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      );
    case '/admin/health':
      return (
        <svg {...common}>
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
      );
    case '/admin/roles':
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M19 8v6M22 11h-6" />
        </svg>
      );
    case '/admin/account':
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-2a6 6 0 0 1 12 0v2" />
        </svg>
      );
    default:
      return null;
  }
}

function getEnvironmentBadgeClass(envKey) {
  if (envKey === 'development') return styles.envBadgeDev;
  if (envKey === 'production') return styles.envBadgeProd;
  return styles.envBadgeUnknown;
}

function formatRoleLabel(role) {
  if (!role) return 'Admin';
  return role
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function isNavItemActive(item, pathname) {
  if (item.exact) return pathname === item.href;
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  return false;
}

const ADMIN_SEGMENT_LABELS = {
  edit: 'Academic workspace',
  'feature-flags': 'Feature flags',
  ai: 'AI Management',
  analytics: 'Analytics',
  institutions: 'Institutions',
  curriculum: 'Curriculum',
  papers: 'Papers',
  intelligence: 'AI Intelligence',
  audit: 'Audit Logs',
  health: 'System Health',
  roles: 'Admins & Roles',
  account: 'My Account',
};

function buildAdminBreadcrumbs(pathname) {
  const clean = String(pathname || '/admin').replace(/\/+$/, '') || '/admin';
  const parts = clean.split('/').filter(Boolean); // ['admin', ...]
  const crumbs = [{ label: 'Overview', href: '/admin' }];
  let acc = '/admin';
  for (let i = 1; i < parts.length; i += 1) {
    let seg = parts[i];
    try { seg = decodeURIComponent(seg); } catch { /* Keep the escaped segment. */ }
    if (parts[1] === 'papers' && i === 2 && parts[3] === 'intelligence') continue;
    acc += `/${parts[i]}`;
    crumbs.push({
      label: ADMIN_SEGMENT_LABELS[seg] || seg,
      href: i === parts.length - 1 ? null : acc,
    });
  }
  if (crumbs.length === 1) {
    crumbs[0].href = null;
  }
  return crumbs;
}

export default function AdminShell({
  user,
  primaryRole,
  institution = null,
  environmentBadge = { key: 'unknown', label: 'UNKNOWN', bannerText: 'UNKNOWN ENVIRONMENT' },
  children,
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuRef = useRef(null);
  const sidebarRef = useRef(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const visibleNavItems = ADMIN_NAV_ITEMS.filter(
    (item) => !item.allowedRoles || item.allowedRoles.includes(primaryRole)
  );

  const activeNav =
    visibleNavItems.find((item) => isNavItemActive(item, pathname)) ||
    visibleNavItems[0] ||
    ADMIN_NAV_ITEMS[0];

  const adminBreadcrumbs = buildAdminBreadcrumbs(pathname);
  const parentBackHref =
    adminBreadcrumbs.length > 1
      ? adminBreadcrumbs[adminBreadcrumbs.length - 2]?.href || '/admin'
      : null;

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    sidebarRef.current?.querySelector('a')?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') { setSidebarOpen(false); menuRef.current?.focus(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
    } finally {
      router.push('/admin/login');
      router.refresh();
    }
  }

  const scopeLabel =
    primaryRole === 'super_admin'
      ? 'Global · All Institutions'
      : institution
        ? `${institution.name} (${institution.code})`
        : 'Institution Scoped';

  return (
    <div className={styles.shell}>
      <div
        className={`${styles.backdrop} ${
          sidebarOpen ? styles.backdropVisible : ''
        }`}
        onClick={() => { setSidebarOpen(false); menuRef.current?.focus(); }}
        aria-hidden="true"
      />

      <aside
        ref={sidebarRef}
        id="admin-sidebar"
        className={`${styles.sidebar} ${
          sidebarOpen ? styles.sidebarOpen : ''
        }`}
        aria-label="Admin navigation"
      >
        <div className={styles.sidebarHeader}>
          <Link href="/admin" className={styles.brandLockup}>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              style={{ color: 'var(--accent-primary)' }}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.3}
                d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"
              />
            </svg>
            <span>collegepapers</span>
          </Link>
          <span className={styles.adminBadge}>Admin</span>
        </div>

        <nav aria-label="Primary sections">
          <div className={styles.sidebarSectionLabel}>Workspace</div>
          <ul className={styles.navList}>
            {visibleNavItems.map((item, index) => {
              const isActive = isNavItemActive(item, pathname);

              return (
                <li key={item.href}>
                  {index > 0 && item.href === '/admin/ai' ? <div className={styles.sidebarSectionLabel}>Management</div> : null}
                  <Link
                    href={item.href}
                    className={`${styles.navLink} ${
                      isActive ? styles.navLinkActive : ''
                    }`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className={styles.navLinkInner}>
                      <NavIcon href={item.href} />
                      <span className={styles.navLabel}>{item.label}</span>
                    </span>

                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.sidebarMetaCard}>
            <span className={styles.sidebarMetaTitle}>
              {formatRoleLabel(primaryRole)} Scope
            </span>
            <span className={styles.sidebarMetaBody}>{scopeLabel}</span>
          </div>
          <Link href="/" className={styles.portalLink}>
            <span>Public Student Site</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              ref={menuRef}
              className={styles.menuBtn}
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label="Toggle admin navigation"
              aria-expanded={sidebarOpen}
              aria-controls="admin-sidebar"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <div className={styles.topbarTitleGroup}>
              <span className={styles.topbarTitle}>{activeNav.label}</span>
            </div>
            <a href="/admin/papers?upload=1" className={`${styles.uploadShortcut} ${styles.smallBtnPrimary}`}>Upload Paper</a>
          </div>

          <div className={styles.topbarRight}>
            <span
              className={`${styles.envBadge} ${getEnvironmentBadgeClass(
                environmentBadge?.key
              )}`}
              data-testid="admin-environment-badge"
              role="status"
              aria-label={`Connected environment: ${environmentBadge?.label || 'UNKNOWN'}`}
            >
              <span className={styles.envDot} aria-hidden="true" />
              <span>{`ENV: ${environmentBadge?.label || 'UNKNOWN'}`}</span>
            </span>

            <Link
              href="/admin/account"
              className={styles.identityPill}
              title={`${user.email} (${formatRoleLabel(primaryRole)}) — Open My Account`}
            >
              <span className={styles.identityEmail}>{user.email}</span>
              <span className={styles.accountLabel}>Account</span>
              <span className={styles.roleChip}>
                {formatRoleLabel(primaryRole)}
              </span>
            </Link>

            <ThemeToggle />

            <button
              type="button"
              className={styles.logoutBtn}
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label={isLoggingOut ? 'Signing out' : 'Sign Out'}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className={styles.signOutLabel}>{isLoggingOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          </div>
        </header>

        <main className={styles.workspace}>
          <nav
            aria-label="Admin breadcrumbs"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingBottom: '0.65rem',
              borderBottom: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.2))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem', fontSize: '0.86rem' }}>
              {adminBreadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 ? <span style={{ opacity: 0.5 }}>/</span> : null}
                  {crumb.href ? (
                    <Link href={crumb.href} className={styles.backLink}>
                      {crumb.label}
                    </Link>
                  ) : (
                    <strong>{crumb.label}</strong>
                  )}
                </React.Fragment>
              ))}
            </div>
            {parentBackHref ? (
              <Link href={parentBackHref} className={styles.smallBtn} style={{ textDecoration: 'none' }}>
                ← Back
              </Link>
            ) : null}
          </nav>
          {children}
        </main>
      </div>
    </div>
  );
}
