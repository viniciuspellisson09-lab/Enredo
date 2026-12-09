import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ShellLayout } from './ShellLayout';

describe('ShellLayout', () => {
  it('não reserva espaço para o painel contextual quando nenhum módulo o fornece', () => {
    render(<ShellLayout sidebar={<nav aria-label="lateral" />}>conteúdo</ShellLayout>);

    expect(screen.getByRole('main')).toHaveTextContent('conteúdo');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('mostra o painel contextual quando fornecido', () => {
    render(
      <ShellLayout sidebar={<nav aria-label="lateral" />} panel={<p>detalhes</p>}>
        conteúdo
      </ShellLayout>,
    );

    expect(screen.getByRole('complementary')).toHaveTextContent('detalhes');
  });

  it('o atalho de acessibilidade leva o foco para o conteúdo', async () => {
    const user = userEvent.setup();
    render(<ShellLayout sidebar={<nav aria-label="lateral" />}>conteúdo</ShellLayout>);

    await user.click(screen.getByRole('button', { name: 'Pular para o conteúdo' }));

    expect(screen.getByRole('main')).toHaveFocus();
  });
});
