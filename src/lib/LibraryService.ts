import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createExtractorFromData } from 'node-unrar-js';
import { db, type Comic } from './db';

let wasmBinary: ArrayBuffer | undefined;

async function getWasmBinary() {
  if (wasmBinary) return wasmBinary;
  console.log("Fetching unrar.wasm from CDN...");
  const response = await fetch('https://unpkg.com/node-unrar-js@2.0.2/esm/js/unrar.wasm');
  if (!response.ok) throw new Error("Failed to fetch unrar.wasm from CDN");
  wasmBinary = await response.arrayBuffer();
  return wasmBinary;
}

// Initialize PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export class LibraryService {
  static async importFile(file: File, folderId?: number): Promise<Comic> {
    const name = file.name.toLowerCase();
    console.log("Importing file:", name);
    
    const format = name.endsWith('.cbz') ? 'cbz' : 
                   name.endsWith('.pdf') ? 'pdf' : 
                   (name.endsWith('.cbr') || name.endsWith('.rar')) ? 'cbr' : 
                   name.endsWith('.zip') ? 'cbz' : null;
    
    if (!format) {
      console.warn("Skipping unsupported file format:", name);
      throw new Error("Unsupported file format");
    }

    // Check if file is readable (prevents errors on directories)
    try {
      await file.slice(0, 1).arrayBuffer();
    } catch (e) {
      console.error("File is not readable (might be a directory):", name);
      throw new Error("File is not readable or is a directory");
    }
    
    console.log("Detected format:", format);

    let totalPages = 0;
    let thumbnail: string | undefined;

    if (format === 'cbz') {
      const zip = await JSZip.loadAsync(file);
      const imageFiles = Object.keys(zip.files).filter(name => 
        /\.(jpg|jpeg|png|webp|gif)$/i.test(name) && !name.includes('__MACOSX')
      ).sort();
      
      totalPages = imageFiles.length;
      
      if (totalPages > 0) {
        const firstPageData = await zip.files[imageFiles[0]].async('blob');
        thumbnail = await this.blobToDataURL(firstPageData);
      }
    } else if (format === 'cbr') {
      try {
        console.log("Starting CBR extraction (WASM) for:", file.name);
        const arrayBuffer = await file.arrayBuffer();
        const wasm = await getWasmBinary();
        
        const extractor = await createExtractorFromData({ 
          data: new Uint8Array(arrayBuffer),
          wasmBinary: wasm
        });
        
        const fileListResult = extractor.getFileList();
        const fileHeaders = Array.from(fileListResult.fileHeaders);
        
        const imageFiles = fileHeaders
          .filter((header: any) => /\.(jpg|jpeg|png|webp|gif)$/i.test(header.name))
          .map((header: any) => header.name)
          .sort();
        
        console.log("Found image files in CBR:", imageFiles.length);
        totalPages = imageFiles.length;
        
        if (totalPages > 0) {
          const extracted = extractor.extract({ files: [imageFiles[0]] });
          const files = Array.from(extracted.files) as any[];
          if (files.length > 0 && files[0].extraction) {
            const blob = new Blob([files[0].extraction], { type: 'image/jpeg' });
            thumbnail = await this.blobToDataURL(blob);
            console.log("Thumbnail generated for CBR");
          } else {
            console.warn("Failed to extract first page for thumbnail");
          }
        }
      } catch (err) {
        console.error("CBR Import failed:", err);
        throw err;
      }
    } else if (format === 'pdf') {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      totalPages = pdf.numPages;
      
      if (totalPages > 0) {
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 0.5 });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        if (context) {
          await page.render({ 
            canvasContext: context, 
            viewport,
            // @ts-ignore - Some versions of pdfjs-dist types require canvas, others don't
            canvas: canvas 
          }).promise;
          thumbnail = canvas.toDataURL('image/jpeg', 0.7);
        }
      }
    }

    const comic: Comic = {
      title: file.name.replace(/\.[^/.]+$/, ""),
      format,
      filePath: file.name,
      thumbnail,
      currentPage: 0,
      totalPages,
      isRead: false,
      lastReadAt: Date.now(),
      addedAt: Date.now(),
      tags: [],
      folderId
    };

    const id = await db.comics.add(comic);
    return { ...comic, id: id as number };
  }

  static async getOrCreateFolder(name: string, parentId?: number): Promise<number> {
    const existing = await db.folders.where({ name, parentId: parentId || 0 }).first();
    if (existing) return existing.id!;
    
    const id = await db.folders.add({
      name,
      parentId: parentId || 0,
      addedAt: Date.now()
    });
    return id as number;
  }

  static async getPage(comic: Comic, pageNumber: number, file?: File): Promise<string> {
    if (!file) throw new Error("File required to extract page");

    if (comic.format === 'cbz') {
      const zip = await JSZip.loadAsync(file);
      const imageFiles = Object.keys(zip.files).filter(name => 
        /\.(jpg|jpeg|png|webp|gif)$/i.test(name) && !name.includes('__MACOSX')
      ).sort();
      
      if (pageNumber >= imageFiles.length) throw new Error("Page out of bounds");
      
      const pageBlob = await zip.files[imageFiles[pageNumber]].async('blob');
      return URL.createObjectURL(pageBlob);
    } else if (comic.format === 'cbr') {
      try {
        console.log("Extracting page", pageNumber, "from CBR (WASM):", file.name);
        const arrayBuffer = await file.arrayBuffer();
        const wasm = await getWasmBinary();
        
        const extractor = await createExtractorFromData({ 
          data: new Uint8Array(arrayBuffer),
          wasmBinary: wasm
        });
        
        const fileListResult = extractor.getFileList();
        const fileHeaders = Array.from(fileListResult.fileHeaders);
        
        const imageFiles = fileHeaders
          .filter((header: any) => /\.(jpg|jpeg|png|webp|gif)$/i.test(header.name))
          .map((header: any) => header.name)
          .sort();
        
        if (pageNumber >= imageFiles.length) throw new Error("Page out of bounds");
        
        const extracted = extractor.extract({ files: [imageFiles[pageNumber]] });
        const files = Array.from(extracted.files) as any[];
        if (files.length > 0 && files[0].extraction) {
          const blob = new Blob([files[0].extraction], { type: 'image/jpeg' });
          return URL.createObjectURL(blob);
        }
        throw new Error("Failed to extract page");
      } catch (err) {
        console.error("CBR Page extraction failed:", err);
        throw err;
      }
    } else if (comic.format === 'pdf') {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const page = await pdf.getPage(pageNumber + 1);
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      
      if (context) {
        await page.render({ 
          canvasContext: context, 
          viewport,
          // @ts-ignore
          canvas: canvas
        }).promise;
        return canvas.toDataURL('image/jpeg', 0.9);
      }
    }
    
    throw new Error("Unsupported format");
  }

  private static blobToDataURL(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}
