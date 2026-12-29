import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';

import { getPublicWebOrigin } from '../utils/platform';

interface LinksModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchMode: (mode: 'admin' | 'user') => void;
}

export const LinksModal: React.FC<LinksModalProps> = ({
  isOpen,
  onClose,
  onSwitchMode,
}) => {
  const [copiedKey, setCopiedKey] = useState<'admin' | 'user' | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');

  const baseOrigin = getPublicWebOrigin();
  const userUrl = baseOrigin ? `${baseOrigin}/` : '';
  const adminUrl = baseOrigin ? `${baseOrigin}/?mode=admin` : '';

  useEffect(() => {
    if (!isOpen || !userUrl) return;
    let active = true;
    QRCode.toDataURL(userUrl, {
      width: 160,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, userUrl]);

  if (!isOpen) return null;

  const copyLink = async (key: 'admin' | 'user', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="links-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <h2
              id="links-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900"
            >
              روابط التطبيق والتنزيل المباشر
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* 1. User / Transaction Link */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                1. رابط المستخدمين والمعاملة (عرض وتوجيه مباشر فقط)
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              تظهر فيه المحطات التي يضيفها الأدمن فقط مع البحث في السعودية والتوجيه
              المباشر دون إمكانية الحذف أو التعديل.
            </p>
            <div
              dir="ltr"
              className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono-num text-slate-700 truncate"
            >
              {userUrl}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyLink('user', userUrl)}
                className="flex-1 min-h-[42px] px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedKey === 'user' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-600" />
                    <span>نسخ رابط المستخدمين</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSwitchMode('user');
                  onClose();
                }}
                className="min-h-[42px] px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>فتح</span>
              </button>
            </div>
          </div>

          {/* 2. Admin Link */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                2. رابط الأدمن (إضافة وإدارة المحطات والصور)
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              مخصص للأدمن لتسجيل الدخول بحساب جوجل وإضافة المحطات الجديدة
              ورفع صورها وتعديلها ليتم مزامنتها فوراً مع رابط المستخدمين.
            </p>
            <div
              dir="ltr"
              className="px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs font-mono-num text-slate-700 truncate"
            >
              {adminUrl}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyLink('admin', adminUrl)}
                className="flex-1 min-h-[42px] px-3 py-2 bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                {copiedKey === 'admin' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-emerald-700" />
                    <span>نسخ رابط الأدمن</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSwitchMode('admin');
                  onClose();
                }}
                className="min-h-[42px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>فتح الأدمن</span>
              </button>
            </div>
          </div>

          {/* 3. Direct Download QR Barcode */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center gap-3.5">
            <div className="w-20 h-20 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="باركود التنزيل المباشر"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-10 h-10 text-slate-700" />
              )}
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                3. باركود التنزيل المباشر للمستخدمين
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                امسح الباركود بكاميرا أي جوال لفتح التطبيق مباشرة وتثبيته دون إظهار خيارات الأدمن.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
