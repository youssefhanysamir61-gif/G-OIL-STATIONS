import React, { useEffect, useRef, useState } from 'react';
import { Car, Check, Layers } from 'lucide-react';

export interface MapLayerOption<T extends string> {
  id: T;
  label: string;
  description: string;
}

interface MapLayersButtonProps<T extends string> {
  options: readonly MapLayerOption<T>[];
  value: T;
  onChange: (next: T) => void;
  showTraffic: boolean;
  onToggleTraffic: () => void;
  buttonLabel?: string;
}

export function MapLayersButton<T extends string>({
  options,
  value,
  onChange,
  showTraffic,
  onToggleTraffic,
  buttonLabel,
}: MapLayersButtonProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeLabel =
    buttonLabel ?? options.find((opt) => opt.id === value)?.label ?? 'الطبقات';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="اختيار نوع وطبقات الخريطة"
        className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          open
            ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
        }`}
      >
        <Layers
          className={`w-4 h-4 shrink-0 ${
            open ? 'text-emerald-600' : 'text-slate-600'
          }`}
        />
        <span className="hidden sm:inline">{activeLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-2xl p-2 z-50 text-right"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500">
            نوع الخريطة
          </div>
          <div className="space-y-1">
            {options.map((opt) => {
              const selected = opt.id === value;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-xl flex items-start justify-between gap-2 text-right transition-colors ${
                    selected
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'hover:bg-slate-50 text-slate-800 border border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {opt.description}
                    </div>
                  </div>
                  {selected && (
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="my-2 border-t border-slate-100" />

          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showTraffic}
            onClick={onToggleTraffic}
            className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-right transition-colors ${
              showTraffic
                ? 'bg-amber-50 text-amber-900 border border-amber-200'
                : 'hover:bg-slate-50 text-slate-800 border border-transparent'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Car
                className={`w-4 h-4 shrink-0 ${
                  showTraffic ? 'text-amber-600' : 'text-slate-500'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold leading-snug">
                  الزحام مباشر
                </div>
                <div className="text-[11px] text-slate-500 leading-snug">
                  حالة المرور الحالية على الطرق
                </div>
              </div>
            </div>
            <span
              className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                showTraffic ? 'bg-amber-500 justify-start' : 'bg-slate-300 justify-end'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
