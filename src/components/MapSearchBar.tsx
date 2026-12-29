import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Fuel, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { GasStation, LatLng } from '../types/station';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { notifyQuotaExceededIfNeeded } from '../utils/geo';

export interface SearchedMapLocation {
  name: string;
  address: string;
  lat: number;
  lng: number;
  viewport?: google.maps.LatLngBounds;
}

interface MapSearchBarProps {
  stations: GasStation[];
  userPosition: LatLng | null;
  onSelectSavedStation: (station: GasStation) => void;
  onSelectSearchedPlace: (place: SearchedMapLocation) => void;
  onClearSearchedPlace: () => void;
}

export const MapSearchBar: React.FC<MapSearchBarProps> = ({
  stations,
  userPosition,
  onSelectSavedStation,
  onSelectSearchedPlace,
  onClearSearchedPlace,
}) => {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [fetchingPlace, setFetchingPlace] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const {
    suggestions,
    isLoading,
    error: autocompleteError,
    retry,
    resetSession,
  } = useAutocompleteSuggestions(query, {
    language: 'ar',
    region: 'SA',
    includedRegionCodes: ['sa'],
    ...(userPosition
      ? {
          locationBias: {
            lat: userPosition.lat,
            lng: userPosition.lng,
          },
        }
      : {}),
  });

  const matchingSavedStations = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return stations
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.address ?? '').toLowerCase().includes(q) ||
          (s.notes ?? '').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [stations, query]);

  const handleSelectPlace = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const pred = suggestion.placePrediction;
      const place = pred.toPlace();
      setFetchingPlace(true);
      setFetchError(null);

      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          const displayName = place.displayName || pred.text.text;
          setQuery(displayName);
          setIsOpen(false);
          resetSession();
          onSelectSearchedPlace({
            name: displayName,
            address: place.formattedAddress || pred.text.text,
            lat,
            lng,
            viewport: place.viewport ?? undefined,
          });
        }
      } catch (err) {
        notifyQuotaExceededIfNeeded(err);
        console.error('Map search fetchFields failed:', err);
        setFetchError('تعذر تحميل تفاصيل الموقع. حاول مرة أخرى.');
      } finally {
        setFetchingPlace(false);
      }
    },
    [placesLib, onSelectSearchedPlace, resetSession]
  );

  const handleSelectSaved = (station: GasStation) => {
    setQuery(station.name);
    setIsOpen(false);
    onSelectSavedStation(station);
  };

  const handleClear = () => {
    setQuery('');
    setFetchError(null);
    setIsOpen(false);
    resetSession();
    onClearSearchedPlace();
  };

  const showDropdown =
    isOpen &&
    query.trim().length >= 1 &&
    (matchingSavedStations.length > 0 ||
      suggestions.length > 0 ||
      isLoading ||
      fetchingPlace ||
      Boolean(autocompleteError) ||
      Boolean(fetchError));

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center bg-white/95 backdrop-blur-md rounded-2xl shadow-lg border border-slate-200 focus-within:ring-2 focus-within:ring-emerald-600 focus-within:border-emerald-600 transition-shadow">
        <Search className="w-4 h-4 text-slate-400 mr-3.5 shrink-0 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            setFetchError(null);
          }}
          placeholder="ابحث في خريطة السعودية (مدينة، حي، طريق، محطة)..."
          className="w-full min-h-[46px] px-2.5 py-2 text-sm bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        {(isLoading || fetchingPlace) && (
          <Loader2 className="w-4 h-4 text-emerald-600 animate-spin ml-2 shrink-0" />
        )}
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="مسح البحث"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-xl ml-1 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="mt-1.5 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[320px] overflow-y-auto z-40">
          {matchingSavedStations.length > 0 && (
            <div className="border-b border-slate-100">
              <div className="px-3.5 py-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50/60">
                من محطاتك المضافة
              </div>
              <ul className="divide-y divide-slate-100">
                {matchingSavedStations.map((station) => (
                  <li key={station.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectSaved(station)}
                      className="w-full text-right px-3.5 py-2.5 text-sm hover:bg-emerald-50 text-slate-900 flex items-center justify-between gap-2 min-h-[44px]"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Fuel className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate font-semibold">{station.name}</span>
                      </span>
                      <span className="text-xs text-slate-500 shrink-0">محطتك</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(autocompleteError || fetchError) && (
            <div className="px-3.5 py-3 text-xs text-amber-800 bg-amber-50 flex items-center justify-between gap-2">
              <span>{fetchError || autocompleteError}</span>
              {autocompleteError && (
                <button
                  type="button"
                  onClick={retry}
                  className="underline font-semibold whitespace-nowrap shrink-0"
                >
                  إعادة المحاولة
                </button>
              )}
            </div>
          )}

          {suggestions.length > 0 && (
            <div>
              <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50">
                مواقع داخل السعودية
              </div>
              <ul className="divide-y divide-slate-100">
                {suggestions.map((sug) => {
                  const pred = sug.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || pred.text.text}>
                      <button
                        type="button"
                        onClick={() => void handleSelectPlace(sug)}
                        className="w-full text-right px-3.5 py-2.5 text-sm hover:bg-slate-50 text-slate-800 flex items-center justify-between gap-2 min-h-[44px]"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="truncate">{pred.text.text}</span>
                        </span>
                        <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
