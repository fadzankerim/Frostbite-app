// „Dodaj u kalendar“: jedno dugme za kalendar koji odgovara uređaju (Apple na iPhoneu/Macu, inače
// Google) i meni s ostalima. Google i Outlook se otvaraju u novoj kartici (tek tada dobiju podatke
// o turi); Apple i ostale aplikacije dobijaju .ics datoteku.
import { CalendarPlus } from 'lucide-react';

import { calendarLink, preferredCalendar, type CalendarKind, type CalendarLinks } from '../lib/share';
import './add-calendar.css';

const ORDER: CalendarKind[] = ['google', 'apple', 'outlook'];

type Option = { href: string; label: string; cta: string; external: boolean };

function option(links: CalendarLinks, kind: CalendarKind, apple: boolean): Option | null {
  if (kind === 'apple') {
    const href = calendarLink(links, 'ics');
    if (!href) return null;
    return apple
      ? { href, label: 'Apple kalendar', cta: 'Dodaj u Apple kalendar', external: false }
      : { href, label: 'Preuzmi .ics datoteku', cta: 'Dodaj u kalendar (.ics)', external: false };
  }
  const href = calendarLink(links, kind);
  if (!href) return null;
  return kind === 'google'
    ? { href, label: 'Google kalendar', cta: 'Dodaj u Google kalendar', external: true }
    : { href, label: 'Outlook.com', cta: 'Dodaj u Outlook.com', external: true };
}

function CalLink({ o, className, text, icon = false }: { o: Option; className: string; text: string; icon?: boolean }) {
  const body = <>{icon && <CalendarPlus />}{text}</>;
  return o.external
    ? <a className={className} href={o.href} target="_blank" rel="noopener noreferrer">{body}</a>
    : <a className={className} href={o.href} download>{body}</a>;
}

/** compact: samo meni „Kalendar“ (red u Mojim prijavama); inače glavno dugme + „Drugi kalendar“. */
export function AddToCalendar({ links, compact = false, primary = false }: {
  links: CalendarLinks; compact?: boolean; primary?: boolean;
}) {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const preferred = preferredCalendar(ua);
  const apple = preferred === 'apple';
  const options = [preferred, ...ORDER.filter((k) => k !== preferred)]
    .map((k) => option(links, k, apple))
    .filter((o): o is Option => o !== null);
  const [first, ...rest] = options;
  if (!first) return null;

  if (compact) {
    return (
      <details className="add-cal add-cal-compact">
        <summary className="btn btn-sm btn-ghost"><CalendarPlus />Kalendar</summary>
        <div className="add-cal-menu">
          {options.map((o) => <CalLink key={o.label} o={o} className="add-cal-item" text={o.label} />)}
        </div>
      </details>
    );
  }
  return (
    <div className="add-cal">
      <CalLink o={first} text={first.cta} icon className={`btn btn-block ${primary ? 'btn-accent' : 'btn-ghost'}`} />
      {rest.length > 0 && (
        <details className="add-cal-more">
          <summary className="label-mono">Drugi kalendar</summary>
          <div className="add-cal-list">
            {rest.map((o) => <CalLink key={o.label} o={o} className="add-cal-item" text={o.label} />)}
          </div>
        </details>
      )}
    </div>
  );
}
