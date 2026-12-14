import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Mark, Slice, type Node } from '@tiptap/pm/model';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import type { Editor } from '@tiptap/react';

import type { WritingTarget } from '@/modules/search';
import { commands } from '@/shared/api';

import type { HistoryHost } from './HistoryPanel';

/** A proposta só pode ser aplicada no editor e no intervalo que abriram o painel. */
export function captureWritingTarget(editor: Editor, host: HistoryHost): WritingTarget {
  const { doc, selection } = editor.state;
  const range =
    selection instanceof AllSelection && doc.firstChild?.isTextblock && doc.lastChild?.isTextblock
      ? TextSelection.create(doc, 1, doc.content.size - 1)
      : selection;
  const { from, to, $from, $to } = range;
  const selected = doc.textBetween(from, to, '\n', '\n');
  return {
    selection: selected.trim() ? selected : null,
    preview(replace, answer) {
      if (!(range instanceof TextSelection) || !$to.parent.isTextblock) return null;
      const start = replace ? from : to;
      const point = replace ? $from : $to;
      const before = replace ? selected : '';
      const left = point.parent.textBetween(0, point.parentOffset, '\n', '\n').slice(-60);
      const right = $to.parent
        .textBetween($to.parentOffset, $to.parent.content.size, '\n', '\n')
        .slice(0, 60);
      // Não apagar âncoras de comentários, listas, divisores ou formatação mista.
      const marks = replace
        ? ($from.marksAcross($to) ?? [])
        : $to.marks().filter((mark) => mark.type.name !== 'comment');
      if (
        replace &&
        (!before.trim() || protectedRange(doc, from, to, marks, $from.sameParent($to)))
      )
        return null;
      const lead =
        !replace && /[\p{L}\p{N}.!?…]$/u.test(left) && /^[\p{L}\p{N}“—]/u.test(answer) ? ' ' : '';
      const trail =
        !replace && /[\p{L}\p{N}.!?…]$/u.test(answer) && /^[\p{L}\p{N}]/u.test(right) ? ' ' : '';
      const after = replace
        ? (/^\s*/u.exec(before)?.[0] ?? '') + answer + (/\s*$/u.exec(before)?.[0] ?? '')
        : lead + answer + trail;
      return {
        before,
        after,
        left,
        right,
        async apply(revision, stillOpen) {
          const stored = await commands.documentGet(host.projectId, host.nodeId);
          if (
            !stillOpen() ||
            editor.isDestroyed ||
            !editor.isEditable ||
            !stored.intact ||
            editor.state.doc !== doc ||
            !editor.state.selection.eq(selection) ||
            stored.revision !== revision ||
            host.revision() !== revision
          )
            return false;

          // Texto literal. Nunca interpretar HTML ou comandos vindos da resposta.
          const { schema } = editor;
          const paragraphs = after
            .split('\n')
            .map((line) =>
              schema.node('paragraph', null, line ? schema.text(line, marks) : undefined),
            );
          const change = new Slice(Fragment.fromArray(paragraphs), 1, 1);
          const tr = closeHistory(editor.state.tr).replace(start, to, change);
          if (!tr.docChanged) return false;
          editor.view.dispatch(tr.scrollIntoView());
          editor.commands.focus();
          return true;
        },
      };
    },
  };
}

function protectedRange(
  doc: Node,
  from: number,
  to: number,
  marks: readonly Mark[],
  sameParent: boolean,
): boolean {
  let protectedContent = false;
  doc.nodesBetween(from, to, (node) => {
    if (node.isText) {
      if (
        !Mark.sameSet(marks, node.marks) ||
        node.marks.some((mark) => mark.type.name === 'comment')
      )
        protectedContent = true;
    } else if (!sameParent && node.type.name !== 'hardBreak' && node.type.name !== 'paragraph') {
      protectedContent = true;
    }
  });
  return protectedContent;
}
