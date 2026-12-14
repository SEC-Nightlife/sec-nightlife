import React from 'react';
import { Globe, MapPin, Flag } from 'lucide-react';
import { usePreferences } from '@/context/PreferencesContext';
import { FEED_SCOPE_LABELS } from '@/hooks/useFeedScope';
import { countryName } from '@/lib/countries';

const OPTIONS = [
  { value: 'local', icon: MapPin },
  { value: 'national', icon: Flag },
  { value: 'worldwide', icon: Globe },
];

/** Segmented control for what feeds show: near me, my country, or worldwide. */
export default function FeedScopeToggle({ compact = false }) {
  const { feedScope, setFeedScope, viewerCountryCode } = usePreferences();
  const nationalLabel = viewerCountryCode ? countryName(viewerCountryCode) : FEED_SCOPE_LABELS.national;
  return (
    <div
      role="radiogroup"
      aria-label="Show content from"
      style={{
        display: 'flex',
        width: compact ? 'auto' : '100%',
        flex: compact ? '1 1 auto' : '1 1 280px',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
        padding: 3,
        gap: 2,
        borderRadius: 999,
        background: 'var(--sec-bg-card)',
        border: '1px solid var(--sec-border)',
      }}
    >
      {OPTIONS.map(({ value, icon: Icon }) => {
        const active = feedScope === value;
        const label = value === 'national' ? nationalLabel : FEED_SCOPE_LABELS[value];
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={label}
            onClick={() => setFeedScope(value)}
            style={{
              display: 'flex',
              flex: '1 1 0',
              minWidth: 0,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              padding: compact ? '6px 6px' : '7px 8px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              background: active ? 'var(--sec-accent)' : 'transparent',
              color: active ? 'var(--sec-bg-base)' : 'var(--sec-text-secondary)',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <Icon size={13} strokeWidth={2} style={{ flexShrink: 0 }} />
            {compact && !active ? null : (
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
