import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { CommentDTO } from '@/lib/types';

export interface CommentHighlightMeta {
  comments: CommentDTO[];
  activeCommentId: string | null;
}

export const commentHighlightPluginKey = new PluginKey<CommentHighlightMeta>('commentHighlights');

export function updateCommentHighlights(
  editor: Editor | null,
  comments: CommentDTO[],
  activeCommentId: string | null
): void {
  if (!editor || editor.isDestroyed) return;
  try {
    const current = commentHighlightPluginKey.getState(editor.state);
    if (
      current &&
      current.activeCommentId === activeCommentId &&
      current.comments.length === comments.length &&
      current.comments.every((item, idx) => {
        const next = comments[idx];
        return (
          item.id === next.id &&
          item.status === next.status &&
          item.anchor_text === next.anchor_text &&
          item.content === next.content
        );
      })
    ) {
      return;
    }
    editor.view.dispatch(
      editor.state.tr.setMeta(commentHighlightPluginKey, {
        comments,
        activeCommentId,
      } satisfies CommentHighlightMeta)
    );
  } catch {
    // Bỏ qua nếu editor chưa mount view hoàn chỉnh
  }
}

export const CommentHighlightExtension = Extension.create({
  name: 'commentHighlights',

  addProseMirrorPlugins() {
    return [
      new Plugin<CommentHighlightMeta>({
        key: commentHighlightPluginKey,
        state: {
          init: () => ({ comments: [], activeCommentId: null }),
          apply(tr, prev) {
            const meta = tr.getMeta(commentHighlightPluginKey) as
              | CommentHighlightMeta
              | undefined;
            return meta ?? prev;
          },
        },
        props: {
          decorations(state) {
            const meta = commentHighlightPluginKey.getState(state);
            if (!meta || meta.comments.length === 0) return DecorationSet.empty;

            const decos: Decoration[] = [];
            const sorted = [...meta.comments]
              .filter((c) => c.anchor_text && c.anchor_text.trim().length > 0)
              .sort((a, b) => b.anchor_text.length - a.anchor_text.length);

            if (sorted.length === 0) return DecorationSet.empty;

            // Gom văn bản từng block để khớp chính xác anchor_text ngay cả khi bị ngắt span
            state.doc.descendants((node, pos) => {
              if (!node.isTextblock) return true;

              const segments: Array<{ text: string; startPos: number }> = [];
              let fullText = '';
              node.descendants((child, childOffset) => {
                if (child.isText && child.text) {
                  segments.push({
                    text: child.text,
                    startPos: pos + 1 + childOffset,
                  });
                  fullText += child.text;
                }
                return true;
              });

              if (!fullText) return false;
              const lowerBlock = fullText.toLowerCase();

              const mapOffsetToDocPos = (strIdx: number): number => {
                let acc = 0;
                for (const seg of segments) {
                  const nextAcc = acc + seg.text.length;
                  if (strIdx <= nextAcc) {
                    return seg.startPos + (strIdx - acc);
                  }
                  acc = nextAcc;
                }
                return segments.length > 0
                  ? segments[segments.length - 1].startPos +
                      segments[segments.length - 1].text.length
                  : pos + 1;
              };

              for (const c of sorted) {
                const needle = c.anchor_text.trim().toLowerCase();
                if (!needle) continue;
                let searchFrom = 0;
                while (searchFrom < lowerBlock.length) {
                  const foundIdx = lowerBlock.indexOf(needle, searchFrom);
                  if (foundIdx === -1) break;
                  const from = mapOffsetToDocPos(foundIdx);
                  const to = mapOffsetToDocPos(foundIdx + needle.length);
                  if (to > from) {
                    const isActive = meta.activeCommentId === c.id;
                    const isResolved = c.status === 'RESOLVED';
                    const cls = isResolved
                      ? 'comment-anchor bg-emerald-100/80 text-emerald-950 border-b-2 border-emerald-500 cursor-pointer px-0.5 rounded-xs'
                      : isActive
                        ? 'comment-anchor bg-amber-300 ring-2 ring-amber-400 text-amber-950 font-medium border-b-2 border-amber-600 cursor-pointer px-0.5 rounded-xs shadow-xs'
                        : 'comment-anchor bg-amber-100 hover:bg-amber-200 text-amber-950 border-b-2 border-amber-400 cursor-pointer px-0.5 rounded-xs transition-colors';

                    decos.push(
                      Decoration.inline(from, to, {
                        class: cls,
                        'data-comment-id': c.id,
                        title: `${c.author?.full_name || 'Góp ý'}: ${c.content}`,
                      })
                    );
                  }
                  searchFrom = foundIdx + needle.length;
                }
              }
              return false;
            });

            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
