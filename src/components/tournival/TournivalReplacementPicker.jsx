import React, { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { comparePersonDisplayNames } from '@/lib/personDisplayName.mjs';

const normalise = (value) => String(value || '').normalize('NFD')
  .replace(/\p{M}/gu, '').toLocaleLowerCase().trim().replace(/\s+/g, ' ');

export default function TournivalReplacementPicker({ candidates, selectedId, onSelect, busy }) {
  const fieldId = useId();
  const [query, setQuery] = useState('');
  const needle = normalise(query);
  const matches = needle ? candidates
    .map(player => ({ ...player, key: normalise(player.full_name) }))
    .filter(player => needle.split(' ').every(word => player.key.includes(word)))
    .sort((a, b) => comparePersonDisplayNames(a.full_name, b.full_name)) : [];
  const selected = candidates.find(player => player.id === selectedId);
  return (
    <div className="space-y-2">
      <label htmlFor={fieldId} className="block text-sm font-medium">Search eligible club members</label>
      <Input
        id={fieldId}
        type="search"
        placeholder="Type a name"
        autoComplete="off"
        value={query}
        disabled={busy}
        onChange={event => { setQuery(event.target.value); onSelect(''); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && matches.length === 1) {
            event.preventDefault();
            onSelect(matches[0].id);
          }
        }}
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {!needle ? 'Only club members not already in the draw are shown.'
          : matches.length === 0 ? 'No eligible club members match that name.'
          : matches.length > 8 ? 'Showing the first 8 matches. Type more to narrow the list.'
          : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}. Choose a name below.`}
      </p>
      {matches.length > 0 && (
        <ul aria-label="Matching club members" className="space-y-1">
          {matches.slice(0, 8).map(player => (
            <li key={player.id}>
              <Button
                type="button"
                variant={selectedId === player.id ? 'secondary' : 'outline'}
                aria-pressed={selectedId === player.id}
                disabled={busy}
                onClick={() => onSelect(player.id)}
                className="min-h-11 h-auto w-full justify-start whitespace-normal text-left"
              >
                {player.full_name}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {selected && <p className="text-sm font-medium">Replacement: {selected.full_name}</p>}
    </div>
  );
}
