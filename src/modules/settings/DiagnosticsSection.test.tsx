import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { commandError, diagnosticsFixture, renderApp } from '@/test/app';

async function diagnosticsSection() {
  const heading = await screen.findByRole('heading', { level: 2, name: 'Diagnóstico' });
  const section = heading.closest('section');
  if (!section) throw new Error('seção de diagnóstico não encontrada');
  return within(section);
}

describe('Configurações › Diagnóstico', () => {
  it('mostra os valores devolvidos pelo núcleo', async () => {
    renderApp({ path: '/settings' });
    const section = await diagnosticsSection();

    expect(await section.findByText('Íntegro')).toBeInTheDocument();
    expect(section.getByText('1 de 1')).toBeInTheDocument();
    expect(section.getByText('2.13.0')).toBeInTheDocument();
    expect(section.getByText('131.0.2903.86')).toBeInTheDocument();
    expect(section.getByText('Windows (x86_64)')).toBeInTheDocument();
    expect(section.getByText('3.46.0')).toBeInTheDocument();
    expect(section.getByText('WAL')).toBeInTheDocument();
    expect(section.getByText(/^20\s?kB$/)).toBeInTheDocument();
    expect(section.getByText(diagnosticsFixture.database.path)).toBeInTheDocument();
    expect(section.getByText(diagnosticsFixture.libraryDir)).toBeInTheDocument();
    expect(section.getByText(diagnosticsFixture.logDir)).toBeInTheDocument();
  });

  it('lista os problemas quando a verificação de integridade falha', async () => {
    renderApp({
      path: '/settings',
      core: {
        diagnostics: () => ({
          ...diagnosticsFixture,
          database: {
            ...diagnosticsFixture.database,
            integrityOk: false,
            integrityProblems: ['row 3 missing from index idx_notes'],
          },
        }),
      },
    });
    const section = await diagnosticsSection();

    expect(await section.findByText('Problemas encontrados')).toBeInTheDocument();
    expect(section.getByText('row 3 missing from index idx_notes')).toBeInTheDocument();
    expect(section.queryByText('Íntegro')).not.toBeInTheDocument();
  });

  it('informa quando a versão do motor de renderização não pôde ser lida', async () => {
    renderApp({
      path: '/settings',
      core: { diagnostics: () => ({ ...diagnosticsFixture, webviewVersion: null }) },
    });
    const section = await diagnosticsSection();

    expect(await section.findByText('Não disponível')).toBeInTheDocument();
  });

  it('em caso de erro, explica e permite tentar de novo', async () => {
    let attempts = 0;
    const { user } = renderApp({
      path: '/settings',
      core: {
        diagnostics: () => {
          attempts += 1;
          if (attempts === 1) {
            // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
            throw commandError('IO', 'I/O failure at `C:\\dados\\app.db`');
          }
          return diagnosticsFixture;
        },
      },
    });
    const section = await diagnosticsSection();

    const alert = await section.findByRole('alert');
    expect(alert).toHaveTextContent('Houve uma falha ao acessar arquivos no disco.');

    await user.click(within(alert).getByRole('button', { name: 'Tentar novamente' }));

    expect(await section.findByText('Íntegro')).toBeInTheDocument();
    expect(section.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('"Verificar novamente" consulta o núcleo outra vez', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });
    const section = await diagnosticsSection();
    await section.findByText('Íntegro');

    await user.click(section.getByRole('button', { name: 'Verificar novamente' }));

    await section.findByText('Íntegro');
    expect(callsTo('diagnostics_get')).toHaveLength(2);
  });

  it('"Abrir pasta de logs" pede ao núcleo, sem enviar caminho algum', async () => {
    const { user, callsTo } = renderApp({ path: '/settings' });
    const section = await diagnosticsSection();

    await user.click(section.getByRole('button', { name: 'Abrir pasta de logs' }));

    expect(callsTo('diagnostics_open_logs_folder')).toHaveLength(1);
    // A interface não escolhe o que abrir: o caminho é decidido no Rust.
    expect(callsTo('diagnostics_open_logs_folder')[0]?.args).toEqual({});
  });

  it('avisa quando a pasta de logs não pôde ser aberta', async () => {
    const { user } = renderApp({
      path: '/settings',
      core: {
        openLogsFolder: () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
          throw commandError('INTERNAL', 'cannot open log folder');
        },
      },
    });
    const section = await diagnosticsSection();

    await user.click(section.getByRole('button', { name: 'Abrir pasta de logs' }));

    expect(await section.findByRole('alert')).toHaveTextContent(
      'Não foi possível abrir a pasta de logs.',
    );
  });
});
