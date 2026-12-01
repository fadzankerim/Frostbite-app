// Osoba (avatar + ime) s linkom na profil, gdje god se ime pojavi u aplikaciji. Server odlučuje
// da li gledalac smije otvoriti profil (Person.id === null -> samo tekst, bez linka).
import { Link } from 'react-router';

import type { Person } from '../api/people';

import { AvatarArt } from './AvatarArt';
import './person.css';

type Props = {
  person: Person | null | undefined;
  /** tekst umjesto person.name (npr. puno ime u panelu društva) */
  label?: string;
  size?: number;
  /** chip: zaobljena oznaka; inline: ime u rečenici (bez avatara) */
  variant?: 'row' | 'chip' | 'inline';
  className?: string;
};

export function PersonLink({ person, label, size = 28, variant = 'row', className }: Props) {
  if (!person) return null;
  const name = label ?? person.name;
  const cls = `person person-${variant}${className ? ` ${className}` : ''}`;
  const body = (
    <>
      {variant !== 'inline' && <AvatarArt code={person.avatar} size={size} />}
      <span className="person-name">{name}</span>
    </>
  );
  if (person.id === null) return <span className={`${cls} is-private`} title="Profil je skriven">{body}</span>;
  return <Link className={cls} to={`/planinari/${person.id}`} aria-label={`Profil: ${name}`}>{body}</Link>;
}

/** Lista osoba odvojena zarezima (npr. vodiči ture). */
export function PeopleList({ people, labels, variant = 'chip' }: { people: Person[]; labels?: string[]; variant?: Props['variant'] }) {
  return (
    <span className="person-list">
      {people.map((p, i) => <PersonLink key={p.id ?? `x${i}`} person={p} variant={variant} {...(labels?.[i] ? { label: labels[i] } : {})} />)}
    </span>
  );
}
