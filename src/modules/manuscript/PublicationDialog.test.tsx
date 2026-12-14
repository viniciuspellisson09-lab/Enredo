import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { defaultLayout } from '@/modules/manuscript/publication-defaults';
import * as sessions from '@/modules/writing/sessions';
import { AppError, commands, type PublicationPreview } from '@/shared/api';
import { projectFixture, renderApp } from '@/test/app';
import { maresBook } from '@/test/manuscript-fixtures';

const project = projectFixture();
const bookId = 'livro-mares';
const options = { bookId, chapters: null, sceneTitles: false, opening: null, closing: null };
const review: PublicationPreview = {
  reviewId: 'conferencia',
  text: 'O sótão\n\n— Um gato.\n',
  sections: [
    { id: 'sotao', title: 'O sótão', kind: 'chapter', empty: false },
    { id: 'carta', title: 'A carta', kind: 'scene', empty: false },
  ],
  toc: [
    {
      id: 'sotao',
      kind: 'chapter',
      title: 'O sótão',
      number: 1,
      level: 0,
      pageNumber: 1,
      pageIndex: 1,
    },
  ],
  emptyElements: [],
  omittedChapters: 3,
  words: 2,
  canExport: true,
  print: {
    pageWidthMm: 148,
    pageHeightMm: 210,
    layout: defaultLayout('novel'),
    totalPages: 2,
    pages: [
      {
        index: 1,
        pageNumber: null,
        side: 'odd',
        isBlank: false,
        isChapterFirstPage: true,
        sectionKind: 'body',
        chapterTitle: 'O sótão',
        nodeId: 'sotao',
        marginLeftMm: 22,
        marginRightMm: 16,
        headerText: null,
        footerLeft: null,
        footerCenter: null,
        footerRight: null,
        blocks: [
          { kind: 'chapterHeading', number: 1, title: 'O sótão' },
          {
            kind: 'paragraph',
            indent: false,
            runs: [
              { text: '— Um gato.', bold: false, italic: false, underline: false, strike: false },
            ],
          },
        ],
      },
      {
        index: 2,
        pageNumber: 2,
        side: 'even',
        isBlank: false,
        isChapterFirstPage: false,
        sectionKind: 'body',
        chapterTitle: 'O sótão',
        nodeId: 'sotao',
        marginLeftMm: 16,
        marginRightMm: 22,
        headerText: 'Livro dos Mares',
        footerLeft: '2',
        footerCenter: null,
        footerRight: null,
        blocks: [
          {
            kind: 'paragraph',
            indent: true,
            runs: [
              {
                text: 'Continuação no verso.',
                bold: false,
                italic: false,
                underline: false,
                strike: false,
              },
            ],
          },
        ],
      },
    ],
  },
};

async function start() {
  const { user } = renderApp({
    path: `/projects/${project.id}/books/${bookId}`,
    core: { projects: [project], books: [maresBook()] },
  });
  const preview = vi.spyOn(commands, 'publicationPreview').mockResolvedValue(review);
  const publish = vi.spyOn(commands, 'publicationExport').mockResolvedValue('Livro.txt');
  await user.click(await screen.findByRole('button', { name: 'Publicar' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Publicar livro' }));
  const generate = () => user.click(dialog.getByRole('button', { name: 'Gerar prévia' }));
  const save = () => dialog.getByRole('button', { name: 'Exportar TXT' });
  return { user, preview, publish, dialog, generate, save };
}

describe('Publicar livro', () => {
  it('identifica o intervalo pelo id e descarta a prévia se mudar a seleção', async () => {
    const { user, preview, dialog, generate, save } = await start();
    expect(save()).toBeDisabled();
    await user.click(dialog.getByLabelText('Intervalo de capítulos'));
    const first = dialog.getByLabelText('Do capítulo');
    const last = dialog.getByLabelText('Até o capítulo');
    await user.selectOptions(last, 'chegada');
    await user.selectOptions(first, 'sotao');
    expect(last).toHaveValue('sotao');
    expect(within(last).getByRole('option', { name: /Prólogo/ })).toBeDisabled();
    await generate();
    const firstCall = preview.mock.calls[0];
    expect(firstCall?.[0]).toBe(project.id);
    expect(firstCall?.[1].chapters).toEqual({ first: 'sotao', last: 'sotao' });
    expect(firstCall?.[1].opening?.every((item) => !item.enabled)).toBe(true);
    expect(firstCall?.[1].closing?.every((item) => !item.enabled)).toBe(true);
    await user.click(await dialog.findByRole('tab', { name: 'Texto simples (TXT)' }));
    const proof = await dialog.findByLabelText('Prévia do TXT');
    expect(proof.textContent).toBe(review.text);
    expect(dialog.getByText('Capítulos de fora (3)')).toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText('Tamanho do texto na prévia'), '150');
    expect(proof.style.fontSize).toBe('150%');
    expect(save()).toBeEnabled();
    await user.click(dialog.getByLabelText('Mostrar títulos das cenas'));
    expect(save()).toBeDisabled();
    expect(proof).not.toBeInTheDocument();
    await user.click(dialog.getByLabelText('Livro inteiro'));
    await generate();
    expect(preview).toHaveBeenLastCalledWith(project.id, { ...options, sceneTitles: true });
  });

  it('envia a conferência ao núcleo e revela o arquivo só por ação explícita', async () => {
    const reveal = vi.spyOn(commands, 'publicationReveal').mockResolvedValue(null);
    const { user, publish, dialog, generate, save } = await start();
    await generate();
    await user.click(save());
    expect(publish).toHaveBeenCalledWith(
      project.id,
      options,
      review.reviewId,
      expect.any(String),
      expect.any(Function),
    );
    expect(await dialog.findByText('Arquivo salvo como Livro.txt.')).toBeInTheDocument();
    expect(reveal).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: 'Mostrar na pasta' }));
    expect(reveal).toHaveBeenCalledWith(publish.mock.calls[0]?.[3]);
  });

  it('cancela uma gravação em andamento sem descartar a prévia', async () => {
    const { user, publish, dialog, generate, save } = await start();
    let finish: (file: string | null) => void;
    const pending = new Promise<string | null>((resolve) => {
      finish = resolve;
    });
    publish.mockImplementation((_project, _options, _review, _request, writing) => {
      writing();
      return pending;
    });
    const cancel = vi.spyOn(commands, 'publicationCancel').mockImplementation(() => {
      finish(null);
      return Promise.resolve(null);
    });
    await generate();
    await user.click(save());
    await user.click(await dialog.findByRole('button', { name: 'Cancelar exportação' }));
    expect(cancel).toHaveBeenCalledWith(publish.mock.calls[0]?.[3]);
    expect(await dialog.findByText(/Exportação cancelada/)).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('mostra a origem de um item vazio e impede a saída sem prosa', async () => {
    const { preview, dialog, generate, save } = await start();
    preview.mockResolvedValue({
      ...review,
      text: 'O sótão\n',
      words: 0,
      canExport: false,
      sections: review.sections.map((s) => ({ ...s, empty: true })),
    });
    await generate();
    expect(await dialog.findByRole('alert')).toHaveTextContent('Escreva pelo menos uma passagem');
    expect(dialog.getByRole('link', { name: /A carta/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/write/carta'),
    );
    expect(save()).toBeDisabled();
  });

  it('aguarda o salvamento, bloqueia um texto pendente e exige nova prévia depois de uma alteração', async () => {
    const { user, preview, publish, dialog, generate, save } = await start();
    const flush = vi.spyOn(sessions, 'flushAllSessions').mockResolvedValue();
    const unsaved = vi.spyOn(sessions, 'hasUnsavedSessions').mockReturnValue(true);
    await generate();
    expect(flush).toHaveBeenCalled();
    expect(await dialog.findByText(/Um texto ainda não foi salvo/)).toBeInTheDocument();
    expect(preview).not.toHaveBeenCalled();
    unsaved.mockReturnValue(false);
    await generate();
    publish.mockRejectedValue(new AppError('PUBLICATION_CHANGED', 'changed'));
    await user.click(save());
    expect(await dialog.findByRole('alert')).toHaveTextContent(/O livro ou o intervalo mudou/);
    await waitFor(() => {
      expect(save()).toBeDisabled();
    });
    expect(dialog.queryByLabelText('Prévia do TXT')).toBeNull();
  });

  it('troca entre Romance e Leitura crítica sem perder dedicatória nem créditos e salva a edição', async () => {
    const saveEdition = vi.spyOn(commands, 'publicationEditionSave');
    const { user, dialog } = await start();
    await user.click(dialog.getByRole('tab', { name: 'Edição' }));

    await user.type(dialog.getByLabelText('Autoria'), 'Marina Campos');
    await user.click(dialog.getByRole('checkbox', { name: 'Dedicatória' }));
    await user.type(dialog.getByRole('textbox', { name: 'Dedicatória' }), 'Para a ilha.');
    await user.click(dialog.getByRole('checkbox', { name: 'Créditos' }));
    await user.type(dialog.getByRole('textbox', { name: 'Créditos' }), 'Edição 2026.');

    await user.selectOptions(dialog.getByLabelText('Modelo editorial'), 'critique');
    expect(dialog.getByRole('checkbox', { name: 'Sumário' })).toBeChecked();

    await user.click(dialog.getByRole('checkbox', { name: 'Dedicatória' }));
    expect(dialog.getByRole('textbox', { name: 'Dedicatória' })).toHaveValue('Para a ilha.');
    await user.click(dialog.getByRole('checkbox', { name: 'Créditos' }));
    expect(dialog.getByRole('textbox', { name: 'Créditos' })).toHaveValue('Edição 2026.');

    await user.click(dialog.getByRole('button', { name: 'Subir Dedicatória' }));
    await user.click(dialog.getByRole('button', { name: 'Salvar edição' }));
    expect(await dialog.findByText('Edição salva neste livro.')).toBeInTheDocument();
    const savedCall = saveEdition.mock.calls[0];
    expect(savedCall?.[0]).toBe(project.id);
    expect(savedCall?.[1]).toBe(bookId);
    expect(savedCall?.[2].template).toBe('critique');
    expect(savedCall?.[2].author).toBe('Marina Campos');
    expect(savedCall?.[2].sceneTitles).toBe(true);
    expect(savedCall?.[2].texts.dedication).toBe('Para a ilha.');
    expect(savedCall?.[2].texts.credits).toBe('Edição 2026.');
  });

  it('avisa quando um elemento editorial ativado está vazio e leva à aba de edição', async () => {
    const { user, preview, dialog, generate } = await start();
    preview.mockResolvedValue({
      ...review,
      emptyElements: ['dedication'],
      toc: [
        {
          id: 'c1',
          kind: 'chapter',
          title: 'O retorno',
          number: 1,
          level: 0,
          pageNumber: 1,
          pageIndex: 1,
        },
        {
          id: 'c2',
          kind: 'chapter',
          title: 'O retorno',
          number: 2,
          level: 0,
          pageNumber: 2,
          pageIndex: 2,
        },
      ],
    });
    await generate();
    expect(await dialog.findByText('Elementos ativados sem texto')).toBeInTheDocument();
    expect(dialog.getByText('Sumário (2)')).toBeInTheDocument();
    expect(dialog.getByText('1. O retorno')).toBeInTheDocument();
    expect(dialog.getByText('2. O retorno')).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Preencher Dedicatória' }));
    expect(dialog.getByRole('tab', { name: 'Edição' })).toHaveAttribute('aria-selected', 'true');
  });

  it('ajusta a diagramação na aba Aparência e navega por páginas ímpares, pares e primeira de capítulo', async () => {
    const saveEdition = vi.spyOn(commands, 'publicationEditionSave');
    const { user, dialog, generate } = await start();

    await user.click(dialog.getByRole('tab', { name: 'Aparência' }));
    await user.selectOptions(dialog.getByLabelText('Formato da página'), 'trade16x23');
    await user.selectOptions(dialog.getByLabelText('Fonte'), 'ibmPlexSans');
    await user.selectOptions(dialog.getByLabelText('Alinhamento'), 'left');
    await user.selectOptions(dialog.getByLabelText('Quebra de capítulo'), 'newPage');
    await user.selectOptions(dialog.getByLabelText('Cabeçalho'), 'authorAndBook');
    await user.selectOptions(dialog.getByLabelText('Rodapé'), 'bookTitleAndPage');

    await generate();
    expect(saveEdition).toHaveBeenCalled();
    const savedLayout = saveEdition.mock.calls[0]?.[2].layout;
    expect(savedLayout?.pageSize).toBe('trade16x23');
    expect(savedLayout?.fontFamily).toBe('ibmPlexSans');
    expect(savedLayout?.alignment).toBe('left');
    expect(savedLayout?.chapterBreak).toBe('newPage');
    expect(savedLayout?.runningHeader).toBe('authorAndBook');
    expect(savedLayout?.runningFooter).toBe('bookTitleAndPage');

    // Página 1 (ímpar, 1ª página do capítulo)
    expect(await dialog.findByText('Página 1 de 2')).toBeInTheDocument();
    expect(dialog.getByText('1ª página do capítulo')).toBeInTheDocument();
    expect(dialog.getByText(/esq\. 22 mm · dir\. 16 mm/)).toBeInTheDocument();

    // Avança para página 2 (par / verso)
    await user.click(dialog.getByRole('button', { name: 'Próxima página' }));
    expect(dialog.getByText('Página 2 de 2')).toBeInTheDocument();
    expect(dialog.getByText(/Par \(verso\)/)).toBeInTheDocument();
    expect(dialog.getByText(/esq\. 16 mm · dir\. 22 mm/)).toBeInTheDocument();
    expect(dialog.getByText('Livro dos Mares')).toBeInTheDocument();

    // Alterna zoom na prévia de impressão
    await user.click(dialog.getByRole('button', { name: 'Aumentar zoom' }));
    expect(dialog.getByText('115%')).toBeInTheDocument();
  });
});

describe('Publicar PDF', () => {
  it('bloqueia uma capa aberta sem medidas e pede reconferência quando o miolo muda', async () => {
    const { user, preview, dialog, generate } = await start();
    vi.spyOn(commands, 'assetsList').mockResolvedValue([]);
    const pdf = vi
      .spyOn(commands, 'publicationPdf')
      .mockRejectedValue(new AppError('PRINT_OVERFLOW', 'bad cover'));
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'spread');
    expect(dialog.getByRole('tab', { name: 'Capa' })).toHaveAttribute('aria-selected', 'true');
    expect(dialog.getByRole('button', { name: 'Exportar PDF' })).toBeDisabled();
    await generate();
    expect(pdf).not.toHaveBeenCalled();
    await user.type(dialog.getByLabelText('Sangria (mm)'), '3');
    await user.type(dialog.getByLabelText('Lombada (mm)'), '8');
    expect(dialog.getByText('Capa aberta de 310 × 216 mm')).toBeInTheDocument();
    await user.click(dialog.getByRole('checkbox', { name: /para 2 páginas/ }));
    preview.mockResolvedValue({ ...review, print: { ...review.print, totalPages: 3 } });
    await generate();
    expect(pdf).not.toHaveBeenCalled();
    const confirm = await dialog.findByRole('checkbox', { name: /para 3 páginas/ });
    expect(confirm).not.toBeChecked();
    await user.click(confirm);
    await generate();
    expect(pdf.mock.calls[0]?.[4]).toBe('spread');
    expect(await dialog.findByText(/Há texto sobreposto/)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Exportar PDF' })).toBeDisabled();
  });

  it('impede capa aberta para um intervalo e não salva PDF sem renderização da prova', async () => {
    const { user, dialog, generate, publish } = await start();
    const pdf = vi
      .spyOn(commands, 'publicationPdf')
      .mockRejectedValue(new AppError('PRINT_GLYPH', 'glyph'));
    await user.click(dialog.getByLabelText('Intervalo de capítulos'));
    expect(dialog.getByRole('option', { name: 'PDF · Capa aberta' })).toBeDisabled();
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'interior');
    await generate();
    expect(pdf.mock.calls[0]?.[4]).toBe('interior');
    expect(await dialog.findByText(/A fonte não contém/)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Exportar PDF' })).toBeDisabled();
    expect(publish).not.toHaveBeenCalled();
  });
});

describe('Publicar EPUB', () => {
  it('usa a leitura digital sem preparar o PDF, navega e exporta a mesma prova', async () => {
    const { user, dialog, generate, publish, preview } = await start();
    const cancel = vi.spyOn(commands, 'publicationCancel').mockResolvedValue(null);
    const prepare = vi.spyOn(commands, 'publicationEpub').mockResolvedValue({
      ...review,
      language: 'pt-PT',
      coverPng: null,
      spine: [
        {
          file: 'nav.xhtml',
          title: 'Sumário',
          level: 0,
          body: '<nav epub:type="toc"><h1>Sumário</h1><ol><li><a href="s1.xhtml">O sótão</a></li></ol></nav>',
        },
        {
          file: 's1.xhtml',
          title: 'O sótão',
          level: 0,
          body: '<h1>O sótão</h1><p>— Um <strong>gato</strong> &amp; um cão.</p>',
        },
      ],
    });
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'epub');
    const save = dialog.getByRole('button', { name: 'Exportar EPUB' });
    expect(save).toBeDisabled();
    expect(dialog.queryByRole('tab', { name: 'Aparência' })).not.toBeInTheDocument();
    await user.selectOptions(dialog.getByLabelText('Idioma do livro'), 'pt-PT');
    await generate();
    const id = prepare.mock.calls[0]?.[3];
    expect(prepare).toHaveBeenCalledWith(
      project.id,
      options,
      { language: 'pt-PT', coverDescription: null },
      expect.any(String),
    );
    expect(preview).not.toHaveBeenCalled();
    const reader = await dialog.findByLabelText('Prévia do EPUB');
    expect(reader).toHaveAttribute('lang', 'pt-PT');
    await user.click(within(reader).getByRole('button', { name: 'O sótão' }));
    expect(reader).toHaveTextContent('— Um gato & um cão.');
    expect(reader).toHaveFocus();
    expect(within(reader).getByText('gato').tagName).toBe('STRONG');
    await user.keyboard('{ArrowLeft}');
    expect(reader).toHaveTextContent('Sumário');
    await user.keyboard('{ArrowRight}');
    await user.selectOptions(dialog.getByLabelText('Largura da leitura'), '55');
    await user.selectOptions(dialog.getByLabelText('Tamanho do texto na prévia'), '200');
    expect(reader.firstElementChild).toHaveStyle({ width: '55%' });
    expect(reader.firstElementChild?.getAttribute('style')).toContain('font-size: 200%');
    await user.click(save);
    expect(publish).toHaveBeenCalledWith(
      project.id,
      options,
      review.reviewId,
      expect.any(String),
      expect.any(Function),
      id,
    );
    await user.selectOptions(dialog.getByLabelText('Idioma do livro'), 'en');
    expect(cancel).toHaveBeenCalledWith(id);
    expect(save).toBeDisabled();
    expect(reader).not.toBeInTheDocument();
  });

  it('permite criar a frente, pede uma descrição para a imagem e a exclui do recorte por padrão', async () => {
    const { user, dialog, generate } = await start();
    vi.spyOn(commands, 'assetsList').mockResolvedValue([
      {
        id: 'arte',
        name: 'Farol',
        mime: 'image/png',
        group: 'image',
        extension: 'png',
        byteSize: 500,
        width: null,
        height: null,
        folderId: null,
        tags: [],
        source: '',
        description: '',
        createdAt: '',
        updatedAt: '',
      },
    ]);
    const prepare = vi.spyOn(commands, 'publicationEpub').mockResolvedValue({
      ...review,
      language: 'pt-BR',
      coverPng: null,
      spine: [{ file: 's0.xhtml', title: 'O sótão', level: 0, body: '<p>Um gato</p>' }],
    });
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'epub');
    await user.click(dialog.getByRole('tab', { name: 'Capa' }));
    await user.click(dialog.getByLabelText('Incluir a frente da capa'));
    expect(dialog.getByLabelText('Arquivo para exportar')).toHaveValue('epub');
    await user.selectOptions(await dialog.findByLabelText('Imagem do acervo'), 'arte');
    expect(dialog.getByRole('button', { name: 'Gerar prévia' })).toBeDisabled();
    expect(dialog.getByRole('alert')).toHaveTextContent('Descreva a imagem');
    await user.type(dialog.getByLabelText('Descrição da imagem'), 'Um farol.');
    await generate();
    expect(prepare.mock.calls[0]?.[2].coverDescription).toBe('Um farol.');
    await user.click(dialog.getByRole('tab', { name: 'Conteúdo' }));
    await user.click(dialog.getByLabelText('Intervalo de capítulos'));
    expect(dialog.getByLabelText('Incluir a frente da capa')).not.toBeChecked();
    await generate();
    expect(prepare.mock.calls[1]?.[2].coverDescription).toBeNull();
    expect(prepare.mock.calls[1]?.[1].chapters).not.toBeNull();
  });
});

describe('Publicar DOCX', () => {
  it('confere estilo, abertura e idioma e usa a prova enquanto a edição permanece igual', async () => {
    const { user, dialog, generate, publish, preview } = await start();
    const cancel = vi.spyOn(commands, 'publicationCancel').mockResolvedValue(null);
    const prepare = vi.spyOn(commands, 'publicationDocx').mockResolvedValue({
      ...review,
      language: 'pt-BR',
      coverPng: null,
      spine: [
        {
          file: 's1.xhtml',
          title: 'A ilha',
          level: 0,
          body: '<h1>A ilha</h1><blockquote><p>O mar.</p></blockquote>',
          word: { name: 'Título 1', pageBreak: false },
        },
      ],
    });
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'docx');
    const save = dialog.getByRole('button', { name: 'Exportar DOCX' });
    expect(save).toBeDisabled();
    await generate();
    const reader = await dialog.findByLabelText('Prévia do DOCX');
    expect(reader).toHaveTextContent('O mar.');
    expect(dialog.getByText('Título 1')).toBeInTheDocument();
    expect(prepare).toHaveBeenCalledWith(
      project.id,
      options,
      { language: 'pt-BR', coverDescription: null },
      expect.any(String),
    );
    expect(preview).not.toHaveBeenCalled();
    await user.selectOptions(dialog.getByLabelText('Visualização do DOCX'), 'page');
    expect(dialog.getByText(/Exemplo de abertura/)).toBeInTheDocument();
    expect(reader.firstElementChild?.getAttribute('style')).toContain('padding:');
    const proof = prepare.mock.calls[0]?.[3];
    await user.click(save);
    expect(publish).toHaveBeenCalledWith(
      project.id,
      options,
      review.reviewId,
      expect.any(String),
      expect.any(Function),
      proof,
    );
    await user.selectOptions(dialog.getByLabelText('Arquivo para exportar'), 'epub');
    expect(cancel).toHaveBeenCalledWith(proof);
    expect(reader).not.toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Exportar EPUB' })).toBeDisabled();
  });
});
