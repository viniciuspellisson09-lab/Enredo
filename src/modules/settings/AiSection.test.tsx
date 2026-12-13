import { screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';

import { AppError, type AiPreferences } from '@/shared/api';
import { commandError, renderApp } from '@/test/app';

const id = 'gemini-flash-lite-latest';
const connected: AiPreferences = {
  hasKey: true,
  savedKeys: ['freellmapi'],
  endpoint: 'http://127.0.0.1:31415/v1',
  prompt: 'Teste fictício',
  settings: {
    enabled: true,
    lastTest: {
      model: id,
      route: 'google/gemini-3.1-flash-lite',
      firstTextMs: 86,
      elapsedMs: 121,
      provider: 'freellmapi' as const,
      outputTokens: null,
      remainingTokens: 300,
    },
  },
};

async function section() {
  const region = await screen.findByRole('region', { name: 'Inteligência artificial' });
  await within(region).findByRole('radio', { name: 'FreeLLMAPI Desktop' });
  return within(region);
}

describe('Configurações › Inteligência artificial', () => {
  it('permite escolher o destino pelo teclado e anuncia os controles sem consultar a rede', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });
    const ui = await section();
    const region = screen.getByRole('region', { name: 'Inteligência artificial' });
    const choices = ui.getByRole('group', { name: 'Provedor' });
    const first = within(choices).getByRole('radio', { name: 'FreeLLMAPI Desktop' });
    first.focus();
    for (const name of ['Ollama local', 'OpenAI', 'Anthropic', 'Gemini direto']) {
      await user.keyboard('{ArrowRight}');
      const choice = within(choices).getByRole('radio', { name });
      expect(choice).toBeChecked();
      expect(choice).toHaveFocus();
      const { violations } = await axe.run(region, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        // O WebDriver confere o contraste nos dois temas com o WebView real.
        rules: { 'color-contrast': { enabled: false } },
      });
      expect(violations.map((issue) => issue.id)).toEqual([]);
    }
    expect(callsTo('ai_list_models')).toHaveLength(0);
    expect(callsTo('ai_test')).toHaveLength(0);
  }, 15000);

  it('lista modelos locais sem enviar a chave digitada e só ativa após o teste', async () => {
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: {
        aiList: () => ['qwen3.5:4b'],
        aiTest: () => ({
          ...connected,
          hasKey: false,
          savedKeys: [],
          settings: {
            enabled: true,
            lastTest: {
              provider: 'ollama',
              model: 'qwen3.5:4b',
              route: 'qwen3.5:4b',
              firstTextMs: 920,
              elapsedMs: 1100,
              outputTokens: 3,
              remainingTokens: null,
            },
          },
        }),
      },
    });
    const ui = await section();
    await user.type(ui.getByLabelText('Chave unificada do FreeLLMAPI'), 'teste-sigiloso');
    await user.click(ui.getByRole('radio', { name: 'Ollama local' }));
    expect(ui.queryByLabelText('Chave unificada do FreeLLMAPI')).toBeNull();
    expect(ui.getByText(/127.0.0.1/)).toBeVisible();
    await user.click(ui.getByRole('button', { name: 'Listar modelos' }));
    expect(callsTo('ai_list_models')[0]?.args).toMatchObject({ kind: 'ollama', key: null });
    expect(callsTo('ai_test')).toHaveLength(0);
    await user.click(await ui.findByRole('button', { name: 'Testar e ativar' }));
    expect(await ui.findByText('Ativada')).toBeVisible();
    expect(callsTo('ai_test')[0]?.args).toMatchObject({
      kind: 'ollama',
      key: null,
      model: 'qwen3.5:4b',
    });
    expect(ui.queryByText('Remover chave')).toBeNull();
  });

  it('isola a senha por serviço e descarta o catálogo na troca', async () => {
    const { user, callsTo } = renderApp({
      path: '/settings',
      core: { ai: () => connected, aiList: () => ['gpt-4.1'] },
    });
    const ui = await section();
    await user.click(ui.getByRole('radio', { name: 'OpenAI' }));
    expect(ui.getByText(/conexão anterior continua ativa/)).toBeVisible();
    const secret = ui.getByLabelText(/Chave da API/);
    await user.type(secret, 'teste-openai');
    await user.click(ui.getByRole('button', { name: 'Listar modelos' }));
    expect(await ui.findByRole('combobox')).toHaveValue('gpt-4.1');
    expect(callsTo('ai_list_models')[0]?.args).toMatchObject({
      kind: 'openai',
      key: 'teste-openai',
    });
    await user.click(ui.getByRole('radio', { name: 'Anthropic' }));
    expect(ui.queryByRole('combobox')).toBeNull();
    expect(ui.getByLabelText(/Chave da API/)).toHaveValue('');
    expect(callsTo('ai_test')).toHaveLength(0);
  });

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
