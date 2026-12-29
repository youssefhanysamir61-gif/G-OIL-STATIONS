import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Edit3,
  Eye,
  Film,
  Fuel,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MapPin,
  Megaphone,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  GasStation,
  SponsoredAd,
  SponsoredMediaType,
  StationAd,
} from '../types/station';
import { isValidSponsoredMediaUrl } from '../hooks/useSponsoredAd';
import { getSponsoredVideoEmbedUrl } from './SponsoredAdOverlay';
import { compressImageFile } from '../utils/image';

interface AdsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stations: GasStation[];
  ads: StationAd[];
  adsError: string | null;
  canManage: boolean;
  initialStationId?: string | null;
  openComposerOnOpen?: boolean;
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
  onSelectStationOnMap: (station: GasStation) => void;
  onStartNavigation: (station: GasStation) => void;
  sponsoredAd?: SponsoredAd | null;
  sponsoredAdError?: string | null;
  onSaveSponsoredAd?: (input: {
    mediaType: SponsoredMediaType;
    mediaUrl: string;
    title?: string;
    isActive: boolean;
  }) => Promise<boolean>;
  onDeleteSponsoredAd?: () => Promise<boolean>;
  onPreviewSponsoredAd?: (ad: SponsoredAd) => void;
}

export const AdsModal: React.FC<AdsModalProps> = ({
  isOpen,
  onClose,
  stations,
  ads,
  adsError,
  canManage,
  initialStationId = null,
  openComposerOnOpen = false,
  onAddAd,
  onUpdateAd,
  onDeleteAd,
  onSelectStationOnMap,
  onStartNavigation,
  sponsoredAd = null,
  sponsoredAdError = null,
  onSaveSponsoredAd,
  onDeleteSponsoredAd,
  onPreviewSponsoredAd,
}) => {
  const [filterStationId, setFilterStationId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<StationAd | null>(null);
  const [formStationId, setFormStationId] = useState('');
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

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const sponsoredImageInputRef = useRef<HTMLInputElement | null>(null);

  // Admin-only Sponsored Launch Ad editor state
  const [isSponsoredOpen, setIsSponsoredOpen] = useState(false);
  const [spMediaType, setSpMediaType] = useState<SponsoredMediaType>('image');
  const [spMediaUrl, setSpMediaUrl] = useState('');
  const [spTitle, setSpTitle] = useState('');
  const [spIsActive, setSpIsActive] = useState(true);
  const [spError, setSpError] = useState<string | null>(null);
  const [spSuccess, setSpSuccess] = useState<string | null>(null);
  const [spCompressing, setSpCompressing] = useState(false);
  const [spSaving, setSpSaving] = useState(false);
  const [spConfirmDelete, setSpConfirmDelete] = useState(false);

  const stationMap = useMemo(() => {
    const map: Record<string, GasStation> = {};
    for (const s of stations) {
      map[s.id] = s;
    }
    return map;
  }, [stations]);

  // Sync initial filter and composer state when modal opens
  useEffect(() => {
    if (!isOpen) {
      setIsComposerOpen(false);
      setIsSponsoredOpen(false);
      setEditingAd(null);
      setFormError(null);
      setSpError(null);
      setSpSuccess(null);
      setSpConfirmDelete(false);
      setConfirmDeleteId(null);
      setLightboxImage(null);
      return;
    }

    const nextFilter =
      initialStationId && stationMap[initialStationId] ? initialStationId : 'all';
    setFilterStationId(nextFilter);
    setSearchQuery('');
    setConfirmDeleteId(null);
    setFormError(null);
    setIsSponsoredOpen(false);
    setSpError(null);
    setSpSuccess(null);
    setSpConfirmDelete(false);

    if (canManage && openComposerOnOpen && stations.length > 0) {
      setEditingAd(null);
      setFormStationId(
        initialStationId && stationMap[initialStationId]
          ? initialStationId
          : stations[0].id
      );
      setFormTitle('');
      setFormDescription('');
      setFormImageUrl(null);
      setIsComposerOpen(true);
    } else {
      setIsComposerOpen(false);
      setEditingAd(null);
    }
  }, [isOpen, initialStationId, openComposerOnOpen, canManage, stations, stationMap]);

  const filteredAds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ads.filter((ad) => {
      if (filterStationId !== 'all' && ad.stationId !== filterStationId) {
        return false;
      }
      if (!q) return true;
      const stName = stationMap[ad.stationId]?.name ?? '';
      return (
        ad.title.toLowerCase().includes(q) ||
        (ad.description ?? '').toLowerCase().includes(q) ||
        stName.toLowerCase().includes(q)
      );
    });
  }, [ads, filterStationId, searchQuery, stationMap]);

  const openNewComposer = (preferredStationId?: string) => {
    const defaultId =
      preferredStationId && stationMap[preferredStationId]
        ? preferredStationId
        : filterStationId !== 'all' && stationMap[filterStationId]
          ? filterStationId
          : stations[0]?.id ?? '';
    setEditingAd(null);
    setFormStationId(defaultId);
    setFormTitle('');
    setFormDescription('');
    setFormImageUrl(null);
    setFormError(null);
    setIsComposerOpen(true);
  };

  const openEditComposer = (ad: StationAd) => {
    setEditingAd(ad);
    setFormStationId(ad.stationId);
    setFormTitle(ad.title);
    setFormDescription(ad.description ?? '');
    setFormImageUrl(ad.imageUrl ?? null);
    setFormError(null);
    setIsComposerOpen(true);
  };

  const handleImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (imageInputRef.current) imageInputRef.current.value = '';
    if (!file) return;
    setCompressing(true);
    setFormError(null);
    try {
      const compressed = await compressImageFile(file, 720, 0.74);
      setFormImageUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'تعذر تجهيز صورة الإعلان.'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const title = formTitle.trim();
    if (!title) {
      setFormError('يرجى إدخال عنوان الإعلان.');
      return;
    }
    if (!editingAd && !formStationId) {
      setFormError('يرجى اختيار المحطة أولاً.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingAd) {
        await onUpdateAd(editingAd.id, {
          title,
          description: formDescription,
          imageUrl: formImageUrl,
        });
      } else {
        const created = await onAddAd({
          stationId: formStationId,
          title,
          description: formDescription.trim() || undefined,
          imageUrl: formImageUrl ?? undefined,
        });
        if (!created) {
          setFormError('تعذر نشر الإعلان. تأكد من اختيار المحطة وصلاحية الأدمن.');
          return;
        }
      }
      setIsComposerOpen(false);
      setEditingAd(null);
      setFormTitle('');
      setFormDescription('');
      setFormImageUrl(null);
    } catch {
      setFormError('حدث خطأ أثناء حفظ الإعلان. يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const openSponsoredEditor = () => {
    setIsComposerOpen(false);
    setEditingAd(null);
    setFormError(null);
    setSpMediaType(sponsoredAd?.mediaType ?? 'image');
    setSpMediaUrl(sponsoredAd?.mediaUrl ?? '');
    setSpTitle(sponsoredAd?.title ?? '');
    setSpIsActive(sponsoredAd ? sponsoredAd.isActive : true);
    setSpError(null);
    setSpSuccess(null);
    setSpConfirmDelete(false);
    setIsSponsoredOpen(true);
  };

  const handleSponsoredImagePicked = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (sponsoredImageInputRef.current) sponsoredImageInputRef.current.value = '';
    if (!file) return;
    setSpCompressing(true);
    setSpError(null);
    setSpSuccess(null);
    try {
      const compressed = await compressImageFile(file, 960, 0.78);
      setSpMediaType('image');
      setSpMediaUrl(compressed);
    } catch (err) {
      setSpError(
        err instanceof Error ? err.message : 'تعذر تجهيز صورة الإعلان الممول.'
      );
    } finally {
      setSpCompressing(false);
    }
  };

  const handleSaveSponsoredSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !onSaveSponsoredAd) return;
    const trimmedUrl = spMediaUrl.trim();
    if (!isValidSponsoredMediaUrl(spMediaType, trimmedUrl)) {
      setSpError(
        spMediaType === 'video'
          ? 'يرجى إدخال رابط فيديو آمن (يبدأ بـ https://) من يوتيوب أو فيميو أو رابط فيديو مباشر.'
          : 'يرجى رفع صورة أو إدخال رابط صورة صحيح يبدأ بـ https://.'
      );
      return;
    }

    setSpSaving(true);
    setSpError(null);
    setSpSuccess(null);
    try {
      const ok = await onSaveSponsoredAd({
        mediaType: spMediaType,
        mediaUrl: trimmedUrl,
        title: spTitle.trim() || undefined,
        isActive: spIsActive,
      });
      if (ok) {
        setSpSuccess(
          spIsActive
            ? 'تم حفظ الإعلان الممول وتفعيله ليظهر تلقائياً عند فتح التطبيق.'
            : 'تم حفظ الإعلان الممول وإخفاؤه مؤقتاً عن المستخدمين.'
        );
      } else {
        setSpError('تعذر حفظ الإعلان الممول. تأكد من الصلاحية والمحاولة مرة أخرى.');
      }
    } catch {
      setSpError('تعذر حفظ الإعلان الممول. يرجى المحاولة مرة أخرى.');
    } finally {
      setSpSaving(false);
    }
  };

  const handleDeleteSponsored = async () => {
    if (!canManage || !onDeleteSponsoredAd) return;
    setSpSaving(true);
    setSpError(null);
    setSpSuccess(null);
    try {
      const ok = await onDeleteSponsoredAd();
      if (ok) {
        setSpMediaUrl('');
        setSpTitle('');
        setSpIsActive(true);
        setSpConfirmDelete(false);
        setSpSuccess('تم حذف الإعلان الممول بنجاح.');
      } else {
        setSpError('تعذر حذف الإعلان الممول.');
      }
    } catch {
      setSpError('تعذر حذف الإعلان الممول. يرجى المحاولة مرة أخرى.');
    } finally {
      setSpSaving(false);
    }
  };

  const spPreviewEmbedUrl = useMemo(() => {
    if (spMediaType !== 'video') return null;
    if (!isValidSponsoredMediaUrl('video', spMediaUrl)) return null;
    return getSponsoredVideoEmbedUrl(spMediaUrl);
  }, [spMediaType, spMediaUrl]);

  const canPreviewSponsored = isValidSponsoredMediaUrl(spMediaType, spMediaUrl);

  if (!isOpen) return null;

  const activeStationFilter =
    filterStationId !== 'all' ? stationMap[filterStationId] ?? null : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="إعلانات المحطات"
        className="w-full sm:max-w-2xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {activeStationFilter
                  ? `إعلانات ${activeStationFilter.name}`
                  : 'إعلانات محطات جي اويل'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {filteredAds.length === 0
                  ? 'لا توجد إعلانات مطابقة حالياً'
                  : `${filteredAds.length} إعلان متاح · متزامنة مع كل محطة`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعلانات"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto stations-scroll p-4 sm:p-5 space-y-4">
          {adsError && (
            <div className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5">
              {adsError}
            </div>
          )}

          {/* Admin Toolbar / Add Ad + Sponsored Ad CTA (Admin Only) */}
          {canManage && !isComposerOpen && !isSponsoredOpen && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
                <span className="text-xs font-semibold text-emerald-900">
                  أي إعلان تضيفه يظهر داخل المحطة المختارة وداخل زر «اعلانات».
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {onSaveSponsoredAd && (
                    <button
                      type="button"
                      onClick={openSponsoredEditor}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>إعلان ممول</span>
                      {sponsoredAd && (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            sponsoredAd.isActive ? 'bg-emerald-700' : 'bg-slate-600'
                          }`}
                          title={sponsoredAd.isActive ? 'مفعّل' : 'مخفي'}
                        />
                      )}
                    </button>
                  )}
                  {sponsoredAd && onDeleteSponsoredAd && (
                    <button
                      type="button"
                      onClick={() => setSpConfirmDelete((v) => !v)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>مسح الإعلان الممول</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={stations.length === 0}
                    onClick={() => openNewComposer()}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة إعلان</span>
                  </button>
                </div>
              </div>

              {sponsoredAd && spConfirmDelete && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5 text-xs">
                  <span className="text-red-800 font-bold">
                    هل تريد مسح الإعلان الممول نهائياً؟
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSpConfirmDelete(false)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                    >
                      تراجع
                    </button>
                    <button
                      type="button"
                      disabled={spSaving}
                      onClick={() => void handleDeleteSponsored()}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1"
                    >
                      {spSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>تأكيد المسح</span>
                    </button>
                  </div>
                </div>
              )}

              {spError && !isSponsoredOpen && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2">
                  {spError}
                </div>
              )}

              {spSuccess && !isSponsoredOpen && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold px-3 py-2">
                  {spSuccess}
                </div>
              )}
            </div>
          )}

          {/* Admin-Only Sponsored App-Launch Ad Panel */}
          {canManage && isSponsoredOpen && onSaveSponsoredAd && (
            <form
              onSubmit={(e) => void handleSaveSponsoredSubmit(e)}
              className="rounded-2xl border border-amber-300 bg-amber-50/55 p-4 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900">
                      إعداد الإعلان الممول (عند فتح التطبيق)
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      يظهر تلقائياً لجميع المستخدمين بملء الشاشة مع زر الإغلاق (×) أعلى الشاشة.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsSponsoredOpen(false);
                    setSpError(null);
                    setSpSuccess(null);
                    setSpConfirmDelete(false);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-white shrink-0"
                >
                  إغلاق
                </button>
              </div>

              {/* Media Type Toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSpMediaType('image');
                    setSpError(null);
                    setSpSuccess(null);
                    if (
                      spMediaUrl &&
                      !isValidSponsoredMediaUrl('image', spMediaUrl)
                    ) {
                      setSpMediaUrl('');
                    }
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    spMediaType === 'image'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>صورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSpMediaType('video');
                    setSpError(null);
                    setSpSuccess(null);
                    if (spMediaUrl.startsWith('data:')) {
                      setSpMediaUrl('');
                    }
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    spMediaType === 'video'
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Film className="w-4 h-4" />
                  <span>فيديو</span>
                </button>
              </div>

              {/* Media Input */}
              {spMediaType === 'image' ? (
                <div className="space-y-2.5">
                  <input
                    ref={sponsoredImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleSponsoredImagePicked(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={spCompressing}
                    onClick={() => sponsoredImageInputRef.current?.click()}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-amber-400 bg-white hover:bg-amber-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    {spCompressing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                    ) : (
                      <ImagePlus className="w-4 h-4 text-amber-600" />
                    )}
                    <span>
                      {spCompressing
                        ? 'جاري تجهيز الصورة...'
                        : 'رفع صورة الإعلان الممول من جهازك'}
                    </span>
                  </button>

                  <div className="space-y-1">
                    <label
                      htmlFor="sp-image-url"
                      className="block text-[11px] font-semibold text-slate-600"
                    >
                      أو لصق رابط صورة مباشر آمن
                    </label>
                    <input
                      id="sp-image-url"
                      type="text"
                      dir="ltr"
                      value={spMediaUrl.startsWith('data:') ? '' : spMediaUrl}
                      onChange={(e) => {
                        setSpMediaUrl(e.target.value);
                        setSpSuccess(null);
                      }}
                      placeholder="https://example.com/ad-banner.jpg"
                      className="w-full min-h-[40px] px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  {canPreviewSponsored && (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                      <img
                        src={spMediaUrl}
                        alt="معاينة الإعلان الممول"
                        className="w-full h-auto max-h-[340px] object-contain mx-auto block"
                      />
                      <button
                        type="button"
                        onClick={() => setSpMediaUrl('')}
                        className="absolute bottom-2 left-2 min-h-[32px] px-2.5 py-1 bg-red-600/95 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shadow flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>إزالة</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="sp-video-url"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      رابط الفيديو (يوتيوب أو فيميو أو رابط فيديو مباشر)
                    </label>
                    <input
                      id="sp-video-url"
                      type="url"
                      dir="ltr"
                      value={spMediaUrl}
                      onChange={(e) => {
                        setSpMediaUrl(e.target.value);
                        setSpSuccess(null);
                      }}
                      placeholder="https://www.youtube.com/watch?v=... أو https://.../video.mp4"
                      className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <p className="text-[11px] text-slate-500">
                      لأفضل سرعة وجودة، يُستخدم رابط الفيديو الآمن مباشرة دون إبطاء التطبيق.
                    </p>
                  </div>

                  {canPreviewSponsored && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-black">
                      {spPreviewEmbedUrl ? (
                        <div className="aspect-video w-full">
                          <iframe
                            src={spPreviewEmbedUrl}
                            title="معاينة فيديو الإعلان الممول"
                            allow="encrypted-media; fullscreen; picture-in-picture"
                            allowFullScreen
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="w-full h-full border-0"
                          />
                        </div>
                      ) : (
                        <video
                          src={spMediaUrl.trim()}
                          controls
                          playsInline
                          muted
                          className="w-full max-h-[280px] bg-black block mx-auto"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Optional Title */}
              <div className="space-y-1">
                <label
                  htmlFor="sp-title-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  عنوان قصير فوق الإعلان (اختياري)
                </label>
                <input
                  id="sp-title-input"
                  type="text"
                  maxLength={120}
                  value={spTitle}
                  onChange={(e) => setSpTitle(e.target.value)}
                  placeholder="مثال: عرض الافتتاح الكبير في محطات جي اويل"
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Active Toggle */}
              <label className="flex items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 cursor-pointer select-none">
                <div>
                  <div className="text-xs sm:text-sm font-bold text-slate-900">
                    إظهار تلقائياً عند فتح التطبيق
                  </div>
                  <div className="text-[11px] text-slate-500">
                    عند الإيقاف يبقى الإعلان محفوظاً بدون أن يظهر للمستخدمين.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={spIsActive}
                  onChange={(e) => setSpIsActive(e.target.checked)}
                  className="w-5 h-5 accent-amber-500 rounded shrink-0"
                />
              </label>

              {(spError || sponsoredAdError) && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2">
                  {spError || sponsoredAdError}
                </div>
              )}

              {spSuccess && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold px-3 py-2">
                  {spSuccess}
                </div>
              )}

              {spConfirmDelete && (
                <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs">
                  <span className="text-red-800 font-semibold">
                    حذف الإعلان الممول نهائياً؟
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSpConfirmDelete(false)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold"
                    >
                      تراجع
                    </button>
                    <button
                      type="button"
                      disabled={spSaving}
                      onClick={() => void handleDeleteSponsored()}
                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                    >
                      تأكيد الحذف
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {sponsoredAd && onDeleteSponsoredAd && !spConfirmDelete && (
                    <button
                      type="button"
                      onClick={() => setSpConfirmDelete(true)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>مسح الإعلان الممول</span>
                    </button>
                  )}
                  {canPreviewSponsored && onPreviewSponsoredAd && (
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewSponsoredAd({
                          id: 'main',
                          mediaType: spMediaType,
                          mediaUrl: spMediaUrl.trim(),
                          title: spTitle.trim() || undefined,
                          isActive: spIsActive,
                          createdAt: sponsoredAd?.createdAt ?? Date.now(),
                          updatedAt: Date.now(),
                        })
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>معاينة</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSponsoredOpen(false)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={spSaving || spCompressing || !canPreviewSponsored}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-amber-300 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-1.5"
                  >
                    {spSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>حفظ ونشر</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Add / Edit Ad Form (Admin Only) */}
          {canManage && isComposerOpen && (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingAd ? 'تعديل الإعلان' : 'إضافة إعلان جديد للمحطة'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setIsComposerOpen(false);
                    setEditingAd(null);
                    setFormError(null);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-white"
                >
                  إلغاء
                </button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ad-station-select"
                  className="block text-xs font-semibold text-slate-700"
                >
                  المحطة المرتبطة بالإعلان
                </label>
                <select
                  id="ad-station-select"
                  value={formStationId}
                  onChange={(e) => setFormStationId(e.target.value)}
                  disabled={Boolean(editingAd)}
                  required
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ad-title-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  عنوان الإعلان
                </label>
                <input
                  id="ad-title-input"
                  type="text"
                  maxLength={120}
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: عرض خصم على غسيل السيارات أو الزيت..."
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ad-desc-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  التفاصيل (اختياري)
                </label>
                <textarea
                  id="ad-desc-input"
                  rows={3}
                  maxLength={500}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="اكتب تفاصيل العرض أو الأسعار أو أوقات العمل..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
                />
                <div className="text-[11px] text-slate-400 text-left font-mono-num">
                  {formDescription.length}/500
                </div>
              </div>

              {/* Optional Ad Image */}
              <div className="space-y-2">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImagePicked(e)}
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
                        onClick={() => imageInputRef.current?.click()}
                        className="min-h-[34px] px-3 py-1 bg-white/95 hover:bg-white text-slate-800 text-xs font-semibold rounded-lg shadow"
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
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white hover:border-emerald-500 hover:bg-emerald-50/40 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    {compressing ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    ) : (
                      <ImagePlus className="w-4 h-4 text-emerald-600" />
                    )}
                    <span>
                      {compressing
                        ? 'جاري تجهيز الصورة...'
                        : 'إضافة صورة للإعلان (اختياري)'}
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
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{editingAd ? 'حفظ التعديل' : 'نشر الإعلان'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Filter & Search Bar */}
          {ads.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في الإعلانات..."
                  className="w-full min-h-[42px] pr-9 pl-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                />
              </div>

              <select
                value={filterStationId}
                onChange={(e) => setFilterStationId(e.target.value)}
                aria-label="تصفية الإعلانات حسب المحطة"
                className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
              >
                <option value="all">كل المحطات ({ads.length})</option>
                {stations.map((st) => {
                  const count = ads.filter((a) => a.stationId === st.id).length;
                  return (
                    <option key={st.id} value={st.id}>
                      {st.name} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Ads List */}
          {filteredAds.length === 0 ? (
            <div className="text-center py-10 px-4 space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Megaphone className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {ads.length === 0
                  ? 'لا توجد إعلانات مضافة حالياً'
                  : activeStationFilter
                    ? `لا توجد إعلانات داخل «${activeStationFilter.name}»`
                    : 'لا توجد إعلانات مطابقة للبحث'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
                {canManage
                  ? stations.length === 0
                    ? 'أضف محطة أولاً من رابط الأدمن، ثم أضف الإعلانات بداخلها وستظهر هنا تلقائياً.'
                    : 'اضغط على «إضافة إعلان» لنشر إعلان جديد داخل المحطة وسيظهر هنا أيضاً.'
                  : 'بمجرد أن يضيف الأدمن عروضاً أو إعلانات لأي محطة ستظهر هنا وفي بطاقة المحطة مباشرةً.'}
              </p>
              {canManage && stations.length > 0 && !isComposerOpen && (
                <button
                  type="button"
                  onClick={() => openNewComposer()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة أول إعلان</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAds.map((ad) => {
                const station = stationMap[ad.stationId] ?? null;
                const isConfirmingDelete = confirmDeleteId === ad.id;
                return (
                  <article
                    key={ad.id}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                  >
                    {ad.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            src: ad.imageUrl!,
                            title: ad.title,
                          })
                        }
                        title="اضغط لتكبير الصورة"
                        className="w-full bg-slate-100 border-b border-slate-100 block cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-500"
                      >
                        <img
                          src={ad.imageUrl}
                          alt={ad.title}
                          className="w-full h-auto max-h-[540px] object-contain mx-auto block"
                        />
                      </button>
                    )}

                    <div className="p-3.5 sm:p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <Fuel className="w-3 h-3" />
                              <span>{station?.name ?? 'محطة جي اويل'}</span>
                            </span>
                            <span className="text-slate-400">
                              {new Date(ad.createdAt).toLocaleDateString('ar-SA', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                            {ad.title}
                          </h3>
                        </div>

                        {canManage && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditComposer(ad)}
                              aria-label={`تعديل إعلان ${ad.title}`}
                              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteId(isConfirmingDelete ? null : ad.id)
                              }
                              aria-label={`مسح إعلان ${ad.title}`}
                              className="min-h-[36px] px-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold flex items-center gap-1 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>مسح</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {ad.description && (
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                          {ad.description}
                        </p>
                      )}

                      {canManage && isConfirmingDelete && (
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

                      {station && (
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectStationOnMap(station);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                          >
                            <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                            <span>عرض المحطة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onStartNavigation(station);
                            }}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>ابدأ التوجيه</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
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
