import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type AppError,
  commands,
  queryKeys,
  toAppError,
  type AiPreferences,
  type AiTest,
  type ProviderKind,
} from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Field, Input, Select } from '@/shared/ui/field';
import { PageSection } from '@/shared/ui/page';
import { ErrorState, LoadingState } from '@/shared/ui/states';

function TestReport({ test }: { test: AiTest }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3 text-[0.8125rem]">
      <h3 className="flex items-center gap-2 font-medium">
        <Check aria-hidden="true" className="size-4 text-success" />
        {t('settings.ai.last')}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 break-words select-text">
        <dt className="text-muted-foreground">{t('settings.ai.provider')}</dt>
        <dd>{t(`providers.${test.provider}`)}</dd>
        <dt className="text-muted-foreground">{t('settings.ai.requested')}</dt>
        <dd className="min-w-0 font-mono">{test.model}</dd>
        <dt className="text-muted-foreground">{t('settings.ai.route')}</dt>
        <dd className="min-w-0 font-mono">{test.route ?? t('settings.ai.unknown')}</dd>
        <dt className="text-muted-foreground">{t('settings.ai.time')}</dt>
        <dd>{t('settings.ai.timing', { first: test.firstTextMs, total: test.elapsedMs })}</dd>
        {test.remainingTokens !== null ? (
          <>
            <dt className="text-muted-foreground">{t('settings.ai.quota')}</dt>
            <dd>{test.remainingTokens.toLocaleString('pt-BR')}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

const providers = [
  'freellmapi',
  'ollama',
  'openai',
  'anthropic',
  'gemini',
] as const satisfies readonly ProviderKind[];

type Action = 'list' | 'test' | 'disable' | 'forget';

function Connection({ preferences }: { preferences: AiPreferences }) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const { savedKeys, settings, prompt } = preferences;
  const active = settings.lastTest?.provider ?? 'freellmapi';
  const [kind, setKind] = useState<ProviderKind>(active);
  const local = kind === 'ollama';
  // A chave fica só no campo de senha. Nunca entra no cache de mutações.
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [answer, setAnswer] = useState('');
  const saved = savedKeys.includes(kind) && !changing;
  const waiting = busy === 'list' || busy === 'test';

  useEffect(
    () => () => {
      const id = request.current;
      if (id) void commands.aiCancel(id).catch(() => undefined);
    },
    [],
  );

  function clearSelection() {
    setModels([]);
    setSelected('');
    setError(null);
    setAnswer('');
  }

  async function run(action: Action) {
    if (busy) return;
    const id = crypto.randomUUID();
    if (action === 'list' || action === 'test') request.current = id;
    setBusy(action);
    setAnswer('');
    setError(null);
    try {
      const key = local || saved ? null : (input.current?.value.trim() ?? '');
      if (action === 'list') {
        clearSelection();
        const ids = await commands.aiListModels(id, kind, key);
        setModels(ids);
        const last = kind === active ? settings.lastTest?.model : undefined;
        setSelected(last && ids.includes(last) ? last : ids.length === 1 ? (ids[0] ?? '') : '');
        return;
      }
      const result =
        action === 'test'
          ? await commands.aiTest(id, kind, key, selected, (text) => {
              setAnswer((prev) => prev + text);
            })
          : action === 'forget'
            ? await commands.aiForgetKey(kind)
            : await commands.aiDisable();
      cache.setQueryData(queryKeys.ai, result);
      if (input.current) input.current.value = '';
      setChanging(false);
      setConfirm(false);
      setModels([]);
      setSelected('');
    } catch (reason) {
      setError(toAppError(reason));
      setAnswer('');
      if (action !== 'list') void cache.invalidateQueries({ queryKey: queryKeys.ai });
    } finally {
      request.current = null;
      setBusy(null);
    }
  }

  function cancel() {
    const id = request.current;
    if (id)
      void commands.aiCancel(id).catch((reason: unknown) => {
        setError(toAppError(reason));
      });
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="status" className="font-medium">
          {settings.enabled ? t('settings.ai.enabled') : t('settings.ai.disabled')}
        </span>
        {settings.enabled && settings.lastTest ? (
          <span className="break-all text-muted-foreground">
            {t(`providers.${active}`)} · {settings.lastTest.model}
          </span>
        ) : null}
      </div>
      <fieldset disabled={!!busy} className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium">{t('settings.ai.provider')}</legend>
        {providers.map((choice) => (
          <label
            key={choice}
            className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-accent"
          >
            <input
              type="radio"
              name="ai-provider"
              className="size-4 accent-primary"
              checked={kind === choice}
              onChange={() => {
                clearSelection();
                setChanging(false);
                setKind(choice);
              }}
            />
            {t(`providers.${choice}`)}
          </label>
        ))}
      </fieldset>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>
          {t(
            local
              ? 'settings.ai.localHint'
              : kind === 'freellmapi'
                ? 'settings.ai.desktopHint'
                : 'settings.ai.cloudHint',
          )}
        </p>
        {local ? <code className="select-text">ollama pull qwen3.5:4b</code> : null}
        {settings.enabled && kind !== active ? <p>{t('settings.ai.switchHint')}</p> : null}
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(models.length ? 'test' : 'list');
        }}
      >
        {local ? null : saved ? (
          <div className="flex flex-wrap items-center gap-2">
            <KeyRound className="size-4" aria-hidden="true" />
            <span>{t('settings.ai.saved')}</span>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!busy}
              onClick={() => {
                clearSelection();
                setChanging(true);
              }}
            >
              {t('settings.ai.replace')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!busy}
              onClick={() => {
                setError(null);
                setConfirm(true);
              }}
            >
              {t('settings.ai.forget')}
            </Button>
          </div>
        ) : (
          <Field
            label={
              kind === 'freellmapi'
                ? t('settings.ai.key')
                : t('settings.ai.apiKey', { name: t(`providers.${kind}`) })
            }
            hint={t('settings.ai.keyHint')}
          >
            {(control) => (
              <Input
                {...control}
                key={kind}
                ref={input}
                type="password"
                autoComplete="off"
                required
                maxLength={1024}
                readOnly={!!busy}
                onChange={clearSelection}
              />
            )}
          </Field>
        )}
        {models.length > 0 ? (
          <Field label={t('settings.ai.model')}>
            {(control) => (
              <Select
                {...control}
                required
                value={selected}
                disabled={!!busy}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setError(null);
                  setAnswer('');
                }}
              >
                <option disabled value="">
                  {t('settings.ai.choose')}
                </option>
                {models.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        <div className="border-l-2 border-border pl-3">
          <p className="text-[0.8125rem] text-muted-foreground">{t('settings.ai.prompt')}</p>
          <blockquote className="mt-1 font-serif select-text">{prompt}</blockquote>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {waiting ? (
            <>
              <LoadingState
                label={busy === 'list' ? t('settings.ai.listing') : t('settings.ai.testing')}
              />
              <Button variant="outline" onClick={cancel}>
                {t('settings.ai.cancel')}
              </Button>
            </>
          ) : (
            <>
              <Button type="submit" disabled={!!busy || (models.length > 0 && !selected)}>
                {models.length ? t('settings.ai.test') : t('settings.ai.list')}
              </Button>
              {changing ? (
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() => {
                    clearSelection();
                    setChanging(false);
                  }}
                >
                  {t('settings.ai.keep')}
                </Button>
              ) : null}
              {settings.enabled ? (
                <Button variant="outline" disabled={!!busy} onClick={() => void run('disable')}>
                  {t('settings.ai.disable')}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </form>
      {error && !confirm ? (
        error.code === 'AI_CANCELLED' ? (
          <p role="status">{t('settings.ai.cancelled')}</p>
        ) : (
          <ErrorState error={error} />
        )
      ) : null}
      {answer ? (
        <div role="status" className="break-words select-text">
          <p className="text-[0.8125rem] text-muted-foreground">{t('settings.ai.answer')}</p>
          <p className="font-serif">{answer}</p>
        </div>
      ) : null}
      {settings.lastTest && active === kind ? <TestReport test={settings.lastTest} /> : null}
      <ConfirmDialog
        open={confirm}
        title={t('settings.ai.forget')}
        description={t('settings.ai.forgetHint', { name: t(`providers.${kind}`) })}
        confirmLabel={t('settings.ai.forget')}
        pendingLabel={t('settings.ai.removing')}
        errorTitle={t('states.errorTitle')}
        pending={busy === 'forget'}
        error={error}
        onConfirm={() => void run('forget')}
        onClose={() => {
          setConfirm(false);
          setError(null);
        }}
      />
    </>
  );
}

export function AiSection() {
  const { t } = useTranslation();
  const preferences = useQuery({ queryKey: queryKeys.ai, queryFn: commands.aiGetSettings });
  return (
    <PageSection id="ia" title={t('settings.ai.title')} description={t('settings.ai.description')}>
      {preferences.isPending ? (
        <LoadingState />
      ) : preferences.isError ? (
        <ErrorState error={preferences.error} onRetry={() => void preferences.refetch()} />
      ) : (
        <Connection preferences={preferences.data} />
      )}
    </PageSection>
  );
}
