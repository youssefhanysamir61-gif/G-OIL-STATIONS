import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Camera, Crosshair, Fuel, ImagePlus, MapPin, Search, Trash2, X } from 'lucide-react';
import { ALL_FUEL_TYPES, FuelType, GasStation, LatLng } from '../types/station';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { notifyQuotaExceededIfNeeded } from '../utils/geo';
import { compressImageFile } from '../utils/image';
import { SAUDI_BOUNDS } from './StationMapContent';

interface AddStationModalProps {
  isOpen: boolean;
  editingStation: GasStation | null;
  pickedCoords: LatLng | null;
  initialName?: string;
  initialAddress?: string;
  currentPosition: LatLng | null;
  onClose: () => void;
  onRequestMapPick: () => void;
  onSave: (data: {
    name: string;
    lat: number;
    lng: number;
    address?: string;
    fuelTypes: FuelType[];
    notes?: string;
    imageUrl?: string;
  }) => Promise<void> | void;
}

export const AddStationModal: React.FC<AddStationModalProps> = ({
  isOpen,
  editingStation,
  pickedCoords,
  initialName,
  initialAddress,
  currentPosition,
  onClose,
  onRequestMapPick,
  onSave,
}) => {
  const placesLib = useMapsLibrary('places');

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [fuelTypes, setFuelTypes] = useState<FuelType[]>(['91', '95']);
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [processingImage, setProcessingImage] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fetchingPlace, setFetchingPlace] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Places Autocomplete restricted strictly to Saudi Arabia ('sa')
  const {
    suggestions,
    isLoading: isSearching,
    error: searchError,
    retry: retrySearch,
    resetSession,
  } = useAutocompleteSuggestions(searchQuery, {
    language: 'ar',
    region: 'SA',
    includedRegionCodes: ['sa'],
    ...(currentPosition
      ? {
          locationBias: {
            lat: currentPosition.lat,
            lng: currentPosition.lng,
          },
        }
      : {}),
  });

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setSearchQuery('');

    if (editingStation) {
      setName(editingStation.name);
      setAddress(editingStation.address ?? '');
      setLatStr(editingStation.lat.toFixed(6));
      setLngStr(editingStation.lng.toFixed(6));
      setFuelTypes(
        editingStation.fuelTypes.length > 0 ? editingStation.fuelTypes : ['91']
      );
      setNotes(editingStation.notes ?? '');
      setImageUrl(editingStation.imageUrl);
      setShowManualCoords(false);
    } else if (pickedCoords) {
      setName(initialName ?? '');
      setAddress(initialAddress ?? '');
      setLatStr(pickedCoords.lat.toFixed(6));
      setLngStr(pickedCoords.lng.toFixed(6));
      setFuelTypes(['91', '95']);
      setNotes('');
      setImageUrl(undefined);
      setShowManualCoords(false);
    } else {
      setName('');
      setAddress('');
      setLatStr('');
      setLngStr('');
      setFuelTypes(['91', '95']);
      setNotes('');
      setImageUrl(undefined);
      setShowManualCoords(false);
    }
  }, [isOpen, editingStation, pickedCoords, initialName, initialAddress]);

  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingImage(true);
    setFormError(null);
    try {
      const compressed = await compressImageFile(file);
      setImageUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'تعذر تحميل الصورة المختارة.'
      );
    } finally {
      setProcessingImage(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const pred = suggestion.placePrediction;
      const place = pred.toPlace();
      setFetchingPlace(true);
      setFormError(null);

      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          setLatStr(lat.toFixed(6));
          setLngStr(lng.toFixed(6));
          if (!name.trim()) {
            setName(place.displayName || pred.text.text);
          }
          setAddress(place.formattedAddress || pred.text.text);
        }
        setSearchQuery('');
        resetSession();
      } catch (err) {
        notifyQuotaExceededIfNeeded(err);
        console.error('Failed to fetch place fields:', err);
        setFormError('تعذر جلب إحداثيات المكان. يرجى التحديد على الخريطة.');
      } finally {
        setFetchingPlace(false);
      }
    },
    [placesLib, name, resetSession]
  );

  const handleUseMyLocation = () => {
    const applyLocation = (lat: number, lng: number) => {
      if (
        lat < SAUDI_BOUNDS.south ||
        lat > SAUDI_BOUNDS.north ||
        lng < SAUDI_BOUNDS.west ||
        lng > SAUDI_BOUNDS.east
      ) {
        setFormError('موقعك الحالي خارج حدود المملكة العربية السعودية. يرجى التحديد على الخريطة.');
        return;
      }
      setLatStr(lat.toFixed(6));
      setLngStr(lng.toFixed(6));
      setAddress('موقعي الحالي');
      setFormError(null);
    };

    if (currentPosition) {
      applyLocation(currentPosition.lat, currentPosition.lng);
      return;
    }
    if (!navigator.geolocation) {
      setFormError('المتصفح لا يدعم تحديد الموقع الجغرافي.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => applyLocation(pos.coords.latitude, pos.coords.longitude),
      () => {
        setFormError('تعذر الوصول لموقعك الحالي. تأكد من تفعيل إذن الموقع.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const toggleFuelType = (fuel: FuelType) => {
    setFuelTypes((prev) =>
      prev.includes(fuel) ? prev.filter((f) => f !== fuel) : [...prev, fuel]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('يرجى كتابة الاسم الذي تريد ظهوره فوق المحطة.');
      return;
    }

    const lat = Number.parseFloat(latStr);
    const lng = Number.parseFloat(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setFormError('يرجى تحديد موقع المحطة على خريطة السعودية.');
      return;
    }

    if (
      lat < SAUDI_BOUNDS.south ||
      lat > SAUDI_BOUNDS.north ||
      lng < SAUDI_BOUNDS.west ||
      lng > SAUDI_BOUNDS.east
    ) {
      setFormError('الإحداثيات خارج نطاق خريطة المملكة العربية السعودية.');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      await onSave({
        name: trimmedName,
        lat,
        lng,
        address: address.trim(),
        fuelTypes: fuelTypes.length > 0 ? fuelTypes : ['91'],
        notes: notes.trim(),
        imageUrl,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setFormError(
        msg && !msg.trim().startsWith('{')
          ? `تعذر حفظ المحطة: ${msg}`
          : 'تعذر حفظ المحطة. تأكد من تسجيل الدخول كأدمن والاتصال بالإنترنت.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const hasCoords =
    Number.isFinite(Number.parseFloat(latStr)) &&
    Number.isFinite(Number.parseFloat(lngStr));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="station-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Fuel className="w-5 h-5" />
            </div>
            <h2
              id="station-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              {editingStation ? 'تعديل المحطة والاسم' : 'إضافة محطة بنزين في السعودية'}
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

        <form
          onSubmit={handleSubmit}
          className="p-5 space-y-5 overflow-y-auto flex-1"
        >
          {/* Custom Name Above Pin — Prominent First Field */}
          <div>
            <label
              htmlFor="station-name-input"
              className="block text-sm font-bold text-slate-900 mb-1.5"
            >
              الاسم المكتوب فوق المحطة على الخريطة
            </label>
            <input
              id="station-name-input"
              type="text"
              autoFocus={Boolean(pickedCoords || editingStation)}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اكتب أي اسم تريده... مثال: محطة الدريس - طريق الملك فهد"
              className="w-full min-h-[46px] px-3.5 py-2 text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
              required
            />
          </div>

          {/* Photo Directly Under Station Title (Like Real Maps) */}
          <div>
            <span className="block text-sm font-semibold text-slate-800 mb-1.5">
              صورة تحت العنوان (اختياري — مثل الخريطة الحقيقية)
            </span>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoFileChange(e)}
              className="hidden"
            />
            {imageUrl ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={imageUrl}
                  alt={name || 'صورة المحطة'}
                  className="w-full h-40 object-cover"
                />
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => photoInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 bg-white/95 hover:bg-white text-slate-900 text-xs font-semibold rounded-xl shadow-md flex items-center gap-1.5 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-600" />
                    <span>تغيير الصورة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl(undefined)}
                    aria-label="حذف الصورة"
                    className="min-h-[38px] px-3 py-1.5 bg-red-600/95 hover:bg-red-700 text-white text-xs font-semibold rounded-xl shadow-md flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={processingImage}
                onClick={() => photoInputRef.current?.click()}
                className="w-full min-h-[76px] px-4 py-3 rounded-2xl border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/40 text-slate-600 flex flex-col items-center justify-center gap-1.5 transition-colors"
              >
                <ImagePlus className="w-5 h-5 text-emerald-600" />
                <span className="text-xs sm:text-sm font-medium text-slate-700">
                  {processingImage
                    ? 'جاري تجهيز الصورة...'
                    : 'إضافة أي صورة من جهازك أو الكاميرا'}
                </span>
              </button>
            )}
          </div>

          {/* Location Picker Section */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-800">
              موقع المحطة داخل السعودية
            </label>

            {/* Places Search (Saudi Arabia Only) */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث عن حي أو طريق أو محطة داخل السعودية..."
                className="w-full min-h-[44px] pr-10 pl-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white transition-colors"
              />
            </div>

            {isSearching || fetchingPlace ? (
              <p className="text-xs text-slate-500">جاري البحث داخل السعودية...</p>
            ) : null}

            {searchError && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <span>{searchError}</span>
                <button
                  type="button"
                  onClick={retrySearch}
                  className="underline font-semibold whitespace-nowrap shrink-0"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {suggestions.length > 0 && (
              <ul className="border border-slate-200 rounded-xl bg-white divide-y divide-slate-100 max-h-44 overflow-y-auto shadow-sm">
                {suggestions.map((sug) => {
                  const pred = sug.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(sug)}
                        className="w-full text-right px-3.5 py-2.5 text-sm hover:bg-emerald-50 text-slate-800 flex items-center gap-2.5 min-h-[44px]"
                      >
                        <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{pred.text.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Quick Location Pickers */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRequestMapPick}
                className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>تحديد على الخريطة</span>
              </button>
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="min-h-[44px] px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Crosshair className="w-4 h-4 text-blue-600 shrink-0" />
                <span>موقعي الحالي</span>
              </button>
            </div>

            {/* Selected Coordinates Status + Manual Toggle */}
            <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
              <span>
                {hasCoords ? (
                  <span className="font-mono-num text-emerald-700 font-medium">
                    الإحداثيات: {Number(latStr).toFixed(5)}, {Number(lngStr).toFixed(5)}
                  </span>
                ) : (
                  <span>لم يتم تحديد موقع المحطة بعد</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setShowManualCoords((v) => !v)}
                className="text-slate-700 hover:text-slate-950 underline font-medium whitespace-nowrap"
              >
                {showManualCoords ? 'إخفاء الإحداثيات' : 'إدخال يدوي'}
              </button>
            </div>

            {showManualCoords && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    خط العرض (Lat)
                  </label>
                  <input
                    type="number"
                    step="any"
                    dir="ltr"
                    value={latStr}
                    onChange={(e) => setLatStr(e.target.value)}
                    placeholder="24.7136"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    خط الطول (Lng)
                  </label>
                  <input
                    type="number"
                    step="any"
                    dir="ltr"
                    value={lngStr}
                    onChange={(e) => setLngStr(e.target.value)}
                    placeholder="46.6753"
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-num bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Fuel Types */}
          <div>
            <span className="block text-sm font-semibold text-slate-800 mb-2">
              أنواع الوقود المتوفرة
            </span>
            <div className="flex flex-wrap gap-2">
              {ALL_FUEL_TYPES.map((fuel) => {
                const active = fuelTypes.includes(fuel);
                return (
                  <button
                    key={fuel}
                    type="button"
                    onClick={() => toggleFuelType(fuel)}
                    className={`min-h-[40px] px-3.5 py-1.5 text-sm font-medium rounded-xl border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {fuel === '91' || fuel === '95' || fuel === '92' || fuel === '80'
                      ? `بنزين ${fuel}`
                      : fuel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="station-notes-input"
              className="block text-sm font-semibold text-slate-800 mb-1.5"
            >
              ملاحظات (اختياري)
            </label>
            <input
              id="station-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: تعمل 24 ساعة · مدخل مباشر"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
          </div>

          {formError && (
            <p
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
            >
              {formError}
            </p>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSaving || processingImage}
              className="flex-1 min-h-[48px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap"
            >
              {isSaving
                ? 'جاري الحفظ...'
                : editingStation
                  ? 'حفظ الاسم والتعديلات'
                  : 'حفظ المحطة على الخريطة'}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="min-h-[48px] px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium text-sm rounded-xl transition-colors whitespace-nowrap"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
