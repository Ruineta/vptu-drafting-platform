import * as Y from 'yjs';
import { buildDocumentWsUrl, buildSectionWsUrl, sectionsApi } from './api';
import type { VersionConflictData } from './types';

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  if (!b64) return new Uint8Array(0);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface LiveSectionUpdateEvent {
  sectionId: string;
  draftVer: number;
  contentHtml: string;
  actorId?: string;
  actorName?: string;
  updatedAt?: string;
  liveOnly?: boolean;
}

export interface PeerPresenceEvent {
  actorId: string;
  actorName: string;
  sectionId: string | null;
  anchor?: number | null;
  head?: number | null;
}

export interface DocumentYjsClientOptions {
  docId: string;
  onInitialized?: (sectionMeta: Record<string, { draftVer: number; hasYjsState: boolean }>) => void;
  onRemoteSectionUpdate?: (event: LiveSectionUpdateEvent) => void;
  onDraftVersionChange?: (sectionId: string, draftVer: number) => void;
  onPeerPresence?: (event: PeerPresenceEvent) => void;
  onSyncStateChange?: (
    state: 'saving' | 'saved' | 'error',
    sectionId: string,
    updatedAt?: string
  ) => void;
}

const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

/**
 * Kênh cộng tác real-time cấp tài liệu (Google Docs mode):
 * - Xin 1 Document Collaboration Token duy nhất lúc mở văn bản và gửi 1 lần khi handshake WebSocket.
 * - Quản lý Y.Doc cho mọi đề mục trong văn bản: 2 người sửa cùng 1 đề mục hội tụ trực tiếp qua CRDT;
 *   người đang ở đề mục khác nhận live HTML + version tức thì mà không cần tải lại.
 */
export class DocumentYjsClient {
  private docId: string;
  private ws: WebSocket | null = null;
  private destroyed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private seqCounter = 0;
  private inFlightUpdates = new Map<number, { sectionId: string; update: Uint8Array; html?: string }>();

  private docs = new Map<string, Y.Doc>();
  private draftVers = new Map<string, number>();
  private hasYjsStateMap = new Map<string, boolean>();
  private pendingUpdates = new Map<string, Uint8Array[]>();
  private syncTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private maxWaitTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private revisionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private dirtyForRevision = new Set<string>();
  private liveQueues = new Map<string, Uint8Array[]>();
  private liveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private suppressedSections = new Set<string>();
  private latestHtmlMap = new Map<string, string>();
  private updateListeners = new Map<string, (update: Uint8Array, origin: unknown) => void>();
  private activePresenceSectionId: string | null = null;
  private activeCursor: { anchor: number; head: number } | null = null;
  private initialized = false;

  private onInitialized?: DocumentYjsClientOptions['onInitialized'];
  private onRemoteSectionUpdate?: DocumentYjsClientOptions['onRemoteSectionUpdate'];
  private onDraftVersionChange?: DocumentYjsClientOptions['onDraftVersionChange'];
  private onPeerPresence?: DocumentYjsClientOptions['onPeerPresence'];
  private onSyncStateChange?: DocumentYjsClientOptions['onSyncStateChange'];

  constructor(opts: DocumentYjsClientOptions) {
    this.docId = opts.docId;
    this.onInitialized = opts.onInitialized;
    this.onRemoteSectionUpdate = opts.onRemoteSectionUpdate;
    this.onDraftVersionChange = opts.onDraftVersionChange;
    this.onPeerPresence = opts.onPeerPresence;
    this.onSyncStateChange = opts.onSyncStateChange;

    void this.connect();
  }

  public isReady(): boolean {
    return this.initialized;
  }

  public isConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  public getOrCreateSectionDoc(sectionId: string, initialVer = 1): Y.Doc {
    const existing = this.docs.get(sectionId);
    if (existing) return existing;

    const ydoc = new Y.Doc();
    this.docs.set(sectionId, ydoc);
    if (!this.draftVers.has(sectionId)) {
      this.draftVers.set(sectionId, initialVer);
    }

    const listener = (update: Uint8Array, origin: unknown) => {
      if (this.destroyed || origin === 'remote' || this.suppressedSections.has(sectionId)) return;
      this.onSyncStateChange?.('saving', sectionId);
      this.dirtyForRevision.add(sectionId);

      // 1. Luồng phát tán trực tiếp siêu tốc (30ms throttle) — gõ liên tục vẫn truyền từng cụm phím ngay lập tức
      const liveQ = this.liveQueues.get(sectionId) || [];
      liveQ.push(update);
      this.liveQueues.set(sectionId, liveQ);
      if (!this.liveTimers.has(sectionId)) {
        const liveTimer = setTimeout(() => {
          this.liveTimers.delete(sectionId);
          this.sendLiveDelta(sectionId);
        }, 30);
        this.liveTimers.set(sectionId, liveTimer);
      }

      // 2. Luồng Autosave bền vững xuống PostgreSQL (600ms debounce, tối đa 2.5s phải lưu 1 lần)
      const queue = this.pendingUpdates.get(sectionId) || [];
      queue.push(update);
      this.pendingUpdates.set(sectionId, queue);

      const prevTimer = this.syncTimers.get(sectionId);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        this.clearMaxWaitTimer(sectionId);
        void this.flushSection(sectionId, false);
      }, 600);
      this.syncTimers.set(sectionId, timer);

      if (!this.maxWaitTimers.has(sectionId)) {
        const maxTimer = setTimeout(() => {
          this.maxWaitTimers.delete(sectionId);
          const pendingTimer = this.syncTimers.get(sectionId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            this.syncTimers.delete(sectionId);
          }
          void this.flushSection(sectionId, false);
        }, 2500);
        this.maxWaitTimers.set(sectionId, maxTimer);
      }

      // 3. Tự động chốt mốc lịch sử (Google Docs Version History) sau 15s ngừng gõ
      const prevRevTimer = this.revisionTimers.get(sectionId);
      if (prevRevTimer) clearTimeout(prevRevTimer);
      const revTimer = setTimeout(() => {
        this.revisionTimers.delete(sectionId);
        if (this.dirtyForRevision.has(sectionId)) {
          void this.flushSection(sectionId, true);
        }
      }, 15000);
      this.revisionTimers.set(sectionId, revTimer);
    };

    ydoc.on('update', listener);
    this.updateListeners.set(sectionId, listener);
    return ydoc;
  }

  public runWithoutBroadcast(sectionId: string, fn: () => void): void {
    this.suppressedSections.add(sectionId);
    try {
      fn();
    } finally {
      this.suppressedSections.delete(sectionId);
    }
  }

  private clearMaxWaitTimer(sectionId: string): void {
    const t = this.maxWaitTimers.get(sectionId);
    if (t) {
      clearTimeout(t);
      this.maxWaitTimers.delete(sectionId);
    }
  }

  private sendLiveDelta(sectionId: string): void {
    if (this.destroyed) return;
    const queued = this.liveQueues.get(sectionId) || [];
    this.liveQueues.delete(sectionId);
    if (queued.length === 0) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const merged = Y.mergeUpdates(queued);
    const html = this.latestHtmlMap.get(sectionId);
    try {
      this.ws.send(
        JSON.stringify({
          type: 'live_delta',
          section_id: sectionId,
          update_b64: uint8ToBase64(merged),
          content_html: html,
        })
      );
    } catch {
      // Bỏ qua nếu socket vừa đóng; luồng sync bền vững vẫn giữ dữ liệu trong pendingUpdates
    }
  }

  public hasRemoteYjsState(sectionId: string): boolean {
    return Boolean(this.hasYjsStateMap.get(sectionId));
  }

  public getDraftVer(sectionId: string): number {
    return this.draftVers.get(sectionId) ?? 1;
  }

  public setLatestSectionHtml(sectionId: string, html: string): void {
    this.latestHtmlMap.set(sectionId, html);
  }

  public announcePresence(
    sectionId: string | null,
    cursor?: { anchor: number; head: number } | null
  ): void {
    this.activePresenceSectionId = sectionId;
    this.activeCursor = sectionId ? cursor ?? null : null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'presence',
          section_id: sectionId,
          anchor: this.activeCursor?.anchor ?? null,
          head: this.activeCursor?.head ?? null,
        })
      );
    }
  }

  private clearPongTimeout(): void {
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private requeueInFlightUpdates(): void {
    if (this.inFlightUpdates.size === 0) return;
    const grouped = new Map<string, Uint8Array[]>();
    for (const entry of this.inFlightUpdates.values()) {
      const list = grouped.get(entry.sectionId) || [];
      list.push(entry.update);
      grouped.set(entry.sectionId, list);
    }
    for (const [secId, lostUpdates] of grouped.entries()) {
      const existing = this.pendingUpdates.get(secId) || [];
      this.pendingUpdates.set(secId, [...lostUpdates, ...existing]);
    }
    this.inFlightUpdates.clear();
  }

  private scheduleReconnect(closeCode?: number): void {
    if (this.destroyed) return;
    if (closeCode === 4401 && this.reconnectAttempts >= 2) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const baseDelay = Math.min(RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempts), RECONNECT_MAX_MS);
    const jitter = Math.floor(Math.random() * Math.min(1000, baseDelay * 0.3));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, baseDelay + jitter);
  }

  private async connect(): Promise<void> {
    if (typeof window === 'undefined' || this.destroyed) return;
    try {
      const res = await sectionsApi.getDocumentCollabToken(this.docId);
      if (this.destroyed) return;

      const wsUrl = buildDocumentWsUrl(this.docId, res.collab_token);
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.destroyed) {
          socket.close();
          return;
        }
        this.reconnectAttempts = 0;
        this.clearPongTimeout();
        if (this.activePresenceSectionId) {
          socket.send(
            JSON.stringify({
              type: 'presence',
              section_id: this.activePresenceSectionId,
              anchor: this.activeCursor?.anchor ?? null,
              head: this.activeCursor?.head ?? null,
            })
          );
        }
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
            if (!this.pongTimeoutTimer) {
              this.pongTimeoutTimer = setTimeout(() => {
                this.pongTimeoutTimer = null;
                if (socket.readyState === WebSocket.OPEN) {
                  socket.close(4000, 'PONG_TIMEOUT');
                }
              }, PONG_TIMEOUT_MS);
            }
          }
        }, PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (this.destroyed) return;
        this.clearPongTimeout();
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init' && Array.isArray(msg.sections)) {
            const meta: Record<string, { draftVer: number; hasYjsState: boolean }> = {};
            for (const s of msg.sections) {
              const secId = s.section_id as string;
              const ydoc = this.getOrCreateSectionDoc(secId, s.draft_ver ?? 1);
              if (s.has_yjs_state && s.yjs_update_b64) {
                Y.applyUpdate(ydoc, base64ToUint8(s.yjs_update_b64), 'remote');
              }
              this.draftVers.set(secId, s.draft_ver ?? 1);
              this.hasYjsStateMap.set(secId, Boolean(s.has_yjs_state));
              if (typeof s.content_html === 'string') {
                this.latestHtmlMap.set(secId, s.content_html);
              }
              meta[secId] = {
                draftVer: s.draft_ver ?? 1,
                hasYjsState: Boolean(s.has_yjs_state),
              };
            }
            this.initialized = true;
            this.onInitialized?.(meta);
            // Tự động gửi bù mọi delta chưa kịp gửi hoặc vừa requeue khi đứt mạng
            for (const [secId, queued] of this.pendingUpdates.entries()) {
              if (queued.length > 0) {
                void this.flushSection(secId, false);
              }
            }
          } else if (msg.type === 'section_update' && msg.section_id) {
            const secId = msg.section_id as string;
            const ydoc = this.getOrCreateSectionDoc(secId, msg.draft_ver ?? 1);
            if (msg.update_b64) {
              const delta = base64ToUint8(msg.update_b64);
              if (delta.length > 0) {
                Y.applyUpdate(ydoc, delta, 'remote');
                this.hasYjsStateMap.set(secId, true);
              }
            }
            if (typeof msg.draft_ver === 'number') {
              this.draftVers.set(secId, msg.draft_ver);
              this.onDraftVersionChange?.(secId, msg.draft_ver);
            }
            if (typeof msg.content_html === 'string') {
              this.latestHtmlMap.set(secId, msg.content_html);
            }
            this.onRemoteSectionUpdate?.({
              sectionId: secId,
              draftVer: msg.draft_ver ?? this.getDraftVer(secId),
              contentHtml: msg.content_html || '',
              actorId: msg.actor_id,
              actorName: msg.actor_name,
              updatedAt: msg.updated_at,
              liveOnly: Boolean(msg.live_only),
            });
          } else if ((msg.type === 'sync_ack' || msg.type === 'checkpoint_saved') && msg.section_id) {
            if (typeof msg.seq_id === 'number') {
              this.inFlightUpdates.delete(msg.seq_id);
            }
            const secId = msg.section_id as string;
            const ydoc = this.getOrCreateSectionDoc(secId, msg.draft_ver ?? 1);
            if (msg.server_diff_b64) {
              const diff = base64ToUint8(msg.server_diff_b64);
              if (diff.length > 0) {
                Y.applyUpdate(ydoc, diff, 'remote');
              }
            }
            this.hasYjsStateMap.set(secId, true);
            if (typeof msg.draft_ver === 'number') {
              this.draftVers.set(secId, msg.draft_ver);
              this.onDraftVersionChange?.(secId, msg.draft_ver);
            }
            if (!this.pendingUpdates.has(secId)) {
              this.onSyncStateChange?.('saved', secId, msg.updated_at);
            }
          } else if (msg.type === 'error' && msg.section_id) {
            this.onSyncStateChange?.('error', msg.section_id as string);
          } else if (msg.type === 'presence' && msg.actor_id) {
            this.onPeerPresence?.({
              actorId: msg.actor_id,
              actorName: msg.actor_name || 'Đồng nghiệp',
              sectionId: msg.section_id ?? null,
              anchor: typeof msg.anchor === 'number' ? msg.anchor : null,
              head: typeof msg.head === 'number' ? msg.head : null,
            });
          }
        } catch {
          // Bỏ qua khung tin không phải JSON
        }
      };

      socket.onclose = (event) => {
        this.clearPongTimeout();
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.destroyed) {
          this.requeueInFlightUpdates();
          this.scheduleReconnect(event.code);
        }
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  public async flushSection(
    sectionId: string,
    createRevision = false,
    overrideHtml?: string,
    forceSendHtml = false
  ): Promise<{ draftVer: number; contentHtml: string; updatedAt: string } | null> {
    if (this.destroyed) return null;
    const prevTimer = this.syncTimers.get(sectionId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.syncTimers.delete(sectionId);
    }
    this.clearMaxWaitTimer(sectionId);
    if (createRevision) {
      this.dirtyForRevision.delete(sectionId);
      const revTimer = this.revisionTimers.get(sectionId);
      if (revTimer) {
        clearTimeout(revTimer);
        this.revisionTimers.delete(sectionId);
      }
    }
    const liveTimer = this.liveTimers.get(sectionId);
    if (liveTimer) {
      clearTimeout(liveTimer);
      this.liveTimers.delete(sectionId);
    }
    this.liveQueues.delete(sectionId);

    const ydoc = this.docs.get(sectionId);
    if (!ydoc) return null;

    const queued = this.pendingUpdates.get(sectionId) || [];
    this.pendingUpdates.delete(sectionId);

    const mergedUpdate =
      queued.length > 0
        ? Y.mergeUpdates(queued)
        : createRevision || forceSendHtml
          ? Y.encodeStateAsUpdate(ydoc)
          : null;

    if (!mergedUpdate && !createRevision && !forceSendHtml) return null;

    if (overrideHtml !== undefined) {
      this.latestHtmlMap.set(sectionId, overrideHtml);
    }
    const html = overrideHtml !== undefined ? overrideHtml : this.latestHtmlMap.get(sectionId);
    const updateB64 = mergedUpdate ? uint8ToBase64(mergedUpdate) : undefined;
    const stateVectorB64 = uint8ToBase64(Y.encodeStateVector(ydoc));
    const currentVer = this.getDraftVer(sectionId);

    if (!createRevision && this.ws && this.ws.readyState === WebSocket.OPEN) {
      const seqId = ++this.seqCounter;
      if (mergedUpdate) {
        this.inFlightUpdates.set(seqId, { sectionId, update: mergedUpdate, html });
      }
      try {
        this.ws.send(
          JSON.stringify({
            type: 'sync',
            seq_id: seqId,
            section_id: sectionId,
            draft_ver: currentVer,
            update_b64: updateB64,
            state_vector_b64: stateVectorB64,
            content_html: html,
            create_revision: false,
          })
        );
        return {
          draftVer: currentVer,
          contentHtml: html || '',
          updatedAt: new Date().toISOString(),
        };
      } catch {
        // Nếu ws.send lỗi ngay lúc đứt kết nối, hoàn trả delta và chuyển sang fallback HTTP
        this.inFlightUpdates.delete(seqId);
        if (mergedUpdate) {
          const rest = this.pendingUpdates.get(sectionId) || [];
          this.pendingUpdates.set(sectionId, [mergedUpdate, ...rest]);
        }
      }
    }

    // Chốt mốc lịch sử (createRevision=true) hoặc fallback HTTP khi WS chưa sẵn sàng
    try {
      const res = await sectionsApi.syncYjs(sectionId, {
        draft_ver: currentVer,
        update_b64: updateB64,
        state_vector_b64: stateVectorB64,
        content_html: html,
        create_revision: createRevision,
        force_resolve: true,
      });

      if (res.server_diff_b64) {
        const diff = base64ToUint8(res.server_diff_b64);
        if (diff.length > 0) {
          Y.applyUpdate(ydoc, diff, 'remote');
        }
      }
      this.hasYjsStateMap.set(sectionId, true);
      this.draftVers.set(sectionId, res.draft_ver);
      this.onDraftVersionChange?.(sectionId, res.draft_ver);
      this.onSyncStateChange?.('saved', sectionId, res.updated_at);
      return {
        draftVer: res.draft_ver,
        contentHtml: res.content_html || html || '',
        updatedAt: res.updated_at,
      };
    } catch (err) {
      if (mergedUpdate) {
        const rest = this.pendingUpdates.get(sectionId) || [];
        this.pendingUpdates.set(sectionId, [mergedUpdate, ...rest]);
      }
      this.onSyncStateChange?.('error', sectionId);
      if (createRevision) {
        throw err;
      }
      return null;
    }
  }

  public async flushAllPending(
    forceSendHtml = false,
    createRevisionIfDirty = false
  ): Promise<void> {
    if (this.destroyed) return;
    const dirtyIds = new Set<string>([
      ...this.pendingUpdates.keys(),
      ...this.syncTimers.keys(),
      ...this.maxWaitTimers.keys(),
      ...(createRevisionIfDirty ? this.dirtyForRevision : []),
    ]);
    for (const secId of dirtyIds) {
      const shouldRev = createRevisionIfDirty && this.dirtyForRevision.has(secId);
      await this.flushSection(secId, shouldRev, undefined, forceSendHtml);
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.clearPongTimeout();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.inFlightUpdates.clear();
    for (const timer of this.syncTimers.values()) {
      clearTimeout(timer);
    }
    this.syncTimers.clear();
    for (const timer of this.maxWaitTimers.values()) {
      clearTimeout(timer);
    }
    this.maxWaitTimers.clear();
    for (const timer of this.revisionTimers.values()) {
      clearTimeout(timer);
    }
    this.revisionTimers.clear();
    this.dirtyForRevision.clear();
    for (const timer of this.liveTimers.values()) {
      clearTimeout(timer);
    }
    this.liveTimers.clear();
    this.liveQueues.clear();
    for (const [secId, ydoc] of this.docs.entries()) {
      const listener = this.updateListeners.get(secId);
      if (listener) ydoc.off('update', listener);
      ydoc.destroy();
    }
    this.docs.clear();
    this.updateListeners.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignored
      }
      this.ws = null;
    }
  }
}

export interface SectionYjsProviderOptions {
  sectionId: string;
  ydoc: Y.Doc;
  initialDraftVer: number;
  collabToken: string;
  onDraftVersionChange?: (newVer: number, mergedFromStale: boolean) => void;
  onRemoteStateReady?: (hasYjsState: boolean, draftVer: number) => void;
  onSemanticConflict?: (conflict: VersionConflictData) => void;
}

/** Provider cấp đề mục đơn lẻ (giữ tương thích cho các màn hình chỉ mở 1 đề mục độc lập). */
export class SectionYjsProvider {
  private sectionId: string;
  private ydoc: Y.Doc;
  private draftVer: number;
  private collabToken: string;
  private ws: WebSocket | null = null;
  private destroyed = false;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingUpdates: Uint8Array[] = [];
  private onDraftVersionChange?: SectionYjsProviderOptions['onDraftVersionChange'];
  private onRemoteStateReady?: SectionYjsProviderOptions['onRemoteStateReady'];
  private onSemanticConflict?: SectionYjsProviderOptions['onSemanticConflict'];

  constructor(opts: SectionYjsProviderOptions) {
    this.sectionId = opts.sectionId;
    this.ydoc = opts.ydoc;
    this.draftVer = opts.initialDraftVer;
    this.collabToken = opts.collabToken;
    this.onDraftVersionChange = opts.onDraftVersionChange;
    this.onRemoteStateReady = opts.onRemoteStateReady;
    this.onSemanticConflict = opts.onSemanticConflict;

    this.ydoc.on('update', this.handleLocalUpdate);
    this.connect();
  }

  private handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
    if (this.destroyed || origin === 'remote') return;
    this.pendingUpdates.push(update);
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      void this.flushPending();
    }, 250);
  };

  private connect(): void {
    if (typeof window === 'undefined' || this.destroyed) return;
    try {
      const socket = new WebSocket(buildSectionWsUrl(this.sectionId, this.collabToken));
      this.ws = socket;
      socket.onmessage = (event) => {
        if (this.destroyed) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init') {
            if (msg.has_yjs_state && msg.yjs_update_b64) {
              Y.applyUpdate(this.ydoc, base64ToUint8(msg.yjs_update_b64), 'remote');
            }
            if (typeof msg.draft_ver === 'number') this.draftVer = msg.draft_ver;
            this.onRemoteStateReady?.(Boolean(msg.has_yjs_state), this.draftVer);
          } else if (msg.type === 'yjs_update' && msg.update_b64) {
            Y.applyUpdate(this.ydoc, base64ToUint8(msg.update_b64), 'remote');
            if (typeof msg.draft_ver === 'number') {
              this.draftVer = msg.draft_ver;
              this.onDraftVersionChange?.(this.draftVer, false);
            }
          } else if (msg.type === 'sync_ack') {
            if (msg.server_diff_b64) {
              const diff = base64ToUint8(msg.server_diff_b64);
              if (diff.length > 0) Y.applyUpdate(this.ydoc, diff, 'remote');
            }
            if (typeof msg.draft_ver === 'number') {
              this.draftVer = msg.draft_ver;
              this.onDraftVersionChange?.(this.draftVer, Boolean(msg.merged_from_stale_ver));
            }
          } else if (msg.type === 'error' && msg.error?.code === 'SEMANTIC_CONFLICT') {
            this.onSemanticConflict?.(msg.error as VersionConflictData);
          }
        } catch {
          // Ignored
        }
      };
    } catch {
      // Ignored
    }
  }

  public async flushPending(contentHtml?: string, createRevision = false, forceResolve = false): Promise<void> {
    if (this.destroyed) return;
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    const mergedUpdate =
      this.pendingUpdates.length > 0
        ? Y.mergeUpdates(this.pendingUpdates)
        : createRevision
          ? Y.encodeStateAsUpdate(this.ydoc)
          : null;
    this.pendingUpdates = [];
    if (!mergedUpdate) return;

    const updateB64 = uint8ToBase64(mergedUpdate);
    const stateVectorB64 = uint8ToBase64(Y.encodeStateVector(this.ydoc));

    if (!createRevision && !forceResolve && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'sync',
          draft_ver: this.draftVer,
          update_b64: updateB64,
          state_vector_b64: stateVectorB64,
          content_html: contentHtml,
          create_revision: false,
          force_resolve: false,
        })
      );
      return;
    }

    const res = await sectionsApi.syncYjs(
      this.sectionId,
      {
        draft_ver: this.draftVer,
        update_b64: updateB64,
        state_vector_b64: stateVectorB64,
        content_html: contentHtml,
        create_revision: createRevision,
        force_resolve: forceResolve,
      },
      { collabToken: this.collabToken, ifMatch: this.draftVer }
    );
    if (res.server_diff_b64) {
      const diff = base64ToUint8(res.server_diff_b64);
      if (diff.length > 0) Y.applyUpdate(this.ydoc, diff, 'remote');
    }
    this.draftVer = res.draft_ver;
    this.onDraftVersionChange?.(res.draft_ver, res.merged_from_stale_ver);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.ydoc.off('update', this.handleLocalUpdate);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignored
      }
      this.ws = null;
    }
  }
}
