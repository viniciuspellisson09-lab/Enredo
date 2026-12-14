/**
 * Salvamento automático de um texto, sem interface.
 *
 * Regras:
 * - salva cerca de 1 segundo depois da última alteração e, durante digitação
 *   contínua, no máximo a cada 5 segundos;
 * - só um salvamento por vez; o que for alterado durante um salvamento entra
 *   no seguinte, já baseado na revisão nova;
 * - o estado só diz "salvo" depois que o núcleo confirma a gravação;
 * - se o salvamento falha, o texto continua pendente e há nova tentativa,
 *   com intervalos crescentes;
 * - se o núcleo recusa por conflito de revisão, nada é tentado de novo
 *   sozinho: a pessoa decide qual versão fica.
 */

export interface SaveResult {
  revision: number;
  wordCount: number;
  charCount: number;
  /** Instante da gravação, ISO 8601. */
  updatedAt: string;
}

export type SaveState =
  /** Nada pendente. `savedAt` é nulo para um texto que nunca foi salvo. */
  | { status: 'saved'; savedAt: string | null }
  | { status: 'dirty' }
  | { status: 'saving' }
  /** `retryAt` é o instante (em ms) da próxima tentativa automática. */
  | { status: 'error'; error: unknown; retryAt: number }
  | { status: 'conflict' };

export interface SaveControllerOptions {
  /** Revisão do texto carregado (zero se nunca foi salvo). */
  revision: number;
  /** Instante do último salvamento do texto carregado. */
  savedAt: string | null;
  /** O conteúdo atual do editor. Só é chamado na hora de salvar. */
  getContent: () => unknown;
  save: (content: unknown, baseRevision: number) => Promise<SaveResult>;
  /** Diz se a falha foi um conflito de revisão. */
  isConflict: (error: unknown) => boolean;
  onSaved?: (result: SaveResult) => void;
  debounceMs?: number;
  maxWaitMs?: number;
  /** Espera antes de cada nova tentativa; a última vale para as seguintes. */
  retryDelaysMs?: readonly number[];
}

export const SAVE_DEBOUNCE_MS = 1000;
export const SAVE_MAX_WAIT_MS = 5000;
export const SAVE_RETRY_DELAYS_MS = [2000, 5000, 15000, 30000] as const;

type Timer = ReturnType<typeof setTimeout>;

export class SaveController {
  private state: SaveState;
  private revision: number;
  private getContent: () => unknown;
  private readonly options: SaveControllerOptions;
  private readonly listeners = new Set<() => void>();

  /** Há alterações que ainda não foram entregues ao núcleo. */
  private pending = false;
  /** Início da sequência de alterações ainda não salva, para a espera máxima. */
  private pendingSince: number | null = null;
  private inFlight: Promise<void> | null = null;
  private timer: Timer | null = null;
  private failures = 0;
  private disposed = false;

  constructor(options: SaveControllerOptions) {
    this.options = options;
    this.revision = options.revision;
    this.getContent = options.getContent;
    this.state = { status: 'saved', savedAt: options.savedAt };
  }

  getState = (): SaveState => this.state;

  getRevision(): number {
    return this.revision;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Há algo que ainda não está gravado (pendente, salvando, erro ou conflito). */
  hasUnsavedChanges(): boolean {
    return this.state.status !== 'saved';
  }

  /** Avisa que o texto mudou. Chamado a cada alteração no editor. */
  markChanged(): void {
    if (this.disposed) return;
    this.pending = true;
    this.pendingSince ??= Date.now();
    if (this.state.status === 'conflict') return;
    if (this.state.status === 'saving') return;
    this.setState({ status: 'dirty' });
    this.schedule();
  }

  /**
   * Salva agora o que estiver pendente e espera terminar. Não rejeita: o
   * resultado fica no estado. Em conflito, não faz nada.
   */
  async flush(): Promise<void> {
    if (this.inFlight) await this.inFlight;
    if (!this.pending || this.state.status === 'conflict') return;
    await this.run();
    // Algo pode ter sido alterado durante o salvamento.
    if (this.changedWhileSaving()) await this.flush();
  }

  private changedWhileSaving(): boolean {
    return this.pending && this.state.status === 'dirty';
  }

  /** Tenta de novo agora, depois de um erro. */
  async retryNow(): Promise<void> {
    if (this.state.status !== 'error') return;
    await this.run();
  }

  /**
   * Encerra um conflito com a decisão da pessoa. `revision` é a revisão que
   * está gravada. Com `keepLocal`, o que está na tela é salvo por cima dela;
   * sem, a tela já foi trocada pelo texto gravado e nada fica pendente.
   */
  resolveConflict(revision: number, savedAt: string | null, keepLocal: boolean): void {
    if (this.state.status !== 'conflict') return;
    this.revision = revision;
    this.failures = 0;
    if (keepLocal) {
      this.pending = true;
      this.setState({ status: 'dirty' });
      void this.run();
    } else {
      this.pending = false;
      this.pendingSince = null;
      this.setState({ status: 'saved', savedAt });
    }
  }

  /**
   * O texto gravado foi trocado por outro caminho combinado com a tela (por
   * exemplo, ao restaurar uma versão), e a tela já mostra o novo conteúdo.
   * Só vale quando nada está pendente; caso contrário, devolve `false`.
   */
  replaceSaved(revision: number, savedAt: string | null): boolean {
    if (this.disposed || this.inFlight || this.state.status !== 'saved') return false;
    this.clearTimer();
    this.revision = revision;
    this.failures = 0;
    this.pending = false;
    this.pendingSince = null;
    this.setState({ status: 'saved', savedAt });
    return true;
  }

  /**
   * Fixa o conteúdo a salvar. Usado quando o editor vai ser desmontado e o
   * último salvamento precisa terminar sem ele.
   */
  freezeContent(content: unknown): void {
    this.getContent = () => content;
  }

  /** Cancela esperas. Um salvamento em andamento termina normalmente. */
  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.listeners.clear();
  }

  private setState(state: SaveState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    this.clearTimer();
    if (this.disposed) return;
    const debounce = this.options.debounceMs ?? SAVE_DEBOUNCE_MS;
    const maxWait = this.options.maxWaitMs ?? SAVE_MAX_WAIT_MS;
    const waited = Date.now() - (this.pendingSince ?? Date.now());
    const delay = Math.max(0, Math.min(debounce, maxWait - waited));
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delay);
  }

  private scheduleRetry(): number {
    this.clearTimer();
    const delays = this.options.retryDelaysMs ?? SAVE_RETRY_DELAYS_MS;
    const delay = delays[Math.min(this.failures - 1, delays.length - 1)] ?? 0;
    if (!this.disposed) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.run();
      }, delay);
    }
    return Date.now() + delay;
  }

  private run(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    this.clearTimer();
    this.pending = false;
    this.pendingSince = null;
    this.setState({ status: 'saving' });

    const attempt = (async () => {
      try {
        const result = await this.options.save(this.getContent(), this.revision);
        this.revision = result.revision;
        this.failures = 0;
        this.options.onSaved?.(result);
        if (this.pending) {
          this.setState({ status: 'dirty' });
          this.schedule();
        } else {
          this.setState({ status: 'saved', savedAt: result.updatedAt });
        }
      } catch (error) {
        // O que não foi gravado continua pendente.
        this.pending = true;
        this.pendingSince ??= Date.now();
        if (this.options.isConflict(error)) {
          this.setState({ status: 'conflict' });
        } else {
          this.failures += 1;
          this.setState({ status: 'error', error, retryAt: this.scheduleRetry() });
        }
      }
    })();

    this.inFlight = attempt.finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }
}
