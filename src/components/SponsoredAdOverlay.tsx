import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { SponsoredAd } from '../types/station';

export function getSponsoredVideoEmbedUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // YouTube formats
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
      return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&playsinline=1&rel=0`;
    }
    return null;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) {
      return `https://www.youtube-nocookie.com/embed/${vParam}?autoplay=1&mute=1&playsinline=1&rel=0`;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (
      (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
      parts[1] &&
      /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])
    ) {
      return `https://www.youtube-nocookie.com/embed/${parts[1]}?autoplay=1&mute=1&playsinline=1&rel=0`;
    }
    return null;
  }

  // Vimeo formats
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const id = parts[0] === 'video' ? parts[1] : parts[0];
    if (id && /^\d{5,15}$/.test(id)) {
      return `https://player.vimeo.com/video/${id}?autoplay=1&muted=1`;
    }
    return null;
  }

  return null;
}

interface SponsoredAdOverlayProps {
  ad: SponsoredAd;
  isPreview?: boolean;
  onClose: () => void;
}

export const SponsoredAdOverlay: React.FC<SponsoredAdOverlayProps> = ({
  ad,
  isPreview = false,
  onClose,
}) => {
  const [mediaError, setMediaError] = useState(false);

  useEffect(() => {
    setMediaError(false);
  }, [ad.mediaUrl, ad.mediaType]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const embedUrl = useMemo(() => {
    if (ad.mediaType !== 'video') return null;
    return getSponsoredVideoEmbedUrl(ad.mediaUrl);
  }, [ad.mediaType, ad.mediaUrl]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ad.title || 'إعلان ممول'}
      className="fixed inset-0 z-[70] bg-slate-950/96 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar with prominent X close button */}
      <div className="shrink-0 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isPreview ? 'معاينة الإعلان الممول' : 'إعلان ممول'}</span>
          </span>
          {ad.title && (
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {ad.title}
            </h2>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق الإعلان والدخول إلى التطبيق"
          className="min-h-[44px] px-3 sm:px-4 rounded-full bg-white/15 hover:bg-white/25 active:bg-white/30 text-white border border-white/30 flex items-center gap-1.5 text-xs sm:text-sm font-bold transition-colors shrink-0 shadow-lg"
        >
          <span className="hidden sm:inline">دخول للتطبيق</span>
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Media Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6">
        {mediaError ? (
          <div className="max-w-sm w-full rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center space-y-3">
            <p className="text-sm font-bold text-white">
              تعذر عرض محتوى الإعلان حالياً
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              تأكد من صحة رابط الصورة أو الفيديو أو اضغط للدخول إلى التطبيق.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors"
            >
              الدخول إلى التطبيق
            </button>
          </div>
        ) : ad.mediaType === 'image' ? (
          <img
            src={ad.mediaUrl}
            alt={ad.title || 'إعلان ممول'}
            onError={() => setMediaError(true)}
            className="max-w-full max-h-[82dvh] w-auto h-auto object-contain rounded-2xl shadow-2xl select-none"
          />
        ) : embedUrl ? (
          <div className="w-full max-w-4xl aspect-video max-h-[80dvh] rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/10">
            <iframe
              src={embedUrl}
              title={ad.title || 'فيديو إعلان ممول'}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0"
            />
          </div>
        ) : (
          <video
            src={ad.mediaUrl}
            controls
            autoPlay
            playsInline
            muted
            onError={() => setMediaError(true)}
            className="max-w-full max-h-[82dvh] w-auto h-auto rounded-2xl shadow-2xl bg-black"
          />
        )}
      </div>

      {/* Subtle Bottom Action for Mobile */}
      <div className="shrink-0 pb-5 pt-2 px-4 flex justify-center sm:hidden">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-6 py-2 rounded-full bg-white text-slate-950 text-sm font-bold flex items-center gap-2 shadow-xl active:scale-95 transition-transform"
        >
          <span>تخطي والدخول إلى التطبيق</span>
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
