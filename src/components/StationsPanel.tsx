import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Download,
  Edit3,
  EyeOff,
  Fuel,
  ImagePlus,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  Navigation,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { GasStation, LatLng, StationAd } from '../types/station';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';

interface StationsPanelProps {
  stations: GasStation[];
  selectedStationId: string | null;
  userPosition: LatLng | null;
  isPickMode: boolean;
  isAdminMode: boolean;
  canManage: boolean;
  authChecking: boolean;
  authError: string | null;
  userEmail: string | null;
  legacyLocalCount: number;
  onAdminLogin: () => void;
  onAdminLogout: () => void;
  onSwitchToUserMode: () => void;
  onSyncLegacyLocal: () => Promise<number>;
  onTogglePickMode: () => void;
  onOpenAddModal: () => void;
  onEditStation: (station: GasStation) => void;
  onDeleteStation: (id: string) => void;
  onSelectStation: (station: GasStation) => void;
  onStartNavigation: (station: GasStation) => void;
  onImportStations: (incoming: GasStation[]) => Promise<number>;
  onUploadStationPhoto: (stationId: string, file: File) => void;
  onRemoveStationPhoto: (stationId: string) => void;
  adsByStationId: Record<string, StationAd[]>;
  totalAdsCount: number;
  onOpenAllAds: () => void;
  onOpenStationAds: (stationId: string) => void;
  onAddStationAd: (stationId: string) => void;
  onHidePanel: () => void;
}

export const StationsPanel: React.FC<StationsPanelProps> = ({
  stations,
  selectedStationId,
  userPosition,
  isPickMode,
  isAdminMode,
  canManage,
  authChecking,
  authError,
  userEmail,
  legacyLocalCount,
  onAdminLogin,
  onAdminLogout,
  onSwitchToUserMode,
  onSyncLegacyLocal,
  onTogglePickMode,
  onOpenAddModal,
  onEditStation,
  onDeleteStation,
  onSelectStation,
  onStartNavigation,
  onImportStations,
  onUploadStationPhoto,
  onRemoveStationPhoto,
  adsByStationId,
  totalAdsCount,
  onOpenAllAds,
  onOpenStationAds,
  onAddStationAd,
  onHidePanel,
}) => {
  const [filterText, setFilterText] = useState('');
  const [mobileExpanded, setMobileExpanded] = useState(true);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoTargetIdRef = useRef<string | null>(null);
  const stationPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const enrichedStations = useMemo(() => {
    const query = filterText.trim().toLowerCase();
    const list = stations
      .filter((s) => {
        if (!query) return true;
        return (
          s.name.toLowerCase().includes(query) ||
          (s.address ?? '').toLowerCase().includes(query) ||
          (s.notes ?? '').toLowerCase().includes(query)
        );
      })
      .map((s) => ({
        station: s,
        distanceMeters: userPosition
          ? haversineDistanceMeters(userPosition, { lat: s.lat, lng: s.lng })
          : null,
      }));

    if (userPosition) {
      list.sort(
        (a, b) =>
          (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) -
          (b.distanceMeters ?? Number.MAX_SAFE_INTEGER)
      );
    }
    return list;
  }, [stations, filterText, userPosition]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(stations, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-gas-stations-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          const count = await onImportStations(parsed);
          setImportNotice(`تم استيراد ${count} محطة بنجاح.`);
        } else {
          setImportNotice('صيغة الملف غير صالحة.');
        }
      } catch {
        setImportNotice('تعذر قراءة ملف المحطات الاحتياطي.');
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleStationPhotoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = photoTargetIdRef.current;
    if (file && targetId) {
      onUploadStationPhoto(targetId, file);
    }
    photoTargetIdRef.current = null;
    if (stationPhotoInputRef.current) {
      stationPhotoInputRef.current.value = '';
    }
  };

  const panelBody = (
    <div className="flex flex-col h-full min-h-0">
      {/* Primary Actions / Admin Gate */}
      <div className="p-4 border-b border-slate-200 space-y-3 shrink-0">
        {isAdminMode && !canManage && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-xs sm:text-sm font-bold">
                بوابة الأدمن — محطات جي اويل
              </span>
            </div>
            {authChecking ? (
              <p className="text-xs text-slate-600">جاري التحقق من الحساب...</p>
            ) : userEmail ? (
              <>
                <p className="text-xs text-red-700 leading-relaxed">
                  الحساب ({userEmail}) غير مصرح له بإضافة أو تعديل المحطات.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onAdminLogout}
                    className="flex-1 min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>تغيير الحساب</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToUserMode}
                    className="min-h-[40px] px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
                  >
                    رابط المستخدمين
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-700 leading-relaxed">
                  سجّل الدخول بحساب الأدمن لإضافة المحطات والصور ومزامنتها مع
                  رابط المستخدمين.
                </p>
                {authError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-2.5 py-2">
                    {authError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={onAdminLogin}
                  className="w-full min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>تسجيل الدخول كأدمن (جوجل)</span>
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  بعد تسجيل الدخول سيظهر لك هنا زر «اعلانات» لإدارة الإعلانات والإعلان الممول وحذفها.
                </p>
              </>
            )}
          </div>
        )}

        {canManage && (
          <>
            <div className="flex items-center justify-between gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
              <span className="font-semibold truncate">
                وضع الأدمن: {userEmail}
              </span>
              <button
                type="button"
                onClick={onAdminLogout}
                className="text-slate-600 hover:text-red-700 font-semibold flex items-center gap-1 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>

            {legacyLocalCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const n = await onSyncLegacyLocal();
                  if (n > 0) {
                    setImportNotice(`تمت مزامنة ${n} محطة محلية للسحابة.`);
                  }
                }}
                className="w-full min-h-[40px] px-3 py-2 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
              >
                <CloudUpload className="w-4 h-4 text-blue-600 shrink-0" />
                <span>رفع {legacyLocalCount} محطة محفوظة سابقاً للسحابة</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAllAds}
              className="w-full min-h-[44px] px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm transition-colors whitespace-nowrap"
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>اعلانات</span>
              {totalAdsCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-black/15 text-slate-950 text-[11px] font-bold font-mono-num flex items-center justify-center">
                  {totalAdsCount}
                </span>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenAddModal}
                className="flex-1 min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>إضافة محطة</span>
              </button>
              <button
                type="button"
                onClick={onTogglePickMode}
                className={`min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-xl border flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  isPickMode
                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{isPickMode ? 'اضغط على الخريطة...' : 'من الخريطة'}</span>
              </button>
            </div>
          </>
        )}

        {stations.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="ابحث داخل المحطات المضافة..."
              className="w-full min-h-[44px] pr-10 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
            />
          </div>
        )}
      </div>

      {/* Stations List or Empty State */}
      <div className="flex-1 overflow-y-auto stations-scroll p-3 space-y-2.5">
        {stations.length === 0 ? (
          <div className="text-center py-8 px-4 space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Fuel className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              {canManage ? 'أضف محطات جي اويل' : 'لا توجد محطات مضافة حالياً'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xs mx-auto">
              {canManage
                ? 'أضف محطات البنزين في السعودية وحدد أسماءها وصورها، وستظهر مباشرةً لكل المستخدمين للتوجيه المباشر.'
                : 'بمجرد أن يضيف الأدمن محطات البنزين ستظهر هنا وعلى خريطة السعودية للتوجيه المباشر.'}
            </p>
          </div>
        ) : enrichedStations.length === 0 ? (
          <p className="text-center text-sm text-slate-500 py-8">
            لا توجد محطة مطابقة للبحث.
          </p>
        ) : (
          enrichedStations.map(({ station, distanceMeters }) => {
            const isSelected = station.id === selectedStationId;
            const stationAds = adsByStationId[station.id] ?? [];
            return (
              <div
                key={station.id}
                onClick={() => onSelectStation(station)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStation(station);
                  }
                }}
                className={`rounded-2xl p-3.5 border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-50/70 border-emerald-500'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {station.name}
                    </h4>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span>{station.fuelTypes.join('، ')}</span>
                      {distanceMeters !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num text-emerald-700 font-semibold">
                            {formatDistanceAr(distanceMeters)}
                          </span>
                        </>
                      )}
                      {station.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[160px]">
                            {station.notes}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          photoTargetIdRef.current = station.id;
                          stationPhotoInputRef.current?.click();
                        }}
                        title={station.imageUrl ? 'تغيير الصورة' : 'إضافة صورة'}
                        aria-label={station.imageUrl ? `تغيير صورة ${station.name}` : `إضافة صورة ${station.name}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                      >
                        <Camera className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditStation(station)}
                        aria-label={`تعديل ${station.name}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStation(station.id)}
                        aria-label={`حذف ${station.name}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Station Photo Directly Under Title */}
                {station.imageUrl ? (
                  <div
                    className="relative mt-2.5 rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <img
                      src={station.imageUrl}
                      alt={station.name}
                      className="w-full h-32 object-cover"
                    />
                    {canManage && (
                      <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            photoTargetIdRef.current = station.id;
                            stationPhotoInputRef.current?.click();
                          }}
                          className="min-h-[32px] px-2.5 py-1 bg-white/95 hover:bg-white text-slate-800 text-[11px] font-semibold rounded-lg shadow flex items-center gap-1"
                        >
                          <Camera className="w-3 h-3 text-emerald-600" />
                          <span>تغيير</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStationPhoto(station.id)}
                          aria-label={`حذف صورة ${station.name}`}
                          className="min-h-[32px] px-2 py-1 bg-slate-900/75 hover:bg-red-600 text-white text-[11px] font-semibold rounded-lg shadow flex items-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : canManage ? (
                  <div className="mt-2.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => {
                        photoTargetIdRef.current = station.id;
                        stationPhotoInputRef.current?.click();
                      }}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/50 text-slate-600 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                      <span>إضافة صورة تحت العنوان</span>
                    </button>
                  </div>
                ) : null}

                {/* Station Ads Section Inside Every Station */}
                {(stationAds.length > 0 || canManage) && (
                  <div
                    className="mt-2.5 rounded-xl bg-amber-50/70 border border-amber-200 p-2.5 space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenStationAds(station.id)}
                        className="flex items-center gap-1.5 text-xs font-bold text-amber-900 hover:text-amber-700 transition-colors"
                      >
                        <Megaphone className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>إعلانات المحطة ({stationAds.length})</span>
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onAddStationAd(station.id)}
                          className="min-h-[30px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>إضافة إعلان</span>
                        </button>
                      )}
                    </div>
                    {stationAds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenStationAds(station.id)}
                        className="w-full text-right space-y-1 group"
                      >
                        {stationAds.slice(0, 2).map((ad) => (
                          <div
                            key={ad.id}
                            className="flex items-center justify-between gap-2 bg-white/90 group-hover:bg-white rounded-lg px-2.5 py-1.5 border border-amber-100 text-xs"
                          >
                            <span className="font-semibold text-slate-900 truncate">
                              {ad.title}
                            </span>
                            {ad.imageUrl && (
                              <span className="text-[10px] font-medium text-amber-700 shrink-0">
                                صورة
                              </span>
                            )}
                          </div>
                        ))}
                        {stationAds.length > 2 && (
                          <div className="text-[11px] font-semibold text-amber-800 px-1">
                            عرض جميع الإعلانات ({stationAds.length})...
                          </div>
                        )}
                      </button>
                    )}
                  </div>
                )}

                <div
                  className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {station.lat.toFixed(4)}, {station.lng.toFixed(4)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartNavigation(station)}
                    className="min-h-[40px] px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>ابدأ التوجيه</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between text-xs text-slate-600 shrink-0 gap-2">
        <span className="font-mono-num">المحطات: {stations.length}</span>
        <div className="flex items-center gap-3">
          {stations.length > 0 && (
            <button
              type="button"
              onClick={onHidePanel}
              className="min-h-[36px] flex items-center gap-1 text-emerald-700 font-semibold hover:text-emerald-900 transition-colors whitespace-nowrap"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>عرض الخريطة فقط</span>
            </button>
          )}
          {canManage && stations.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[36px] flex items-center gap-1 hover:text-slate-950 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[36px] flex items-center gap-1 hover:text-slate-950 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>استيراد</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={stationPhotoInputRef}
            type="file"
            accept="image/*"
            onChange={handleStationPhotoPicked}
            className="hidden"
          />
        </div>
      </div>
      {importNotice && (
        <div className="px-4 py-1.5 text-xs text-emerald-800 bg-emerald-50 border-t border-emerald-200 text-center">
          {importNotice}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[390px] shrink-0 h-full bg-white border-l border-slate-200 flex-col z-20">
        {panelBody}
      </aside>

      {/* Mobile Bottom Sheet */}
      <div
        className={`lg:hidden fixed bottom-[50px] inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 rounded-t-3xl shadow-2xl flex flex-col transition-transform duration-200 ${
          mobileExpanded ? 'h-[54dvh]' : 'h-auto'
        }`}
      >
        <button
          type="button"
          onClick={() => setMobileExpanded((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between border-b border-slate-100 shrink-0 min-h-[48px]"
        >
          <div className="flex items-center gap-2">
            <Fuel className="w-4 h-4 text-emerald-600" />
            <span className="text-sm font-bold text-slate-900">
              محطاتي المضافة ({stations.length})
            </span>
          </div>
          {mobileExpanded ? (
            <ChevronDown className="w-5 h-5 text-slate-500" />
          ) : (
            <ChevronUp className="w-5 h-5 text-slate-500" />
          )}
        </button>

        {mobileExpanded ? (
          <div className="flex-1 min-h-0 flex flex-col">{panelBody}</div>
        ) : canManage ? (
          <div className="px-3 py-2.5 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={onOpenAddModal}
              className="min-h-[44px] px-2 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>إضافة محطة</span>
            </button>
            <button
              type="button"
              onClick={onTogglePickMode}
              className="min-h-[44px] px-2 py-2 bg-slate-100 text-slate-800 text-xs font-semibold rounded-xl flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>من الخريطة</span>
            </button>
            <button
              type="button"
              onClick={onOpenAllAds}
              className="min-h-[44px] px-2 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>اعلانات</span>
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
};
