// Vremenska prognoza za turu. Server je preuzima i kešira (MET Norway); pregledač zove samo /api/.
import { useQuery } from '@tanstack/react-query';

import { api } from './client';

export type WeatherKind = 'clear' | 'fair' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'sleet' | 'snow' | 'thunder';
export type WeatherPoint = {
  time: string; temp: number; wind: number | null; windFrom: number | null; precip: number; hours: number;
  kind: WeatherKind; label: string; night: boolean;
};
export type WeatherWarning = { code: 'thunder' | 'wind' | 'precip' | 'cold' | 'heat' | 'fog'; text: string };
type Source = { name: string; license: string; url: string };
export type TourWeather =
  | {
    available: true; source: Source; location: { lat: number; lng: number }; updatedAt: string | null;
    summary: { tempMin: number; tempMax: number; windMax: number | null; precip: number; kind: WeatherKind; label: string; warnings: WeatherWarning[] };
    points: WeatherPoint[];
  }
  | { available: false; source: Source; reason: 'no_location' | 'past' | 'later' | 'unavailable'; availableFrom?: string | null };

/** path: /api/tours/<id>/weather/, /api/guide/tours/<id>/weather/ ili /api/manage/<c>/tours/<id>/weather/ */
export function useTourWeather(path: string | null) {
  return useQuery({
    queryKey: ['weather', path],
    queryFn: () => api.get<TourWeather>(path ?? ''),
    enabled: path !== null,
    staleTime: 10 * 60_000,
    retry: false,
  });
}
