'use client';

import React, { useState, useRef, useEffect } from 'react';
import type { Editor } from '@tiptap/react';
import clsx from 'clsx';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Baseline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Eraser,
  List,
  ListOrdered,
  Quote,
  Undo,
  Redo,
  Save,
  Printer,
  ChevronDown,
  Plus,
  Minus,
  Highlighter,
  Cloud,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

interface WordRibbonToolbarProps {
  activeEditor: Editor | null;
  fontFamily: string;
  setFontFamily: (family: string) => void;
  fontSize: string;
  setFontSize: (size: string) => void;
  fontColor: string;
  onApplyColor: (color: string) => void;
  onApplyHighlight: (color: string | null) => void;
  editingSectionId: string | null;
  canSave?: boolean;
  onSaveActive?: () => void;
  saveTooltip?: string;
  isSaving: boolean;
  isAutoSaveMode?: boolean;
  autoSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  lastSavedTime?: string | null;
  onOpenHistory?: () => void;
  onSaveContent: (secId: string, releaseAfterSave?: boolean) => void;
  kind?: 'DU_THAO' | 'TO_TRINH';
  setKind?: (kind: 'DU_THAO' | 'TO_TRINH') => void;
  onExportDocx?: () => void;
}

const FONT_FAMILIES = [
  { label: 'Times New Roman (Chuẩn văn bản)', value: 'Times New Roman' },
  { label: 'Arial (Chuẩn công văn)', value: 'Arial' },
  { label: 'Calibri', value: 'Calibri' },
  { label: 'Cambria', value: 'Cambria' },
  { label: 'Roboto', value: 'Roboto' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Courier New', value: 'Courier New' },
];

const FONT_SIZES = [
  { label: '9', value: '9pt' },
  { label: '10', value: '10pt' },
  { label: '11', value: '11pt' },
  { label: '12', value: '12pt' },
  { label: '13', value: '13pt' },
  { label: '14', value: '14pt' },
  { label: '15', value: '15pt' },
  { label: '16', value: '16pt' },
  { label: '18', value: '18pt' },
  { label: '20', value: '20pt' },
  { label: '24', value: '24pt' },
];

export const WordRibbonToolbar: React.FC<WordRibbonToolbarProps> = ({
  activeEditor,
  fontFamily,
  setFontFamily,
  fontSize,
  setFontSize,
  fontColor,
  onApplyColor,
  onApplyHighlight,
  editingSectionId,
  canSave,
  onSaveActive,
  saveTooltip,
  isSaving,
  isAutoSaveMode = false,
  autoSaveStatus = 'idle',
  lastSavedTime,
  onOpenHistory,
  onSaveContent,
}) => {
  const [isColorMenuOpen, setIsColorMenuOpen] = useState(false);
  const [isHighlightMenuOpen, setIsHighlightMenuOpen] = useState(false);
  const [, setEditorTick] = useState(0);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const highlightMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeEditor || activeEditor.isDestroyed) return;
    let rafId = 0;
    const scheduleBump = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        setEditorTick((t) => (t + 1) % 1000000);
      });
    };
    activeEditor.on('selectionUpdate', scheduleBump);
    activeEditor.on('transaction', scheduleBump);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      activeEditor.off('selectionUpdate', scheduleBump);
      activeEditor.off('transaction', scheduleBump);
    };
  }, [activeEditor]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (colorMenuRef.current && !colorMenuRef.current.contains(e.target as Node)) {
        setIsColorMenuOpen(false);
      }
      if (highlightMenuRef.current && !highlightMenuRef.current.contains(e.target as Node)) {
        setIsHighlightMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleFontFamilyChange = (family: string) => {
    setFontFamily(family);
    if (activeEditor) {
      activeEditor.chain().focus().setFontFamily(family).run();
    }
  };

  const handleFontSizeChange = (size: string) => {
    setFontSize(size);
    if (activeEditor) {
      (activeEditor.chain().focus() as any).setFontSize(size).run();
    }
  };

  const handleIncreaseFontSize = () => {
    const currentIndex = FONT_SIZES.findIndex((s) => s.value === fontSize);
    if (currentIndex < FONT_SIZES.length - 1) {
      handleFontSizeChange(FONT_SIZES[currentIndex + 1].value);
    }
  };

  const handleDecreaseFontSize = () => {
    const currentIndex = FONT_SIZES.findIndex((s) => s.value === fontSize);
    if (currentIndex > 0) {
      handleFontSizeChange(FONT_SIZES[currentIndex - 1].value);
    }
  };

  const currentSizeNumber = fontSize.replace('pt', '');

  return (
    <div className="h-10 bg-[#edf2fa] border-b border-slate-200/90 px-3 flex items-center justify-between text-xs shrink-0 z-20 select-none print-hide">
      <div className="flex items-center gap-0.5 overflow-x-auto py-1 scrollbar-none">
        {/* 1. Hoàn tác & Làm lại (Undo / Redo) + In (Print) */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!activeEditor?.can().undo()}
            onClick={() => activeEditor?.chain().focus().undo().run()}
            className="p-1.5 rounded hover:bg-slate-200/80 disabled:opacity-30 text-slate-700 transition"
            title="Hoàn tác (Ctrl+Z)"
          >
            <Undo className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor?.can().redo()}
            onClick={() => activeEditor?.chain().focus().redo().run()}
            className="p-1.5 rounded hover:bg-slate-200/80 disabled:opacity-30 text-slate-700 transition"
            title="Làm lại (Ctrl+Y)"
          >
            <Redo className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="p-1.5 rounded text-slate-700 hover:bg-slate-200/80 transition"
            title="In văn bản (Ctrl+P)"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 2. Kiểu văn bản (Styles / Headings) */}
        <select
          disabled={!activeEditor}
          onChange={(e) => {
            const val = e.target.value;
            if (!activeEditor) return;
            if (val === 'p') {
              activeEditor.chain().focus().setParagraph().run();
            } else if (val === 'h1') {
              activeEditor.chain().focus().toggleHeading({ level: 1 }).run();
            } else if (val === 'h2') {
              activeEditor.chain().focus().toggleHeading({ level: 2 }).run();
            } else if (val === 'h3') {
              activeEditor.chain().focus().toggleHeading({ level: 3 }).run();
            }
          }}
          className="text-xs px-2 py-1 rounded bg-transparent hover:bg-slate-200/80 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer max-w-[125px] disabled:opacity-40 disabled:cursor-not-allowed font-medium truncate"
          title="Kiểu văn bản"
          defaultValue="p"
        >
          <option value="p">Văn bản thường</option>
          <option value="h1">Tiêu đề 1</option>
          <option value="h2">Tiêu đề 2</option>
          <option value="h3">Tiêu đề 3</option>
        </select>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 3. Phông chữ (Font Family) */}
        <select
          value={fontFamily}
          disabled={!activeEditor}
          onChange={(e) => handleFontFamilyChange(e.target.value)}
          className="font-serif text-xs px-2 py-1 rounded bg-transparent hover:bg-slate-200/80 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer max-w-[145px] disabled:opacity-40 disabled:cursor-not-allowed font-medium truncate"
          title="Phông chữ"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 4. Cỡ chữ chuẩn Google Docs Stepper: [-] [14] [+] */}
        <div className="flex items-center">
          <button
            type="button"
            disabled={!activeEditor}
            onClick={handleDecreaseFontSize}
            className="w-5 h-6 rounded flex items-center justify-center hover:bg-slate-200/80 disabled:opacity-30 text-slate-700 transition"
            title="Giảm cỡ chữ"
          >
            <Minus className="w-3 h-3" />
          </button>

          <span
            className="w-7 text-center font-mono text-xs font-semibold text-slate-800 select-none"
            title="Cỡ chữ hiện tại"
          >
            {currentSizeNumber}
          </span>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={handleIncreaseFontSize}
            className="w-5 h-6 rounded flex items-center justify-center hover:bg-slate-200/80 disabled:opacity-30 text-slate-700 transition"
            title="Tăng cỡ chữ"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 5. In đậm, In nghiêng, Gạch chân, Gạch ngang */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleBold().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('bold')
                ? 'bg-blue-100 text-blue-900 font-bold'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="In đậm (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleItalic().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('italic')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="In nghiêng (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleUnderline().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('underline')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Gạch chân (Ctrl+U)"
          >
            <UnderlineIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleStrike().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('strike')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Gạch ngang chữ"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>

          {/* Màu chữ (Font Color) */}
          <div className="relative" ref={colorMenuRef}>
            <button
              type="button"
              disabled={!activeEditor}
              onClick={() => setIsColorMenuOpen((prev) => !prev)}
              className="flex items-center gap-0.5 p-1 rounded text-slate-700 hover:bg-slate-200/80 disabled:opacity-40 transition"
              title="Màu văn bản"
            >
              <div className="flex flex-col items-center">
                <Baseline className="w-3.5 h-3.5 text-slate-800" />
                <div
                  className="w-3.5 h-1 rounded-full mt-0.5"
                  style={{ backgroundColor: fontColor }}
                />
              </div>
              <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
            </button>

            {isColorMenuOpen && (
              <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 flex flex-col gap-1.5 min-w-[150px]">
                <p className="text-[10px] font-semibold text-slate-500 px-1">Màu văn bản</p>
                <div className="grid grid-cols-5 gap-1.5 p-1">
                  {[
                    { name: 'Đen công vụ', hex: '#0f172a' },
                    { name: 'Xanh lam', hex: '#1d4ed8' },
                    { name: 'Đỏ', hex: '#dc2626' },
                    { name: 'Xanh lá', hex: '#16a34a' },
                    { name: 'Xám', hex: '#475569' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => {
                        onApplyColor(c.hex);
                        setIsColorMenuOpen(false);
                      }}
                      className="w-5 h-5 rounded-full border border-slate-300 hover:scale-110 transition shadow-2xs"
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Màu nền đánh dấu (Highlight) */}
          <div className="relative" ref={highlightMenuRef}>
            <button
              type="button"
              disabled={!activeEditor}
              onClick={() => setIsHighlightMenuOpen((prev) => !prev)}
              className="flex items-center gap-0.5 p-1 rounded text-slate-700 hover:bg-slate-200/80 disabled:opacity-40 transition"
              title="Màu đánh dấu nền"
            >
              <div className="flex flex-col items-center">
                <Highlighter className="w-3.5 h-3.5 text-slate-800" />
                <div className="w-3.5 h-1 rounded-full mt-0.5 bg-yellow-400" />
              </div>
              <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
            </button>

            {isHighlightMenuOpen && (
              <div className="absolute top-full left-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 flex flex-col gap-1.5 min-w-[150px]">
                <p className="text-[10px] font-semibold text-slate-500 px-1">Màu đánh dấu</p>
                <div className="grid grid-cols-4 gap-1.5 p-1">
                  {[
                    { name: 'Không màu', hex: null },
                    { name: 'Vàng', hex: '#fef08a' },
                    { name: 'Xanh nhạt', hex: '#bfdbfe' },
                    { name: 'Lá nhạt', hex: '#bbf7d0' },
                  ].map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        onApplyHighlight(c.hex);
                        setIsHighlightMenuOpen(false);
                      }}
                      className="h-6 rounded border border-slate-300 text-[10px] flex items-center justify-center hover:scale-105 transition"
                      style={{ backgroundColor: c.hex || '#ffffff' }}
                      title={c.name}
                    >
                      {c.hex ? '' : '✕'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 6. Căn lề (Align Left, Center, Right, Justify) */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().setTextAlign('left').run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive({ textAlign: 'left' })
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Căn lề trái"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().setTextAlign('center').run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive({ textAlign: 'center' })
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Căn lề giữa"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().setTextAlign('right').run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive({ textAlign: 'right' })
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Căn lề phải"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().setTextAlign('justify').run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive({ textAlign: 'justify' })
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Căn đều hai bên"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Đường kẻ phân cách */}
        <div className="h-4 w-px bg-slate-300 mx-1 shrink-0" />

        {/* 7. Danh sách gạch đầu dòng & đánh số */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleBulletList().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('bulletList')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Danh sách dấu đầu dòng"
          >
            <List className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleOrderedList().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('orderedList')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Danh sách đánh số"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => activeEditor?.chain().focus().toggleBlockquote().run()}
            className={clsx(
              'p-1.5 rounded transition',
              activeEditor?.isActive('blockquote')
                ? 'bg-blue-100 text-blue-900'
                : 'text-slate-700 hover:bg-slate-200/80',
              !activeEditor && 'opacity-40 cursor-not-allowed'
            )}
            title="Đoạn trích dẫn"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!activeEditor}
            onClick={() => {
              activeEditor?.chain().focus().unsetAllMarks().clearNodes().run();
              setFontFamily('Times New Roman');
              setFontSize('13pt');
            }}
            className="p-1.5 rounded text-slate-700 hover:bg-slate-200/80 disabled:opacity-40 transition"
            title="Xóa định dạng"
          >
            <Eraser className="w-3.5 h-3.5 text-slate-600" />
          </button>
        </div>
      </div>

      {/* Trạng thái Tự động lưu chuẩn Google Docs hoặc Nút Lưu cho bước Đề cương/Phân công */}
      {isAutoSaveMode ? (
        <button
          type="button"
          onClick={() => onOpenHistory?.()}
          title="Xem tiến độ xử lý, lịch sử chỉnh sửa"
          className={clsx(
            'flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition shrink-0 ml-2 cursor-pointer',
            autoSaveStatus === 'error'
              ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
              : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/70'
          )}
        >
          {autoSaveStatus === 'saving' ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span className="font-medium text-slate-600">Đang lưu...</span>
            </>
          ) : autoSaveStatus === 'error' ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
              <span className="font-medium">Lỗi đồng bộ</span>
            </>
          ) : autoSaveStatus === 'saved' ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>{lastSavedTime ? `Đã lưu lúc ${lastSavedTime}` : 'Đã tự động lưu'}</span>
            </>
          ) : (
            <>
              <Cloud className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {lastSavedTime ? `Lần sửa cuối: ${lastSavedTime}` : 'Tự động lưu'}
              </span>
            </>
          )}
        </button>
      ) : (
        (() => {
          const saveEnabled = Boolean(canSave !== undefined ? canSave : editingSectionId);
          return (
            <button
              type="button"
              disabled={isSaving || !saveEnabled}
              onClick={() => {
                if (onSaveActive) {
                  onSaveActive();
                } else if (editingSectionId) {
                  onSaveContent(editingSectionId, false);
                }
              }}
              className={clsx(
                'flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition shrink-0 ml-2',
                saveEnabled
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer'
                  : 'bg-slate-200/80 text-slate-400 cursor-not-allowed'
              )}
              title={
                saveTooltip ||
                (saveEnabled ? 'Lưu nội dung (Ctrl+S)' : 'Chọn một đề mục để chỉnh sửa và lưu')
              }
            >
              <Save className={clsx('w-3.5 h-3.5', isSaving && 'animate-spin')} />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu'}</span>
            </button>
          );
        })()
      )}
    </div>
  );
};
