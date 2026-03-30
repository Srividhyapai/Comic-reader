import Dexie, { type Table } from 'dexie';

export interface Comic {
  id?: number;
  title: string;
  series?: string;
  volume?: string;
  issue?: number;
  format: 'cbz' | 'pdf' | 'cbr';
  filePath: string;
  thumbnail?: string;
  currentPage: number;
  totalPages: number;
  isRead: boolean;
  lastReadAt: number;
  addedAt: number;
  tags: string[];
  folderId?: number;
}

export interface Folder {
  id?: number;
  name: string;
  parentId?: number;
  addedAt: number;
}

export interface PageCache {
  id?: number;
  comicId: number;
  pageNumber: number;
  data: Blob;
}

export class ComicDatabase extends Dexie {
  comics!: Table<Comic>;
  folders!: Table<Folder>;
  pageCache!: Table<PageCache>;

  constructor() {
    super('ComicReaderDB');
    this.version(3).stores({
      comics: '++id, title, series, isRead, lastReadAt, folderId',
      folders: '++id, name, parentId',
      pageCache: '++id, [comicId+pageNumber]'
    });
  }
}

export const db = new ComicDatabase();
