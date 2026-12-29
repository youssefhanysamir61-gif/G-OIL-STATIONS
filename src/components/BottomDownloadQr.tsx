import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  getPublicWebOrigin,
  isNativePlatform,
  isPlayStoreBuild,
} from '../utils/platform';

export const BottomDownloadQr: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const isStoreOrNative = isPlayStoreBuild() || isNativePlatform();
  const publicOrigin = getPublicWebOrigin();
  const downloadUrl = publicOrigin ? `${publicOrigin}/` : '';

  useEffect(() => {
    if (!downloadUrl) return;
    let active = true;
    QRCode.toDataURL(downloadUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore QR generation failure
      });
    return () => {
      active = false;
    };
  }, [downloadUrl]);

  const handleCopy = async () => {
    if (!downloadUrl) return;
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsZoomOpen(true)}
        title="باركود التنزيل المباشر للتطبيق"
        aria-label="باركود التنزيل المباشر للتطبيق"
        className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 transition-colors shrink-0"
      >
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="باركود تنزيل التطبيق"
            className="w-8 h-8 rounded-md bg-white border border-slate-200 p-0.5 shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-md bg-white border border-slate-200 flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5 text-slate-800" />
          </div>
        )}
        <span className="text-[10px] sm:text-[11px] font-bold text-slate-800 whitespace-nowrap leading-tight">
          باركود التنزيل المباشر
        </span>
      </button>

      {isZoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-download-title"
        >
          <div className="w-full max-w-xs rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl space-y-3.5 text-center">
            <div className="flex items-center justify-between">
              <h3
                id="qr-download-title"
                className="text-sm sm:text-base font-bold text-slate-900"
              >
                باركود التنزيل المباشر
              </h3>
              <button
                type="button"
                onClick={() => setIsZoomOpen(false)}
                aria-label="إغلاق"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mx-auto w-44 h-44 rounded-2xl border border-slate-200 bg-white p-2.5 flex items-center justify-center shadow-inner">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="باركود التنزيل المباشر لتطبيق محطات جي اويل"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-20 h-20 text-slate-800" />
              )}
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {isStoreOrNative ? (
                <>
                  امسح الباركود لفتح ومشاركة تطبيق <strong>محطات جي اويل</strong>{' '}
                  مباشرة مع أصدقائك.
                </>
              ) : (
                <>
                  امسح الباركود بكاميرا الجوال لفتح تطبيق{' '}
                  <strong>محطات جي اويل</strong> وتثبيته مباشرة على جهازك.
                </>
              )}
            </p>

            {!isStoreOrNative && isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={() => void install()}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>تثبيت الآن على هذا الجهاز</span>
              </button>
            )}

            {!isStoreOrNative && !isInstallable && !isInstalled && (
              <p className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                {isIOS
                  ? 'على آيفون: اضغط «مشاركة» ثم «إضافة إلى الشاشة الرئيسية».'
                  : 'على أندرويد أو الكمبيوتر: من قائمة المتصفح اختر «تثبيت التطبيق».'}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>تم نسخ الرابط</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-600" />
                  <span>نسخ رابط التطبيق</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
