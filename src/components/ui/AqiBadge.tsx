import { useI18n } from '../../contexts/I18nContext';
import { useTheme } from '../../contexts/ThemeContext';
import { getAqiBand } from '../../utils/aqi';

interface AqiBadgeProps {
  pm25: number | null | undefined;
  showValue?: boolean;
  compact?: boolean;
}

export function AqiBadge({ pm25, showValue = false, compact = false }: AqiBadgeProps) {
  const { locale } = useI18n();
  const { theme } = useTheme();
  const band = getAqiBand(pm25);

  const bg = theme === 'dark' ? band.badgeDarkBg : band.badgeLightBg;
  const fg = theme === 'dark' ? band.badgeDarkText : band.badgeLightText;
  const label = locale === 'th' ? band.nameTh : band.nameEn;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
      style={{ backgroundColor: bg, color: fg }}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: band.dotColor }}
      />
      {showValue && pm25 != null && Number.isFinite(pm25) && (
        <span className="font-mono-num font-semibold">{pm25.toFixed(1)}</span>
      )}
      <span>{label}</span>
    </span>
  );
}
