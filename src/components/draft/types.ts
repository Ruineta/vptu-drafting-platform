import { SectionRevisionDTO, SuggestionDTO } from '@/lib/types';

export type RightRailTab = 'outline' | 'members' | 'attachments' | 'comments' | null;

export interface EditHistoryItem {
  id: string;
  sectionCode: string;
  sectionTitle: string;
  editorName: string;
  editorRole: string;
  updatedAt: string;
  oldContent: string;
  newContent: string;
  isLatest: boolean;
}

export interface SelectionBubbleState {
  text: string;
  sectionId: string;
  x: number;
  y: number;
}

export interface DraftCommentState {
  sectionId: string;
  anchorText: string;
  content: string;
}

export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}
