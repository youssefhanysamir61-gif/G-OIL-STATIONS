import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  MapPin,
  MessageSquare,
  Navigation,
  Plus,
  Radar,
  Send,
  Share2,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  EmergencyContact,
  GasStation,
  GpsPosition,
  LatLng,
  SafeArrivalConfig,
} from '../types/station';
import { SearchedMapLocation } from './MapSearchBar';
import { normalizeSaudiPhoneForWa } from '../hooks/useEmergencySos';
import { buildSafeArrivalMessage } from '../hooks/useSafeArrival';
import { formatDistanceAr } from '../utils/geo';
import {
  MISTER_TITLE,
  formatMisterName,
  stripMisterPrefix,
} from '../utils/directionsAr';
import { shareNativeOrWeb } from '../utils/platform';

interface PickedDestination {
  name: string;
  lat: number;
  lng: number;
}

interface SafeArrivalModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SafeArrivalConfig | null;
  savedUserName: string;
  lastPosition: GpsPosition | null;
  currentAppPosition: GpsPosition | null;
  distanceToDestinationMeters: number | null;
  gpsError: string | null;
  weakAccuracyNotice: string | null;
  stations: GasStation[];
  activeDestination: GasStation | null;
  selectedStation: GasStation | null;
  searchedLocation: SearchedMapLocation | null;
  pickedDestination: PickedDestination | null;
  contacts: EmergencyContact[];
  liveShareUrl: string | null;
  onAddContact: (name: string, phone: string) => void;
  onRequestMapPickDestination: () => void;
  onActivate: (params: {
    userName: string;
    destinationName: string;
    destination: LatLng;
    stationId?: string;
    radiusMeters: number;
    contactName: string;
    contactPhone: string;
    consentGranted: boolean;
  }) => Promise<boolean>;
  onCancel: () => void;
}

const RADIUS_OPTIONS = [100, 150, 250, 350];

export const SafeArrivalModal: React.FC<SafeArrivalModalProps> = ({
  isOpen,
  onClose,
  config,
  savedUserName,
  lastPosition,
  currentAppPosition,
  distanceToDestinationMeters,
  gpsError,
  weakAccuracyNotice,
  stations,
  activeDestination,
  selectedStation,
  searchedLocation,
  pickedDestination,
  contacts,
  liveShareUrl,
  onAddContact,
  onRequestMapPickDestination,
  onActivate,
  onCancel,
}) => {
  const defaultDest = useMemo(() => {
    if (pickedDestination) {
      return {
        name: pickedDestination.name,
        coords: { lat: pickedDestination.lat, lng: pickedDestination.lng },
        stationId: undefined as string | undefined,
      };
    }
    if (activeDestination) {
      return {
        name: activeDestination.name,
        coords: { lat: activeDestination.lat, lng: activeDestination.lng },
        stationId: activeDestination.id,
      };
    }
    if (selectedStation) {
      return {
        name: selectedStation.name,
        coords: { lat: selectedStation.lat, lng: selectedStation.lng },
        stationId: selectedStation.id,
      };
    }
    if (searchedLocation) {
      return {
        name: searchedLocation.name,
        coords: { lat: searchedLocation.lat, lng: searchedLocation.lng },
        stationId: undefined as string | undefined,
      };
    }
    if (stations.length > 0) {
      return {
        name: stations[0].name,
        coords: { lat: stations[0].lat, lng: stations[0].lng },
        stationId: stations[0].id,
      };
    }
    return null;
  }, [
    pickedDestination,
    activeDestination,
    selectedStation,
    searchedLocation,
    stations,
  ]);

  const [userName, setUserName] = useState(() =>
    stripMisterPrefix(savedUserName)
  );
  const [destName, setDestName] = useState(defaultDest?.name ?? '');
  const [destCoords, setDestCoords] = useState<LatLng | null>(
    defaultDest?.coords ?? null
  );
  const [destStationId, setDestStationId] = useState<string | undefined>(
    defaultDest?.stationId
  );
  const [radiusMeters, setRadiusMeters] = useState<number>(150);
  const [selectedContactId, setSelectedContactId] = useState<string>(
    contacts[0]?.id ?? ''
  );
  const [showNewFriendForm, setShowNewFriendForm] = useState(
    contacts.length === 0
  );
  const [newFriendName, setNewFriendName] = useState('');
  const [newFriendPhone, setNewFriendPhone] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [includeLiveLink, setIncludeLiveLink] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Sync picked destination when user returns from map tap
  React.useEffect(() => {
    if (pickedDestination) {
      setDestName(pickedDestination.name);
      setDestCoords({ lat: pickedDestination.lat, lng: pickedDestination.lng });
      setDestStationId(undefined);
    }
  }, [pickedDestination]);

  // Pre-fill default destination if none set yet when opening
  React.useEffect(() => {
    if (isOpen && !destCoords && defaultDest) {
      setDestName(defaultDest.name);
      setDestCoords(defaultDest.coords);
      setDestStationId(defaultDest.stationId);
    }
    if (isOpen) {
      setUserName(stripMisterPrefix(savedUserName));
    }
  }, [isOpen, destCoords, defaultDest, savedUserName]);

  React.useEffect(() => {
    if (!selectedContactId && contacts.length > 0) {
      setSelectedContactId(contacts[0].id);
      setShowNewFriendForm(false);
    }
  }, [contacts, selectedContactId]);

  const arrivalMessage = useMemo(() => {
    if (!config) return '';
    const base = buildSafeArrivalMessage(config);
    if (includeLiveLink && liveShareUrl) {
      return `${base}\n📡 رابط موقعي المباشر: ${liveShareUrl}`;
    }
    return base;
  }, [config, includeLiveLink, liveShareUrl]);

  if (!isOpen) return null;

  const selectedContact =
    contacts.find((c) => c.id === selectedContactId) ?? null;

  const handleSelectStationOption = (stationId: string) => {
    const st = stations.find((s) => s.id === stationId);
    if (!st) return;
    setDestName(st.name);
    setDestCoords({ lat: st.lat, lng: st.lng });
    setDestStationId(st.id);
    setFormError(null);
  };

  const handleUseCurrentGpsAsDest = () => {
    const pos = lastPosition ?? currentAppPosition;
    if (!pos) {
      setFormError('لم يتم التقاط موقعك الحالي بعد.');
      return;
    }
    setDestName('موقعي المحدد حالياً');
    setDestCoords({ lat: pos.lat, lng: pos.lng });
    setDestStationId(undefined);
    setFormError(null);
  };

  const handleSaveInlineFriend = () => {
    setFormError(null);
    const digits = newFriendPhone.replace(/\D/g, '');
    if (!newFriendName.trim() || digits.length < 7) {
      setFormError('يرجى إدخال اسم ورقم جوال صحيح للشخص الموثوق.');
      return;
    }
    onAddContact(newFriendName.trim(), newFriendPhone.trim());
    setNewFriendName('');
    setNewFriendPhone('');
    setShowNewFriendForm(false);
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const formattedUserName = formatMisterName(userName);
    if (!formattedUserName) {
      setFormError('يرجى كتابة اسمك ليظهر في إشعار الوصول.');
      return;
    }
    if (!destCoords || !destName.trim()) {
      setFormError('يرجى تحديد وجهة الرحلة أولاً.');
      return;
    }

    let contactName = selectedContact?.name ?? '';
    let contactPhone = selectedContact?.phone ?? '';

    if (showNewFriendForm && newFriendName.trim() && newFriendPhone.trim()) {
      const digits = newFriendPhone.replace(/\D/g, '');
      if (digits.length < 7) {
        setFormError('يرجى إدخال رقم جوال صحيح للشخص الموثوق.');
        return;
      }
      contactName = newFriendName.trim();
      contactPhone = newFriendPhone.trim();
      onAddContact(contactName, contactPhone);
    }

    if (!contactName || !contactPhone) {
      setFormError('يرجى اختيار أو إضافة شخص موثوق لإرسال إشعار الوصول إليه.');
      return;
    }

    if (!consentChecked) {
      setFormError(
        'موافقتك مطلوبة لتشغيل تتبع الوصول وتجهيز الإشعار قبل التفعيل.'
      );
      return;
    }

    const ok = await onActivate({
      userName: formattedUserName,
      destinationName: destName,
      destination: destCoords,
      stationId: destStationId,
      radiusMeters,
      contactName,
      contactPhone,
      consentGranted: consentChecked,
    });

    if (!ok) {
      setFormError('تعذر تفعيل وصلت بالسلامة، يرجى مراجعة البيانات والموافقة.');
    }
  };

  const handleCopyArrivalMessage = async () => {
    try {
      await navigator.clipboard.writeText(arrivalMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareArrival = async () => {
    const result = await shareNativeOrWeb({
      title: 'إشعار وصلت بالسلامة — محطات جي اويل',
      text: arrivalMessage,
    });
    if (result === 'shared' || result === 'cancelled') return;
    await handleCopyArrivalMessage();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safe-arrival-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-emerald-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-emerald-700 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="safe-arrival-title" className="text-base font-bold leading-tight">
                وصلت بالسلامة
              </h2>
              <p className="text-xs text-emerald-100">
                اكتشاف الوصول تلقائياً وتنبيه شخص موثوق بموافقتك
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة وصلت بالسلامة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-emerald-100 hover:text-white hover:bg-emerald-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* STATE 3: ARRIVED */}
          {config && config.status === 'arrived' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-emerald-950">
                    الحمد لله على السلامة! تم التأكد من وصولك
                  </h3>
                  <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                    تم التحقق من دخولك نطاق{' '}
                    <span className="font-bold">{config.destinationName}</span>{' '}
                    الساعة{' '}
                    <span className="font-bold">
                      {new Date(config.arrivedAt ?? Date.now()).toLocaleTimeString(
                        'ar-SA',
                        { hour: '2-digit', minute: '2-digit' }
                      )}
                    </span>
                    . أرسل التأكيد الآن إلى{' '}
                    <span className="font-bold">{config.contactName}</span>:
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                {arrivalMessage}
              </div>

              {liveShareUrl && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLiveLink}
                    onChange={(e) => setIncludeLiveLink(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                  />
                  <span>إرفاق رابط مشاركة موقعي المباشر النشط في الرسالة</span>
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={`https://wa.me/${normalizeSaudiPhoneForWa(
                    config.contactPhone
                  )}?text=${encodeURIComponent(arrivalMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>إرسال واتساب لـ {config.contactName}</span>
                </a>

                <a
                  href={`sms:${config.contactPhone}?body=${encodeURIComponent(
                    arrivalMessage
                  )}`}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>إرسال رسالة نصية لـ {config.contactName}</span>
                </a>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleShareArrival()}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-blue-600" />
                  <span>مشاركة عبر تطبيق آخر</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyArrivalMessage()}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>تم نسخ الرسالة</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-600" />
                      <span>نسخ رسالة الوصول</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onCancel();
                  onClose();
                }}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors"
              >
                تم — إنهاء وإغلاق
              </button>
            </div>
          ) : config ? (
            /* STATE 2: MONITORING OR VERIFYING */
            <div className="space-y-4">
              <div
                className={`p-4 rounded-2xl border flex items-start gap-3 ${
                  config.status === 'verifying'
                    ? 'bg-blue-50 border-blue-300'
                    : 'bg-emerald-50 border-emerald-200'
                }`}
              >
                <Radar
                  className={`w-6 h-6 shrink-0 mt-0.5 animate-pulse ${
                    config.status === 'verifying'
                      ? 'text-blue-600'
                      : 'text-emerald-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900">
                    {config.status === 'verifying'
                      ? 'تم دخول نطاق الوجهة — جاري التأكد من الوصول...'
                      : 'مراقبة الوصول نشطة عبر موقعك المباشر'}
                  </div>
                  <p className="text-xs text-slate-700 mt-1">
                    {config.status === 'verifying'
                      ? 'يتم التحقق من استقرار قراءة الموقع لتجنب الإشعارات الخاطئة.'
                      : 'سيظهر تنبيه الوصول بمجرد دخولك النطاق الجغرافي للوجهة وتأكيد الإشارة.'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">المسافر:</span>
                  <span className="font-bold text-slate-900">{config.userName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">الوجهة المحددة:</span>
                  <span className="font-bold text-slate-900 truncate">
                    {config.destinationName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">الشخص الموثوق:</span>
                  <span className="font-bold text-slate-900">
                    {config.contactName} ({config.contactPhone})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">نطاق التأكيد:</span>
                  <span className="font-mono-num font-bold text-emerald-700">
                    {config.radiusMeters} متر
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200">
                  <span className="text-slate-500">المسافة المتبقية للوجهة:</span>
                  <span className="font-mono-num font-bold text-blue-700">
                    {distanceToDestinationMeters !== null
                      ? formatDistanceAr(distanceToDestinationMeters)
                      : 'جاري قراءة الموقع...'}
                  </span>
                </div>
              </div>

              {weakAccuracyNotice && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{weakAccuracyNotice}</span>
                </div>
              )}

              {gpsError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{gpsError}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold transition-colors"
                >
                  إلغاء ميزة وصلت بالسلامة
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
                >
                  إخفاء
                </button>
              </div>
            </div>
          ) : (
            /* STATE 1: SETUP FORM */
            <form onSubmit={(e) => void handleActivateSubmit(e)} className="space-y-4">
              {/* User Name */}
              <div>
                <label
                  htmlFor="safe-arrival-username"
                  className="block text-xs font-bold text-slate-700 mb-1"
                >
                  اسمك (سيظهر في إشعار الوصول)
                </label>
                <div className="flex items-stretch rounded-xl border border-slate-200 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center px-3 bg-emerald-700 text-white text-sm font-bold select-none shrink-0"
                  >
                    {MISTER_TITLE}
                  </span>
                  <input
                    id="safe-arrival-username"
                    type="text"
                    maxLength={35}
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="مثال: يوسف هاني"
                    className="w-full min-h-[42px] px-3 py-2 text-sm text-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* Destination Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    وجهة الرحلة
                  </span>
                  {destCoords && (
                    <span className="text-[11px] font-mono-num text-emerald-700" dir="ltr">
                      {destCoords.lat.toFixed(4)}, {destCoords.lng.toFixed(4)}
                    </span>
                  )}
                </div>

                {/* Quick Choice Buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {activeDestination && (
                    <button
                      type="button"
                      onClick={() => handleSelectStationOption(activeDestination.id)}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold flex items-center gap-1"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>وجهة التوجيه: {activeDestination.name}</span>
                    </button>
                  )}

                  {searchedLocation && (
                    <button
                      type="button"
                      onClick={() => {
                        setDestName(searchedLocation.name);
                        setDestCoords({
                          lat: searchedLocation.lat,
                          lng: searchedLocation.lng,
                        });
                        setDestStationId(undefined);
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      <span>نتيجة البحث: {searchedLocation.name}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onRequestMapPickDestination}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>تحديد وجهة من الخريطة</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleUseCurrentGpsAsDest}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <Crosshair className="w-3.5 h-3.5 text-blue-600" />
                    <span>موقعي الحالي</span>
                  </button>
                </div>

                {stations.length > 0 && (
                  <select
                    value={destStationId ?? ''}
                    onChange={(e) => handleSelectStationOption(e.target.value)}
                    aria-label="اختيار محطة كوجهة"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- أو اختر محطة من القائمة --</option>
                    {stations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                )}

                <input
                  type="text"
                  value={destName}
                  onChange={(e) => setDestName(e.target.value)}
                  placeholder="اسم الوجهة (مثال: المنزل، العمل، محطة الرياض)"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Geofence Radius */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-1.5">
                  النطاق الجغرافي لتأكيد الوصول
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {RADIUS_OPTIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRadiusMeters(r)}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold font-mono-num transition-colors ${
                        radiusMeters === r
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {r} م
                    </button>
                  ))}
                </div>
              </div>

              {/* Trusted Contact Selection */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-600" />
                    <span>اختيار شخص موثوق لإرسال الإشعار</span>
                  </span>
                  {contacts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowNewFriendForm((v) => !v)}
                      className="text-xs font-semibold text-emerald-700 hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{showNewFriendForm ? 'إخفاء' : 'إضافة رقم جديد'}</span>
                    </button>
                  )}
                </div>

                {contacts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {contacts.map((c) => {
                      const active = selectedContactId === c.id && !showNewFriendForm;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedContactId(c.id);
                            setShowNewFriendForm(false);
                          }}
                          className={`p-2.5 rounded-xl border text-right transition-colors ${
                            active
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="text-xs font-bold truncate">{c.name}</div>
                          <div
                            className="text-[11px] text-slate-500 font-mono-num"
                            dir="ltr"
                          >
                            {c.phone}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {showNewFriendForm && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newFriendName}
                        onChange={(e) => setNewFriendName(e.target.value)}
                        placeholder="اسم الصديق أو القريب"
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={newFriendPhone}
                        onChange={(e) => setNewFriendPhone(e.target.value)}
                        placeholder="05xxxxxxxx"
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-left font-mono-num"
                      />
                    </div>
                    {contacts.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSaveInlineFriend}
                        className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                      >
                        حفظ في قائمة أصحابك
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Explicit Consent Checkbox */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-slate-800 cursor-pointer leading-relaxed">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 text-emerald-600 shrink-0"
                />
                <span>
                  أوافق على استخدام موقعي الجغرافي لاكتشاف وصولي لهذه الوجهة وإظهار إشعار
                  الوصول باسمي ووقت وصولي لمشاركته مع الشخص الموثوق فقط (لن يتم
                  إرسال أي معلومات دون موافقتي).
                </span>
              </label>

              {formError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>تفعيل وصلت بالسلامة الآن</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
