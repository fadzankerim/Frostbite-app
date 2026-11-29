// Mapa koja Leaflet (~150 KB) učitava tek kad je stvarno na stranici, u zasebnom dijelu builda.
// Dok se učitava, prikazuje se prazan okvir iste veličine, pa se raspored ne pomjera.
import { lazy, Suspense } from 'react';

import type { MapViewProps } from './MapView';
import './map.css';

const LeafletMap = lazy(() => import('./MapView'));

export function MapView(props: MapViewProps) {
  const cls = `map map-loading${props.className ? ` ${props.className}` : ''}`;
  return (
    <Suspense fallback={<div className={cls} role="region" aria-label={props.label} aria-busy="true" />}>
      <LeafletMap {...props} />
    </Suspense>
  );
}
