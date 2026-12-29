import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Loader2,
  MessageCircle,
  Radio,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  StopCircle,
  WifiOff,
  X,
} from 'lucide-react';
import { LiveShareDurationMode, LiveShareSession } from '../types/station';
import { shareNativeOrWeb } from '../utils/platform';

interface LiveShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  isOnline: boolean;
  session: LiveShareSession | null;
  shareUrl: string;
  remainingMs: number | null;
  isStarting: boolean;
  isRevoking: boolean;
  isRenewing: boolean;
  gpsError: string | null;
  syncError: string | null;
  onStartSharing: (duration: LiveShareDurationMode) => Promise<boolean>;
  onStopSharing: () => Promise<void>;
  onRenewShareLink: (duration?: LiveShareDurationMode) => Promise<boolean>;
}

const DURATION_OPTIONS: Array<{
  id: LiveShareDurationMode;
  label: string;
  sublabel: string;
}> = [
  { id: '15m', label: '15 دقيقة', sublabel: 'مشاركة سريعة وقصيرة' },
  { id: '1h', label: 'ساعة واحدة', sublabel: 'مناسبة لمعظم المشاوير' },
  { id: '3h', label: '3 ساعات', sublabel: 'للرحلات الطويلة والسفر' },
  {
    id: 'manual',
    label: 'حتى الإيقاف اليدوي',
    sublabel: 'تستمر حتى توقفها بنفسك',
  },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function getAccuracyLabel(accuracyMeters: number | null | undefined): string {
  if (accuracyMeters == null) return 'غير محددة';
  const rounded = Math.round(accuracyMeters);
  if (rounded <= 20) return `عالية (±${rounded} م)`;
  if (rounded <= 65) return `متوسطة (±${rounded} م)`;
  return `تقريبية (±${rounded} م)`;
}

export const LiveShareModal: React.FC<LiveShareModalProps> = ({
  isOpen,
  onClose,
  isOnline,
  session,
  shareUrl,
  remainingMs,
  isStarting,
  isRevoking,
  isRenewing,
  gpsError,
  syncError,
  onStartSharing,
  onStopSharing,
  onRenewShareLink,
}) => {
  const [selectedDuration, setSelectedDuration] =
    useState<LiveShareDurationMode>('1h');
  const [consentChecked, setConsentChecked] = useState(true);
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const shareText = `تابع موقعي المباشر الآن عبر تطبيق محطات جي اويل:\n${shareUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const messengerHref = `fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`;
  const fbShareFallbackHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setShareFeedback('تم نسخ رابط المشاركة الآمن بنجاح.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareFeedback('تعذر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدوياً.');
    }
  };

  const handleNativeShare = async () => {
    if (!shareUrl) return;
    const result = await shareNativeOrWeb({
      title: 'موقعي المباشر — محطات جي اويل',
      text: 'تابع موقعي المباشر الآن:',
      url: shareUrl,
    });
    if (result === 'shared') {
      setShareFeedback('تمت مشاركة رابط الموقع المباشر.');
      return;
    }
    if (result === 'cancelled') return;
    await handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-share-modal-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                session ? 'bg-emerald-600' : 'bg-blue-600'
              }`}
            >
              <Radio className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2
                id="live-share-modal-title"
                className="text-base font-bold leading-tight"
              >
                مشاركة موقعي المباشر
              </h2>
              <p className="text-xs text-slate-300">
                {session
                  ? 'المشاركة نشطة — تحديث تلقائي للموقع المباشر'
                  : 'رابط خاص وآمن لمتابعة موقعك لحظة بلحظة'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق مشاركة الموقع المباشر"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {!isOnline && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                لا يوجد اتصال بالإنترنت حالياً. يتطلب تحديث ومشاركة الموقع المباشر اتصالاً بالإنترنت.
              </span>
            </div>
          )}

          {gpsError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs leading-relaxed">
              {gpsError}
            </div>
          )}

          {syncError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
              {syncError}
            </div>
          )}

          {session ? (
            /* Active Live Share User Control Panel */
            <div className="space-y-4">
              {/* Status & Countdown Card */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>الحالة: مشاركة الموقع المباشر نشطة</span>
                  </span>
                  <span className="text-xs font-bold text-emerald-800 bg-white border border-emerald-200 px-2.5 py-1 rounded-xl font-mono-num">
                    {remainingMs !== null
                      ? `المتبقي: ${formatCountdown(remainingMs)}`
                      : 'حتى الإيقاف اليدوي'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-white rounded-xl border border-emerald-100 p-2.5">
                  <div>
                    <div className="text-slate-500">الإحداثيات الحية</div>
                    <div
                      className="font-bold text-slate-900 font-mono-num mt-0.5 truncate"
                      dir="ltr"
                    >
                      {session.lastPosition
                        ? `${session.lastPosition.lat.toFixed(
                            5
                          )}, ${session.lastPosition.lng.toFixed(5)}`
                        : 'جاري القراءة...'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">مستوى الدقة وآخر تحديث</div>
                    <div className="font-semibold text-slate-800 mt-0.5 truncate">
                      {getAccuracyLabel(session.lastPosition?.accuracy)}
                      {session.lastUpdatedAt
                        ? ` · ${new Date(
                            session.lastUpdatedAt
                          ).toLocaleTimeString('ar-SA', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>

              {/* Secure Link Display + Copy */}
              <div className="space-y-2">
                <label
                  htmlFor="live-share-url-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  رابط المشاركة الخاص والآمن
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="live-share-url-input"
                    type="text"
                    readOnly
                    dir="ltr"
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono-num text-slate-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>نسخ الرابط</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Share Channels */}
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>واتساب</span>
                </a>
                <a
                  href={messengerHref}
                  onClick={(e) => {
                    if (!/android|iphone|ipad/i.test(navigator.userAgent)) {
                      e.preventDefault();
                      void handleNativeShare();
                    }
                  }}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="مشاركة عبر ماسنجر"
                  className="min-h-[44px] px-2.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>ماسنجر</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Share2 className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>تطبيق آخر</span>
                </button>
              </div>

              {shareFeedback && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center justify-between gap-2">
                  <span>{shareFeedback}</span>
                  {!/android|iphone|ipad/i.test(navigator.userAgent) && (
                    <a
                      href={fbShareFallbackHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 underline shrink-0"
                    >
                      فيسبوك
                    </a>
                  )}
                </div>
              )}

              {/* Control Actions: Renew Link + Immediate Stop */}
              <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isRenewing || isRevoking || !isOnline}
                    onClick={() => void onRenewShareLink()}
                    className="flex-1 min-w-[160px] min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isRenewing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-blue-600" />
                    )}
                    <span>تجديد رابط المشاركة</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRevoking || isRenewing}
                    onClick={() => void onStopSharing()}
                    className="flex-1 min-w-[160px] min-h-[44px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isRevoking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <StopCircle className="w-4 h-4" />
                    )}
                    <span>إيقاف المشاركة فوراً</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed text-center">
                  عند الإيقاف أو تجديد الرابط، يتم إلغاء صلاحية الرابط القديم فوراً ولا يستطيع أي شخص رؤية موقعك.
                </p>
              </div>
            </div>
          ) : (
            /* Start New Live Share Setup & Explicit Consent */
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <span>اختر مدة صلاحية رابط المشاركة</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = selectedDuration === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedDuration(opt.id)}
                        className={`p-3 rounded-xl border text-right transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="text-xs sm:text-sm font-bold">
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {opt.sublabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Privacy & Consent Gate */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  أوافق على مشاركة موقعي المباشر مع من يمتلك الرابط السري فقط، مع إمكانية الإيقاف الفوري في أي وقت.
                </span>
              </label>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-start gap-2 text-xs text-emerald-900">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  يتم توليد رابط عشوائي مشفر يصعب تخمينه، وتنتهي صلاحيته تلقائياً عند انتهاء المدة أو فور الضغط على إيقاف.
                </span>
              </div>

              <button
                type="button"
                disabled={!consentChecked || isStarting || !isOnline}
                onClick={() => void onStartSharing(selectedDuration)}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-colors"
              >
                {isStarting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تحديد موقعك وإنشاء الرابط...</span>
                  </>
                ) : (
                  <>
                    <Radio className="w-4 h-4" />
                    <span>تحديد موقعي وإنشاء رابط مشاركة مباشر</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
