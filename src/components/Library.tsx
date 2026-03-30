import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Search, Library as LibraryIcon, Settings as SettingsIcon, BookOpen, MoreVertical, Trash2, Clock, Upload, Sun, Moon, Palette, Folder, FolderPlus, ChevronRight, ArrowLeft } from 'lucide-react';
import { useLibrary } from '../lib/useLibrary';
import { LibraryService } from '../lib/LibraryService';
import { db, type Comic, type Folder as FolderType } from '../lib/db';
import { Reader } from './Reader';
import { cn } from '../lib/utils';

interface LibraryProps {
  onThemeChange: (theme: string) => void;
  currentTheme: string;
}

export const Library: React.FC<LibraryProps> = ({ onThemeChange, currentTheme }) => {
  const { comics, folders, loading, loadComics, updateProgress, deleteComic, deleteFolder, moveComicToFolder } = useLibrary();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedComic, setSelectedComic] = useState<{ comic: Comic; file: File } | null>(null);
  const [importing, setImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [currentView, setCurrentView] = useState<'library' | 'recent' | 'settings'>('library');
  const [libraryTab, setLibraryTab] = useState<'all' | 'reading' | 'read'>('all');
  const [taggingComicId, setTaggingComicId] = useState<number | null>(null);
  const [newTag, setNewTag] = useState('');
  const [currentFolderId, setCurrentFolderId] = useState<number | null>(null);
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const openFileInputRef = useRef<HTMLInputElement>(null);
  const sessionFiles = useRef<Map<number, File>>(new Map());
  const [pendingComic, setPendingComic] = useState<Comic | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<FolderType | null>(null);

  const filteredComics = comics.filter(c => {
    const matchesSearch = c.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      c.series?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.tags?.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()));
    
    if (searchQuery) return matchesSearch;

    let matchesTab = true;
    if (libraryTab === 'reading') {
      matchesTab = c.currentPage > 0 && !c.isRead;
    } else if (libraryTab === 'read') {
      matchesTab = c.isRead;
    }
    
    return matchesSearch && matchesTab && (c.folderId || 0) === (currentFolderId || 0);
  });

  const currentFolders = folders.filter(f => (f.parentId || 0) === (currentFolderId || 0));
  const parentFolder = currentFolderId ? folders.find(f => f.id === currentFolderId) : null;

  const handleAddTag = async () => {
    if (taggingComicId && newTag.trim()) {
      const comic = comics.find(c => c.id === taggingComicId);
      if (comic) {
        const updatedTags = [...(comic.tags || []), newTag.trim()];
        await db.comics.update(taggingComicId, { tags: updatedTags });
        await loadComics();
        setTaggingComicId(null);
        setNewTag('');
      }
    }
  };

  const processFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    setImporting(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i] as File & { webkitRelativePath?: string };
        
        // Skip system files and common non-comic files
        const name = file.name.toLowerCase();
        if (
          name.startsWith('.') || 
          name === 'thumbs.db' || 
          name === '.ds_store' ||
          name.endsWith('.txt') ||
          name.endsWith('.url') ||
          name.endsWith('.lnk')
        ) {
          continue;
        }

        // Only attempt to import supported formats
        const isSupported = 
          name.endsWith('.cbz') || 
          name.endsWith('.pdf') || 
          name.endsWith('.cbr') || 
          name.endsWith('.rar') ||
          name.endsWith('.zip');

        if (!isSupported) {
          continue;
        }

        try {
          let folderId = currentFolderId || 0;
          
          if (file.webkitRelativePath) {
            const parts = file.webkitRelativePath.split('/');
            if (parts.length > 1) {
              let currentParentId = currentFolderId || 0;
              for (let j = 0; j < parts.length - 1; j++) {
                currentParentId = await LibraryService.getOrCreateFolder(parts[j], currentParentId);
              }
              folderId = currentParentId;
            }
          }

          const comic = await LibraryService.importFile(file, folderId || undefined);
          if (comic.id) {
            sessionFiles.current.set(comic.id, file);
          }
        } catch (err) {
          console.error("Import failed for file:", file.name, err);
        }
      }
      await loadComics();
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const handleCreateFolder = async () => {
    if (newFolderName.trim()) {
      await LibraryService.getOrCreateFolder(newFolderName.trim(), currentFolderId || 0);
      await loadComics();
      setNewFolderName('');
      setShowNewFolderModal(false);
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) processFiles(e.target.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleComicDragStart = (e: React.DragEvent, comicId: number) => {
    e.dataTransfer.setData('comicId', comicId.toString());
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleFolderDrop = async (e: React.DragEvent, folderId: number | null) => {
    e.preventDefault();
    e.stopPropagation();
    const comicId = e.dataTransfer.getData('comicId');
    if (comicId) {
      await moveComicToFolder(parseInt(comicId), folderId);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files) processFiles(e.dataTransfer.files);
  };

  const openComic = async (comic: Comic) => {
    if (!comic.id) return;
    
    const existingFile = sessionFiles.current.get(comic.id);
    if (existingFile) {
      setSelectedComic({ comic, file: existingFile });
      return;
    }

    // Fallback to file picker if file not in session memory
    setPendingComic(comic);
    openFileInputRef.current?.click();
  };

  const handleOpenFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && pendingComic && pendingComic.id) {
      sessionFiles.current.set(pendingComic.id, file);
      setSelectedComic({ comic: pendingComic, file });
      setPendingComic(null);
    }
    if (openFileInputRef.current) openFileInputRef.current.value = '';
  };

  return (
    <div 
      className="min-h-screen bg-background text-foreground pb-20 relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag Overlay */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-primary/20 backdrop-blur-md flex items-center justify-center border-4 border-dashed border-primary m-4 rounded-3xl pointer-events-none"
          >
            <div className="bg-background/90 p-8 rounded-2xl shadow-2xl flex flex-col items-center gap-4 scale-110">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center text-primary animate-bounce">
                <Upload size={32} />
              </div>
              <h2 className="text-2xl font-bold tracking-tight">Drop to Import</h2>
              <p className="text-muted-foreground">CBZ, CBR, RAR, or PDF files</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Header */}
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-xl border-b border-border px-4 py-4 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold tracking-tight capitalize">{currentView}</h1>
          {currentView === 'library' && (
            <div className="flex gap-2">
              <button 
                onClick={() => setShowNewFolderModal(true)}
                className="p-2 bg-muted text-muted-foreground rounded-full shadow hover:scale-105 transition-transform"
                title="New Folder"
              >
                <FolderPlus size={20} />
              </button>
              <button 
                onClick={() => folderInputRef.current?.click()}
                className="p-2 bg-muted text-muted-foreground rounded-full shadow hover:scale-105 transition-transform"
                title="Upload Folder"
              >
                <Upload size={20} />
              </button>
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="p-2 bg-primary text-primary-foreground rounded-full shadow-lg hover:scale-105 transition-transform"
                title="Import Comics"
              >
                <Plus size={24} />
              </button>
            </div>
          )}
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileImport} 
            multiple 
            accept=".cbz,.pdf,.cbr,.rar" 
            className="hidden" 
          />
          <input 
            type="file" 
            ref={folderInputRef} 
            onChange={handleFileImport} 
            multiple 
            // @ts-ignore
            webkitdirectory="true"
            // @ts-ignore
            directory="true"
            className="hidden" 
          />
          <input 
            type="file" 
            ref={openFileInputRef} 
            onChange={handleOpenFileChange} 
            accept=".cbz,.pdf,.cbr,.rar" 
            className="hidden" 
          />
        </div>

        {currentView === 'library' && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
            <input 
              type="text" 
              placeholder="Search comics, series, tags..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-muted/50 border-none rounded-xl py-2.5 pl-10 pr-4 focus:ring-2 focus:ring-primary transition-all outline-none"
            />
          </div>
        )}
      </header>

      <main className="p-4">
        {currentView === 'library' && (
          <>
            {/* Breadcrumbs / Navigation */}
            {(currentFolderId || searchQuery) && (
              <div className="flex items-center gap-2 mb-6 overflow-x-auto no-scrollbar py-1">
                <button 
                  onClick={() => {
                    setCurrentFolderId(null);
                    setSearchQuery('');
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleFolderDrop(e, null)}
                  className={cn(
                    "flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap",
                    !currentFolderId && !searchQuery ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
                  )}
                >
                  <LibraryIcon size={14} />
                  Root
                </button>
                
                {currentFolderId && !searchQuery && (
                  <>
                    <ChevronRight size={14} className="text-muted-foreground flex-shrink-0" />
                    <button 
                      onClick={() => {
                        const parent = folders.find(f => f.id === currentFolderId);
                        if (parent) setCurrentFolderId(parent.parentId || null);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        const parent = folders.find(f => f.id === currentFolderId);
                        handleFolderDrop(e, parent?.parentId || null);
                      }}
                      className="p-1.5 bg-muted text-muted-foreground rounded-full hover:bg-muted/80 transition-colors"
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <span className="px-3 py-1.5 bg-primary text-primary-foreground rounded-full text-sm font-medium whitespace-nowrap">
                      {parentFolder?.name}
                    </span>
                  </>
                )}
                
                {searchQuery && (
                  <>
                    <ChevronRight size={14} className="text-muted-foreground flex-shrink-0" />
                    <span className="px-3 py-1.5 bg-primary/10 text-primary rounded-full text-sm font-medium whitespace-nowrap">
                      Search: {searchQuery}
                    </span>
                  </>
                )}
              </div>
            )}

            {!currentFolderId && !searchQuery && libraryTab === 'all' && comics.some(c => {
              return c.currentPage > 0 && !c.isRead;
            }) && (
              <section className="mb-8">
                <div className="flex items-center gap-2 mb-4">
                  <Clock size={18} className="text-primary" />
                  <h2 className="text-lg font-semibold">Continue Reading</h2>
                </div>
                <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                  {comics.filter(c => {
                    return c.currentPage > 0 && !c.isRead;
                  }).map(comic => (
                    <motion.div 
                      key={comic.id}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => openComic(comic)}
                      className="flex-shrink-0 w-40 group cursor-pointer"
                    >
                      <div className="aspect-[2/3] rounded-lg overflow-hidden bg-muted relative shadow-md group-hover:shadow-xl transition-all">
                        {comic.thumbnail ? (
                          <img src={comic.thumbnail} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            <BookOpen size={32} />
                          </div>
                        )}
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                          <div 
                            className="h-full bg-primary" 
                            style={{ width: `${(comic.currentPage / comic.totalPages) * 100}%` }}
                          />
                        </div>
                      </div>
                      <h3 className="mt-2 text-sm font-medium truncate">{comic.title}</h3>
                    </motion.div>
                  ))}
                </div>
              </section>
            )}

            {/* All Comics Grid */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold">
                  {searchQuery ? 'Search Results' : parentFolder ? parentFolder.name : 'All Comics'}
                </h2>
                {!searchQuery && (
                  <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                    {currentFolders.length} Folders • {filteredComics.length} Comics
                  </span>
                )}
              </div>

              {/* Tabs */}
              {!searchQuery && (
                <div className="flex items-center gap-2 mb-6 overflow-x-auto no-scrollbar pb-2">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'reading', label: 'Currently Reading' },
                    { id: 'read', label: 'Read' }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setLibraryTab(tab.id as any)}
                      className={cn(
                        "px-4 py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap",
                        libraryTab === tab.id 
                          ? "bg-primary text-primary-foreground shadow-md" 
                          : "bg-muted text-muted-foreground hover:bg-muted/80"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {[1, 2, 3, 4, 5, 6].map(i => (
                    <div key={i} className="aspect-[2/3] rounded-lg bg-muted animate-pulse" />
                  ))}
                </div>
              ) : (currentFolders.length === 0 && filteredComics.length === 0) ? (
                <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                  <div className="w-20 h-20 bg-muted rounded-full flex items-center justify-center mb-6">
                    <BookOpen size={40} className="opacity-20" />
                  </div>
                  <h3 className="text-xl font-semibold text-foreground mb-2">
                    {searchQuery ? 'No results found' : 'This folder is empty'}
                  </h3>
                  <p className="text-center max-w-[250px] mb-8">
                    {searchQuery ? 'Try a different search term or check your spelling.' : 'Import comics or create subfolders to organize your library.'}
                  </p>
                  {!searchQuery && (
                    <div className="flex gap-3">
                      <button 
                        onClick={() => setShowNewFolderModal(true)}
                        className="bg-muted text-foreground px-6 py-3 rounded-xl font-semibold hover:bg-muted/80 transition-all"
                      >
                        New Folder
                      </button>
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="bg-primary text-primary-foreground px-6 py-3 rounded-xl font-semibold shadow-lg hover:scale-105 transition-all"
                      >
                        Import Comics
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                  {/* Folders */}
                  {!searchQuery && currentFolders.map(folder => (
                    <motion.div
                      key={`folder-${folder.id}`}
                      layout
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      whileTap={{ scale: 0.96 }}
                      className="group cursor-pointer"
                      onClick={() => setCurrentFolderId(folder.id!)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleFolderDrop(e, folder.id!)}
                    >
                      <div className="aspect-[2/3] rounded-xl overflow-hidden bg-muted relative shadow-sm group-hover:shadow-xl transition-all duration-300 ring-1 ring-white/5 flex flex-col items-center justify-center gap-3">
                        <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center text-primary group-hover:scale-110 transition-transform duration-300">
                          <Folder size={32} fill="currentColor" fillOpacity={0.2} />
                        </div>
                        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setFolderToDelete(folder);
                            }}
                            className="p-1.5 bg-destructive/10 text-destructive rounded-lg hover:bg-destructive hover:text-white transition-all"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <h3 className="mt-3 text-sm font-bold truncate px-1 group-hover:text-primary transition-colors">{folder.name}</h3>
                      <p className="text-[10px] text-muted-foreground px-1 uppercase tracking-tighter font-bold opacity-60">
                        {comics.filter(c => c.folderId === folder.id).length} Items
                      </p>
                    </motion.div>
                  ))}

                  {/* Comics */}
                  {filteredComics.map(comic => (
                    <motion.div 
                      key={comic.id}
                      layout
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileTap={{ scale: 0.96 }}
                      className="group cursor-pointer"
                      onClick={() => openComic(comic)}
                      draggable
                      onDragStart={(e) => handleComicDragStart(e, comic.id!)}
                    >
                      <div className="aspect-[2/3] rounded-xl overflow-hidden bg-muted relative shadow-sm group-hover:shadow-2xl transition-all duration-300 ring-1 ring-white/5">
                        {comic.thumbnail ? (
                          <img src={comic.thumbnail} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            <BookOpen size={32} />
                          </div>
                        )}
                        
                        {/* Progress Overlay */}
                        {comic.currentPage > 0 && (
                          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/40 backdrop-blur-sm">
                            <div 
                              className="h-full bg-primary shadow-[0_0_10px_rgba(59,130,246,0.5)]" 
                              style={{ width: `${Math.min(100, (comic.totalPages > 1 ? (comic.currentPage / (comic.totalPages - 1)) : 1) * 100)}%` }}
                            />
                          </div>
                        )}

                        {(comic.isRead || (comic.totalPages > 1 ? (comic.currentPage / (comic.totalPages - 1)) : 1) >= 0.99) && (
                          <div className="absolute top-0 right-0 w-16 h-16 pointer-events-none overflow-hidden z-10">
                            <div className="absolute top-3 -right-6 w-24 bg-green-500 text-white text-[9px] font-black py-1 transform rotate-45 text-center shadow-lg uppercase tracking-widest border-y border-white/20">
                              Read
                            </div>
                          </div>
                        )}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                        
                        <div className="absolute top-3 left-3 flex gap-2 opacity-0 group-hover:opacity-100 transition-all duration-300">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteComic(comic.id!);
                            }}
                            className="p-2 bg-black/40 backdrop-blur-md text-white/80 hover:text-white hover:bg-destructive rounded-full"
                            title="Delete"
                          >
                            <Trash2 size={16} />
                          </button>
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setTaggingComicId(comic.id!);
                              setNewTag('');
                            }}
                            className="p-2 bg-black/40 backdrop-blur-md text-white/80 hover:text-white hover:bg-primary rounded-full"
                            title="Add Tag"
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 px-1">
                        <h3 className="text-sm font-semibold truncate leading-tight">{comic.title}</h3>
                        {comic.tags && comic.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {comic.tags.slice(0, 2).map((tag, idx) => (
                              <span key={idx} className="text-[9px] bg-muted px-1.5 py-0.5 rounded-md text-muted-foreground truncate max-w-[60px]">
                                #{tag}
                              </span>
                            ))}
                            {comic.tags.length > 2 && (
                              <span className="text-[9px] text-muted-foreground">+{comic.tags.length - 2}</span>
                            )}
                          </div>
                        )}
                        <div className="flex items-center justify-between mt-1">
                          <p className="text-[11px] text-muted-foreground uppercase tracking-tight">{comic.format}</p>
                          <p className="text-[11px] text-muted-foreground">{comic.totalPages} pages</p>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {currentView === 'recent' && (
          <section>
            <h2 className="text-lg font-semibold mb-4">Recently Read</h2>
            {comics.filter(c => c.currentPage > 0).length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
                <Clock size={48} className="opacity-20 mb-4" />
                <p>No recently read comics</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                {comics.filter(c => c.currentPage > 0).sort((a, b) => (b.id || 0) - (a.id || 0)).map(comic => (
                  <motion.div 
                    key={comic.id}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    whileTap={{ scale: 0.96 }}
                    className="group cursor-pointer"
                    onClick={() => openComic(comic)}
                  >
                    <div className="aspect-[2/3] rounded-xl overflow-hidden bg-muted relative shadow-sm group-hover:shadow-2xl transition-all duration-300 ring-1 ring-white/5">
                      {comic.thumbnail ? (
                        <img src={comic.thumbnail} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                          <BookOpen size={32} />
                        </div>
                      )}
                      
                      {/* Progress Overlay */}
                      <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/40 backdrop-blur-sm">
                        <div 
                          className="h-full bg-primary shadow-[0_0_10px_rgba(59,130,246,0.5)]" 
                          style={{ width: `${(comic.currentPage / (comic.totalPages - 1)) * 100}%` }}
                        />
                      </div>
                    </div>
                    <div className="mt-3 px-1">
                      <h3 className="text-sm font-semibold truncate leading-tight">{comic.title}</h3>
                      <p className="text-[11px] text-muted-foreground mt-1">Page {comic.currentPage + 1} of {comic.totalPages}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </section>
        )}

        {currentView === 'settings' && (
          <section className="max-w-md mx-auto">
            <h2 className="text-lg font-semibold mb-6">Settings</h2>
            <div className="space-y-4">
              <div className="bg-muted/30 p-4 rounded-2xl border border-border">
                <h3 className="font-medium mb-1">Appearance</h3>
                <p className="text-sm text-muted-foreground mb-4">Choose your preferred theme.</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'gray', label: 'Gray', icon: Palette },
                    { id: 'oled', label: 'OLED', icon: Moon },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => onThemeChange(t.id)}
                      className={cn(
                        "flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-medium transition-all border",
                        currentTheme === t.id 
                          ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20" 
                          : "bg-background text-muted-foreground border-border hover:border-muted-foreground"
                      )}
                    >
                      <t.icon size={16} />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-muted/30 p-4 rounded-2xl border border-border">
                <h3 className="font-medium mb-1">Storage</h3>
                <p className="text-sm text-muted-foreground mb-4">Comics are stored locally in your browser's database.</p>
                <div className="flex items-center justify-between text-sm">
                  <span>Library Size</span>
                  <span className="font-mono">{comics.length} items</span>
                </div>
              </div>

              <div className="bg-muted/30 p-4 rounded-2xl border border-border">
                <h3 className="font-medium mb-1 text-destructive">Danger Zone</h3>
                <p className="text-sm text-muted-foreground mb-4">These actions cannot be undone.</p>
                <button 
                  onClick={() => setShowClearConfirm(true)}
                  className="w-full py-3 bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground rounded-xl font-medium transition-all"
                >
                  Clear Library
                </button>
              </div>

              <div className="text-center pt-8">
                <p className="text-xs text-muted-foreground">Comic Reader v1.0.0</p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-background/80 backdrop-blur-xl border-t border-border flex items-center justify-around py-3 px-6">
        <button 
          onClick={() => setCurrentView('library')}
          className={cn(
            "flex flex-col items-center gap-1 transition-colors",
            currentView === 'library' ? "text-primary" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <LibraryIcon size={24} />
          <span className="text-[10px] font-medium">Library</span>
        </button>
        <button 
          onClick={() => setCurrentView('recent')}
          className={cn(
            "flex flex-col items-center gap-1 transition-colors",
            currentView === 'recent' ? "text-primary" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Clock size={24} />
          <span className="text-[10px] font-medium">Recent</span>
        </button>
        <button 
          onClick={() => setCurrentView('settings')}
          className={cn(
            "flex flex-col items-center gap-1 transition-colors",
            currentView === 'settings' ? "text-primary" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <SettingsIcon size={24} />
          <span className="text-[10px] font-medium">Settings</span>
        </button>
      </nav>

      {/* Tag Modal */}
      <AnimatePresence>
        {taggingComicId !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setTaggingComicId(null)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card w-full max-w-sm p-6 rounded-2xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold mb-4">Add Tag</h3>
              <input
                autoFocus
                type="text"
                placeholder="Tag name (e.g. Marvel, Sci-Fi)"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddTag();
                  if (e.key === 'Escape') setTaggingComicId(null);
                }}
                className="w-full bg-muted border-none rounded-xl py-3 px-4 focus:ring-2 focus:ring-primary transition-all outline-none mb-6"
              />
              <div className="flex gap-3">
                <button
                  onClick={() => setTaggingComicId(null)}
                  className="flex-1 py-3 rounded-xl font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddTag}
                  disabled={!newTag.trim()}
                  className="flex-1 py-3 bg-primary text-primary-foreground rounded-xl font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:scale-100"
                >
                  Add Tag
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Folder Delete Confirmation Modal */}
      <AnimatePresence>
        {folderToDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setFolderToDelete(null)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card w-full max-w-sm p-6 rounded-2xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold mb-2">Delete Folder?</h3>
              <p className="text-muted-foreground mb-6">Are you sure you want to delete "{folderToDelete.name}" and all its contents? This cannot be undone.</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setFolderToDelete(null)}
                  className="flex-1 py-3 rounded-xl font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    deleteFolder(folderToDelete.id!);
                    setFolderToDelete(null);
                  }}
                  className="flex-1 py-3 bg-destructive text-destructive-foreground rounded-xl font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all"
                >
                  Delete All
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* New Folder Modal */}
      <AnimatePresence>
        {showNewFolderModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowNewFolderModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card w-full max-w-sm p-6 rounded-2xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold mb-4">New Folder</h3>
              <input
                autoFocus
                type="text"
                placeholder="Folder name"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
                className="w-full bg-muted border-none rounded-xl py-3 px-4 mb-6 focus:ring-2 focus:ring-primary outline-none"
              />
              <div className="flex gap-3">
                <button
                  onClick={() => setShowNewFolderModal(false)}
                  className="flex-1 py-3 rounded-xl font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateFolder}
                  disabled={!newFolderName.trim()}
                  className="flex-1 py-3 bg-primary text-primary-foreground rounded-xl font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:scale-100"
                >
                  Create
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clear Library Confirmation Modal */}
      <AnimatePresence>
        {showClearConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowClearConfirm(false)}
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-card w-full max-w-sm p-6 rounded-2xl shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold mb-2">Clear Library?</h3>
              <p className="text-muted-foreground mb-6">Are you sure you want to delete all comics from your library? This action cannot be undone.</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowClearConfirm(false)}
                  className="flex-1 py-3 rounded-xl font-medium text-muted-foreground hover:bg-muted transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    comics.forEach(c => deleteComic(c.id!));
                    setShowClearConfirm(false);
                  }}
                  className="flex-1 py-3 bg-destructive text-destructive-foreground rounded-xl font-bold shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all"
                >
                  Clear All
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reader Overlay */}
      <AnimatePresence>
        {selectedComic && (
          <Reader 
            key={`reader-${selectedComic.comic.id}`}
            comic={selectedComic.comic} 
            file={selectedComic.file}
            onClose={() => setSelectedComic(null)}
            onProgressUpdate={(page) => updateProgress(selectedComic.comic.id!, page)}
          />
        )}
      </AnimatePresence>

      {/* Import Loading Overlay */}
      <AnimatePresence>
        {importing && (
          <motion.div 
            key="import-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center"
          >
            <div className="bg-card p-6 rounded-2xl shadow-2xl flex flex-col items-center gap-4">
              <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="font-medium">Importing comics...</p>
              <button 
                onClick={() => setImporting(false)}
                className="text-xs text-muted-foreground hover:text-foreground mt-2"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
