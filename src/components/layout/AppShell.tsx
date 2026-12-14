import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Compass,
  FlaskConical,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useData } from '../../contexts/DataContext';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { locale, toggleLocale, t, formatBangkokTime } = useI18n();
  const { theme, toggleTheme, researcherMode, toggleResearcherMode } = useTheme();
  const { manifest, loading, reloadAll } = useData();
  const location = useLocation();
  const isMapRoute = location.pathname === '/map';

  const isNight = (manifest?.cqr_calibration?.regime || manifest?.regime_used || '').includes(
    'night'
  );

  const navItems = [
    { to: '/', label: t.nav.overview, icon: Compass },
    { to: '/map', label: t.nav.map, icon: MapIcon },
    { to: '/validation', label: t.nav.validation, icon: Activity },
    { to: '/science', label: t.nav.science, icon: BookOpen },
  ];

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 h-14 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="h-full max-w-[1440px] mx-auto px-3 sm:px-5 flex items-center justify-between gap-2">
          {/* Brand */}
          <NavLink to="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-subtle)] shrink-0"
              aria-hidden="true"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
            </span>
            <div className="leading-tight truncate">
              <div className="text-sm font-semibold tracking-tight truncate">
                {t.brand.title}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] hidden sm:block truncate">
                {t.brand.subtitle}
              </div>
            </div>
          </NavLink>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center h-full gap-1" aria-label="Primary">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `relative h-full px-3.5 flex items-center gap-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <item.icon className="w-4 h-4" strokeWidth={1.75} />
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="absolute inset-x-2.5 bottom-0 h-[2px] bg-[var(--accent)] rounded-full" />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Live timestamp badge */}
            {manifest && (
              <div
                className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] text-xs text-[var(--text-secondary)]"
                title={manifest.grid_ts_utc}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{isNight ? t.controls.nightMode : t.controls.dayMode}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="font-mono-num">
                  {formatBangkokTime(manifest.grid_ts_utc, false)} ICT
                </span>
              </div>
            )}

            {/* Researcher / Advanced mode toggle */}
            <button
              type="button"
              onClick={toggleResearcherMode}
              title={researcherMode ? t.controls.advancedOn : t.controls.advancedOff}
              className={`h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                researcherMode
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.controls.advancedShort}</span>
            </button>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => reloadAll()}
              disabled={loading}
              aria-label={t.controls.refresh}
              title={t.controls.refresh}
              className="w-9 h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* Language toggle */}
            <button
              type="button"
              onClick={toggleLocale}
              className="h-9 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold tracking-wide text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              aria-label="Switch language"
            >
              {locale === 'th' ? 'EN' : 'ไทย'}
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? t.controls.darkMode : t.controls.lightMode}
              title={theme === 'light' ? t.controls.darkMode : t.controls.lightMode}
              className="w-9 h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          isMapRoute
            ? 'flex-1 relative h-[calc(100dvh-56px-64px)] md:h-[calc(100dvh-56px)] overflow-hidden'
            : 'flex-1 pb-20 md:pb-12'
        }
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 pb-safe border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm grid grid-cols-4"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
                isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`
            }
          >
            <item.icon className="w-5 h-5" strokeWidth={1.85} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
