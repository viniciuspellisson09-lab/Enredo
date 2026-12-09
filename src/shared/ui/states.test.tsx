import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AppError } from '@/shared/api';

import { Button } from './button';
import { EmptyState, ErrorState, LoadingState } from './states';

describe('LoadingState', () => {
  it('anuncia o carregamento para leitores de tela', () => {
    render(<LoadingState />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
  });
});

describe('EmptyState', () => {
  it('mostra título, explicação e a ação para criar o primeiro item', () => {
    render(
      <EmptyState
        title="Nada por aqui"
        description="Crie o primeiro item."
        action={<Button>Criar</Button>}
      />,
    );

    expect(screen.getByText('Nada por aqui')).toBeInTheDocument();
    expect(screen.getByText('Crie o primeiro item.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar' })).toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('traduz o código do erro e mantém a mensagem técnica nos detalhes', () => {
    render(<ErrorState error={new AppError('MIGRATION_FAILED', 'failed to migrate database')} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Seus dados permanecem como estavam.');
    expect(alert).toHaveTextContent('MIGRATION_FAILED: failed to migrate database');
  });

  it('trata qualquer valor desconhecido como erro interno', () => {
    render(<ErrorState error="algo inesperado" />);

    expect(screen.getByRole('alert')).toHaveTextContent('Ocorreu um erro inesperado.');
  });

  it('só oferece nova tentativa quando há o que tentar', async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<ErrorState error={new AppError('IO', 'x')} />);
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument();

    rerender(<ErrorState error={new AppError('IO', 'x')} onRetry={onRetry} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
