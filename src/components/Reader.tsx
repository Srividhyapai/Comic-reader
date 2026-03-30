import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, Maximize2, Minimize2, Settings, Play, Pause, ChevronRight, ChevronDown, Info, X } from 'lucide-react';
import { type Comic } from '../lib/db';
import { LibraryService } from '../lib/LibraryService';
import { cn } from '../lib/utils';

interface ReaderProps {
  comic: Comic;
  file: File;
  onClose: () => void;
  onProgressUpdate: (page: number) => void;
}

export const Reader: React.FC<ReaderProps> = ({ comic, file, onClose, onProgressUpdate }) => {
  const [currentPage, setCurrentPage] = useState(comic.currentPage || 0);
  const [showControls, setShowControls] = useState(true);
  const [readingMode, setReadingMode] = useState<'horizontal' | 'vertical'>('horizontal');
  const [readingDirection, setReadingDirection] = useState<'ltr' | 'rtl'>('ltr');
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(2); // 1-10
  const [pageUrls, setPageUrls] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [showInfo, setShowInfo] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [fullscreenError, setFullscreenError] = useState(false);
  
  const totalPages = comic.totalPages || 0;
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoScrollTimer = useRef<number | null>(null);
  const touchStartDist = useRef<number | null>(null);
  const initialZoom = useRef<number>(1);
  const isPinching = useRef<boolean>(false);

  useEffect(() => {
    if (totalPages === 0) return;
    loadPage(currentPage);
    // Preload next 2 pages (or previous 2 if RTL)
    if (readingDirection === 'ltr') {
      loadPage(currentPage + 1);
      loadPage(currentPage + 2);
    } else {
      loadPage(currentPage - 1);
      loadPage(currentPage - 2);
    }
  }, [currentPage, readingDirection, totalPages]);

  const loadPage = useCallback(async (pageIndex: number) => {
    if (pageIndex < 0 || pageIndex >= totalPages || pageUrls[pageIndex]) return;
    
    try {
      const url = await LibraryService.getPage(comic, pageIndex, file);
      setPageUrls(prev => ({ ...prev, [pageIndex]: url }));
      if (pageIndex === currentPage) setLoading(false);
    } catch (err) {
      console.error("Failed to load page", pageIndex, err);
    }
  }, [comic, file, pageUrls, totalPages, currentPage]);

  useEffect(() => {
    if (isAutoScrolling && readingMode === 'vertical') {
      autoScrollTimer.current = window.setInterval(() => {
        if (scrollRef.current) {
          // Multiply speed for more noticeable effect
          scrollRef.current.scrollTop += (autoScrollSpeed * 1.5);
        }
      }, 20); // Faster interval (50fps)
    } else {
      if (autoScrollTimer.current) clearInterval(autoScrollTimer.current);
    }
    return () => {
      if (autoScrollTimer.current) clearInterval(autoScrollTimer.current);
    };
  }, [isAutoScrolling, autoScrollSpeed, readingMode]);

  const handlePageChange = (newPageIndex: number) => {
    if (newPageIndex < 0 || newPageIndex >= totalPages) return;
    setCurrentPage(newPageIndex);
    onProgressUpdate(newPageIndex);
    if (readingMode === 'horizontal') {
      window.scrollTo(0, 0);
    }
  };

  const toggleControls = () => setShowControls(!showControls);

  const toggleFullscreen = () => {
    const docEl = document.documentElement as any;
    const requestFs = docEl.requestFullscreen || 
                      docEl.webkitRequestFullscreen || 
                      docEl.mozRequestFullScreen || 
                      docEl.msRequestFullscreen;

    if (!document.fullscreenElement && 
        !(document as any).webkitFullscreenElement && 
        !(document as any).mozFullScreenElement && 
        !(document as any).msFullscreenElement) {
      
      if (requestFs) {
        requestFs.call(docEl).catch((err: any) => {
          console.error(`Error attempting to enable full-screen mode: ${err.message}`);
          setFullscreenError(true);
        });
      } else {
        setFullscreenError(true);
      }
    } else {
      const exitFs = document.exitFullscreen || 
                     (document as any).webkitExitFullscreen || 
                     (document as any).mozCancelFullScreen || 
                     (document as any).msExitFullscreen;
      if (exitFs) {
        exitFs.call(document);
      }
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!(
        document.fullscreenElement || 
        (document as any).webkitFullscreenElement || 
        (document as any).mozFullScreenElement || 
        (document as any).msFullscreenElement
      ));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      if (scrollRef.current && readingMode === 'vertical') {
        const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
        const totalScroll = scrollHeight - clientHeight;
        if (totalScroll > 0) {
          const progress = Math.min(100, Math.max(0, (scrollTop / totalScroll) * 100));
          setScrollProgress(progress);
          
          // Update current page based on scroll position
          const pageHeight = scrollHeight / totalPages;
          const estimatedPage = Math.min(totalPages - 1, Math.floor((scrollTop + clientHeight / 2) / pageHeight));
          if (estimatedPage !== currentPage) {
            setCurrentPage(estimatedPage);
            // We don't call onProgressUpdate here to avoid too many DB writes during scroll
            // It will be updated when they switch modes or close
          }
        }
      }
    };

    const currentScrollRef = scrollRef.current;
    if (currentScrollRef && readingMode === 'vertical') {
      currentScrollRef.addEventListener('scroll', handleScroll);
      // Initial calculation
      handleScroll();
    }

    return () => {
      if (currentScrollRef) {
        currentScrollRef.removeEventListener('scroll', handleScroll);
      }
    };
  }, [readingMode, totalPages, currentPage]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        isPinching.current = true;
        const dist = Math.hypot(
          e.touches[0].pageX - e.touches[1].pageX,
          e.touches[0].pageY - e.touches[1].pageY
        );
        touchStartDist.current = dist;
        initialZoom.current = zoom;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchStartDist.current !== null) {
        // Prevent browser zoom/scroll while pinching
        if (e.cancelable) e.preventDefault();
        
        const dist = Math.hypot(
          e.touches[0].pageX - e.touches[1].pageX,
          e.touches[0].pageY - e.touches[1].pageY
        );
        const scale = dist / touchStartDist.current;
        // Limit zoom between 0.5x and 5x
        const nextZoom = Math.min(Math.max(initialZoom.current * scale, 0.5), 5);
        setZoom(nextZoom);
      }
    };

    const onTouchEnd = () => {
      if (touchStartDist.current !== null) {
        // Delay resetting isPinching to prevent accidental taps right after pinch
        setTimeout(() => {
          isPinching.current = false;
        }, 150);
      }
      touchStartDist.current = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [zoom]);

  const handleTap = (e: React.MouseEvent) => {
    if (isPinching.current) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const x = e.clientX;
    const y = e.clientY;
    
    // Tapping the top 20% of the screen shows/toggles controls
    if (y < height * 0.2) {
      toggleControls();
      return;
    }
    
    if (x < width * 0.3) {
      handlePageChange(readingDirection === 'ltr' ? currentPage - 1 : currentPage + 1);
    } else if (x > width * 0.7) {
      handlePageChange(readingDirection === 'ltr' ? currentPage + 1 : currentPage - 1);
    } else {
      toggleControls();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <AnimatePresence>
        {showControls && (
          <motion.div 
            initial={{ y: -100 }}
            animate={{ y: 0 }}
            exit={{ y: -100 }}
            className="absolute top-0 left-0 right-0 z-10 bg-black/80 backdrop-blur-md p-4 flex items-center justify-between text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
              <ChevronLeft size={24} />
            </button>
            <div className="flex flex-col items-center">
              <h2 className="text-sm font-semibold truncate max-w-[200px]">{comic.title}</h2>
              <p className="text-[10px] text-white/60">Page {currentPage + 1} of {totalPages}</p>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setShowInfo(true)}
                className="p-2 hover:bg-white/10 rounded-full transition-colors"
                title="Comic Info"
              >
                <Info size={20} />
              </button>
              <button 
                onClick={() => setShowSettings(true)}
                className="p-2 hover:bg-white/10 rounded-full transition-colors"
                title="Settings"
              >
                <Settings size={20} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Content Area */}
      <div 
        className={cn(
          "flex-1 relative overflow-auto no-scrollbar",
          readingMode === 'vertical' ? "flex flex-col items-center" : "flex items-center justify-center"
        )}
        ref={scrollRef}
        onClick={handleTap}
      >
        {readingMode === 'horizontal' ? (
          <div className="w-full h-full flex items-center justify-center overflow-auto">
            {pageUrls[currentPage] ? (
              <motion.img 
                key={currentPage}
                initial={{ opacity: 0, x: readingDirection === 'ltr' ? 20 : -20 }}
                animate={{ opacity: 1, x: 0 }}
                src={pageUrls[currentPage]} 
                className="object-contain"
                style={{ 
                  width: `${100 * zoom}%`, 
                  height: `${100 * zoom}%`,
                  maxWidth: zoom > 1 ? 'none' : '100%',
                  maxHeight: zoom > 1 ? 'none' : '100%'
                }}
              />
            ) : (
              <div className="animate-pulse bg-white/10 w-full h-full" />
            )}
          </div>
        ) : (
          <div className="w-full flex flex-col items-center space-y-4 py-10">
            {Array.from({ length: totalPages }).map((_, i) => (
              <ScrollingPage 
                key={i}
                index={i}
                url={pageUrls[i]}
                zoom={zoom}
                onVisible={() => loadPage(i)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Error Modal */}
      <AnimatePresence>
        {fullscreenError && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setFullscreenError(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-zinc-900 p-8 rounded-3xl max-w-sm w-full border border-white/10 shadow-2xl text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-16 h-16 bg-primary/20 text-primary rounded-full flex items-center justify-center mx-auto mb-6">
                <Maximize2 size={32} />
              </div>
              <h3 className="text-xl font-bold mb-2">Fullscreen Restricted</h3>
              <p className="text-sm text-white/60 mb-8">
                Your browser restricted fullscreen access within this frame. To enjoy the full immersive experience, please open the application in a new tab.
              </p>
              <div className="flex flex-col gap-3">
                <button 
                  onClick={() => window.open(window.location.href, '_blank')}
                  className="w-full py-3 bg-primary text-white rounded-xl font-bold hover:scale-[1.02] transition-transform"
                >
                  Open in New Tab
                </button>
                <button 
                  onClick={() => setFullscreenError(false)}
                  className="w-full py-3 bg-white/5 text-white/60 rounded-xl font-medium hover:text-white transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings Panel */}
      <AnimatePresence>
        {showSettings && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettings(false)}
              className="absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute top-0 right-0 bottom-0 z-[90] w-80 bg-zinc-900 p-8 text-white shadow-2xl border-l border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-8">
                <h3 className="text-xl font-bold">Reader Settings</h3>
                <button 
                  onClick={() => setShowSettings(false)}
                  className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-8">
                {/* Zoom Control */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase tracking-widest text-white/40 font-bold">Zoom Level</label>
                    <span className="text-xs font-mono text-primary">{Math.round(zoom * 100)}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="0.5" 
                    max="3" 
                    step="0.1"
                    value={zoom}
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                  <div className="flex justify-between">
                    <button 
                      onClick={() => setZoom(1)}
                      className="text-[10px] text-white/40 hover:text-white transition-colors"
                    >
                      Reset to 100%
                    </button>
                  </div>
                </div>

                {/* Auto-Scroll Speed */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs uppercase tracking-widest text-white/40 font-bold">Scroll Speed</label>
                    <span className="text-xs font-mono text-primary">{autoScrollSpeed}x</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" 
                    max="10" 
                    step="1"
                    value={autoScrollSpeed}
                    onChange={(e) => setAutoScrollSpeed(parseInt(e.target.value))}
                    className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                  <p className="text-[10px] text-white/30 italic">Only applies in Scrolling mode</p>
                </div>

                {/* Reading Mode Shortcut */}
                <div className="space-y-4">
                  <label className="text-xs uppercase tracking-widest text-white/40 font-bold">Reading Mode</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => setReadingMode('horizontal')}
                      className={cn(
                        "py-3 rounded-xl text-xs font-bold transition-all border",
                        readingMode === 'horizontal' ? "bg-primary border-primary text-white" : "bg-white/5 border-white/10 text-white/60"
                      )}
                    >
                      Paging
                    </button>
                    <button 
                      onClick={() => setReadingMode('vertical')}
                      className={cn(
                        "py-3 rounded-xl text-xs font-bold transition-all border",
                        readingMode === 'vertical' ? "bg-primary border-primary text-white" : "bg-white/5 border-white/10 text-white/60"
                      )}
                    >
                      Scrolling
                    </button>
                  </div>
                </div>
              </div>

              <div className="absolute bottom-8 left-8 right-8">
                <button 
                  onClick={() => setShowSettings(false)}
                  className="w-full py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl font-bold transition-colors border border-white/10"
                >
                  Close Settings
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Info Panel */}
      <AnimatePresence>
        {showInfo && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowInfo(false)}
              className="absolute inset-0 z-[60] bg-black/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute bottom-0 left-0 right-0 z-[70] bg-zinc-900 rounded-t-3xl p-8 text-white shadow-2xl border-t border-white/10"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold">Comic Details</h3>
                <button 
                  onClick={() => setShowInfo(false)}
                  className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold">Title</label>
                    <p className="text-lg font-semibold">{comic.title}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold">Format</label>
                      <p className="text-sm font-medium uppercase">{comic.format}</p>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold">Total Pages</label>
                      <p className="text-sm font-medium">{comic.totalPages} Pages</p>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold">File Name</label>
                    <p className="text-sm text-white/70 truncate">{file.name}</p>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 font-bold mb-2 block">Tags</label>
                  {comic.tags && comic.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {comic.tags.map((tag, idx) => (
                        <span key={idx} className="px-3 py-1 bg-white/5 border border-white/10 rounded-full text-xs text-white/80">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/30 italic">No tags added yet</p>
                  )}
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-white/5 flex justify-end">
                <button 
                  onClick={() => setShowInfo(false)}
                  className="px-6 py-2 bg-primary text-white rounded-full font-bold text-sm hover:scale-105 transition-transform"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Bottom Bar */}
      <AnimatePresence>
        {showControls && (
          <motion.div 
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            className="absolute bottom-0 left-0 right-0 z-10 bg-black/80 backdrop-blur-md p-6 flex flex-col gap-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {readingMode === 'horizontal' ? (
              <div className="flex items-center gap-4">
                <span className="text-xs w-8">{readingDirection === 'ltr' ? currentPage + 1 : totalPages - currentPage}</span>
                <input 
                  type="range" 
                  min="0" 
                  max={totalPages - 1} 
                  value={currentPage}
                  onChange={(e) => handlePageChange(parseInt(e.target.value))}
                  className={cn(
                    "flex-1 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-primary",
                    readingDirection === 'rtl' && "direction-rtl"
                  )}
                  style={{ direction: readingDirection }}
                />
                <span className="text-xs w-8">{readingDirection === 'ltr' ? totalPages : 1}</span>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="flex-1 h-1 bg-white/10 rounded-full overflow-hidden">
                  <motion.div 
                    className="h-full bg-primary"
                    initial={{ width: 0 }}
                    animate={{ width: `${scrollProgress}%` }}
                    transition={{ type: 'spring', bounce: 0, duration: 0.1 }}
                  />
                </div>
                <span className="text-[10px] font-bold text-primary w-10 text-right">
                  {Math.round(scrollProgress)}%
                </span>
              </div>
            )}
            
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 bg-white/10 p-1 rounded-lg">
                  <button 
                    onClick={() => setReadingMode('horizontal')}
                    className={cn("px-3 py-1 text-xs rounded-md transition-all", readingMode === 'horizontal' ? "bg-white text-black" : "text-white/60")}
                  >
                    Paging
                  </button>
                  <button 
                    onClick={() => setReadingMode('vertical')}
                    className={cn("px-3 py-1 text-xs rounded-md transition-all", readingMode === 'vertical' ? "bg-white text-black" : "text-white/60")}
                  >
                    Scrolling
                  </button>
                </div>

                {readingMode === 'horizontal' && (
                  <div className="flex items-center gap-2 bg-white/10 p-1 rounded-lg">
                    <button 
                      onClick={() => setReadingDirection('ltr')}
                      className={cn("px-3 py-1 text-xs rounded-md transition-all", readingDirection === 'ltr' ? "bg-white text-black" : "text-white/60")}
                    >
                      LTR
                    </button>
                    <button 
                      onClick={() => setReadingDirection('rtl')}
                      className={cn("px-3 py-1 text-xs rounded-md transition-all", readingDirection === 'rtl' ? "bg-white text-black" : "text-white/60")}
                    >
                      RTL
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-4">
                {readingMode === 'vertical' && (
                  <button 
                    onClick={() => setIsAutoScrolling(!isAutoScrolling)}
                    className={cn("p-2 rounded-full", isAutoScrolling ? "bg-primary text-white" : "bg-white/10")}
                  >
                    {isAutoScrolling ? <Pause size={20} /> : <Play size={20} />}
                  </button>
                )}
                <button 
                  onClick={toggleFullscreen}
                  className="p-2 bg-white/10 rounded-full hover:bg-white/20 transition-colors"
                  title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                >
                  {isFullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface ScrollingPageProps {
  index: number;
  url?: string;
  zoom: number;
  onVisible: () => void;
}

const ScrollingPage: React.FC<ScrollingPageProps> = ({ 
  index, 
  url, 
  zoom,
  onVisible 
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        onVisible();
      }
    }, { rootMargin: '1000px' }); // Load pages well before they enter the viewport

    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [onVisible]);

  return (
    <div 
      ref={ref} 
      className="w-full flex items-center justify-center px-4"
      style={{ maxWidth: `${Math.max(896, 896 * zoom)}px` }}
    >
      {url ? (
        <img 
          src={url} 
          className="w-full h-auto object-contain shadow-2xl rounded-sm" 
          style={{ width: `${100 * zoom}%` }}
          alt={`Page ${index + 1}`} 
        />
      ) : (
        <div className="animate-pulse bg-white/5 w-full aspect-[2/3] rounded-lg flex items-center justify-center">
          <span className="text-white/20 text-xs font-mono">Loading Page {index + 1}...</span>
        </div>
      )}
    </div>
  );
};
