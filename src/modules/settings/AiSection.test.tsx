import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppError, type AiPreferences } from '@/shared/api';
import { commandError, renderApp } from '@/test/app';

const id = 'gemini-flash-lite-latest';
const connected: AiPreferences = {
  hasKey: true,
  endpoint: 'http://127.0.0.1:31415/v1',
  prompt: 'Teste fictício',
  settings: {
    enabled: true,
    lastTest: {
      model: id,
      route: 'google/gemini-3.1-flash-lite',
      firstTextMs: 86,
      elapsedMs: 121,
      remainingTokens: 300,
    },
  },
};

async function section() {
  const region = await screen.findByRole('region', { name: 'Inteligência artificial' });
  await within(region).findByText('FreeLLMAPI Desktop');
  return within(region);
}

describe('Configurações › Inteligência artificial', () => {
  it('só envia o teste após a escolha explícita e mostra a rota e o tempo', async () => {
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: {
        aiList: () => ['gemini-3.1-flash-lite', id],
        aiTest: (receive) => {
          receive('Lu');
          receive('me');
          return connected;
        },
      },
    });
    const ui = await section();
    expect(ui.getByText('Desativada')).toBeInTheDocument();
    expect(callsTo('ai_list_models')).toHaveLength(0);
    const key = ui.getByLabelText('Chave unificada do FreeLLMAPI');
    expect(key).toHaveAttribute('type', 'password');
    await user.type(key, 'ficticia');
    await user.click(ui.getByRole('button', { name: 'Listar modelos' }));
    const select = await ui.findByRole('combobox');
    const test = ui.getByRole('button', { name: 'Testar e ativar' });
    expect(test).toBeDisabled();
    expect(callsTo('ai_test')).toHaveLength(0);
    await user.selectOptions(select, id);
    await user.click(test);
    expect(await ui.findByText('Lume')).toBeInTheDocument();
    expect(ui.getByText('Ativada')).toBeInTheDocument();
    expect(ui.getByText('google/gemini-3.1-flash-lite')).toBeInTheDocument();
    expect(ui.getByText(/86 ms até o primeiro trecho/)).toHaveTextContent('121 ms');
    expect(key).not.toBeInTheDocument();
    expect(callsTo('ai_test')[0]?.args).toMatchObject({ model: id, key: 'ficticia' });
  });

  it('oferece cancelamento da solicitação em curso sem ativar a IA', async () => {
    let cancel: () => void;
    const pending = new Promise<AiPreferences>((_, reject) => {
      cancel = () => {
        reject(new AppError('AI_CANCELLED', 'cancelled'));
      };
    });
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: {
        aiTest: () => pending,
        aiCancel: () => {
          cancel();
          return null;
        },
      },
    });
    const ui = await section();
    await user.type(ui.getByLabelText('Chave unificada do FreeLLMAPI'), 'teste');
    await user.click(ui.getByRole('button', { name: 'Listar modelos' }));
    await user.click(await ui.findByRole('button', { name: 'Testar e ativar' }));
    await user.click(await ui.findByRole('button', { name: 'Cancelar' }));
    expect(await ui.findByText('Operação cancelada.')).toBeInTheDocument();
    expect(callsTo('ai_cancel')[0]?.args).toEqual({
      requestId: (callsTo('ai_test')[0]?.args as { requestId: string }).requestId,
    });
    expect(ui.getByText('Desativada')).toBeInTheDocument();
  });

  it('reutiliza o cofre e explica a cota sem escolher outro modelo', async () => {
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: {
        ai: () => connected,
        failures: { ai_test: commandError('AI_QUOTA', 'quota') },
      },
    });
    const ui = await section();
    await user.click(ui.getByRole('button', { name: 'Listar modelos' }));
    expect(callsTo('ai_list_models')[0]?.args).toMatchObject({ key: null });
    await user.click(await ui.findByRole('button', { name: 'Testar e ativar' }));
    expect(await ui.findByRole('alert')).toHaveTextContent('Confira a cota');
    expect(callsTo('ai_test')).toHaveLength(1);
    expect(ui.getByText('Ativada')).toBeInTheDocument();
  });

  it('permite trocar, desativar e remover a chave com confirmação', async () => {
    const { user, callsTo } = renderApp({ path: '/settings', core: { ai: () => connected } });
    const ui = await section();
    await user.click(ui.getByRole('button', { name: 'Trocar chave' }));
    expect(ui.getByLabelText('Chave unificada do FreeLLMAPI')).toHaveValue('');
    await user.click(ui.getByRole('button', { name: 'Usar chave salva' }));
    await user.click(ui.getByRole('button', { name: 'Desativar IA' }));
    expect(await ui.findByText('Desativada')).toBeInTheDocument();
    await user.click(ui.getByRole('button', { name: 'Remover chave' }));
    expect(callsTo('ai_forget_key')).toHaveLength(0);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remover chave' }));
    expect(await ui.findByLabelText('Chave unificada do FreeLLMAPI')).toHaveValue('');
    expect(callsTo('ai_forget_key')).toHaveLength(1);
  });
});
