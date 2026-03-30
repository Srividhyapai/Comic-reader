import { useState, useEffect } from 'react';
import { db, type Comic, type Folder } from './db';

export function useLibrary() {
  const [comics, setComics] = useState<Comic[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loading, setLoading] = useState(true);

  const loadComics = async () => {
    setLoading(true);
    const allComics = await db.comics.orderBy('lastReadAt').reverse().toArray();
    const allFolders = await db.folders.toArray();
    setComics(allComics);
    setFolders(allFolders);
    setLoading(false);
  };

  useEffect(() => {
    loadComics();
  }, []);

  const updateProgress = async (comicId: number, page: number) => {
    const comic = await db.comics.get(comicId);
    if (comic) {
      const progress = comic.totalPages > 1 ? page / (comic.totalPages - 1) : 1;
      const isRead = progress >= 0.99;
      
      await db.comics.update(comicId, {
        currentPage: page,
        isRead,
        lastReadAt: Date.now()
      });
      loadComics();
    }
  };

  const deleteComic = async (comicId: number) => {
    await db.comics.delete(comicId);
    await db.pageCache.where('comicId').equals(comicId).delete();
    loadComics();
  };

  const deleteFolder = async (folderId: number) => {
    // Delete all comics in this folder
    const comicsInFolder = await db.comics.where('folderId').equals(folderId).toArray();
    for (const comic of comicsInFolder) {
      if (comic.id) await deleteComic(comic.id);
    }
    
    // Recursively delete subfolders
    const subfolders = await db.folders.where('parentId').equals(folderId).toArray();
    for (const sub of subfolders) {
      if (sub.id) await deleteFolder(sub.id);
    }

    await db.folders.delete(folderId);
    loadComics();
  };

  const moveComicToFolder = async (comicId: number, folderId: number | null) => {
    await db.comics.update(comicId, { folderId: folderId || 0 });
    loadComics();
  };

  return { comics, folders, loading, loadComics, updateProgress, deleteComic, deleteFolder, moveComicToFolder };
}
