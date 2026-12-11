/**
 * Fichas simuladas para os testes de interface: as mesmas regras visíveis
 * do núcleo (nome aparado, ficha inexistente devolve NOT_FOUND, valor vazio
 * retira o campo, lixeira), com uma parte das categorias prontas.
 */
import type {
  Category,
  CommandError,
  EntityChange,
  EntitySheet,
  EntitySummary,
  Template,
} from '@/shared/api';

function fail(code: CommandError['code'], message: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error -- o Tauri rejeita com o objeto de erro do comando
  throw { code, message } satisfies CommandError;
}

const noOptions = { choices: [], categories: [] };

export const CHARACTER_TEMPLATE: Template = {
  id: 'template-character',
  name: 'Personagem',
  builtInKey: 'character',
  sections: [
    {
      id: 'section-character-identity',
      key: 'identity',
      title: 'Identidade',
      position: 0,
      hidden: false,
      fields: [
        {
          id: 'field-character-full_name',
          key: 'full_name',
          label: 'Nome completo',
          fieldType: 'shortText',
          options: noOptions,
          position: 0,
        },
        {
          id: 'field-character-birth_date',
          key: 'birth_date',
          label: 'Data de nascimento',
          fieldType: 'date',
          options: noOptions,
          position: 1,
        },
        {
          id: 'field-character-birthplace',
          key: 'birthplace',
          label: 'Local de nascimento',
          fieldType: 'entityRef',
          options: { choices: [], categories: ['category-city'] },
          position: 2,
        },
        {
          id: 'field-character-height_cm',
          key: null,
          label: 'Altura (cm)',
          fieldType: 'number',
          options: noOptions,
          position: 3,
        },
      ],
    },
    {
      id: 'section-character-narrative',
      key: 'narrative',
      title: 'Narrativa',
      position: 1,
      hidden: false,
      fields: [
        {
          id: 'field-character-narrative_role',
          key: 'narrative_role',
          label: 'Papel na história',
          fieldType: 'choice',
          options: {
            choices: [
              { id: 'role-1', label: 'Protagonista' },
              { id: 'role-2', label: 'Antagonista' },
            ],
            categories: [],
          },
          position: 0,
        },
        {
          id: 'field-character-arc',
          key: 'arc',
          label: 'Arco',
          fieldType: 'longText',
          options: noOptions,
          position: 1,
        },
        {
          id: 'field-character-catchphrases',
          key: 'catchphrases',
          label: 'Bordões',
          fieldType: 'textList',
          options: noOptions,
          position: 2,
        },
      ],
    },
  ],
};

function generalTemplate(key: string, name: string): Template {
  return {
    id: `template-${key}`,
    name,
    builtInKey: key,
    sections: [
      {
        id: `section-${key}-general`,
        key: 'general',
        title: 'Geral',
        position: 0,
        hidden: false,
        fields: [
          {
            id: `field-${key}-description`,
            key: 'description',
            label: 'Descrição',
            fieldType: 'longText',
            options: noOptions,
            position: 0,
          },
        ],
      },
    ],
  };
}

const BUILT_IN: [key: string, name: string, group: Category['group']][] = [
  ['character', 'Personagem', 'characters'],
  ['place', 'Lugar', 'world'],
  ['city', 'Cidade', 'world'],
  ['organization', 'Organização', 'world'],
  ['species', 'Espécie', 'world'],
  ['event', 'Acontecimento', 'world'],
];

export interface EntitySeed {
  id?: string;
  categoryId: string;
  name: string;
  summary?: string;
  aliases?: string[];
  values?: Record<string, unknown>;
  deleted?: boolean;
}

interface StoredEntity {
  sheet: EntitySheet;
  deletedAt: string | null;
}

export class FakeSheets {
  categories: Category[];
  templates = new Map<string, Template>();
  entities = new Map<string, StoredEntity>();
  changes = new Map<string, EntityChange[]>();
  private created = 0;
  private readonly now: string;

  constructor(now: string, seeds: EntitySeed[] = []) {
    this.now = now;
    const positions = { characters: 0, world: 0 };
    this.categories = BUILT_IN.map(([key, name, group]) => {
      const template = key === 'character' ? CHARACTER_TEMPLATE : generalTemplate(key, name);
      this.templates.set(template.id, template);
      const position = positions[group];
      positions[group] += 1;
      return {
        id: `category-${key}`,
        name,
        builtInKey: key,
        group,
        templateId: template.id,
        position,
        hidden: false,
        entityCount: 0,
      };
    });
    for (const seed of seeds) this.seed(seed);
  }

  private seed(seed: EntitySeed): EntitySheet {
    const category = this.category(seed.categoryId);
    this.created += 1;
    const id = seed.id ?? `entity-${String(this.created)}`;
    const sheet: EntitySheet = {
      id,
      categoryId: category.id,
      name: seed.name.trim(),
      summary: seed.summary ?? '',
      aliases: seed.aliases ?? [],
      template: structuredClone(this.template(category.templateId)),
      values: Object.entries(seed.values ?? {}).map(([fieldId, value]) => ({ fieldId, value })),
      hiddenSections: [],
      outsideValues: [],
      createdAt: this.now,
      updatedAt: this.now,
    };
    this.entities.set(id, { sheet, deletedAt: seed.deleted ? this.now : null });
    return structuredClone(sheet);
  }

  private category(id: string): Category {
    return this.categories.find((category) => category.id === id) ?? fail('NOT_FOUND', id);
  }

  private template(id: string): Template {
    return this.templates.get(id) ?? fail('NOT_FOUND', id);
  }

  private live(id: string): StoredEntity {
    const stored = this.entities.get(id);
    if (stored?.deletedAt !== null) fail('NOT_FOUND', `entity \`${id}\` was not found`);
    return stored;
  }

  private summary({ sheet }: StoredEntity): EntitySummary {
    return {
      id: sheet.id,
      categoryId: sheet.categoryId,
      name: sheet.name,
      summary: sheet.summary,
      aliases: [...sheet.aliases],
      updatedAt: sheet.updatedAt,
    };
  }

  private liveEntities(): StoredEntity[] {
    return [...this.entities.values()]
      .filter((stored) => stored.deletedAt === null)
      .sort((a, b) => a.sheet.name.localeCompare(b.sheet.name, 'pt-BR'));
  }

  private record(
    sheet: EntitySheet,
    target: EntityChange['target'],
    fieldId: string | null,
    oldValue: unknown,
    newValue: unknown,
  ) {
    const list = this.changes.get(sheet.id) ?? [];
    this.created += 1;
    list.unshift({
      id: `change-${String(this.created)}`,
      target,
      fieldId,
      fieldLabel:
        fieldId === null
          ? null
          : (sheet.template.sections.flatMap((s) => s.fields).find((f) => f.id === fieldId)
              ?.label ?? null),
      oldValue,
      newValue,
      changedAt: this.now,
    });
    this.changes.set(sheet.id, list);
  }

  private setValue(id: string, fieldId: string, value: unknown): EntitySheet {
    const { sheet } = this.live(id);
    const field = sheet.template.sections.flatMap((s) => s.fields).find((f) => f.id === fieldId);
    if (!field) fail('NOT_FOUND', `field \`${fieldId}\` was not found`);
    const empty =
      value === null ||
      (typeof value === 'string' && value.trim() === '') ||
      (Array.isArray(value) && value.length === 0);
    if (field.fieldType === 'number' && !empty && typeof value !== 'number') {
      fail('VALIDATION', 'value: must be a number');
    }
    const old = sheet.values.find((entry) => entry.fieldId === fieldId)?.value ?? null;
    sheet.values = sheet.values.filter((entry) => entry.fieldId !== fieldId);
    const stored = typeof value === 'string' ? value.trim() : value;
    if (!empty) sheet.values.push({ fieldId, value: stored });
    this.record(sheet, 'field', fieldId, old, empty ? null : stored);
    return structuredClone(sheet);
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'categories_list':
        return this.categories.map((category) => ({
          ...category,
          entityCount: this.liveEntities().filter((e) => e.sheet.categoryId === category.id).length,
        }));
      case 'entities_list':
        this.category(text('categoryId'));
        return this.liveEntities()
          .filter((stored) => stored.sheet.categoryId === text('categoryId'))
          .map((stored) => this.summary(stored));
      case 'entities_all':
        return this.liveEntities().map((stored) => this.summary(stored));
      case 'entity_get': {
        const stored = this.entities.get(text('id'));
        if (!stored) fail('NOT_FOUND', `entity \`${text('id')}\` was not found`);
        return structuredClone(stored.sheet);
      }
      case 'entity_create': {
        if (text('name').trim() === '') fail('VALIDATION', 'name: is empty');
        return this.seed({ categoryId: text('categoryId'), name: text('name') });
      }
      case 'entity_rename': {
        const { sheet } = this.live(text('id'));
        const name = text('name').trim();
        if (name === '') fail('VALIDATION', 'name: is empty');
        this.record(sheet, 'name', null, sheet.name, name);
        sheet.name = name;
        return structuredClone(sheet);
      }
      case 'entity_set_summary': {
        const { sheet } = this.live(text('id'));
        this.record(sheet, 'summary', null, sheet.summary || null, text('summary').trim() || null);
        sheet.summary = text('summary').trim();
        return structuredClone(sheet);
      }
      case 'entity_set_aliases': {
        const { sheet } = this.live(text('id'));
        sheet.aliases = (args.aliases as string[]).map((alias) => alias.trim()).filter(Boolean);
        return structuredClone(sheet);
      }
      case 'entity_set_value':
        return this.setValue(text('id'), text('fieldId'), args.value);
      case 'entity_set_section_hidden': {
        const { sheet } = this.live(text('id'));
        const sectionId = text('sectionId');
        sheet.hiddenSections = sheet.hiddenSections.filter((id) => id !== sectionId);
        if (args.hidden === true) sheet.hiddenSections.push(sectionId);
        return structuredClone(sheet);
      }
      case 'entity_duplicate': {
        const { sheet } = this.live(text('id'));
        const copy = this.seed({
          categoryId: sheet.categoryId,
          name: `${sheet.name} (cópia)`,
          summary: sheet.summary,
          aliases: sheet.aliases,
        });
        const stored = this.live(copy.id);
        stored.sheet.values = structuredClone(sheet.values);
        return structuredClone(stored.sheet);
      }
      case 'entity_delete':
        this.live(text('id')).deletedAt = this.now;
        return null;
      case 'entities_trash':
        return [...this.entities.values()]
          .filter((stored) => stored.deletedAt !== null)
          .map((stored) => this.summary(stored));
      case 'entity_restore': {
        const stored = this.entities.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        stored.deletedAt = null;
        return structuredClone(stored.sheet);
      }
      case 'entity_purge': {
        const stored = this.entities.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        this.entities.delete(text('id'));
        return null;
      }
      case 'entity_history':
        this.live(text('id'));
        return structuredClone(this.changes.get(text('id')) ?? []);
      case 'entity_change_restore': {
        for (const [entityId, list] of this.changes) {
          const change = list.find((candidate) => candidate.id === text('changeId'));
          if (!change) continue;
          if (change.target === 'field' && change.fieldId !== null) {
            return this.setValue(entityId, change.fieldId, change.oldValue);
          }
          if (change.target === 'name') {
            return this.handle('entity_rename', { id: entityId, name: change.oldValue });
          }
          return this.handle('entity_set_summary', {
            id: entityId,
            summary: change.oldValue ?? '',
          });
        }
        return fail('NOT_FOUND', text('changeId'));
      }
      default:
        return undefined;
    }
  }
}
