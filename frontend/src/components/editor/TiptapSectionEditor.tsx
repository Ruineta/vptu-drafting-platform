"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useEditor, EditorContent, Editor } from "@tiptap/react";
import type { AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import Highlight from "@tiptap/extension-highlight";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import type * as Y from "yjs";
import { FontSize } from "./FontSizeExtension";
import {
  RemoteCursorExtension,
  RemotePeerCursor,
  updateRemoteCursors,
} from "./RemoteCursorExtension";
import { PageBreakExtension } from "./PageBreakExtension";
import {
  CommentHighlightExtension,
  updateCommentHighlights,
} from "./CommentHighlightExtension";
import type { CommentDTO } from "@/lib/types";

interface TiptapSectionEditorProps {
  content: string;
  onChange: (html: string, isRemote?: boolean) => void;
  editable?: boolean;
  onEditorReady?: (editor: Editor | null) => void;
  onFocus?: (editor: Editor) => void;
  showInternalToolbar?: boolean;
  placeholder?: string;
  ydoc?: Y.Doc | null;
  shouldSeedYdoc?: boolean;
  onSeedRun?: (fn: () => void) => void;
  comments?: CommentDTO[];
  activeCommentId?: string | null;
  remotePeers?: RemotePeerCursor[];
  onCursorChange?: (cursor: { anchor: number; head: number }) => void;
}

const EMPTY_COMMENTS: CommentDTO[] = [];
const EMPTY_PEERS: RemotePeerCursor[] = [];

export function TiptapSectionEditor({
  content,
  onChange,
  editable = true,
  onEditorReady,
  onFocus,
  ydoc = null,
  shouldSeedYdoc = false,
  onSeedRun,
  comments = EMPTY_COMMENTS,
  activeCommentId = null,
  remotePeers = EMPTY_PEERS,
  onCursorChange,
}: TiptapSectionEditorProps) {
  const seededYdocRef = useRef<Y.Doc | null>(null);
  const initialContentRef = useRef<string>(content);
  const isReadyForUpdateRef = useRef<boolean>(!ydoc);
  const onSeedRunRef = useRef(onSeedRun);
  onSeedRunRef.current = onSeedRun;

  useEffect(() => {
    initialContentRef.current = content;
  }, [content]);

  const extensions = useMemo(() => {
    const base: AnyExtension[] = [
      StarterKit.configure(ydoc ? { history: false } : {}),
      Highlight.configure({ multicolor: true }),
      Underline,
      TextStyle,
      Color,
      FontFamily,
      Subscript,
      Superscript,
      FontSize,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
    ];
    if (ydoc) {
      base.push(Collaboration.configure({ document: ydoc }));
    }
    base.push(RemoteCursorExtension, PageBreakExtension, CommentHighlightExtension);
    return base;
  }, [ydoc]);

  const editor = useEditor(
    {
      extensions,
      content: ydoc ? undefined : content,
      editable,
      immediatelyRender: false,
      shouldRerenderOnTransaction: false,
      onUpdate: ({ editor: ed, transaction }) => {
        if (!isReadyForUpdateRef.current) return;
        const ySyncMeta = transaction.getMeta("y-sync$");
        const isRemote = Boolean(ySyncMeta?.isChangeOrigin && !ySyncMeta?.isUndoRedoOperation);
        onChange(ed.getHTML(), isRemote);
      },
      onSelectionUpdate: ({ editor: ed }) => {
        onCursorChange?.({
          anchor: ed.state.selection.anchor,
          head: ed.state.selection.head,
        });
      },
      onFocus: ({ editor: ed }) => {
        if (onFocus) onFocus(ed);
        onCursorChange?.({
          anchor: ed.state.selection.anchor,
          head: ed.state.selection.head,
        });
      },
      editorProps: {
        attributes: {
          class:
            "focus:outline-none min-h-[60px] font-serif text-[13pt] leading-[1.5] text-justify text-slate-900 bg-transparent selection:bg-blue-100 break-words whitespace-pre-wrap max-w-full",
        },
      },
    },
    [ydoc]
  );

  // Truyền instance editor lên component cha để thanh Toolbar tổng điều khiển
  useEffect(() => {
    if (editor && onEditorReady) {
      onEditorReady(editor);
    }
    return () => {
      if (onEditorReady) onEditorReady(null);
    };
  }, [editor, onEditorReady]);

  // Seed nội dung HTML gốc vào Y.Doc sau khi editor đã gắn extension collaboration
  useEffect(() => {
    if (!editor || !ydoc) {
      isReadyForUpdateRef.current = true;
      return;
    }
    const hasCollab = editor.extensionManager.extensions.some(
      (ext) => ext.name === "collaboration"
    );
    if (!hasCollab) return;
    if (seededYdocRef.current === ydoc) return;

    isReadyForUpdateRef.current = false;
    const isEditorBlank = editor.isEmpty || editor.getText().trim().length === 0;
    const initialHtml = initialContentRef.current;
    const hasInitialText = Boolean(
      initialHtml && initialHtml.replace(/<[^>]+>/g, "").trim().length > 0
    );

    let rafId = 0;
    seededYdocRef.current = ydoc;
    const applySeed = () => {
      if (onSeedRunRef.current) {
        onSeedRunRef.current(() => editor.commands.setContent(initialHtml, false));
      } else {
        editor.commands.setContent(initialHtml, false);
      }
    };
    if (isEditorBlank && hasInitialText) {
      applySeed();
      rafId = window.requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const stillBlank = editor.isEmpty || editor.getText().trim().length === 0;
        if (stillBlank) {
          applySeed();
        }
        isReadyForUpdateRef.current = true;
      });
    } else {
      isReadyForUpdateRef.current = true;
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [editor, ydoc, shouldSeedYdoc]);

  // Đồng bộ con trỏ từ xa chuẩn Google Docs
  useEffect(() => {
    updateRemoteCursors(editor, remotePeers);
  }, [editor, remotePeers]);

  // Đồng bộ highlight góp ý phản biện (Google Docs inline decorations)
  useEffect(() => {
    updateCommentHighlights(editor, comments, activeCommentId);
  }, [editor, comments, activeCommentId]);

  // Đồng bộ nội dung khi content thay đổi từ ngoài (chế độ không dùng Y.Doc)
  useEffect(() => {
    if (ydoc) return;
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, false);
    }
  }, [content, editor, ydoc]);

  // Đồng bộ trạng thái editable
  useEffect(() => {
    if (editor) {
      editor.setEditable(editable);
    }
  }, [editable, editor]);

  if (!editor) {
    return null;
  }

  return (
    <div className="w-full bg-transparent">
      {/* Vùng gõ chữ sạch sẽ, liền mạch chuẩn trang in Word */}
      <EditorContent editor={editor} />
    </div>
  );
}
