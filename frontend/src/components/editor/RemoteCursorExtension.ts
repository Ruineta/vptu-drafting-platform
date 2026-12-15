import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface RemotePeerCursor {
  actorId: string;
  actorName: string;
  color: string;
  anchor?: number | null;
  head?: number | null;
  active?: boolean;
}

const PEER_COLORS = ['#2563eb', '#059669', '#d97706', '#db2777', '#7c3aed', '#0891b2'];

export function getPeerColor(actorId: string): string {
  let hash = 0;
  for (let i = 0; i < actorId.length; i++) {
    hash = (hash * 31 + actorId.charCodeAt(i)) | 0;
  }
  return PEER_COLORS[Math.abs(hash) % PEER_COLORS.length];
}

export const remoteCursorPluginKey = new PluginKey<RemotePeerCursor[]>('remoteCursor');

export function updateRemoteCursors(editor: Editor | null, peers: RemotePeerCursor[]): void {
  if (!editor || editor.isDestroyed) return;
  try {
    const current = remoteCursorPluginKey.getState(editor.state) || [];
    if (
      current.length === peers.length &&
      current.every((item, idx) => {
        const next = peers[idx];
        return (
          item.actorId === next.actorId &&
          item.actorName === next.actorName &&
          item.color === next.color &&
          item.anchor === next.anchor &&
          item.head === next.head &&
          Boolean(item.active) === Boolean(next.active)
        );
      })
    ) {
      return;
    }
    editor.view.dispatch(editor.state.tr.setMeta(remoteCursorPluginKey, peers));
  } catch {
    // Bỏ qua nếu editor chưa mount view hoàn chỉnh
  }
}

export const RemoteCursorExtension = Extension.create({
  name: 'remoteCursor',

  addProseMirrorPlugins() {
    return [
      new Plugin<RemotePeerCursor[]>({
        key: remoteCursorPluginKey,
        state: {
          init: () => [],
          apply(tr, prev) {
            const meta = tr.getMeta(remoteCursorPluginKey);
            return meta !== undefined ? meta : prev;
          },
        },
        props: {
          decorations(state) {
            const peers = remoteCursorPluginKey.getState(state) || [];
            if (peers.length === 0) return DecorationSet.empty;

            const maxPos = Math.max(1, state.doc.content.size);
            const clamp = (pos: number | null | undefined) => {
              if (typeof pos !== 'number' || Number.isNaN(pos)) return maxPos;
              return Math.min(Math.max(1, pos), maxPos);
            };

            const decos: Decoration[] = [];
            for (const peer of peers) {
              const anchorPos = clamp(peer.anchor);
              const headPos = clamp(peer.head);
              const from = Math.min(anchorPos, headPos);
              const to = Math.max(anchorPos, headPos);

              if (from !== to) {
                decos.push(
                  Decoration.inline(from, to, {
                    style: `background-color: ${peer.color}24; border-radius: 2px;`,
                  })
                );
              }

              decos.push(
                Decoration.widget(
                  headPos,
                  () => {
                    const caret = document.createElement('span');
                    caret.className = peer.active
                      ? 'remote-cursor-caret remote-cursor-caret--active print-hide'
                      : 'remote-cursor-caret print-hide';
                    caret.setAttribute('contenteditable', 'false');
                    caret.style.setProperty('--cursor-color', peer.color);

                    const tooltip = document.createElement('span');
                    tooltip.className = 'remote-cursor-tooltip';
                    tooltip.textContent = peer.actorName;
                    caret.appendChild(tooltip);
                    return caret;
                  },
                  { side: 1, key: `rc-${peer.actorId}` }
                )
              );
            }

            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
