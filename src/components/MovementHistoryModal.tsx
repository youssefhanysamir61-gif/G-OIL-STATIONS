import React, { useMemo, useState } from 'react';
import {
  Clock,
  History,
  MapPin,
  Play,
  Route as RouteIcon,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { MovementTrip } from '../types/station';
import { formatDistanceAr, formatDurationAr } from '../utils/geo';

interface ActiveTripDraftSummary {
  id: string;
  title: string;
  startedAt: number;
  distanceMeters: number;
  pathLength: number;
}

interface MovementHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  trips: MovementTrip[];
  activeTrip: ActiveTripDraftSummary | null;
  onStartManualTrip: () => void;
  onStopManualTrip: () => void;
  onDeleteTrip: (id: string) => void;
  onClearHistory: () => void;
  onViewTripOnMap: (trip: MovementTrip) => void;
}

export const MovementHistoryModal: React.FC<MovementHistoryModalProps> = ({
  isOpen,
  onClose,
  trips,
  activeTrip,
  onStartManualTrip,
  onStopManualTrip,
  onDeleteTrip,
  onClearHistory,
  onViewTripOnMap,
}) => {
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const totals = useMemo(() => {
    let totalDistance = 0;
    let totalDuration = 0;
    for (const trip of trips) {
      totalDistance += trip.distanceMeters;
      totalDuration += trip.durationMillis;
    }
    return { totalDistance, totalDuration };
  }, [trips]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movement-history-title"
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2
                id="movement-history-title"
                className="text-base font-bold leading-tight"
              >
                سجل التحركات والرحلات
              </h2>
              <p className="text-xs text-slate-300">
                الرحلات السابقة، الأماكن التي زرتها، المسافة والوقت
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق سجل التحركات"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Active Trip Recorder Card */}
          <div
            className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
              activeTrip
                ? 'border-emerald-300 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">
                {activeTrip ? `جاري التسجيل: ${activeTrip.title}` : 'تسجيل رحلة حرة بالموقع المباشر'}
              </div>
              <div className="text-xs text-slate-600 mt-0.5 font-mono-num">
                {activeTrip
                  ? `المسافة المسجلة: ${formatDistanceAr(
                      activeTrip.distanceMeters
                    )} · المدة: ${formatDurationAr(
                      Date.now() - activeTrip.startedAt
                    )}`
                  : 'يتم تسجيل كل رحلة توجيه تلقائياً، أو يمكنك بدء تسجيل رحلة حرة الآن.'}
              </div>
            </div>

            {activeTrip ? (
              <button
                type="button"
                onClick={onStopManualTrip}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>إيقاف وحفظ</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartManualTrip}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>بدء تسجيل رحلة</span>
              </button>
            )}
          </div>

          {/* Totals Summary Bar */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <div className="text-base sm:text-lg font-bold text-slate-900 font-mono-num">
                {trips.length}
              </div>
              <div className="text-xs text-slate-500">إجمالي الرحلات</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <div className="text-base sm:text-lg font-bold text-emerald-700 font-mono-num">
                {formatDistanceAr(totals.totalDistance)}
              </div>
              <div className="text-xs text-slate-500">إجمالي المسافة</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
              <div className="text-base sm:text-lg font-bold text-blue-700 font-mono-num">
                {trips.length > 0 ? formatDurationAr(totals.totalDuration) : '—'}
              </div>
              <div className="text-xs text-slate-500">إجمالي الوقت</div>
            </div>
          </div>

          {/* Trips List Header + Clear All */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <h3 className="text-sm font-bold text-slate-900">
              الأماكن والرحلات المسجلة
            </h3>

            {trips.length > 0 &&
              (confirmClearAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClearAll(false);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors"
                  >
                    تأكيد حذف الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف سجل التحركات</span>
                </button>
              ))}
          </div>

          {/* Trips List */}
          {trips.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
              <RouteIcon className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                سجل التحركات فارغ حالياً
              </p>
              <p className="text-xs text-slate-500">
                عند بدء أي رحلة توجيه إلى محطة أو تسجيل رحلة حرة، ستظهر هنا مع المسافة والوقت ويمكنك حذفها في أي وقت.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {trips.map((trip) => (
                <div
                  key={trip.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                      <h4 className="text-sm font-bold text-slate-900 truncate">
                        {trip.title}
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono-num">
                      <span className="flex items-center gap-1">
                        <RouteIcon className="w-3.5 h-3.5 text-slate-400" />
                        {formatDistanceAr(trip.distanceMeters)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {formatDurationAr(trip.durationMillis)}
                      </span>
                      <span>
                        {new Date(trip.startedAt).toLocaleString('ar-SA', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num" dir="ltr">
                      {trip.startLocation.lat.toFixed(4)}, {trip.startLocation.lng.toFixed(4)}{' '}
                      → {trip.endLocation.lat.toFixed(4)}, {trip.endLocation.lng.toFixed(4)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onViewTripOnMap(trip);
                        onClose();
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors"
                    >
                      عرض على الخريطة
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrip(trip.id)}
                      aria-label={`حذف رحلة ${trip.title}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
