import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/lib/utils';

import { quietControl } from './quiet-controls';

/**
 * Tags de uma ficha, nota ou arquivo: cada tag em texto miúdo com um × para
 * tirar, e um campo para acrescentar (Enter ou vírgula), com as tags que já
 * existem no projeto como sugestão.
 */
export function TagInput({
  label,
  tags,
  suggestions,
  disabled = false,
  onChange,
}: {
  /** Nome acessível do campo, por exemplo "Tags da ficha Ana". */
  label: string;
  tags: string[];
  suggestions: string[];
  disabled?: boolean;
  onChange: (tags: string[]) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const listId = useId();
  const known = new Set(tags.map((tag) => tag.toLocaleLowerCase('pt-BR')));
  const offered = suggestions.filter((tag) => !known.has(tag.toLocaleLowerCase('pt-BR')));

  const add = (text: string) => {
    const fresh = text
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag !== '' && !known.has(tag.toLocaleLowerCase('pt-BR')));
    setDraft('');
    if (fresh.length > 0) onChange([...tags, ...fresh]);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem]">
      {tags.length > 0 ? (
        <ul aria-label={label} className="contents">
          {tags.map((tag) => (
            <li
              key={tag}
              className="inline-flex items-center gap-0.5 rounded-sm border border-border py-px pr-0.5 pl-1.5 text-foreground"
            >
              {tag}
              <button
                type="button"
                disabled={disabled}
                aria-label={t('tags.remove', { tag })}
                className="rounded-sm p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                onClick={() => {
                  onChange(tags.filter((other) => other !== tag));
                }}
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        aria-label={t('tags.add')}
        title={t('tags.hint')}
        list={listId}
        disabled={disabled}
        value={draft}
        placeholder={tags.length === 0 ? t('tags.placeholderEmpty') : t('tags.placeholder')}
        className={cn(quietControl, 'mx-0 w-36 flex-none px-1 py-0.5')}
        onChange={(event) => {
          const value = event.target.value;
          if (value.endsWith(',')) add(value);
          else setDraft(value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            add(draft);
          }
        }}
        onBlur={() => {
          if (draft.trim() !== '') add(draft);
        }}
      />
      <datalist id={listId}>
        {offered.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </div>
  );
}
