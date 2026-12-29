import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  Fuel,
  ImagePlus,
  Loader2,
  MapPin,
  Megaphone,
  Navigation,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { GasStation, GpsPosition, StationAd } from '../types/station';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';
import { compressImageFile } from '../utils/image';
import { shareNativeOrWeb } from '../utils/platform';

interface StationDetailsModalProps {
  station: GasStation | null;
  ads: StationAd[];
  userPosition: GpsPosition | null;
  canManage: boolean;
  adsError: string | null;
  openAdComposerInitially?: boolean;
  onClose: () => void;
  onStartNavigation: (station: GasStation) => void;
  onEditStation: (station: GasStation) => void;
  onUploadStationPhoto: (stationId: string, file: File) => void;
  onRemoveStationPhoto: (stationId: string) => void;
  onAddAd: (input: {
    stationId: string;
    title: string;
    description?: string;
    imageUrl?: string;
  }) => Promise<StationAd | null>;
  onUpdateAd: (
    id: string,
    patch: {
      title: string;
      description?: string;
      imageUrl?: string | null;
    }
  ) => Promise<void>;
  onDeleteAd: (id: string) => Promise<void>;
}

export const StationDetailsModal: React.FC<StationDetailsModalProps> = ({
  station,
  ads,
  userPosition,
  canManage,
  adsError,
  openAdComposerInitially = false,
  onClose,
  onStartNavigation,
  onEditStation,
  onUploadStationPhoto,
  onRemoveStationPhoto,
  onAddAd,
  onUpdateAd,
  onDeleteAd,
}) => {
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [sharedAdId, setSharedAdId] = useState<string | null>(null);

  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<StationAd | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formImageUrl, setFormImageUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    title: string;
  } | null>(null);

  const stationPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const adImageInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setCopiedCoords(false);
    setShareFeedback(null);
    setSharedAdId(null);
    setConfirmDeleteId(null);
    setFormError(null);

    if (station && canManage && openAdComposerInitially) {
      setEditingAd(null);
      setFormTitle('');
      setFormDescription('');
      setFormImageUrl(null);
      setIsComposerOpen(true);
      window.setTimeout(() => {
        composerRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 120);
    } else {
      setIsComposerOpen(false);
      setEditingAd(null);
    }
  }, [station?.id, openAdComposerInitially, canManage]);

  useEffect(() => {
    if (!station) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [station, onClose]);

  if (!station) return null;

  const distanceMeters = userPosition
    ? haversineDistanceMeters(userPosition, {
        lat: station.lat,
        lng: station.lng,
      })
    : null;

  const mapsUrl = `https://maps.google.com/?q=${station.lat.toFixed(6)},${station.lng.toFixed(6)}`;

  const handleCopyCoords = async () => {
    const text = `${station.lat.toFixed(6)}, ${station.lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      setShareFeedback('تعذر النسخ تلقائياً');
      window.setTimeout(() => setShareFeedback(null), 2000);
    }
  };

  const handleShareStation = async () => {
    const text = `${station.name}${station.address ? `\n${station.address}` : ''}\nالوقود المتوفر: ${station.fuelTypes.join('، ')}\nالموقع: ${mapsUrl}`;
    const result = await shareNativeOrWeb({
      title: station.name,
      text,
      url: mapsUrl,
    });
    if (result === 'unsupported') {
      try {
        await navigator.clipboard.writeText(text);
        setShareFeedback('تم نسخ بيانات المحطة');
        window.setTimeout(() => setShareFeedback(null), 2000);
      } catch {
        setShareFeedback('تعذرت المشاركة');
        window.setTimeout(() => setShareFeedback(null), 2000);
      }
    }
  };

  const handleShareAd = async (ad: StationAd) => {
    const text = `${ad.title}\nالمحطة: ${station.name}${ad.description ? `\n${ad.description}` : ''}\nالموقع: ${mapsUrl}`;
    const result = await shareNativeOrWeb({
      title: `${ad.title} — ${station.name}`,
      text,
      url: mapsUrl,
    });
    if (result === 'unsupported') {
      try {
        await navigator.clipboard.writeText(text);
        setSharedAdId(ad.id);
        window.setTimeout(() => setSharedAdId(null), 2000);
      } catch {
        // ignore clipboard denial
      }
    }
  };

  const openNewAdForm = () => {
    setEditingAd(null);
    setFormTitle('');
    setFormDescription('');
    setFormImageUrl(null);
    setFormError(null);
    setIsComposerOpen(true);
    window.setTimeout(() => {
      composerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const openEditAdForm = (ad: StationAd) => {
    setEditingAd(ad);
    setFormTitle(ad.title);
    setFormDescription(ad.description ?? '');
    setFormImageUrl(ad.imageUrl ?? null);
    setFormError(null);
    setIsComposerOpen(true);
    window.setTimeout(() => {
      composerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const handleAdImagePicked = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (adImageInputRef.current) adImageInputRef.current.value = '';
    if (!file) return;
    setCompressing(true);
    setFormError(null);
    try {
      const compressed = await compressImageFile(file, 760, 0.74);
      setFormImageUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'تعذر تجهيز صورة الإعلان.'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmitAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setFormError('يرجى إدخال عنوان الإعلان.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingAd) {
        await onUpdateAd(editingAd.id, {
          title: cleanTitle,
          description: formDescription,
          imageUrl: formImageUrl,
        });
      } else {
        const created = await onAddAd({
          stationId: station.id,
          title: cleanTitle,
          description: formDescription.trim() || undefined,
          imageUrl: formImageUrl ?? undefined,
        });
        if (!created) {
          setFormError('تعذر نشر الإعلان. تأكد من صلاحية الأدمن واتصال الإنترنت.');
          return;
        }
      }
      setIsComposerOpen(false);
      setEditingAd(null);
      setFormTitle('');
      setFormDescription('');
      setFormImageUrl(null);
    } catch {
      setFormError('تعذر حفظ الإعلان. يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`تفاصيل ${station.name}`}
        className="w-full sm:max-w-2xl max-h-[93dvh] sm:max-h-[90dvh] bg-slate-50 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={stationPhotoInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadStationPhoto(station.id, file);
            if (stationPhotoInputRef.current) {
              stationPhotoInputRef.current.value = '';
            }
          }}
          className="hidden"
        />

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto stations-scroll">
          {/* Hero Cover Photo / Architectural Emerald Header */}
          <div className="relative h-56 sm:h-64 bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 overflow-hidden">
            {station.imageUrl ? (
              <img
                src={station.imageUrl}
                alt={station.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center opacity-15 pointer-events-none">
                <Fuel className="w-36 h-36 text-white" />
              </div>
            )}

            {/* Elegant Gradient Scrim */}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/15" />

            {/* Mobile Grab Handle */}
            <div className="sm:hidden absolute top-2.5 inset-x-0 flex justify-center pointer-events-none">
              <span className="w-10 h-1 rounded-full bg-white/55" />
            </div>

            {/* Top Floating Controls */}
            <div className="absolute top-3.5 inset-x-3.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق تفاصيل المحطة"
                className="min-h-[40px] min-w-[40px] rounded-full bg-slate-950/55 hover:bg-slate-950/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center transition-colors shadow-lg"
              >
                <X className="w-5 h-5" />
              </button>

              {canManage && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stationPhotoInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-slate-900 text-xs font-bold flex items-center gap-1.5 shadow-lg transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{station.imageUrl ? 'تغيير الصورة' : 'إضافة صورة'}</span>
                  </button>
                  {station.imageUrl && (
                    <button
                      type="button"
                      onClick={() => onRemoveStationPhoto(station.id)}
                      aria-label="حذف صورة المحطة"
                      className="min-h-[38px] min-w-[38px] rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Station Title & Location Inside Hero */}
            <div className="absolute bottom-4 inset-x-4 sm:inset-x-5 text-white space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/90 text-white shadow-xs">
                  <Fuel className="w-3 h-3" />
                  <span>محطات جي اويل</span>
                </span>
                {distanceMeters !== null && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-white/20 backdrop-blur-md text-white font-mono-num">
                    يبعد {formatDistanceAr(distanceMeters)}
                  </span>
                )}
                {ads.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/95 text-white">
                    <Megaphone className="w-3 h-3" />
                    <span>
                      {ads.length}{' '}
                      {ads.length === 1
                        ? 'إعلان متاح'
                        : ads.length === 2
                          ? 'إعلانان'
                          : 'إعلانات'}
                    </span>
                  </span>
                )}
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight drop-shadow-xs">
                {station.name}
              </h2>

              {station.address && (
                <p className="text-xs sm:text-sm text-slate-100/95 flex items-center gap-1.5 leading-snug">
                  <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{station.address}</span>
                </p>
              )}
            </div>
          </div>

          {/* Primary Actions Strip */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-5 py-3.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartNavigation(station);
              }}
              className="flex-1 min-w-[160px] min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Navigation className="w-4 h-4" />
              <span>ابدأ التوجيه</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareStation()}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Share2 className="w-4 h-4 text-emerald-700" />
              <span>{shareFeedback ?? 'مشاركة'}</span>
            </button>

            {canManage && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditStation(station);
                }}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Edit3 className="w-4 h-4" />
                <span>تعديل</span>
              </button>
            )}
          </div>

          {/* Main Body Sections */}
          <div className="p-4 sm:p-5 space-y-5">
            {/* Station Details Grid */}
            <section className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-4 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">
                تفاصيل المحطة
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Fuel Types */}
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500">
                    أنواع الوقود والخدمات المتوفرة
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {station.fuelTypes.map((fuel) => (
                      <span
                        key={fuel}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold"
                      >
                        {fuel}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Coordinates Copy */}
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500">
                    الإحداثيات الجغرافية
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCoords()}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between gap-2 text-xs transition-colors"
                  >
                    <span
                      className="font-mono-num font-semibold text-slate-800"
                      dir="ltr"
                    >
                      {station.lat.toFixed(5)}, {station.lng.toFixed(5)}
                    </span>
                    {copiedCoords ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                        <Check className="w-3.5 h-3.5" />
                        <span>تم النسخ</span>
                      </span>
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              {station.notes && (
                <div className="pt-3 border-t border-slate-100 space-y-1">
                  <div className="text-xs font-medium text-slate-500">
                    ملاحظات إضافية
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {station.notes}
                  </p>
                </div>
              )}
            </section>

            {/* Featured Station Ads & Opportunities Section */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Megaphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                      الإعلانات والفرص في {station.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      عروض وفرص إيجار وإعلانات هذه المحطة (تظهر أيضاً في زر «اعلانات»)
                    </p>
                  </div>
                </div>

                {canManage && !isComposerOpen && (
                  <button
                    type="button"
                    onClick={openNewAdForm}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة إعلان</span>
                  </button>
                )}
              </div>

              {adsError && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5">
                  {adsError}
                </div>
              )}

              {/* Inline Add / Edit Ad Form Inside Station Details */}
              {canManage && isComposerOpen && (
                <form
                  ref={composerRef}
                  onSubmit={(e) => void handleSubmitAd(e)}
                  className="bg-white rounded-2xl border-2 border-amber-300 shadow-md p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {editingAd
                        ? 'تعديل الإعلان'
                        : `إضافة إعلان جديد داخل ${station.name}`}
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsComposerOpen(false);
                        setEditingAd(null);
                        setFormError(null);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-slate-100"
                    >
                      إلغاء
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="station-ad-title"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      عنوان الإعلان
                    </label>
                    <input
                      id="station-ad-title"
                      type="text"
                      required
                      maxLength={120}
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="مثال: محل للإيجار داخل محطة النهضة — موقع مميز"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-50 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="station-ad-desc"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      تفاصيل الإعلان (المساحة، السعر، التواصل...)
                    </label>
                    <textarea
                      id="station-ad-desc"
                      rows={3}
                      maxLength={500}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="مثال: محل بمساحة 45 م² جاهز للتسليم، واجهة مباشرة على المدخل، للتواصل..."
                      className="w-full px-3 py-2 text-sm bg-slate-50 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                    />
                    <div className="text-[11px] text-slate-400 text-left font-mono-num">
                      {formDescription.length}/500
                    </div>
                  </div>

                  <div>
                    <input
                      ref={adImageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleAdImagePicked(e)}
                      className="hidden"
                    />
                    {formImageUrl ? (
                      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                        <img
                          src={formImageUrl}
                          alt="معاينة صورة الإعلان"
                          className="w-full h-auto max-h-[420px] object-contain mx-auto block bg-slate-100"
                        />
                        <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => adImageInputRef.current?.click()}
                            className="min-h-[34px] px-3 py-1 bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold rounded-lg shadow"
                          >
                            تغيير الصورة
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormImageUrl(null)}
                            className="min-h-[34px] px-2.5 py-1 bg-red-600/95 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shadow flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>إزالة</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={compressing}
                        onClick={() => adImageInputRef.current?.click()}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/40 hover:bg-amber-50 text-amber-900 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        {compressing ? (
                          <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                        ) : (
                          <ImagePlus className="w-4 h-4 text-amber-600" />
                        )}
                        <span>
                          {compressing
                            ? 'جاري تجهيز الصورة...'
                            : 'إضافة صورة للمحل أو العرض (اختياري)'}
                        </span>
                      </button>
                    )}
                  </div>

                  {formError && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2">
                      {formError}
                    </div>
                  )}

                  {editingAd && confirmDeleteId === editingAd.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs">
                      <span className="text-red-800 font-bold">
                        هل تريد مسح هذا الإعلان نهائياً؟
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                        >
                          تراجع
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = editingAd.id;
                            setConfirmDeleteId(null);
                            setIsComposerOpen(false);
                            setEditingAd(null);
                            void onDeleteAd(targetId).catch(() => {
                              setFormError('تعذر مسح الإعلان. يرجى المحاولة مرة أخرى.');
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                        >
                          تأكيد المسح
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div>
                      {editingAd && confirmDeleteId !== editingAd.id && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(editingAd.id)}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>مسح الإعلان</span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsComposerOpen(false);
                          setEditingAd(null);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={saving || compressing}
                        className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
                      >
                        {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{editingAd ? 'حفظ التعديل' : 'نشر الإعلان'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Ads Showcase Cards */}
              {ads.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-2.5">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                    <Megaphone className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-800">
                    لا توجد إعلانات حالياً داخل {station.name}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                    {canManage
                      ? 'يمكنك إضافة إعلان مثل محل للإيجار أو عرض خاص أو خدمة داخل المحطة وسيظهر هنا وفي زر «اعلانات» تلقائياً.'
                      : 'عند إضافة أي عروض أو فرص إيجار داخل هذه المحطة ستظهر هنا مباشرةً.'}
                  </p>
                  {canManage && !isComposerOpen && (
                    <button
                      type="button"
                      onClick={openNewAdForm}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 mt-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>إضافة أول إعلان للمحطة</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {ads.map((ad) => {
                    const isConfirming = confirmDeleteId === ad.id;
                    return (
                      <article
                        key={ad.id}
                        className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow"
                      >
                        {ad.imageUrl && (
                          <div className="relative bg-slate-100 border-b border-slate-100">
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  src: ad.imageUrl!,
                                  title: ad.title,
                                })
                              }
                              title="اضغط لتكبير الصورة"
                              className="w-full block cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-500"
                            >
                              <img
                                src={ad.imageUrl}
                                alt={ad.title}
                                className="w-full h-auto max-h-[540px] object-contain mx-auto block"
                              />
                            </button>
                            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-amber-500/95 text-white text-[11px] font-bold shadow pointer-events-none">
                              إعلان متاح
                            </div>
                          </div>
                        )}

                        <div className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              {!ad.imageUrl && (
                                <span className="inline-block px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                                  إعلان داخل المحطة
                                </span>
                              )}
                              <h4 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                                {ad.title}
                              </h4>
                              <p className="text-[11px] text-slate-400">
                                نُشر في{' '}
                                {new Date(ad.createdAt).toLocaleDateString(
                                  'ar-SA',
                                  {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric',
                                  }
                                )}
                              </p>
                            </div>

                            {canManage && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditAdForm(ad)}
                                  aria-label={`تعديل إعلان ${ad.title}`}
                                  className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1 transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteId(
                                      isConfirming ? null : ad.id
                                    )
                                  }
                                  aria-label={`مسح إعلان ${ad.title}`}
                                  className="min-h-[36px] px-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold flex items-center gap-1 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>مسح</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {ad.description && (
                            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                              {ad.description}
                            </p>
                          )}

                          {canManage && isConfirming && (
                            <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs">
                              <span className="text-red-800 font-semibold">
                                حذف هذا الإعلان نهائياً؟
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                                >
                                  تراجع
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    void onDeleteAd(ad.id).catch(() => {
                                      setFormError('تعذر حذف الإعلان. يرجى المحاولة مرة أخرى.');
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                                >
                                  تأكيد الحذف
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => void handleShareAd(ad)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              {sharedAdId === ad.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>تم النسخ</span>
                                </>
                              ) : (
                                <>
                                  <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>مشاركة الإعلان</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          className="fixed inset-0 z-[60] bg-slate-950/95 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxImage(null);
            }}
            aria-label="إغلاق الصورة"
            className="absolute top-4 left-4 min-h-[44px] min-w-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.title}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[84dvh] w-auto h-auto object-contain rounded-xl shadow-2xl"
          />
          <p className="mt-3 text-sm font-bold text-white text-center max-w-xl">
            {lightboxImage.title}
          </p>
        </div>
      )}
    </div>
  );
};
