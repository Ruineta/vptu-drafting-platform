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

interface TiptapSectionEditorProps {
  content: string;
  onChange: (html: string) => void;
  editable?: boolean;
  onEditorReady?: (editor: Editor | null) => void;
  onFocus?: () => void;
  showInternalToolbar?: boolean;
  placeholder?: string;
  ydoc?: Y.Doc | null;
  shouldSeedYdoc?: boolean;
}

export function TiptapSectionEditor({
  content,
  onChange,
  editable = true,
  onEditorReady,
  onFocus,
  ydoc = null,
  shouldSeedYdoc = false,
}: TiptapSectionEditorProps) {
  const seededYdocRef = useRef<Y.Doc | null>(null);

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
    return base;
  }, [ydoc]);

  const editor = useEditor(
    {
      extensions,
      content: ydoc ? undefined : content,
      editable,
      onUpdate: ({ editor: ed }) => {
        onChange(ed.getHTML());
      },
      onFocus: () => {
        if (onFocus) onFocus();
      },
      editorProps: {
        attributes: {
          class:
            "focus:outline-none min-h-[60px] font-serif text-[15px] leading-[1.8] text-justify text-slate-900 bg-transparent selection:bg-blue-100 break-words whitespace-pre-wrap max-w-full",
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

  // Seed nội dung HTML gốc vào Y.Doc một lần duy nhất nếu server chưa có bản nhị phân CRDT
  useEffect(() => {
    if (!editor || !ydoc || !shouldSeedYdoc) return;
    if (seededYdocRef.current === ydoc) return;
    const fragment = ydoc.getXmlFragment("default");
    if (fragment.length === 0 && content) {
      seededYdocRef.current = ydoc;
      editor.commands.setContent(content, false);
    } else {
      seededYdocRef.current = ydoc;
    }
  }, [editor, ydoc, shouldSeedYdoc, content]);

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
