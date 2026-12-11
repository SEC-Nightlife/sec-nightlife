import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { format, parseISO, isToday, isTomorrow } from 'date-fns';
import { Clock, MapPin, Users } from 'lucide-react';
import { getEventImage, NIGHTLIFE_PLACEHOLDERS } from '@/lib/placeholders';
import { useMoney } from '@/hooks/useMoney';
import PosterFrame, { FEATURED_POSTER_MAX_HEIGHT } from '@/components/media/PosterFrame';

export default function FeaturedEventCard({ event, maxHeight = FEATURED_POSTER_MAX_HEIGHT }) {
  const money = useMoney();
  const [imgError, setImgError] = useState(false);
  const [ratio, setRatio] = useState(null);
  if (!event?.id) return null;

  const imgSrc = imgError ? NIGHTLIFE_PLACEHOLDERS.event : getEventImage(event?.cover_image_url);
  const cardWidth = ratio
    ? `min(78vw, 280px, calc((${maxHeight}) * ${ratio}))`
    : 'min(78vw, 280px)';

  const getDateLabel = () => {
    if (!event.date) return '';
    const date = parseISO(event.date);
    if (isToday(date)) return 'Tonight';
    if (isTomorrow(date)) return 'Tomorrow';
    return format(date, 'EEE, MMM d');
  };

  return (
    <Link
      to={createPageUrl(`EventDetails?id=${event.id}`)}
      style={{
        display: 'block',
        textDecoration: 'none',
        width: cardWidth,
        maxWidth: '100%',
      }}
    >
      <div
        style={{
          borderRadius: 'var(--radius-xl)',
          overflow: 'hidden',
          border: '1px solid var(--sec-border)',
          backgroundColor: 'var(--sec-bg-card)',
          boxShadow: 'var(--shadow-card)',
          transition: 'border-color var(--transition-base), transform var(--transition-base)',
        }}
        onMouseEnter={e => {
          e.currentTarget.style.borderColor = 'var(--sec-border-hover)';
          e.currentTarget.style.transform = 'translateY(-2px)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.borderColor = 'var(--sec-border)';
          e.currentTarget.style.transform = 'translateY(0)';
        }}
      >
        <PosterFrame
          src={imgSrc}
          alt={event.title}
          maxHeight={maxHeight}
          onRatio={setRatio}
          onError={() => setImgError(true)}
          style={{ borderRadius: 0 }}
        />

        <div style={{ padding: '12px 14px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
            <span style={{
              fontSize: 11, fontWeight: 600, letterSpacing: '0.08em',
              textTransform: 'uppercase', color: 'var(--sec-text-muted)',
            }}>
              {getDateLabel()}
            </span>
            {event.is_featured ? (
              <span className="sec-badge-pill sec-badge-gold">Featured</span>
            ) : null}
          </div>
          <h3 style={{
            fontSize: 16, fontWeight: 700, color: 'var(--sec-text-primary)',
            marginBottom: 8, letterSpacing: '-0.02em',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {event.title}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, color: 'var(--sec-text-muted)', fontSize: 12, flexWrap: 'wrap' }}>
            {event.start_time && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Clock size={11} strokeWidth={1.5} />
                {event.start_time}
              </span>
            )}
            {event.city && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={11} strokeWidth={1.5} />
                {event.city}
              </span>
            )}
            {event.has_entrance_fee && event.entrance_fee_amount > 0 && (
              <span style={{ fontWeight: 600, color: 'var(--sec-text-secondary)' }}>
                Door {money.format(event.entrance_fee_amount)}
              </span>
            )}
            {event.total_attending > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Users size={11} strokeWidth={1.5} />
                {event.total_attending}
              </span>
            )}
          </div>
          {event.stats?.general && event.stats?.vip && (
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--sec-text-muted)', lineHeight: 1.35 }}>
              Table slots · Gen{' '}
              {event.stats.general.tables_remaining ?? '—'}
              {' · VIP '}
              {event.stats.vip.tables_remaining ?? '—'}
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
