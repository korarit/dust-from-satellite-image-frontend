import { useEffect, useState } from 'react';
import { Download, Loader2, Share2, Sun, Moon, X } from 'lucide-react';
import { useData } from '../../contexts/DataContext';
import { useI18n } from '../../contexts/I18nContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  fetchOpenMeteoWeather,
  type OpenMeteoWeatherSnapshot,
} from '../../services/openMeteoClient';
import type { DecodedGridPack } from '../../types/r2';
import {
  renderSocialCardCanvas,
  type SocialCardAspect,
  type SocialCardData,
  type SocialCardTheme,
} from '../../utils/socialCardRenderer';

export type SocialCardBaseInput = Omit<
  SocialCardData,
  'aspect' | 'theme' | 'weather' | 'gridSpec' | 'gridPack' | 'stations'
>;

interface SocialExportModalProps {
  open: boolean;
  onClose: () => void;
  cardBase: SocialCardBaseInput | null;
  weather?: OpenMeteoWeatherSnapshot | null;
  activeTsUtc?: string | null;
  gridPackOverride?: DecodedGridPack | null;
  fileSlug?: string;
}

export function SocialExportModal({
  open,
  onClose,
  cardBase,
  weather,
  activeTsUtc,
  gridPackOverride,
  fileSlug = 'nowcast',
}: SocialExportModalProps) {
  const { gridSpec, latestGridPack, stationsLatest, ensureLatestGridPack } = useData();
  const { theme: appTheme } = useTheme();
  const { t } = useI18n();

  const [aspect, setAspect] = useState<SocialCardAspect>('4:5');
  const [cardTheme, setCardTheme] = useState<SocialCardTheme>(appTheme);
  const [fetchedWeather, setFetchedWeather] = useState<OpenMeteoWeatherSnapshot | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);

  // Sync default card theme when modal opens
  useEffect(() => {
    if (open) {
      setCardTheme(appTheme);
    }
  }, [open, appTheme]);

  // Ensure grid pack is loaded so the 2x2 km satellite mini-radar renders
  useEffect(() => {
    if (open && !gridPackOverride && !latestGridPack) {
      ensureLatestGridPack();
    }
  }, [open, gridPackOverride, latestGridPack, ensureLatestGridPack]);

  // Fetch ECMWF weather if caller did not supply it (e.g. from ValidationPage)
  useEffect(() => {
    if (!open || !cardBase || weather !== undefined) {
      setFetchedWeather(null);
      return;
    }
    let cancelled = false;
    fetchOpenMeteoWeather(cardBase.lat, cardBase.lon, activeTsUtc)
      .then((snap) => {
        if (!cancelled) setFetchedWeather(snap);
      })
      .catch(() => {
        if (!cancelled) setFetchedWeather(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, cardBase, weather, activeTsUtc]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const effectiveWeather = weather !== undefined ? weather : fetchedWeather;
  const effectivePack = gridPackOverride ?? latestGridPack;

  // Render crisp 1080px vertical PNG whenever inputs change
  useEffect(() => {
    if (!open || !cardBase) {
      setPreviewUrl(null);
      setPngBlob(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setRendering(true);

    renderSocialCardCanvas({
      ...cardBase,
      aspect,
      theme: cardTheme,
      weather: effectiveWeather,
      gridSpec,
      gridPack: effectivePack,
      stations: stationsLatest?.stations ?? [],
    })
      .then(
        (canvas) =>
          new Promise<Blob | null>((resolve) => {
            canvas.toBlob((blob) => resolve(blob), 'image/png');
          })
      )
      .then((blob) => {
        if (cancelled || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setPngBlob(blob);
        setPreviewUrl(createdUrl);
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, cardBase, aspect, cardTheme, effectiveWeather, gridSpec, effectivePack, stationsLatest]);

  if (!open || !cardBase) return null;

  const safeSlug = fileSlug.replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase();
  const fileName = `dust-nowcast-${safeSlug}-${aspect === '4:5' ? '4x5' : '9x16'}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const canWebShare = (() => {
    if (!pngBlob || typeof navigator === 'undefined' || !navigator.canShare) return false;
    try {
      const file = new File([pngBlob], fileName, { type: 'image/png' });
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  })();

  const handleShare = async () => {
    if (!pngBlob || !navigator.share) return;
    try {
      const file = new File([pngBlob], fileName, { type: 'image/png' });
      await navigator.share({
        title: cardBase.title,
        text: `${cardBase.title} · PM2.5 ${cardBase.pm25Headline != null ? `${cardBase.pm25Headline.toFixed(1)} µg/m³` : ''}`,
        files: [file],
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.exportCard.modalTitle}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t.exportCard.modalTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.exportCard.close}
            className="w-8 h-8 rounded-lg border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format + Theme Switchers */}
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/60 flex flex-wrap items-center justify-between gap-2">
          <div className="p-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] inline-flex gap-0.5">
            <button
              type="button"
              onClick={() => setAspect('4:5')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                aspect === '4:5'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.exportCard.aspect45}
            </button>
            <button
              type="button"
              onClick={() => setAspect('9:16')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                aspect === '9:16'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.exportCard.aspect916}
            </button>
          </div>

          <div className="p-0.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] inline-flex gap-0.5">
            <button
              type="button"
              onClick={() => setCardTheme('light')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                cardTheme === 'light'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>{t.exportCard.themeLight}</span>
            </button>
            <button
              type="button"
              onClick={() => setCardTheme('dark')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                cardTheme === 'dark'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{t.exportCard.themeDark}</span>
            </button>
          </div>
        </div>

        {/* Live Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[var(--bg-page)] flex items-center justify-center">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={cardBase.title}
              className="max-h-[56dvh] w-auto rounded-xl border border-[var(--border-hairline)] shadow-md object-contain"
            />
          ) : (
            <div className="py-16 flex flex-col items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
              <span>{t.exportCard.rendering}</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-4 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-end gap-2">
          {canWebShare && (
            <button
              type="button"
              onClick={handleShare}
              disabled={!pngBlob || rendering}
              className="h-10 px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] hover:bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.exportCard.shareBtn}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            disabled={!previewUrl || rendering}
            className="h-10 px-5 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>{t.exportCard.downloadPng}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
