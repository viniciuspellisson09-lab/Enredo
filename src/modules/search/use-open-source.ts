import { useNavigate } from '@tanstack/react-router';

import type { SearchHit } from '@/shared/api';

export function useOpenSource(projectId: string, onDone: () => void) {
  const navigate = useNavigate();
  return (hit: SearchHit) => {
    onDone();
    const target = hit.target;
    switch (target.kind) {
      case 'node':
        void navigate({
          to: '/projects/$projectId/books/$bookId/write/$nodeId',
          params: { projectId, bookId: target.bookId, nodeId: target.nodeId },
        });
        return;
      case 'entity':
      case 'relationship':
        if (target.group === 'characters') {
          void navigate({
            to: '/projects/$projectId/characters',
            params: { projectId },
            search: { entity: target.entityId },
          });
        } else {
          void navigate({
            to: '/projects/$projectId/world',
            params: { projectId },
            search: { category: target.categoryId, entity: target.entityId },
          });
        }
        return;
      case 'thread':
        void navigate({
          to: '/projects/$projectId/plot/threads',
          params: { projectId },
          search: { thread: target.threadId },
        });
        return;
      case 'card':
        void navigate({
          to: '/projects/$projectId/plot/boards',
          params: { projectId },
          search: { board: target.boardId, card: target.cardId },
        });
        return;
      case 'note':
        void navigate({
          to: '/projects/$projectId/notes',
          params: { projectId },
          search: { note: target.noteId },
        });
    }
  };
}
