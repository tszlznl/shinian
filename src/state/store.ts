import { Clipboard, colorScheme, computed, signal } from "nsh";
import {
  NativeStoreClient,
  type AppConfig,
  type AppearanceMode,
  type Book,
  type BookCounts,
  type DarkPaletteId,
  type ExportResult,
  type Folder,
  type FolderCard,
  type ImportResult,
  type LightPaletteId,
  type NoteDetail,
  type NoteSummary,
  type SearchFilter,
  type SortMode,
} from "../services/nativeStore";
import { resolveTokens, type ColorTokens } from "../theme/tokens";

export type ActiveView =
  | { kind: "book"; bookId: string; folderId: string | null }
  | { kind: "media-clips" };

export type ViewMode = "grid" | "list";

export interface DraftAttachment {
  id: string;
  name: string;
  mime: string;
  dataBase64: string;
  filePath?: string;
}

export interface PromptDialogState {
  title: string;
  placeholder: string;
  initialValue: string;
  confirmLabel: string;
  onConfirm: (value: string) => void;
}

export interface DeleteBookDialogState {
  book: Book;
  counts: BookCounts;
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export interface MoveDialogState {
  kind: "note" | "folder";
  id: string;
  title: string;
  currentBookId: string;
  currentParentId: string | null;
}

export function createShinianStore(client: NativeStoreClient) {
  const config = signal<AppConfig>(client.getConfig());
  const activeView = signal<ActiveView>({ kind: "book", bookId: "global", folderId: null });
  const viewMode = signal<ViewMode>("grid");
  const sortBy = signal<SortMode>("random");
  const sessionShuffleSeed = signal<number>(((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1);

  function hashOrder(id: string, seed: number): number {
    let h = seed >>> 0;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }

  function applyNoteOrder(list: NoteSummary[]): NoteSummary[] {
    if (sortBy() !== "random") return list;
    const seed = sessionShuffleSeed();
    return [...list].sort((a, b) => hashOrder(a.id, seed) - hashOrder(b.id, seed));
  }

  function reshuffleNotes() {
    sessionShuffleSeed.set(((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1);
  }
  const lastSavedAt = signal<number>(Date.now());

  const books = signal<Book[]>([]);
  const mediaClipsCount = signal<number>(0);
  const folderCards = signal<FolderCard[]>([]);
  const breadcrumbs = signal<Folder[]>([]);
  const notes = signal<NoteSummary[]>([]);

  const selectedNoteId = signal<string | null>(null);
  const selectedNote = signal<NoteDetail | null>(null);
  const drawerExpanded = signal<boolean>(false);
  const sidebarWidth = signal<number>(188);
  const drawerWidth = signal<number>(448);
  const boardWidth = signal<number>(800);

  const searchOpen = signal<boolean>(false);
  const settingsOpen = signal<boolean>(false);
  const floatOpen = signal<boolean>(false);
  const floatPinned = signal<boolean>(config().floatPinDefault);
  const shortcutRegistered = signal<boolean | null>(null);

  const promptDialog = signal<PromptDialogState | null>(null);
  const deleteBookDialog = signal<DeleteBookDialogState | null>(null);
  const confirmDialog = signal<ConfirmDialogState | null>(null);
  const moveDialog = signal<MoveDialogState | null>(null);
  const lightboxPath = signal<string | null>(null);
  const toastMessage = signal<string | null>(null);

  const history = signal<ActiveView[]>([{ kind: "book", bookId: "global", folderId: null }]);
  const historyIndex = signal<number>(0);

  let drawerFlushFn: (() => void) | null = null;
  function registerDrawerFlush(fn: (() => void) | null) {
    drawerFlushFn = fn;
  }
  function flushDrawer() {
    drawerFlushFn?.();
  }

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  function showToast(msg: string) {
    toastMessage.set(msg);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastMessage.set(null), 2600);
  }

  const isDark = computed<boolean>(() => {
    const a = config().appearance;
    return a === "dark" || (a === "system" && colorScheme() === "dark");
  });

  const tokens = computed<ColorTokens>(() => {
    const c = config();
    return resolveTokens(c.appearance, c.lightPalette, c.darkPalette, colorScheme() === "dark");
  });

  const currentBook = computed<Book | null>(() => {
    const view = activeView();
    const bid = view.kind === "book" ? view.bookId : "global";
    return books().find((b) => b.id === bid) ?? books()[0] ?? null;
  });

  function refreshAll() {
    books.set(client.listBooks());
    mediaClipsCount.set(client.countMediaAndClips());
    const view = activeView();
    if (view.kind === "media-clips") {
      folderCards.set([]);
      breadcrumbs.set([]);
      notes.set(applyNoteOrder(client.listMediaAndClips()));
    } else {
      folderCards.set(client.listFolderCards(view.bookId, view.folderId));
      breadcrumbs.set(view.folderId ? client.getFolderBreadcrumbs(view.folderId) : []);
      const nativeSort = sortBy() === "random" ? "updated_desc" : sortBy();
      notes.set(applyNoteOrder(client.listNotes(view.bookId, view.folderId, nativeSort)));
    }
    const selId = selectedNoteId();
    if (selId) {
      const fresh = client.getNote(selId);
      selectedNote.set(fresh);
      if (!fresh) selectedNoteId.set(null);
    }
  }

  function navigateTo(next: ActiveView, recordHistory = true) {
    activeView.set(next);
    if (recordHistory) {
      const idx = historyIndex();
      const sliced = history().slice(0, idx + 1);
      sliced.push(next);
      history.set(sliced);
      historyIndex.set(sliced.length - 1);
    }
    refreshAll();
  }

  function goBack() {
    const idx = historyIndex();
    if (idx <= 0) return;
    const nextIdx = idx - 1;
    historyIndex.set(nextIdx);
    activeView.set(history()[nextIdx]);
    refreshAll();
  }

  function goForward() {
    const idx = historyIndex();
    const hist = history();
    if (idx >= hist.length - 1) return;
    const nextIdx = idx + 1;
    historyIndex.set(nextIdx);
    activeView.set(hist[nextIdx]);
    refreshAll();
  }

  function markSaved() {
    lastSavedAt.set(Date.now());
  }

  function createBook(name: string) {
    const created = client.createBook(name);
    markSaved();
    navigateTo({ kind: "book", bookId: created.id, folderId: null });
    showToast(`已创建书目「${created.name}」`);
    return created;
  }

  function renameBook(bookId: string, name: string) {
    client.renameBook(bookId, name);
    markSaved();
    refreshAll();
  }

  function moveBookOrder(bookId: string, delta: -1 | 1) {
    const userBooks = books().filter((b) => !b.isSystem);
    const idx = userBooks.findIndex((b) => b.id === bookId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= userBooks.length) return;
    const ids = userBooks.map((b) => b.id);
    const [item] = ids.splice(idx, 1);
    ids.splice(target, 0, item);
    client.reorderBooks(ids);
    markSaved();
    refreshAll();
  }

  function requestDeleteBook(book: Book) {
    if (book.isSystem) return;
    const counts = client.getBookCounts(book.id);
    deleteBookDialog.set({ book, counts });
  }

  function confirmDeleteBook(mode: "move_to_global" | "cascade") {
    const state = deleteBookDialog();
    if (!state) return;
    const deletedId = state.book.id;
    client.deleteBook(deletedId, mode);
    deleteBookDialog.set(null);

    // Purge deleted book entries from navigation history so Back/Forward never lands on a deleted bookId.
    const filteredHistory = history().filter(
      (v) => !(v.kind === "book" && v.bookId === deletedId),
    );
    const safeHistory: ActiveView[] =
      filteredHistory.length > 0
        ? filteredHistory
        : [{ kind: "book", bookId: "global", folderId: null }];
    history.set(safeHistory);
    historyIndex.set(Math.min(historyIndex(), safeHistory.length - 1));

    const view = activeView();
    if (view.kind === "book" && view.bookId === deletedId) {
      navigateTo({ kind: "book", bookId: "global", folderId: null });
    } else {
      refreshAll();
    }
    markSaved();
    showToast(
      mode === "move_to_global"
        ? `已删除书目「${state.book.name}」，灵感已移入全局灵感`
        : `已彻底删除书目「${state.book.name}」`,
    );
  }

  function createFolder(name: string) {
    const view = activeView();
    if (view.kind !== "book") return;
    client.createFolder(view.bookId, view.folderId, name);
    markSaved();
    refreshAll();
    showToast(`已新建文件夹「${name}」`);
  }

  function renameFolder(folderId: string, name: string) {
    client.renameFolder(folderId, name);
    markSaved();
    refreshAll();
  }

  function requestDeleteFolder(folder: FolderCard) {
    const counts = client.getFolderCounts(folder.id);
    const detail =
      counts.folderCount > 0 || counts.noteCount > 0
        ? `该文件夹包含 ${counts.folderCount} 个子文件夹与 ${counts.noteCount} 条灵感，删除后不可恢复。`
        : "确认删除这个空文件夹吗？";
    confirmDialog.set({
      title: `删除文件夹「${folder.name}」`,
      message: detail,
      confirmLabel: "确认删除",
      destructive: true,
      onConfirm: () => {
        client.deleteFolder(folder.id);
        confirmDialog.set(null);
        markSaved();
        refreshAll();
        showToast(`已删除文件夹「${folder.name}」`);
      },
    });
  }

  function createQuickNote(opts: {
    bookId?: string;
    folderId?: string | null;
    title?: string;
    bodyJson?: string;
    bodyMd: string;
    plainText: string;
    sourceUrl?: string | null;
    sourceTitle?: string | null;
    draftAttachments?: DraftAttachment[];
  }): NoteDetail | null {
    const view = activeView();
    const targetBookId = opts.bookId ?? (view.kind === "book" ? view.bookId : "global");
    const targetFolderId =
      opts.folderId !== undefined ? opts.folderId : view.kind === "book" ? view.folderId : null;

    const cleanPlain = opts.plainText.trim();
    const hasAtts = (opts.draftAttachments?.length ?? 0) > 0;
    if (!cleanPlain && !opts.title?.trim() && !hasAtts) {
      return null;
    }

    const note = client.createNote({
      bookId: targetBookId,
      folderId: targetFolderId,
      title: opts.title?.trim() || "",
      bodyJson: opts.bodyJson || "{}",
      bodyMd: opts.bodyMd,
      plainText: cleanPlain,
      sourceUrl: opts.sourceUrl?.trim() || null,
      sourceTitle: opts.sourceTitle?.trim() || null,
    });

    if (opts.draftAttachments && opts.draftAttachments.length > 0) {
      for (const att of opts.draftAttachments) {
        if (att.filePath) {
          client.addAttachmentFromFile(note.id, att.filePath, att.mime);
        } else {
          client.addAttachmentBase64(note.id, att.name, att.mime, att.dataBase64);
        }
      }
    }

    markSaved();
    refreshAll();
    return client.getNote(note.id);
  }

  function openNoteDrawer(noteId: string) {
    selectedNoteId.set(noteId);
    selectedNote.set(client.getNote(noteId));
  }

  function closeNoteDrawer() {
    flushDrawer();
    selectedNoteId.set(null);
    selectedNote.set(null);
    drawerExpanded.set(false);
  }

  function saveNoteUpdate(patch: {
    id: string;
    title?: string;
    bodyJson?: string;
    bodyMd?: string;
    plainText?: string;
    sourceUrl?: string | null;
    sourceTitle?: string | null;
    isStarred?: boolean;
  }) {
    const updated = client.updateNote(patch);
    if (selectedNoteId() === updated.id) {
      selectedNote.set(updated);
    }
    markSaved();
    refreshAll();
  }

  function addNoteAttachmentBase64(noteId: string, name: string, mime: string, base64: string) {
    try {
      client.addAttachmentBase64(noteId, name, mime, base64);
      markSaved();
      refreshAll();
      showToast(`已保存图片附件 ${name}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "图片保存失败");
    }
  }

  function addNoteAttachmentFile(noteId: string, filePath: string, mime: string) {
    try {
      client.addAttachmentFromFile(noteId, filePath, mime);
      markSaved();
      refreshAll();
      showToast("已添加本地图片附件");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "图片添加失败");
    }
  }

  function deleteNoteAttachment(attId: string) {
    client.deleteAttachment(attId);
    markSaved();
    refreshAll();
  }

  function requestDeleteNote(noteId: string, title: string) {
    confirmDialog.set({
      title: "删除灵感",
      message: `确认永久删除「${title || "无标题灵感"}」及其独有图片附件吗？`,
      confirmLabel: "删除",
      destructive: true,
      onConfirm: () => {
        client.deleteNote(noteId);
        if (selectedNoteId() === noteId) closeNoteDrawer();
        confirmDialog.set(null);
        markSaved();
        refreshAll();
        showToast("已删除灵感");
      },
    });
  }

  function executeMove(targetBookId: string, targetFolderId: string | null) {
    const m = moveDialog();
    if (!m) return;
    try {
      if (m.kind === "note") {
        client.moveNote(m.id, targetBookId, targetFolderId);
      } else {
        client.moveFolder(m.id, targetBookId, targetFolderId);
      }
      moveDialog.set(null);
      markSaved();
      refreshAll();
      showToast("已移动完成");
    } catch (e) {
      showToast(e instanceof Error ? e.message : "移动失败");
    }
  }

  function updateConfig(patch: Partial<Omit<AppConfig, "dataDir">>) {
    const next = client.updateConfig(patch);
    config.set(next);
    if (patch.floatPinDefault !== undefined) {
      floatPinned.set(patch.floatPinDefault);
    }
  }

  function toggleAppearance() {
    const next: AppearanceMode = isDark() ? "light" : "dark";
    updateConfig({ appearance: next });
  }

  function switchDataDir(newDir: string, mode: "use_existing" | "migrate_copy"): string | null {
    try {
      const next = client.switchDataDir(newDir, mode);
      config.set(next);
      closeNoteDrawer();
      navigateTo({ kind: "book", bookId: "global", folderId: null }, false);
      showToast("已切换数据目录");
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  function exportMarkdown(dir: string, bookId: string | null): ExportResult {
    const res = client.exportMarkdown(dir, bookId);
    showToast(`已导出 ${res.notesExported} 条灵感与 ${res.attachmentsExported} 张图片`);
    return res;
  }

  function importMarkdown(
    dir: string,
    rootMode: "auto" | "library" | "single_book",
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    const res = client.importMarkdown(dir, rootMode, targetBookId, conflictMode);
    markSaved();
    refreshAll();
    showToast(`导入 ${res.imported} 条，跳过重复 ${res.skipped} 条`);
    return res;
  }

  function importPmpx(
    pmpxPath: string,
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    const res = client.importPmpx(pmpxPath, targetBookId, conflictMode);
    markSaved();
    refreshAll();
    showToast(`导入 ${res.imported} 条，跳过重复 ${res.skipped} 条`);
    return res;
  }

  function importPmpxBase64(
    archiveBase64: string,
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    const res = client.importPmpxBase64(archiveBase64, targetBookId, conflictMode);
    markSaved();
    refreshAll();
    showToast(`导入 ${res.imported} 条，跳过重复 ${res.skipped} 条`);
    return res;
  }

  function searchNotes(query: string, bookId: string | null, filter: SearchFilter): NoteSummary[] {
    return client.searchNotes(query, bookId, filter);
  }

  function listAllFolders(bookId: string): Folder[] {
    return client.listAllFolders(bookId);
  }

  function buildFolderPath(bookId: string, folderId: string | null): string {
    const bookName = books().find((b) => b.id === bookId)?.name ?? bookId;
    if (!folderId) return bookName;
    const all = client.listAllFolders(bookId);
    const byId = new Map<string, Folder>(all.map((f) => [f.id, f]));
    const parts: string[] = [];
    let cur: string | null = folderId;
    for (let i = 0; i < 32 && cur; i++) {
      const f = byId.get(cur);
      if (!f) break;
      parts.unshift(f.name);
      cur = f.parentId;
    }
    return parts.length > 0 ? `${bookName} > ${parts.join(" > ")}` : bookName;
  }

  async function copyNoteForAi(noteId: string): Promise<void> {
    const detail = client.getNote(noteId);
    if (!detail) return;
    const path = buildFolderPath(detail.bookId, detail.folderId);
    const body = (detail.bodyMd || detail.plainText || "").trim();
    const lines = [`> 位置：${path}`];
    if (detail.sourceUrl) lines.push(`> 来源：${detail.sourceUrl}`);
    lines.push("", body);
    await Clipboard.writeText(lines.join("\n"));
    showToast("已复制给 AI");
  }

  async function copyFolderForAi(bookId: string, folderId: string): Promise<void> {
    const path = buildFolderPath(bookId, folderId);
    const items = client.listNotes(bookId, folderId, "updated_desc");
    const sections: string[] = [`# ${path}`];
    for (const item of items) {
      const detail = client.getNote(item.id);
      if (!detail) continue;
      const body = (detail.bodyMd || detail.plainText || "").trim();
      if (body) sections.push(body);
    }
    await Clipboard.writeText(sections.join("\n\n---\n\n"));
    showToast(`已复制 ${items.length} 条给 AI`);
  }

  function registerNativeShortcut(shortcut: string): boolean {
    return client.registerNativeShortcut(shortcut);
  }

  function stopNativeShortcut(): void {
    client.stopNativeShortcut();
  }

  function waitNativeShortcutEvent(): Promise<boolean> {
    return client.waitNativeShortcutEvent();
  }

  function jumpToSearchResult(hit: NoteSummary) {
    searchOpen.set(false);
    navigateTo({ kind: "book", bookId: hit.bookId, folderId: hit.folderId });
    openNoteDrawer(hit.id);
  }

  // Initial hydrate
  refreshAll();

  return {
    config,
    activeView,
    viewMode,
    sortBy,
    reshuffleNotes,
    lastSavedAt,
    books,
    mediaClipsCount,
    folderCards,
    breadcrumbs,
    notes,
    selectedNoteId,
    selectedNote,
    drawerExpanded,
    sidebarWidth,
    drawerWidth,
    boardWidth,
    searchOpen,
    settingsOpen,
    floatOpen,
    floatPinned,
    shortcutRegistered,
    promptDialog,
    deleteBookDialog,
    confirmDialog,
    moveDialog,
    lightboxPath,
    toastMessage,
    historyIndex,
    history,
    isDark,
    tokens,
    currentBook,
    showToast,
    refreshAll,
    navigateTo,
    goBack,
    goForward,
    createBook,
    renameBook,
    moveBookOrder,
    requestDeleteBook,
    confirmDeleteBook,
    createFolder,
    renameFolder,
    requestDeleteFolder,
    createQuickNote,
    openNoteDrawer,
    closeNoteDrawer,
    registerDrawerFlush,
    flushDrawer,
    saveNoteUpdate,
    addNoteAttachmentBase64,
    addNoteAttachmentFile,
    deleteNoteAttachment,
    requestDeleteNote,
    executeMove,
    updateConfig,
    toggleAppearance,
    switchDataDir,
    exportMarkdown,
    importMarkdown,
    importPmpx,
    importPmpxBase64,
    searchNotes,
    listAllFolders,
    copyNoteForAi,
    copyFolderForAi,
    registerNativeShortcut,
    stopNativeShortcut,
    waitNativeShortcutEvent,
    jumpToSearchResult,
  };
}

export type ShinianStoreState = ReturnType<typeof createShinianStore>;
