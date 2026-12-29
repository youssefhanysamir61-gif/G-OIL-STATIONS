import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  MessageSquare,
  Phone,
  Plus,
  Send,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { EmergencyContact, GasStation, GpsPosition } from '../types/station';
import {
  buildSosMessage,
  normalizeSaudiPhoneForWa,
} from '../hooks/useEmergencySos';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';
import { shareNativeOrWeb } from '../utils/platform';

interface SosEmergencyModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPosition: GpsPosition | null;
  stations: GasStation[];
  contacts: EmergencyContact[];
  onAddContact: (name: string, phone: string) => void;
  onRemoveContact: (id: string) => void;
  onRefreshGps: () => void;
}

const QUICK_NOTES = [
  'تعطل السيارة على الطريق',
  'نفاد الوقود وأحتاج مساعدة',
  'حالة طارئة ومحتاج تواصل فوري',
  'أحتاج موقعي للمساعدة الطبية',
];

export const SosEmergencyModal: React.FC<SosEmergencyModalProps> = ({
  isOpen,
  onClose,
  currentPosition,
  stations,
  contacts,
  onAddContact,
  onRemoveContact,
  onRefreshGps,
}) => {
  const [customNote, setCustomNote] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const sosMessage = useMemo(
    () =>
      buildSosMessage({
        position: currentPosition,
        stations,
        customNote,
      }),
    [currentPosition, stations, customNote]
  );

  const nearestStationInfo = useMemo(() => {
    if (!currentPosition || stations.length === 0) return null;
    let nearest = stations[0];
    let minDist = haversineDistanceMeters(currentPosition, {
      lat: nearest.lat,
      lng: nearest.lng,
    });
    for (let i = 1; i < stations.length; i++) {
      const d = haversineDistanceMeters(currentPosition, {
        lat: stations[i].lat,
        lng: stations[i].lng,
      });
      if (d < minDist) {
        minDist = d;
        nearest = stations[i];
      }
    }
    return { name: nearest.name, distanceMeters: minDist };
  }, [currentPosition, stations]);

  if (!isOpen) return null;

  const mapUrl = currentPosition
    ? `https://maps.google.com/?q=${currentPosition.lat.toFixed(6)},${currentPosition.lng.toFixed(6)}`
    : undefined;

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(sosMessage);
      setCopied(true);
      setStatusMsg('تم نسخ رسالة الاستغاثة وموقعك المباشر بنجاح.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatusMsg('تعذر النسخ التلقائي — يمكنك استخدام أزرار الإرسال المباشر بالأسفل.');
    }
  };

  const handleOneTapShare = async () => {
    setStatusMsg(null);
    const result = await shareNativeOrWeb({
      title: 'رسالة استغاثة عاجلة',
      text: sosMessage,
      url: mapUrl,
    });
    if (result === 'shared') {
      setStatusMsg('تمت مشاركة موقعك المباشر ورسالة الاستغاثة.');
      return;
    }
    if (result === 'cancelled') return;
    await handleCopyMessage();
  };

  const handleAddContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newName.trim() || !newPhone.trim()) {
      setFormError('يرجى كتابة الاسم ورقم الجوال.');
      return;
    }
    const digits = newPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      setFormError('يرجى إدخال رقم جوال صحيح.');
      return;
    }
    onAddContact(newName, newPhone);
    setNewName('');
    setNewPhone('');
  };

  const genericWhatsAppHref = `https://wa.me/?text=${encodeURIComponent(sosMessage)}`;
  const genericSmsHref = `sms:?body=${encodeURIComponent(sosMessage)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-red-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-red-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="sos-modal-title" className="text-base font-bold leading-tight">
                زر الاستغاثة الطارئ
              </h2>
              <p className="text-xs text-red-100">
                إرسال موقعك المباشر لأصحابك بضغطة واحدة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الاستغاثة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-100 hover:text-white hover:bg-red-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Live GPS Coordinates Banner */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">
                موقعك المباشر الحالي
              </div>
              {currentPosition ? (
                <>
                  <div
                    className="text-sm font-bold text-slate-900 font-mono-num mt-0.5 truncate"
                    dir="ltr"
                  >
                    {currentPosition.lat.toFixed(5)}, {currentPosition.lng.toFixed(5)}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {nearestStationInfo
                      ? `أقرب محطة: ${nearestStationInfo.name} (${formatDistanceAr(
                          nearestStationInfo.distanceMeters
                        )})`
                      : currentPosition.accuracy
                        ? `دقة الموقع: ±${Math.round(currentPosition.accuracy)} م`
                        : 'إحداثيات جاهزة للإرسال'}
                  </div>
                </>
              ) : (
                <div className="text-xs text-amber-700 font-medium mt-0.5">
                  لم يتم التقاط موقعك بعد — اضغط تحديث الموقع الآن
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onRefreshGps}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <Crosshair className="w-4 h-4 text-blue-600" />
              <span>تحديث الموقع</span>
            </button>
          </div>

          {/* Quick Emergency Note */}
          <div>
            <label
              htmlFor="sos-custom-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              تفاصيل الحالة (اختياري)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_NOTES.map((note) => (
                <button
                  key={note}
                  type="button"
                  onClick={() => setCustomNote(note)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-medium border transition-colors ${
                    customNote === note
                      ? 'bg-red-50 border-red-300 text-red-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {note}
                </button>
              ))}
            </div>
            <input
              id="sos-custom-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="اكتب ملاحظة مختصرة لرسالة الاستغاثة..."
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          {/* Primary One-Tap SOS Actions */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void handleOneTapShare()}
              className="w-full min-h-[50px] px-4 py-3 bg-red-600 hover:bg-red-700 text-white font-bold text-sm sm:text-base rounded-xl shadow-md flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-5 h-5 shrink-0" />
              <span>مشاركة الموقع ورسالة الاستغاثة بضغطة واحدة</span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <a
                href={genericWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>واتساب</span>
              </a>
              <a
                href={genericSmsHref}
                className="min-h-[44px] px-2.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>رسالة نصية</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-600 shrink-0" />
                    <span>نسخ الرسالة</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
              {statusMsg}
            </div>
          )}

          {/* Family Emergency Contacts */}
          <div className="border-t border-slate-200 pt-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-red-600" />
                <span>أرقام أصحابك للطوارئ ({contacts.length})</span>
              </h3>
              <span className="text-[11px] text-slate-500">محفوظة على جهازك</span>
            </div>

            <form
              onSubmit={handleAddContactSubmit}
              className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="الاسم (مثلاً: صديقي أحمد / خالد)"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <input
                type="tel"
                dir="ltr"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="05xxxxxxxx"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 text-left font-mono-num focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="submit"
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة</span>
              </button>
            </form>

            {formError && (
              <p className="text-xs text-red-600 font-medium">{formError}</p>
            )}

            {contacts.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                أضف أرقام أصحابك لإرسال موقعك المباشر لهم بضغطة واحدة عبر واتساب أو رسالة نصية.
              </div>
            ) : (
              <div className="space-y-2">
                {contacts.map((contact) => {
                  const waNumber = normalizeSaudiPhoneForWa(contact.phone);
                  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(
                    sosMessage
                  )}`;
                  const smsHref = `sms:${contact.phone}?body=${encodeURIComponent(
                    sosMessage
                  )}`;
                  const telHref = `tel:${contact.phone}`;

                  return (
                    <div
                      key={contact.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {contact.name}
                        </div>
                        <div
                          className="text-xs text-slate-500 font-mono-num"
                          dir="ltr"
                        >
                          {contact.phone}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>واتساب</span>
                        </a>
                        <a
                          href={smsHref}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>رسالة</span>
                        </a>
                        <a
                          href={telHref}
                          aria-label={`اتصال بـ ${contact.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 flex items-center justify-center transition-colors"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onRemoveContact(contact.id)}
                          aria-label={`حذف ${contact.name}`}
                          className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
