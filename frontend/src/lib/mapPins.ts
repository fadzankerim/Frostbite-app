// Pinovi tura za mapu, bez Leafleta: stranice ih računaju prije nego što se mapa učita.
import type { DifficultyCode, TourSummary } from '../api/public';
import { formatDateTime, spotsText } from './format';

export type Pin = {
  id: number;
  lat: number;
  lng: number;
  title: string;
  club: string;
  when: string;
  difficulty: DifficultyCode;
  difficultyLabel: string;
  spots: string;
};

/** Pinovi za ture koje imaju početnu tačku rute. */
export function tourPins(list: TourSummary[]): Pin[] {
  return list.filter((t) => t.start).map((t) => ({
    id: t.id, lat: t.start![0], lng: t.start![1], title: t.name, club: t.club.name,
    when: formatDateTime(t.startAt), difficulty: t.difficulty.code, difficultyLabel: t.difficulty.label,
    spots: spotsText(t.freeSpots, t.maxParticipants),
  }));
}
