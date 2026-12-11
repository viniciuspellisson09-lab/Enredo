/**
 * Notas, acervo de arquivos e tags simulados para os testes de interface
 * (etapa 2.6). A importação não abre seletor: devolve o que o teste deixou
 * em `nextImport` (ou `null`, como se o autor cancelasse).
 */
import type {
  AssetDetails,
  AssetFields,
  AssetFolder,
  AssetGroup,
  AssetSummary,
  CommandError,
  EntityAttachments,
  ImportReport,
  LinkTarget,
  LinkedItem,
  Note,
  NoteFields,
  NoteUrlInput,
  RelatedEntity,
  RelationshipAnchor,
} from '@/shared/api';

function fail(code: CommandError['code'], message: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
}

/** O que as notas e o acervo precisam saber das fichas e do manuscrito. */
export interface LibraryHost {
  /** Ficha fora da lixeira, ou `null`. */
  related: (id: string) => RelatedEntity | null;
  categoryName: (id: string) => string;
  /** Fichas (também na lixeira) que usam a imagem. */
  imageOf: (assetId: string) => RelatedEntity[];
  nodeAnchors: () => RelationshipAnchor[];
  entityTags: () => string[];
}

interface StoredNote {
  note: Note;
  deletedAt: string | null;
}

interface StoredAsset {
  asset: AssetSummary;
  deletedAt: string | null;
}

export interface AssetSeed {
  id?: string;
  name: string;
  group?: AssetGroup;
  folderId?: string | null;
  tags?: string[];
}

const MIME: Record<AssetGroup, string> = {
  image: 'image/png',
  document: 'application/pdf',
  audio: 'audio/mpeg',
};

const EXTENSION: Record<AssetGroup, string> = { image: 'png', document: 'pdf', audio: 'mp3' };

function wordCount(content: unknown): number {
  const text = JSON.stringify(content).match(/"text":"([^"]*)"/g) ?? [];
  return text
    .map((piece) => piece.slice(8, -1))
    .join(' ')
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export class FakeNotesFiles {
  private readonly host: LibraryHost;
  private readonly now: string;
  private created = 0;
  notes = new Map<string, StoredNote>();
  assets = new Map<string, StoredAsset>();
  folders: AssetFolder[] = [];
  /** Ligações de arquivos com fichas: `assetId` → fichas. */
  entityFiles = new Map<string, Set<string>>();
  /** O que a próxima importação devolve; `null` simula o cancelamento. */
  nextImport: {
    files: AssetSeed[];
    duplicates?: string[];
    rejected?: ImportReport['rejected'];
  } | null = null;
  /** Endereços abertos no navegador e documentos abertos fora do app. */
  opened: string[] = [];

  constructor(host: LibraryHost, now: string) {
    this.host = host;
    this.now = now;
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-${String(this.created)}`;
  }

  seedAsset(seed: AssetSeed): AssetSummary {
    const group = seed.group ?? 'image';
    const asset: AssetSummary = {
      id: seed.id ?? this.nextId('asset'),
      name: seed.name,
      mime: MIME[group],
      group,
      extension: EXTENSION[group],
      byteSize: 2048,
      width: group === 'image' ? 800 : null,
      height: group === 'image' ? 600 : null,
      folderId: seed.folderId ?? null,
      tags: seed.tags ?? [],
      source: '',
      description: '',
      createdAt: this.now,
      updatedAt: this.now,
    };
    this.assets.set(asset.id, { asset, deletedAt: null });
    return { ...asset };
  }

  seedNote(fields: NoteFields & { id?: string; tags?: string[] }): Note {
    const id = fields.id ?? this.nextId('note');
    const note: Note = {
      id,
      title: fields.title,
      category: fields.category,
      tags: fields.tags ?? [],
      wordCount: 0,
      createdAt: this.now,
      updatedAt: this.now,
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
      links: [],
      urls: [],
      attachments: [],
    };
    this.notes.set(id, { note, deletedAt: null });
    return structuredClone(note);
  }

  private liveNote(id: string): Note {
    const stored = this.notes.get(id);
    if (stored?.deletedAt !== null) fail('NOT_FOUND', `note \`${id}\` was not found`);
    return stored.note;
  }

  private liveAsset(id: string): AssetSummary {
    const stored = this.assets.get(id);
    if (stored?.deletedAt !== null) fail('NOT_FOUND', `asset \`${id}\` was not found`);
    return stored.asset;
  }

  isLiveImage(id: string): boolean {
    const stored = this.assets.get(id);
    return stored?.deletedAt === null && stored.asset.group === 'image';
  }

  private noteView(note: Note): Note {
    const links = note.links
      .map((link) => this.linkView(link))
      .filter((link): link is LinkedItem => link !== null);
    const attachments = note.attachments.flatMap((asset) => {
      const stored = this.assets.get(asset.id);
      return stored?.deletedAt === null ? [{ ...stored.asset }] : [];
    });
    return structuredClone({ ...note, links, attachments });
  }

  private linkView(link: LinkedItem): LinkedItem | null {
    if (link.kind === 'entity') {
      const entity = this.host.related(link.id);
      if (!entity) return null;
      return {
        ...link,
        label: entity.name,
        group: this.host.categoryName(entity.categoryId),
        categoryId: entity.categoryId,
      };
    }
    const anchor = this.host.nodeAnchors().find((candidate) => candidate.id === link.id);
    if (!anchor) return null;
    return { ...link, label: anchor.label, group: anchor.group, nodeKind: anchor.nodeKind };
  }

  private target(target: LinkTarget): LinkedItem {
    if ((target.entityId === null) === (target.nodeId === null)) fail('VALIDATION', 'target');
    if (target.entityId !== null) {
      if (!this.host.related(target.entityId)) fail('NOT_FOUND', target.entityId);
      return {
        kind: 'entity',
        id: target.entityId,
        label: '',
        group: '',
        categoryId: null,
        nodeKind: null,
      };
    }
    const nodeId = target.nodeId ?? '';
    if (!this.host.nodeAnchors().some((anchor) => anchor.id === nodeId)) fail('NOT_FOUND', nodeId);
    return { kind: 'node', id: nodeId, label: '', group: '', categoryId: null, nodeKind: null };
  }

  private summaries() {
    return [...this.notes.values()]
      .filter((stored) => stored.deletedAt === null)
      .map(({ note }) => ({
        id: note.id,
        title: note.title,
        category: note.category,
        tags: [...note.tags],
        wordCount: note.wordCount,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }

  private liveAssets(): AssetSummary[] {
    return [...this.assets.values()]
      .filter((stored) => stored.deletedAt === null)
      .map((stored) => ({ ...stored.asset }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  private details(id: string): AssetDetails {
    const asset = this.liveAsset(id);
    const entities = [...(this.entityFiles.get(id) ?? [])]
      .map((entityId) => this.host.related(entityId))
      .filter((entity): entity is RelatedEntity => entity !== null);
    const notes = [...this.notes.values()]
      .filter(
        (stored) => stored.deletedAt === null && stored.note.attachments.some((a) => a.id === id),
      )
      .map(({ note }) => ({ id: note.id, title: note.title }));
    return {
      asset: { ...asset },
      entities,
      notes,
      imageOf: this.host.imageOf(id),
      usedAsCover: false,
    };
  }

  attachmentsOf(entityId: string): EntityAttachments {
    const notes = [...this.notes.values()]
      .filter(
        (stored) =>
          stored.deletedAt === null &&
          stored.note.links.some((link) => link.kind === 'entity' && link.id === entityId),
      )
      .map(({ note }) => ({ id: note.id, title: note.title }));
    const assets = this.liveAssets().filter((asset) =>
      this.entityFiles.get(asset.id)?.has(entityId),
    );
    return { entityId, notes, assets };
  }

  private changeNote(id: string, change: (note: Note) => void): Note {
    const note = this.liveNote(id);
    change(note);
    note.updatedAt = this.now;
    return this.noteView(note);
  }

  private tags(tags: string[]): string[] {
    const seen = new Set<string>();
    return tags
      .map((tag) => tag.trim())
      .filter((tag) => {
        const key = tag.toLocaleLowerCase('pt-BR');
        if (tag === '' || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'notes_list':
        return this.summaries();
      case 'note_get': {
        const stored = this.notes.get(text('id')) ?? fail('NOT_FOUND', text('id'));
        return this.noteView(stored.note);
      }
      case 'note_create': {
        const fields = args.fields as NoteFields;
        if (fields.title.trim() === '') fail('VALIDATION', 'title');
        const note = this.seedNote({
          title: fields.title.trim(),
          category: fields.category.trim(),
        });
        const link = args.link as LinkTarget | null;
        if (link) this.liveNote(note.id).links.push(this.target(link));
        return this.noteView(this.liveNote(note.id));
      }
      case 'note_update': {
        const fields = args.fields as NoteFields;
        if (fields.title.trim() === '') fail('VALIDATION', 'title');
        return this.changeNote(text('id'), (note) => {
          note.title = fields.title.trim();
          note.category = fields.category.trim();
        });
      }
      case 'note_set_content': {
        const note = this.liveNote(text('id'));
        note.content = structuredClone(args.content);
        note.wordCount = wordCount(args.content);
        note.updatedAt = this.now;
        return {
          id: note.id,
          title: note.title,
          category: note.category,
          tags: [...note.tags],
          wordCount: note.wordCount,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        };
      }
      case 'note_set_tags':
        return this.changeNote(text('id'), (note) => {
          note.tags = this.tags(args.tags as string[]);
        });
      case 'note_link_add': {
        const link = this.target(args.target as LinkTarget);
        return this.changeNote(text('id'), (note) => {
          if (!note.links.some((other) => other.kind === link.kind && other.id === link.id)) {
            note.links.push(link);
          }
        });
      }
      case 'note_link_remove': {
        const target = args.target as LinkTarget;
        const id = target.entityId ?? target.nodeId;
        return this.changeNote(text('id'), (note) => {
          note.links = note.links.filter((link) => link.id !== id);
        });
      }
      case 'note_url_add': {
        const input = args.url as NoteUrlInput;
        const url = input.url.trim();
        if (!/^https?:\/\/[^\s/]/i.test(url) || /\s/.test(url)) fail('VALIDATION', 'url');
        return this.changeNote(text('id'), (note) => {
          note.urls.push({ id: this.nextId('url'), title: input.title.trim(), url });
        });
      }
      case 'note_url_remove': {
        const owner = [...this.notes.values()].find((stored) =>
          stored.note.urls.some((url) => url.id === text('urlId')),
        );
        if (!owner) fail('NOT_FOUND', text('urlId'));
        return this.changeNote(owner.note.id, (note) => {
          note.urls = note.urls.filter((url) => url.id !== text('urlId'));
        });
      }
      case 'note_url_open': {
        const owner = [...this.notes.values()].find(
          (stored) =>
            stored.deletedAt === null && stored.note.urls.some((url) => url.id === text('urlId')),
        );
        if (!owner) fail('NOT_FOUND', text('urlId'));
        this.opened.push(owner.note.urls.find((url) => url.id === text('urlId'))?.url ?? '');
        return null;
      }
      case 'note_attach': {
        const asset = this.liveAsset(text('assetId'));
        return this.changeNote(text('id'), (note) => {
          if (!note.attachments.some((other) => other.id === asset.id)) {
            note.attachments.push({ ...asset });
          }
        });
      }
      case 'note_detach':
        return this.changeNote(text('id'), (note) => {
          note.attachments = note.attachments.filter((asset) => asset.id !== text('assetId'));
        });
      case 'note_delete': {
        this.liveNote(text('id'));
        const stored = this.notes.get(text('id'));
        if (stored) stored.deletedAt = this.now;
        return null;
      }
      case 'notes_trash':
        return [...this.notes.values()]
          .filter((stored) => stored.deletedAt !== null)
          .map(({ note, deletedAt }) => ({ id: note.id, title: note.title, deletedAt }));
      case 'note_restore': {
        const stored = this.notes.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        stored.deletedAt = null;
        return this.noteView(stored.note);
      }
      case 'note_purge': {
        const stored = this.notes.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        this.notes.delete(text('id'));
        return null;
      }
      case 'tags_list': {
        const all = [
          ...this.host.entityTags(),
          ...[...this.notes.values()].flatMap((stored) => stored.note.tags),
          ...[...this.assets.values()].flatMap((stored) => stored.asset.tags),
        ];
        return this.tags(all).sort((a, b) => a.localeCompare(b, 'pt-BR'));
      }
      case 'assets_list':
        return this.liveAssets();
      case 'asset_folders_list':
        return this.folders.map((folder) => ({
          ...folder,
          assetCount: this.liveAssets().filter((asset) => asset.folderId === folder.id).length,
        }));
      case 'asset_folder_create': {
        const name = text('name').trim();
        if (name === '') fail('VALIDATION', 'name');
        const folder = {
          id: this.nextId('folder'),
          name,
          position: this.folders.length,
          assetCount: 0,
        };
        this.folders.push(folder);
        return { ...folder };
      }
      case 'asset_folder_rename': {
        const folder = this.folders.find((f) => f.id === text('id')) ?? fail('NOT_FOUND', 'f');
        folder.name = text('name').trim();
        return { ...folder };
      }
      case 'asset_folder_delete':
        this.folders = this.folders.filter((folder) => folder.id !== text('id'));
        for (const stored of this.assets.values()) {
          if (stored.asset.folderId === text('id')) stored.asset.folderId = null;
        }
        return null;
      case 'asset_import': {
        const pending = this.nextImport;
        this.nextImport = null;
        if (!pending) return null;
        const folderId = (args.folderId as string | null) ?? null;
        const imported = pending.files.map((seed) => this.seedAsset({ folderId, ...seed }));
        const duplicates = (pending.duplicates ?? []).map((id) => ({ ...this.liveAsset(id) }));
        return { imported, duplicates, rejected: pending.rejected ?? [] } satisfies ImportReport;
      }
      case 'asset_update': {
        const asset = this.liveAsset(text('id'));
        const fields = args.fields as AssetFields;
        if (fields.name.trim() === '') fail('VALIDATION', 'name');
        Object.assign(asset, {
          name: fields.name.trim(),
          source: fields.source.trim(),
          description: fields.description.trim(),
          folderId: fields.folderId,
          updatedAt: this.now,
        });
        return { ...asset };
      }
      case 'asset_set_tags': {
        const asset = this.liveAsset(text('id'));
        asset.tags = this.tags(args.tags as string[]);
        return { ...asset };
      }
      case 'asset_details':
        return this.details(text('id'));
      case 'asset_bytes':
        if (!this.assets.has(text('id'))) fail('NOT_FOUND', text('id'));
        return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
      case 'asset_open': {
        const asset = this.liveAsset(text('id'));
        if (asset.group !== 'document') fail('VALIDATION', 'id');
        this.opened.push(asset.name);
        return null;
      }
      case 'asset_delete': {
        this.liveAsset(text('id'));
        if (this.host.imageOf(text('id')).length > 0) fail('VALIDATION', 'in use');
        const stored = this.assets.get(text('id'));
        if (stored) stored.deletedAt = this.now;
        return null;
      }
      case 'assets_trash':
        return [...this.assets.values()]
          .filter((stored) => stored.deletedAt !== null)
          .map(({ asset, deletedAt }) => ({
            id: asset.id,
            name: asset.name,
            group: asset.group,
            deletedAt,
          }));
      case 'asset_restore': {
        const stored = this.assets.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        stored.deletedAt = null;
        return { ...stored.asset };
      }
      case 'asset_purge': {
        const stored = this.assets.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        this.assets.delete(text('id'));
        this.entityFiles.delete(text('id'));
        return null;
      }
      case 'entity_attachments':
        return this.attachmentsOf(text('entityId'));
      case 'entity_asset_link': {
        this.liveAsset(text('assetId'));
        if (!this.host.related(text('entityId'))) fail('NOT_FOUND', text('entityId'));
        const set = this.entityFiles.get(text('assetId')) ?? new Set<string>();
        set.add(text('entityId'));
        this.entityFiles.set(text('assetId'), set);
        return this.attachmentsOf(text('entityId'));
      }
      case 'entity_asset_unlink':
        this.entityFiles.get(text('assetId'))?.delete(text('entityId'));
        return this.attachmentsOf(text('entityId'));
      default:
        return undefined;
    }
  }
}
