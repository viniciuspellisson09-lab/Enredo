import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { projectFixture, renderApp, type EntitySeed } from '@/test/app';

const mares = projectFixture();

const entities: EntitySeed[] = [{ id: 'ines', categoryId: 'category-character', name: 'Inês' }];

function start(path = '/files') {
  return renderApp({ path: `/projects/${mares.id}${path}`, core: { projects: [mares], entities } });
}

describe('Acervo de arquivos', () => {
  it('importa, mostra o relatório e lista os arquivos com tipo e tamanho', async () => {
    const app = start();
    expect(await screen.findByText('O acervo ainda está vazio.')).toBeInTheDocument();

    const mapa = app.sheets.library.seedAsset({ name: 'mapa antigo.png' });
    app.sheets.library.nextImport = {
      files: [
        { name: 'cartas.pdf', group: 'document' },
        { name: 'tema.mp3', group: 'audio' },
      ],
      duplicates: [mapa.id],
      rejected: [
        { name: 'setup.exe', reason: 'unsupported' },
        { name: 'video.png', reason: 'mismatch' },
      ],
    };
    await app.user.click(screen.getByRole('button', { name: 'Importar arquivos' }));

    const report = await screen.findByRole('status');
    expect(within(report).getByText('2 arquivos importados.')).toBeInTheDocument();
    expect(
      within(report).getByText(
        '1 já estava no acervo (o mesmo conteúdo) e não foi copiado de novo.',
      ),
    ).toBeInTheDocument();
    expect(within(report).getByText('2 arquivos recusados:')).toBeInTheDocument();
    expect(within(report).getByText('setup.exe')).toBeInTheDocument();
    expect(within(report).getByText(/tipo não aceito/)).toBeInTheDocument();
    expect(
      within(report).getByText(/o conteúdo não é do tipo que a extensão diz/),
    ).toBeInTheDocument();
    expect(app.callsTo('asset_import')[0]?.args).toMatchObject({ folderId: null });

    const list = await screen.findByRole('list', { name: 'Arquivos do acervo' });
    const rows = within(list).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('cartas.pdf'),
      expect.stringContaining('mapa antigo.png'),
      expect.stringContaining('tema.mp3'),
    ]);
    expect(rows[1]).toHaveTextContent('Imagem · 800 × 600 px · 2 KB');

    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Tipo de arquivo' }),
      'Áudio',
    );
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    await app.user.selectOptions(
      screen.getByRole('combobox', { name: 'Tipo de arquivo' }),
      'Todos os tipos',
    );
    await app.user.type(screen.getByRole('textbox', { name: /Buscar por nome/ }), 'MAPA');
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('cria pastas, importa na pasta aberta e move arquivos entre pastas', async () => {
    const app = start();
    app.sheets.library.seedAsset({ name: 'retrato.png' });
    await app.user.click(await screen.findByRole('button', { name: 'Nova pasta' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova pasta' });
    await app.user.type(within(dialog).getByRole('textbox', { name: 'Nome da pasta' }), 'Mapas');
    await app.user.click(within(dialog).getByRole('button', { name: 'Criar' }));

    const folders = await screen.findByRole('list', { name: 'Pastas' });
    await waitFor(() => {
      expect(within(folders).getByRole('button', { name: /^Mapas/ })).toHaveAttribute(
        'aria-current',
        'true',
      );
    });
    expect(screen.getByText('Nenhum arquivo com esse filtro.')).toBeInTheDocument();

    app.sheets.library.nextImport = { files: [{ name: 'norte.png' }] };
    await app.user.click(screen.getByRole('button', { name: 'Importar arquivos' }));
    expect(await screen.findByText('1 arquivo importado.')).toBeInTheDocument();
    expect(app.callsTo('asset_import')[0]?.args).toMatchObject({ folderId: 'folder-2' });
    expect(within(folders).getByRole('button', { name: /^Mapas/ })).toHaveTextContent('1');

    // O retrato (sem pasta) vai para Mapas pelos dados do arquivo.
    await app.user.click(within(folders).getByRole('button', { name: /Todos os arquivos/ }));
    await app.user.click(await screen.findByRole('button', { name: /retrato\.png/ }));
    const details = await screen.findByRole('article', { name: 'retrato.png' });
    await app.user.selectOptions(within(details).getByRole('combobox', { name: 'Pasta' }), 'Mapas');
    await waitFor(() => {
      expect(app.callsTo('asset_update').at(-1)?.args).toMatchObject({
        fields: { folderId: 'folder-2', name: 'retrato.png' },
      });
    });
  });

  it('edita os dados e as tags, e mostra onde o arquivo é usado', async () => {
    const app = start();
    const retrato = app.sheets.library.seedAsset({ name: 'retrato.png', tags: ['família'] });
    app.sheets.handle('entity_set_image', { id: 'ines', assetId: retrato.id });
    await app.user.click(await screen.findByRole('button', { name: /retrato\.png/ }));
    const details = await screen.findByRole('article', { name: 'retrato.png' });

    const name = within(details).getByRole('textbox', { name: 'Nome do arquivo' });
    await app.user.clear(name);
    await app.user.type(name, 'Retrato de Inês{Enter}');
    await waitFor(() => {
      expect(app.callsTo('asset_update').at(-1)?.args).toMatchObject({
        fields: { name: 'Retrato de Inês' },
      });
    });
    await app.user.type(
      await screen.findByRole('textbox', { name: 'Origem' }),
      'Desenho de 1890{Enter}',
    );
    await waitFor(() => {
      expect(app.callsTo('asset_update').at(-1)?.args).toMatchObject({
        fields: { source: 'Desenho de 1890' },
      });
    });

    const article = await screen.findByRole('article', { name: 'Retrato de Inês' });
    await app.user.type(
      within(article).getByRole('combobox', { name: 'Acrescentar tag' }),
      'ato 1{Enter}',
    );
    await waitFor(() => {
      expect(app.callsTo('asset_set_tags').at(-1)?.args).toMatchObject({
        tags: ['família', 'ato 1'],
      });
    });

    // Imagem de uma ficha: não vai para a lixeira.
    const usedIn = within(article).getByRole('region', { name: 'Onde é usado' });
    expect(within(usedIn).getByRole('link', { name: 'Inês' })).toBeInTheDocument();
    expect(within(article).getByRole('button', { name: 'Mover para a lixeira' })).toBeDisabled();
    expect(within(article).getByText(/Troque a imagem antes/)).toBeInTheDocument();
  });

  it('abre documentos fora do app só depois de confirmar', async () => {
    const app = start();
    app.sheets.library.seedAsset({ name: 'cartas.pdf', group: 'document' });
    await app.user.click(await screen.findByRole('button', { name: /cartas\.pdf/ }));
    await app.user.click(await screen.findByRole('button', { name: 'Abrir no programa padrão' }));
    const dialog = await screen.findByRole('dialog', { name: 'Abrir fora do Enredo?' });
    expect(within(dialog).getByText(/arquivos PDF/)).toBeInTheDocument();
    expect(app.callsTo('asset_open')).toHaveLength(0);
    await app.user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => {
      expect(app.sheets.library.opened).toEqual(['cartas.pdf']);
    });
  });

  it('manda para a lixeira com desfazer, e a Lixeira restaura e apaga de vez', async () => {
    const app = start();
    app.sheets.library.seedAsset({ name: 'rascunho.png' });
    app.sheets.library.seedAsset({ name: 'velho.mp3', group: 'audio' });
    await app.user.click(await screen.findByRole('button', { name: /rascunho\.png/ }));
    const details = await screen.findByRole('article', { name: 'rascunho.png' });
    await app.user.click(within(details).getByRole('button', { name: 'Mover para a lixeira' }));
    expect(await screen.findByText('“rascunho.png” foi para a lixeira.')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(await screen.findByRole('article', { name: 'rascunho.png' })).toBeInTheDocument();

    app.sheets.library.handle('asset_delete', { id: 'asset-2' });
    await app.router.navigate({
      to: '/projects/$projectId/trash',
      params: { projectId: mares.id },
    });
    const section = await screen.findByRole('region', { name: 'Arquivos' });
    const item = await within(section).findByText('velho.mp3');
    expect(item.parentElement).toHaveTextContent('Áudio: velho.mp3');
    await app.user.click(
      within(section).getByRole('button', { name: 'Apagar de vez o arquivo velho.mp3' }),
    );
    const confirm = await screen.findByRole('dialog', { name: 'Apagar o arquivo de vez?' });
    await app.user.click(within(confirm).getByRole('button', { name: 'Apagar de vez' }));
    expect(await within(section).findByText('Nenhum arquivo na lixeira.')).toBeInTheDocument();
  });
});
