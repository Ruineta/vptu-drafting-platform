import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface PageBreakSpacer {
  pos: number;
  marginTop: number;
}

export const pageBreakPluginKey = new PluginKey<PageBreakSpacer[]>('pageBreakSpacers');

export function getTiptapPageSpacers(editor: Editor | null): PageBreakSpacer[] {
  if (!editor || editor.isDestroyed) return [];
  try {
    return pageBreakPluginKey.getState(editor.state) || [];
  } catch {
    return [];
  }
}

export function updateTiptapPageSpacers(
  editor: Editor | null,
  spacers: PageBreakSpacer[]
): void {
  if (!editor || editor.isDestroyed) return;
  try {
    const current = getTiptapPageSpacers(editor);
    const same =
      current.length === spacers.length &&
      current.every(
        (item, idx) =>
          item.pos === spacers[idx].pos &&
          Math.abs(item.marginTop - spacers[idx].marginTop) <= 1
      );
    if (same) return;
    editor.view.dispatch(editor.state.tr.setMeta(pageBreakPluginKey, spacers));
  } catch {
    // Bỏ qua nếu editor chưa mount view hoàn chỉnh
  }
}

export const PageBreakExtension = Extension.create({
  name: 'pageBreakSpacers',

  addProseMirrorPlugins() {
    return [
      new Plugin<PageBreakSpacer[]>({
        key: pageBreakPluginKey,
        state: {
          init: () => [],
          apply(tr, prev) {
            const meta = tr.getMeta(pageBreakPluginKey) as PageBreakSpacer[] | undefined;
            if (meta !== undefined) {
              return meta;
            }
            if (!tr.docChanged || prev.length === 0) {
              return prev;
            }
            return prev
              .map((item) => ({
                pos: tr.mapping.map(item.pos),
                marginTop: item.marginTop,
              }))
              .filter((item) => item.pos >= 0 && item.pos < tr.doc.content.size);
          },
        },
        props: {
          decorations(state) {
            const spacers = pageBreakPluginKey.getState(state) || [];
            if (spacers.length === 0) return DecorationSet.empty;

            const decos: Decoration[] = [];
            for (const s of spacers) {
              if (s.pos < 0 || s.pos >= state.doc.content.size) continue;
              const node = state.doc.nodeAt(s.pos);
              if (!node || !node.isBlock) continue;
              decos.push(
                Decoration.node(s.pos, s.pos + node.nodeSize, {
                  style: `margin-top: ${s.marginTop}px`,
                  'data-tiptap-page-spacer': 'true',
                })
              );
            }
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
