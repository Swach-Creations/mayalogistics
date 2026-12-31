import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { isSafeCtaUrl, isSafeMediaUrl } from '../lib/media-upload';

export type PublicOffer = {
  id: string;
  title: string;
  short_description: string;
  detailed_text: string;
  validity_text: string;
  media_type: 'none' | 'image' | 'video';
  media_url: string;
  media_alt: string;
  cta_text: string;
  cta_url: string;
  start_date: string | null;
  end_date: string | null;
  display_order: number;
};

const SESSION_KEY = 'maya_offers_popup_seen';
const POPUP_DELAY_MS = 2000;

export function OfferModalCard({
  offers,
  initialIndex = 0,
  onClose,
  previewMode = false,
}: {
  offers: PublicOffer[];
  initialIndex?: number;
  onClose: () => void;
  previewMode?: boolean;
}) {
  const [index, setIndex] = useState(initialIndex);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const safeIndex = Math.min(Math.max(index, 0), Math.max(offers.length - 1, 0));
  const offer = offers[safeIndex];
  const hasMultiple = offers.length > 1;

  const pauseVideo = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
  }, []);

  const go = useCallback(
    (delta: number) => {
      pauseVideo();
      setIndex((prev) => (prev + delta + offers.length) % offers.length);
    },
    [offers.length, pauseVideo],
  );

  useEffect(() => {
    setIndex(initialIndex);
  }, [initialIndex, offers.length]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        pauseVideo();
        onClose();
      } else if (hasMultiple && event.key === 'ArrowRight') {
        event.preventDefault();
        go(1);
      } else if (hasMultiple && event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      pauseVideo();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      prevFocused?.focus();
    };
  }, [go, hasMultiple, onClose, pauseVideo]);

  if (!offer) return null;

  const showMedia = offer.media_type !== 'none' && isSafeMediaUrl(offer.media_url);
  const showCta = Boolean(offer.cta_text && isSafeCtaUrl(offer.cta_url));
  const isExternalCta = showCta && /^https:\/\//i.test(offer.cta_url);

  const handleClose = () => {
    pauseVideo();
    onClose();
  };

  return (
    <div
      className="offer-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        className="offer-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="maya-offer-modal-title"
      >
        <div className="offer-modal-topbar">
          <div className="offer-modal-badges">
            <span className="offer-kicker">{previewMode ? 'Offer preview' : 'Maya Logistics Offer'}</span>
            {hasMultiple && (
              <span className="offer-counter" aria-live="polite">
                {safeIndex + 1} of {offers.length}
              </span>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="offer-close-btn"
            aria-label="Close offer popup"
            onClick={handleClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="offer-modal-body">
          {showMedia && (
            <div className="offer-media-wrap">
              {offer.media_type === 'image' ? (
                <img
                  src={offer.media_url}
                  alt={offer.media_alt || offer.title}
                  loading="eager"
                />
              ) : (
                <video
                  key={offer.media_url}
                  ref={videoRef}
                  src={offer.media_url}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={offer.media_alt || offer.title}
                />
              )}
            </div>
          )}

          <div className="offer-content">
            <h2 id="maya-offer-modal-title">{offer.title}</h2>
            {offer.short_description && (
              <p className="offer-short">{offer.short_description}</p>
            )}
            {offer.detailed_text && (
              <p className="offer-detail">{offer.detailed_text}</p>
            )}
            {(offer.validity_text || offer.end_date) && (
              <p className="offer-validity">
                {offer.validity_text || `Valid until ${offer.end_date}`}
              </p>
            )}

            <div className="offer-actions-row">
              {showCta && (
                <a
                  className="button button-red offer-cta-btn"
                  href={offer.cta_url}
                  target={isExternalCta ? '_blank' : undefined}
                  rel={isExternalCta ? 'noopener noreferrer' : undefined}
                  onClick={previewMode ? (e) => e.preventDefault() : handleClose}
                >
                  {offer.cta_text} <span aria-hidden="true">{isExternalCta ? '↗' : '→'}</span>
                </a>
              )}
              {hasMultiple && (
                <div className="offer-nav-controls" aria-label="Browse offers">
                  <button
                    type="button"
                    className="offer-nav-btn"
                    aria-label="Previous offer"
                    onClick={() => go(-1)}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <div className="offer-dots" role="tablist" aria-label="Offer slides">
                    {offers.map((item, dotIdx) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={dotIdx === safeIndex}
                        aria-label={`View offer ${dotIdx + 1}: ${item.title}`}
                        className={dotIdx === safeIndex ? 'offer-dot is-active' : 'offer-dot'}
                        onClick={() => {
                          pauseVideo();
                          setIndex(dotIdx);
                        }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className="offer-nav-btn"
                    aria-label="Next offer"
                    onClick={() => go(1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OffersPopup() {
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') return;
    } catch {
      // Proceed gracefully if storage is restricted.
    }

    let cancelled = false;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      if (cancelled || window.location.pathname.replace(/\/+$/, '') !== '') return;
      try {
        const res = await fetch('/api/offers', {
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return;
        const data = (await res.json()) as unknown;
        if (cancelled || !Array.isArray(data) || data.length === 0) return;
        if (window.location.pathname.replace(/\/+$/, '') !== '') return;
        try {
          sessionStorage.setItem(SESSION_KEY, '1');
        } catch {
          // Ignore storage quota/privacy mode errors.
        }
        setOffers(data as PublicOffer[]);
        setOpen(true);
      } catch {
        // Keep homepage clean when API is offline or request aborted.
      }
    }, POPUP_DELAY_MS);

    const onPageHide = () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
    window.addEventListener('pagehide', onPageHide);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  if (!open || offers.length === 0) return null;
  return <OfferModalCard offers={offers} onClose={() => setOpen(false)} />;
}
