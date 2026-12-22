import { ShinianStore } from "shinian-native";

export type AppearanceMode = "system" | "light" | "dark";
export type LightPaletteId = "print-light" | "newspaper-light";
export type DarkPaletteId = "milky-dark" | "kraft-dark" | "newspaper-dark";
export type EditorFontId = "wenkai" | "harmony" | "zhisong";
export type EditorFontSizeId = "sm" | "md" | "lg" | "xl";
export type EditorLineHeightId = "compact" | "normal" | "relaxed";
export type EditorParagraphSpacingId = "compact" | "normal" | "relaxed";
export type SortMode = "random" | "updated_desc" | "created_desc" | "title_asc";
export type SearchFilter = "all" | "clips" | "images";

export interface AppConfig {
  dataDir: string;
  appearance: AppearanceMode;
  lightPalette: LightPaletteId;
  darkPalette: DarkPaletteId;
  globalShortcut: string;
  closeToTray: boolean;
  floatPinDefault: boolean;
  editorFont: EditorFontId;
  editorFontSize: EditorFontSizeId;
  editorLineHeight: EditorLineHeightId;
  editorParagraphSpacing: EditorParagraphSpacingId;
  editorFirstLineIndent: boolean;
}

export interface Book {
  id: string;
  name: string;
  isSystem: boolean;
  sortOrder: number;
  noteCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface BookCounts {
  folderCount: number;
  noteCount: number;
}

export interface Folder {
  id: string;
  bookId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface FolderPreviewItem {
  kind: "folder" | "note";
  id: string;
  title: string;
  excerpt: string;
  updatedAt: number;
}

export interface FolderCard {
  id: string;
  bookId: string;
  parentId: string | null;
  name: string;
  itemCount: number;
  previews: FolderPreviewItem[];
  createdAt: number;
  updatedAt: number;
}

export interface Attachment {
  id: string;
  noteId: string;
  relPath: string;
  absPath: string;
  origName: string;
  mime: string;
  sha256: string;
  width: number;
  height: number;
  sizeBytes: number;
  sortOrder: number;
  createdAt: number;
}

export interface NoteSummary {
  id: string;
  bookId: string;
  bookName: string;
  folderId: string | null;
  title: string;
  excerpt: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  isStarred: boolean;
  attachmentCount: number;
  coverPath: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface NoteDetail {
  id: string;
  bookId: string;
  folderId: string | null;
  title: string;
  bodyJson: string;
  bodyMd: string;
  plainText: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
  isStarred: boolean;
  attachments: Attachment[];
  createdAt: number;
  updatedAt: number;
}

export interface CreateNoteInput {
  bookId: string;
  folderId: string | null;
  title: string;
  bodyJson: string;
  bodyMd: string;
  plainText: string;
  sourceUrl: string | null;
  sourceTitle: string | null;
}

export interface UpdateNoteInput {
  id: string;
  title?: string;
  bodyJson?: string;
  bodyMd?: string;
  plainText?: string;
  sourceUrl?: string | null;
  sourceTitle?: string | null;
  isStarred?: boolean;
}

export interface ExportResult {
  notesExported: number;
  attachmentsExported: number;
  targetDir: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  attachmentsImported: number;
}

function unwrap<T>(raw: string): T {
  const parsed = JSON.parse(raw) as { ok?: boolean; data?: T; error?: string };
  if (parsed.error) {
    throw new Error(parsed.error);
  }
  return parsed.data as T;
}

export class NativeStoreClient {
  private readonly raw: ShinianStore;

  private constructor(raw: ShinianStore) {
    this.raw = raw;
  }

  static openDefault(): NativeStoreClient {
    return new NativeStoreClient(ShinianStore.openDefault());
  }

  static openAt(dataDir: string): NativeStoreClient {
    return new NativeStoreClient(ShinianStore.openAt(dataDir));
  }

  static openTemp(): NativeStoreClient {
    return new NativeStoreClient(ShinianStore.openTemp());
  }

  getConfig(): AppConfig {
    return unwrap<AppConfig>(this.raw.getConfigJson());
  }

  updateConfig(patch: Partial<Omit<AppConfig, "dataDir">>): AppConfig {
    return unwrap<AppConfig>(this.raw.updateConfigJson(JSON.stringify(patch)));
  }

  switchDataDir(newDir: string, mode: "use_existing" | "migrate_copy"): AppConfig {
    return unwrap<AppConfig>(this.raw.switchDataDir(newDir, mode));
  }

  listBooks(): Book[] {
    return unwrap<Book[]>(this.raw.listBooksJson());
  }

  createBook(name: string): Book {
    return unwrap<Book>(this.raw.createBookJson(name));
  }

  renameBook(bookId: string, name: string): void {
    unwrap<boolean>(this.raw.renameBookJson(bookId, name));
  }

  reorderBooks(orderedIds: string[]): void {
    unwrap<boolean>(this.raw.reorderBooksJson(JSON.stringify(orderedIds)));
  }

  getBookCounts(bookId: string): BookCounts {
    return unwrap<BookCounts>(this.raw.getBookCountsJson(bookId));
  }

  deleteBook(bookId: string, mode: "move_to_global" | "cascade"): void {
    unwrap<boolean>(this.raw.deleteBookJson(bookId, mode));
  }

  createFolder(bookId: string, parentId: string | null, name: string): Folder {
    return unwrap<Folder>(this.raw.createFolderJson(bookId, parentId ?? "", name));
  }

  renameFolder(folderId: string, name: string): void {
    unwrap<boolean>(this.raw.renameFolderJson(folderId, name));
  }

  moveFolder(folderId: string, targetBookId: string, targetParentId: string | null): void {
    unwrap<boolean>(this.raw.moveFolderJson(folderId, targetBookId, targetParentId ?? ""));
  }

  getFolderCounts(folderId: string): BookCounts {
    return unwrap<BookCounts>(this.raw.getFolderCountsJson(folderId));
  }

  deleteFolder(folderId: string): void {
    unwrap<boolean>(this.raw.deleteFolderJson(folderId));
  }

  listAllFolders(bookId: string): Folder[] {
    return unwrap<Folder[]>(this.raw.listAllFoldersJson(bookId));
  }

  listFolderCards(bookId: string, parentId: string | null): FolderCard[] {
    return unwrap<FolderCard[]>(this.raw.listFolderCardsJson(bookId, parentId ?? ""));
  }

  getFolderBreadcrumbs(folderId: string): Folder[] {
    return unwrap<Folder[]>(this.raw.getFolderBreadcrumbsJson(folderId));
  }

  createNote(input: CreateNoteInput): NoteDetail {
    return unwrap<NoteDetail>(this.raw.createNoteJson(JSON.stringify(input)));
  }

  updateNote(input: UpdateNoteInput): NoteDetail {
    return unwrap<NoteDetail>(this.raw.updateNoteJson(JSON.stringify(input)));
  }

  moveNote(noteId: string, targetBookId: string, targetFolderId: string | null): void {
    unwrap<boolean>(this.raw.moveNoteJson(noteId, targetBookId, targetFolderId ?? ""));
  }

  deleteNote(noteId: string): void {
    unwrap<boolean>(this.raw.deleteNoteJson(noteId));
  }

  getNote(noteId: string): NoteDetail | null {
    return unwrap<NoteDetail | null>(this.raw.getNoteJson(noteId));
  }

  listNotes(bookId: string, folderId: string | null, sortBy: SortMode): NoteSummary[] {
    return unwrap<NoteSummary[]>(this.raw.listNotesJson(bookId, folderId ?? "", sortBy));
  }

  listMediaAndClips(): NoteSummary[] {
    return unwrap<NoteSummary[]>(this.raw.listMediaAndClipsJson());
  }

  countMediaAndClips(): number {
    return this.raw.countMediaAndClips();
  }

  searchNotes(query: string, bookId: string | null, filter: SearchFilter): NoteSummary[] {
    return unwrap<NoteSummary[]>(this.raw.searchNotesJson(query, bookId ?? "", filter));
  }

  addAttachmentBase64(
    noteId: string,
    origName: string,
    mime: string,
    dataBase64: string,
    width = 0,
    height = 0,
  ): Attachment {
    return unwrap<Attachment>(
      this.raw.addAttachmentBase64Json(noteId, origName, mime, dataBase64, width, height),
    );
  }

  addAttachmentFromFile(noteId: string, filePath: string, mime: string): Attachment {
    return unwrap<Attachment>(this.raw.addAttachmentFromFileJson(noteId, filePath, mime));
  }

  deleteAttachment(attId: string): void {
    unwrap<boolean>(this.raw.deleteAttachmentJson(attId));
  }

  exportMarkdown(exportDir: string, bookId: string | null): ExportResult {
    return unwrap<ExportResult>(this.raw.exportMarkdownJson(exportDir, bookId ?? ""));
  }

  importMarkdown(
    importDir: string,
    rootMode: "auto" | "library" | "single_book",
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    return unwrap<ImportResult>(
      this.raw.importMarkdownJson(importDir, rootMode, targetBookId ?? "", conflictMode),
    );
  }

  importPmpx(
    pmpxPath: string,
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    return unwrap<ImportResult>(
      this.raw.importPmpxJson(pmpxPath, targetBookId ?? "", conflictMode),
    );
  }

  importPmpxBase64(
    archiveBase64: string,
    targetBookId: string | null,
    conflictMode: "skip" | "duplicate_copy",
  ): ImportResult {
    return unwrap<ImportResult>(
      this.raw.importPmpxBase64Json(archiveBase64, targetBookId ?? "", conflictMode),
    );
  }

  registerNativeShortcut(shortcut: string): boolean {
    return this.raw.registerNativeShortcut(shortcut);
  }

  stopNativeShortcut(): void {
    this.raw.stopNativeShortcut();
  }

  waitNativeShortcutEvent(): Promise<boolean> {
    return this.raw.waitNativeShortcutEvent();
  }
}
