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
  EntityRelationship,
  EntitySummary,
  FieldOptions,
  NewCategory,
  NewField,
  NewRelationship,
  NewRelationshipType,
  PointDetails,
  RelationshipAnchor,
  RelationshipDetails,
  RelationshipType,
  RelationshipTypeLabels,
  Template,
  TemplateField,
  TemplateSection,
  TemplateSummary,
} from '@/shared/api';

import { FakeNotesFiles } from './fake-notes-files';
import { FakeRelationshipMap } from './fake-relationship-map';
import { FakeTimeline } from './fake-timeline';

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

const BUILT_IN_TYPES: [key: string, name: string, forward: string, reverse: string | null][] = [
  ['family', 'Familiar', 'tem laço familiar com', null],
  ['friendship', 'Amizade', 'tem amizade com', null],
  ['romance', 'Romance', 'tem um romance com', null],
  ['rivalry', 'Rivalidade', 'rivaliza com', null],
  ['enmity', 'Inimizade', 'tem inimizade com', null],
  ['professional', 'Profissional', 'trabalha com', null],
  ['mentorship', 'Mentoria', 'orienta', 'aprende com'],
  ['alliance', 'Aliança', 'tem aliança com', null],
  ['belongs_to', 'Pertence a', 'pertence a', 'reúne'],
  ['born_in', 'Nasceu em', 'nasceu em', 'é o lugar de nascimento de'],
  ['owns', 'Possui', 'possui', 'está em posse de'],
  ['controls', 'Controla', 'controla', 'está sob controle de'],
  ['located_in', 'Fica em', 'fica em', 'abriga'],
  ['modifies', 'Modifica', 'modifica', 'sofre mudanças de'],
];

interface StoredRelationship {
  id: string;
  typeId: string;
  sourceId: string;
  targetId: string;
  details: RelationshipDetails;
  points: { id: string; details: PointDetails }[];
  updatedAt: string;
}

export interface EntitySeed {
  id?: string;
  categoryId: string;
  name: string;
  summary?: string;
  aliases?: string[];
  values?: Record<string, unknown>;
  deleted?: boolean;
  imageAssetId?: string | null;
  tags?: string[];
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
  relationshipTypes: RelationshipType[] = BUILT_IN_TYPES.map(
    ([key, name, forward, reverse], position) => ({
      id: `relationship-type-${key}`,
      name,
      builtInKey: key,
      directed: reverse !== null,
      forwardLabel: forward,
      reverseLabel: reverse,
      position,
      hidden: false,
      relationshipCount: 0,
    }),
  );
  relationships: StoredRelationship[] = [];
  /** Capítulos e cenas oferecidos como marco (o manuscrito simulado fica à parte). */
  nodeAnchors: RelationshipAnchor[] = [];
  /** Rótulo e tipo de todo campo que já existiu, para "Fora do modelo". */
  private fieldInfo = new Map<string, { label: string; fieldType: TemplateField['fieldType'] }>();
  /** Calendários, datas dos acontecimentos e períodos (etapa 2.5). */
  timeline = new FakeTimeline({
    related: (id) => {
      const stored = this.entities.get(id);
      if (stored?.deletedAt !== null) return null;
      return { id, name: stored.sheet.name, categoryId: stored.sheet.categoryId };
    },
    summaryOf: (id) => this.entities.get(id)?.sheet.summary ?? '',
    liveEventIds: () =>
      this.liveEntities()
        .filter((stored) => this.category(stored.sheet.categoryId).builtInKey === 'event')
        .map((stored) => stored.sheet.id),
    nodeAnchors: () => this.nodeAnchors,
    isPlace: (id) => {
      const stored = this.entities.get(id);
      const key = stored ? this.category(stored.sheet.categoryId).builtInKey : null;
      return key !== null && ['place', 'city', 'country', 'continent', 'planet'].includes(key);
    },
  });
  /** Notas, acervo de arquivos e tags (etapa 2.6). */
  library = new FakeNotesFiles(
    {
      related: (id) => {
        const stored = this.entities.get(id);
        if (stored?.deletedAt !== null) return null;
        return { id, name: stored.sheet.name, categoryId: stored.sheet.categoryId };
      },
      categoryName: (id) => this.category(id).name,
      imageOf: (assetId) =>
        [...this.entities.values()]
          .filter(
            ({ sheet }) =>
              sheet.imageAssetId === assetId ||
              sheet.values.some((value) => value.value === assetId),
          )
          .map(({ sheet }) => ({ id: sheet.id, name: sheet.name, categoryId: sheet.categoryId })),
      nodeAnchors: () => this.nodeAnchors,
      entityTags: () => [...this.entities.values()].flatMap(({ sheet }) => sheet.tags),
    },
    '2026-12-11T12:00:00.000Z',
  );
  /** Mapa de relações e mapas salvos (etapa 3.5). */
  map = new FakeRelationshipMap('2026-12-12T12:00:00.000Z', {
    liveEntities: () =>
      this.liveEntities().map(({ sheet }) => ({
        id: sheet.id,
        name: sheet.name,
        categoryId: sheet.categoryId,
      })),
    relationships: () =>
      this.relationships
        .filter((r) => this.isLive(r.sourceId) && this.isLive(r.targetId))
        .map((r) => ({
          id: r.id,
          typeId: r.typeId,
          sourceId: r.sourceId,
          targetId: r.targetId,
          state: r.details.state,
          intensity: r.details.intensity,
          points: r.points.map(({ details }) => ({
            nodeId: details.nodeId,
            state: details.state,
            intensity: details.intensity,
          })),
        })),
    categoryExists: (id) => this.categories.some((category) => category.id === id),
    typeExists: (id) => this.relationshipTypes.some((type) => type.id === id),
    nodeAnchors: () => this.nodeAnchors,
  });
  private created = 0;
  private readonly now: string;

  constructor(now: string, seeds: EntitySeed[] = []) {
    this.now = now;
    const positions = { characters: 0, world: 0 };
    this.categories = BUILT_IN.map(([key, name, group]) => {
      const template = key === 'character' ? CHARACTER_TEMPLATE : generalTemplate(key, name);
      this.putTemplate(structuredClone(template));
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
      imageAssetId: seed.imageAssetId ?? null,
      tags: seed.tags ?? [],
      template: structuredClone(this.template(category.templateId)),
      values: Object.entries(seed.values ?? {}).map(([fieldId, value]) => ({ fieldId, value })),
      hiddenSections: [],
      outsideValues: [],
      createdAt: this.now,
      updatedAt: this.now,
    };
    this.entities.set(id, { sheet, deletedAt: seed.deleted ? this.now : null });
    return this.view(sheet);
  }

  private nextId(prefix: string): string {
    this.created += 1;
    return `${prefix}-${String(this.created)}`;
  }

  private putTemplate(template: Template) {
    template.sections.sort((a, b) => a.position - b.position);
    template.sections.forEach((section, index) => {
      section.position = index;
      section.fields.forEach((field, fieldIndex) => {
        field.position = fieldIndex;
        this.fieldInfo.set(field.id, { label: field.label, fieldType: field.fieldType });
      });
    });
    this.templates.set(template.id, template);
  }

  /** A ficha como o núcleo devolve: modelo atual e valores fora dele à parte. */
  private view(sheet: EntitySheet): EntitySheet {
    const template = structuredClone(this.template(sheet.template.id));
    const ids = new Set(template.sections.flatMap((s) => s.fields).map((f) => f.id));
    const copy = structuredClone(sheet);
    copy.template = template;
    copy.values = sheet.values.filter((entry) => ids.has(entry.fieldId));
    copy.outsideValues = sheet.values
      .filter((entry) => !ids.has(entry.fieldId))
      .map((entry) => {
        const info = this.fieldInfo.get(entry.fieldId);
        return {
          fieldId: entry.fieldId,
          label: info?.label ?? entry.fieldId,
          fieldType: info?.fieldType ?? 'shortText',
          value: entry.value,
        };
      });
    return copy;
  }

  private sectionOf(id: string): { template: Template; section: TemplateSection } {
    for (const template of this.templates.values()) {
      const section = template.sections.find((candidate) => candidate.id === id);
      if (section) return { template, section };
    }
    return fail('NOT_FOUND', `section \`${id}\` was not found`);
  }

  private fieldOf(id: string): {
    template: Template;
    section: TemplateSection;
    field: TemplateField;
  } {
    for (const template of this.templates.values()) {
      for (const section of template.sections) {
        const field = section.fields.find((candidate) => candidate.id === id);
        if (field) return { template, section, field };
      }
    }
    return fail('NOT_FOUND', `field \`${id}\` was not found`);
  }

  private label(value: unknown, key = 'name'): string {
    const label = typeof value === 'string' ? value.trim() : '';
    if (label === '') fail('VALIDATION', `${key}: is empty`);
    return label;
  }

  private options(options: FieldOptions): FieldOptions {
    const choices = options.choices.map((choice) => ({
      id: choice.id === '' ? this.nextId('choice') : choice.id,
      label: this.label(choice.label, 'options'),
    }));
    return { choices, categories: [...options.categories] };
  }

  private usesTemplate(templateId: string): number {
    return this.liveEntities().filter((stored) => stored.sheet.template.id === templateId).length;
  }

  private returnTemplate(template: Template): Template {
    this.putTemplate(template);
    return structuredClone(template);
  }

  private moveIn<T>(list: T[], item: T, index: number): T[] {
    const rest = list.filter((candidate) => candidate !== item);
    rest.splice(Math.max(0, Math.min(index, rest.length)), 0, item);
    return rest;
  }

  private categoryView(category: Category): Category {
    return {
      ...category,
      entityCount: this.liveEntities().filter((e) => e.sheet.categoryId === category.id).length,
    };
  }

  /** Categorias, modelos, seções e campos (etapa 2.3). */
  private handleModels(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'category_create': {
        const input = args.category as NewCategory;
        const name = this.label(input.name);
        let templateId = input.templateId;
        if (templateId === null) {
          templateId = this.nextId('template');
          this.putTemplate({
            id: templateId,
            name,
            builtInKey: null,
            sections: [
              {
                id: this.nextId('section'),
                key: null,
                title: 'Geral',
                position: 0,
                hidden: false,
                fields: [
                  {
                    id: this.nextId('field'),
                    key: null,
                    label: 'Descrição',
                    fieldType: 'longText',
                    options: noOptions,
                    position: 0,
                  },
                ],
              },
            ],
          });
        } else if (input.copyTemplate) {
          const source = this.template(templateId);
          templateId = this.nextId('template');
          this.putTemplate({
            id: templateId,
            name,
            builtInKey: null,
            sections: source.sections.map((section) => ({
              ...structuredClone(section),
              id: this.nextId('section'),
              fields: section.fields.map((field) => ({
                ...structuredClone(field),
                id: this.nextId('field'),
              })),
            })),
          });
        } else {
          this.template(templateId);
        }
        const category: Category = {
          id: this.nextId('category'),
          name,
          builtInKey: null,
          group: input.group,
          templateId,
          position: this.categories.filter((c) => c.group === input.group).length,
          hidden: false,
          entityCount: 0,
        };
        this.categories.push(category);
        return this.categoryView(category);
      }
      case 'category_rename': {
        const category = this.category(text('id'));
        category.name = this.label(args.name);
        return this.categoryView(category);
      }
      case 'category_set_hidden': {
        const category = this.category(text('id'));
        category.hidden = args.hidden === true;
        return this.categoryView(category);
      }
      case 'category_set_template': {
        const category = this.category(text('id'));
        this.template(text('templateId'));
        category.templateId = text('templateId');
        return this.categoryView(category);
      }
      case 'category_move': {
        const category = this.category(text('id'));
        const group = this.categories
          .filter((c) => c.group === category.group)
          .sort((a, b) => a.position - b.position);
        this.moveIn(group, category, args.index as number).forEach((c, index) => {
          c.position = index;
        });
        return this.categories
          .filter((c) => c.group === category.group)
          .sort((a, b) => a.position - b.position)
          .map((c) => this.categoryView(c));
      }
      case 'category_delete': {
        const category = this.category(text('id'));
        const used = [...this.entities.values()].some((e) => e.sheet.categoryId === category.id);
        if (category.builtInKey !== null || used) fail('CONFLICT', 'category is in use');
        this.categories = this.categories.filter((c) => c !== category);
        return null;
      }
      case 'templates_list':
        return [...this.templates.values()]
          .map((template): TemplateSummary => ({
            id: template.id,
            name: template.name,
            builtInKey: template.builtInKey,
            entityCount: this.usesTemplate(template.id),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      case 'template_get':
        return structuredClone(this.template(text('id')));
      case 'template_create': {
        const name = this.label(args.name);
        const source = args.copyFrom == null ? null : this.template(text('copyFrom'));
        return this.returnTemplate({
          id: this.nextId('template'),
          name,
          builtInKey: null,
          sections: (source?.sections ?? []).map((section) => ({
            ...structuredClone(section),
            id: this.nextId('section'),
            key: null,
            fields: section.fields.map((field) => ({
              ...structuredClone(field),
              id: this.nextId('field'),
              key: null,
            })),
          })),
        });
      }
      case 'template_rename': {
        const template = this.template(text('id'));
        template.name = this.label(args.name);
        return this.returnTemplate(template);
      }
      case 'section_add': {
        const template = this.template(text('templateId'));
        template.sections.push({
          id: this.nextId('section'),
          key: null,
          title: this.label(args.title, 'title'),
          position: template.sections.length,
          hidden: false,
          fields: [],
        });
        return this.returnTemplate(template);
      }
      case 'section_update': {
        const { template, section } = this.sectionOf(text('id'));
        if (args.title != null) section.title = this.label(args.title, 'title');
        if (args.hidden != null) section.hidden = args.hidden === true;
        return this.returnTemplate(template);
      }
      case 'section_move': {
        const { template, section } = this.sectionOf(text('id'));
        template.sections = this.moveIn(template.sections, section, args.index as number);
        template.sections.forEach((s, index) => {
          s.position = index;
        });
        return this.returnTemplate(template);
      }
      case 'section_remove': {
        const { template, section } = this.sectionOf(text('id'));
        template.sections = template.sections.filter((s) => s !== section);
        return this.returnTemplate(template);
      }
      case 'field_add': {
        const { template, section } = this.sectionOf(text('sectionId'));
        const input = args.field as NewField;
        section.fields.push({
          id: this.nextId('field'),
          key: null,
          label: this.label(input.label, 'label'),
          fieldType: input.fieldType,
          options: this.options(input.options),
          position: section.fields.length,
        });
        return this.returnTemplate(template);
      }
      case 'field_update': {
        const { template, field } = this.fieldOf(text('id'));
        field.label = this.label(args.label, 'label');
        field.options = this.options(args.options as FieldOptions);
        return this.returnTemplate(template);
      }
      case 'field_move': {
        const { template, section, field } = this.fieldOf(text('id'));
        const target = template.sections.find((s) => s.id === text('sectionId'));
        if (!target) fail('NOT_FOUND', text('sectionId'));
        section.fields = section.fields.filter((f) => f !== field);
        target.fields = this.moveIn(target.fields, field, args.index as number);
        return this.returnTemplate(template);
      }
      case 'field_remove': {
        const { template, section, field } = this.fieldOf(text('id'));
        section.fields = section.fields.filter((f) => f !== field);
        return this.returnTemplate(template);
      }
      case 'entity_change_template': {
        const { sheet } = this.live(text('id'));
        sheet.template = structuredClone(this.template(text('templateId')));
        return this.view(sheet);
      }
      default:
        return this.handleRelationships(command, args);
    }
  }

  private isLive(id: string): boolean {
    return this.entities.get(id)?.deletedAt === null;
  }

  private relationshipType(id: string): RelationshipType {
    return this.relationshipTypes.find((type) => type.id === id) ?? fail('NOT_FOUND', id);
  }

  private typeView(type: RelationshipType): RelationshipType {
    return {
      ...type,
      relationshipCount: this.relationships.filter(
        (r) => r.typeId === type.id && this.isLive(r.sourceId) && this.isLive(r.targetId),
      ).length,
    };
  }

  private eventAnchors(): RelationshipAnchor[] {
    return this.liveEntities()
      .filter((stored) => this.category(stored.sheet.categoryId).builtInKey === 'event')
      .map((stored) => ({
        kind: 'event',
        id: stored.sheet.id,
        label: stored.sheet.name,
        group: this.category(stored.sheet.categoryId).name,
        nodeKind: null,
        bookId: null,
      }));
  }

  private anchorOf(details: PointDetails): RelationshipAnchor | null {
    const id = details.eventId ?? details.nodeId;
    if (id === null) return null;
    return [...this.eventAnchors(), ...this.nodeAnchors].find((anchor) => anchor.id === id) ?? null;
  }

  private relationshipsOf(entityId: string): EntityRelationship[] {
    const position = (typeId: string) => this.relationshipType(typeId).position;
    return this.relationships
      .filter((r) => r.sourceId === entityId || r.targetId === entityId)
      .map((r) => ({ r, otherId: r.sourceId === entityId ? r.targetId : r.sourceId }))
      .filter(({ otherId }) => this.isLive(otherId))
      .map(({ r, otherId }) => {
        const other = this.live(otherId).sheet;
        return {
          id: r.id,
          typeId: r.typeId,
          direction: r.sourceId === entityId ? ('outgoing' as const) : ('incoming' as const),
          other: { id: other.id, name: other.name, categoryId: other.categoryId },
          ...structuredClone(r.details),
          points: r.points.map((point) => ({
            id: point.id,
            anchor: this.anchorOf(point.details),
            state: point.details.state,
            intensity: point.details.intensity,
            note: point.details.note,
          })),
          updatedAt: r.updatedAt,
        };
      })
      .sort(
        (a, b) =>
          position(a.typeId) - position(b.typeId) ||
          a.other.name.localeCompare(b.other.name, 'pt-BR'),
      );
  }

  private seenFrom(entityId: string, id: string): StoredRelationship {
    const found = this.relationships.find(
      (r) =>
        r.id === id &&
        (r.sourceId === entityId || r.targetId === entityId) &&
        this.isLive(r.sourceId) &&
        this.isLive(r.targetId),
    );
    return found ?? fail('NOT_FOUND', `relationship \`${id}\` was not found`);
  }

  private pointOf(entityId: string, id: string) {
    const relationship = this.relationships.find((r) => r.points.some((p) => p.id === id));
    if (!relationship) fail('NOT_FOUND', id);
    this.seenFrom(entityId, relationship.id);
    return relationship;
  }

  private checkedPoint(details: PointDetails): PointDetails {
    if (details.eventId !== null && details.nodeId !== null) fail('VALIDATION', 'anchor');
    if (details.intensity !== null && (details.intensity < 1 || details.intensity > 5)) {
      fail('VALIDATION', 'intensity');
    }
    if (details.eventId !== null || details.nodeId !== null) {
      if (this.anchorOf(details) === null) fail('NOT_FOUND', 'anchor');
    }
    return { ...details, state: details.state.trim(), note: details.note.trim() };
  }

  /** Relações (etapa 2.4). */
  private handleRelationships(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    const entityId = text('entityId');
    switch (command) {
      case 'relationship_types_list':
        return this.relationshipTypes.map((type) => this.typeView(type));
      case 'relationship_type_create': {
        const input = args.relationshipType as NewRelationshipType;
        const type: RelationshipType = {
          id: this.nextId('relationship-type'),
          name: this.label(input.name),
          builtInKey: null,
          directed: input.directed,
          forwardLabel: this.label(input.forwardLabel, 'forwardLabel'),
          reverseLabel: input.directed ? this.label(input.reverseLabel, 'reverseLabel') : null,
          position: this.relationshipTypes.length,
          hidden: false,
          relationshipCount: 0,
        };
        this.relationshipTypes.push(type);
        return this.typeView(type);
      }
      case 'relationship_type_update': {
        const type = this.relationshipType(text('id'));
        const labels = args.labels as RelationshipTypeLabels;
        type.name = this.label(labels.name);
        type.forwardLabel = this.label(labels.forwardLabel, 'forwardLabel');
        type.reverseLabel = type.directed ? this.label(labels.reverseLabel, 'reverseLabel') : null;
        return this.typeView(type);
      }
      case 'relationship_type_set_hidden': {
        const type = this.relationshipType(text('id'));
        type.hidden = args.hidden === true;
        return this.typeView(type);
      }
      case 'relationship_type_delete': {
        const type = this.relationshipType(text('id'));
        if (type.builtInKey !== null || this.relationships.some((r) => r.typeId === type.id)) {
          fail('VALIDATION', 'relationshipType: in use or built in');
        }
        this.relationshipTypes = this.relationshipTypes.filter((other) => other !== type);
        return null;
      }
      case 'entity_relationships':
        this.live(entityId);
        return this.relationshipsOf(entityId);
      case 'relationship_create': {
        const input = args.relationship as NewRelationship;
        if (entityId !== input.sourceId && entityId !== input.targetId) {
          fail('VALIDATION', 'entityId');
        }
        if (input.sourceId === input.targetId) fail('VALIDATION', 'targetId');
        this.relationshipType(input.typeId);
        this.live(input.sourceId);
        this.live(input.targetId);
        this.relationships.push({
          id: this.nextId('relationship'),
          typeId: input.typeId,
          sourceId: input.sourceId,
          targetId: input.targetId,
          details: {
            description: '',
            history: '',
            intensity: input.intensity,
            state: input.state.trim(),
          },
          points: [],
          updatedAt: this.now,
        });
        return this.relationshipsOf(entityId);
      }
      case 'relationship_update': {
        const relationship = this.seenFrom(entityId, text('id'));
        const details = args.details as RelationshipDetails;
        relationship.details = {
          description: details.description.trim(),
          history: details.history.trim(),
          intensity: details.intensity,
          state: details.state.trim(),
        };
        return this.relationshipsOf(entityId);
      }
      case 'relationship_delete': {
        const relationship = this.seenFrom(entityId, text('id'));
        this.relationships = this.relationships.filter((r) => r !== relationship);
        return this.relationshipsOf(entityId);
      }
      case 'relationship_point_add': {
        const relationship = this.seenFrom(entityId, text('relationshipId'));
        relationship.points.push({
          id: this.nextId('point'),
          details: this.checkedPoint(args.point as PointDetails),
        });
        return this.relationshipsOf(entityId);
      }
      case 'relationship_point_update': {
        const relationship = this.pointOf(entityId, text('id'));
        const point = relationship.points.find((p) => p.id === text('id'));
        if (point) point.details = this.checkedPoint(args.point as PointDetails);
        return this.relationshipsOf(entityId);
      }
      case 'relationship_point_move': {
        const relationship = this.pointOf(entityId, text('id'));
        const point = relationship.points.find((p) => p.id === text('id'));
        if (point)
          relationship.points = this.moveIn(relationship.points, point, args.index as number);
        return this.relationshipsOf(entityId);
      }
      case 'relationship_point_remove': {
        const relationship = this.pointOf(entityId, text('id'));
        relationship.points = relationship.points.filter((p) => p.id !== text('id'));
        return this.relationshipsOf(entityId);
      }
      case 'relationship_anchors':
        return [...this.eventAnchors(), ...this.nodeAnchors];
      default: {
        if (command.startsWith('relationship_map') || command === 'relationship_graph') {
          return this.map.handle(command, args);
        }
        const fromTimeline = this.timeline.handle(command, args);
        return fromTimeline === undefined ? this.library.handle(command, args) : fromTimeline;
      }
    }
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
      imageAssetId: sheet.imageAssetId,
      tags: [...sheet.tags],
      updatedAt: sheet.updatedAt,
    };
  }

  /** Fichas vivas com a categoria, para a busca e as cenas simuladas. */
  searchable(): { summary: EntitySummary; category: Category; text: string }[] {
    return this.liveEntities().map((stored) => ({
      summary: this.summary(stored),
      category: this.category(stored.sheet.categoryId),
      text: [stored.sheet.summary, ...stored.sheet.tags]
        .concat(
          stored.sheet.values.map((value) => (typeof value.value === 'string' ? value.value : '')),
        )
        .join('\n'),
    }));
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
    const inTemplate = this.template(sheet.template.id)
      .sections.flatMap((s) => s.fields)
      .some((f) => f.id === fieldId);
    const field = this.fieldInfo.get(fieldId);
    const old = sheet.values.find((entry) => entry.fieldId === fieldId);
    // Fora do modelo só se pode apagar o valor guardado.
    if (!field || (!inTemplate && !(old && value === null))) {
      fail('NOT_FOUND', `field \`${fieldId}\` was not found`);
    }
    const empty =
      value === null ||
      (typeof value === 'string' && value.trim() === '') ||
      (Array.isArray(value) && value.length === 0);
    if (field.fieldType === 'number' && !empty && typeof value !== 'number') {
      fail('VALIDATION', 'value: must be a number');
    }
    const previous = old?.value ?? null;
    sheet.values = sheet.values.filter((entry) => entry.fieldId !== fieldId);
    const stored = typeof value === 'string' ? value.trim() : value;
    if (!empty) sheet.values.push({ fieldId, value: stored });
    this.record(sheet, 'field', fieldId, previous, empty ? null : stored);
    return this.view(sheet);
  }

  handle(command: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    switch (command) {
      case 'categories_list':
        return [...this.categories]
          .sort((a, b) => a.group.localeCompare(b.group) || a.position - b.position)
          .map((category) => this.categoryView(category));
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
        return this.view(stored.sheet);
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
        return this.view(sheet);
      }
      case 'entity_set_summary': {
        const { sheet } = this.live(text('id'));
        this.record(sheet, 'summary', null, sheet.summary || null, text('summary').trim() || null);
        sheet.summary = text('summary').trim();
        return this.view(sheet);
      }
      case 'entity_set_tags': {
        const { sheet } = this.live(text('id'));
        const seen = new Set<string>();
        sheet.tags = (args.tags as string[])
          .map((tag) => tag.trim())
          .filter((tag) => {
            const key = tag.toLocaleLowerCase('pt-BR');
            if (tag === '' || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        return this.view(sheet);
      }
      case 'entity_set_image': {
        const { sheet } = this.live(text('id'));
        const assetId = (args.assetId as string | null) ?? null;
        if (assetId !== null && !this.library.isLiveImage(assetId)) fail('NOT_FOUND', assetId);
        sheet.imageAssetId = assetId;
        return this.view(sheet);
      }
      case 'entity_set_aliases': {
        const { sheet } = this.live(text('id'));
        sheet.aliases = (args.aliases as string[]).map((alias) => alias.trim()).filter(Boolean);
        return this.view(sheet);
      }
      case 'entity_set_value':
        return this.setValue(text('id'), text('fieldId'), args.value);
      case 'entity_set_section_hidden': {
        const { sheet } = this.live(text('id'));
        const sectionId = text('sectionId');
        sheet.hiddenSections = sheet.hiddenSections.filter((id) => id !== sectionId);
        if (args.hidden === true) sheet.hiddenSections.push(sectionId);
        return this.view(sheet);
      }
      case 'entity_duplicate': {
        const { sheet } = this.live(text('id'));
        const copy = this.seed({
          categoryId: sheet.categoryId,
          name: `${sheet.name} (cópia)`,
          summary: sheet.summary,
          aliases: sheet.aliases,
          tags: sheet.tags,
          imageAssetId: sheet.imageAssetId,
        });
        const stored = this.live(copy.id);
        stored.sheet.values = structuredClone(sheet.values);
        return this.view(stored.sheet);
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
        return this.view(stored.sheet);
      }
      case 'entity_purge': {
        const stored = this.entities.get(text('id'));
        if (stored?.deletedAt == null) fail('NOT_FOUND', text('id'));
        this.entities.delete(text('id'));
        this.relationships = this.relationships.filter(
          (r) => r.sourceId !== text('id') && r.targetId !== text('id'),
        );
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
        return this.handleModels(command, args);
    }
  }
}
