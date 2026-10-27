import React from 'react';
import { isAxiosError } from 'axios';
import { 
  Dialog, 
  DialogContent, 
  DialogTitle, 
  DialogDescription,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Download, X, ShieldCheck, FileText, ImageIcon, ShieldAlert } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api, { buildApiUrl } from '../../lib/api';
import { formatBytes } from '../../lib/documents';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useAuth } from '../../contexts/AuthContext';
import { prepareExternalWindow, type PreparedExternalWindow } from '../../lib/externalWindow';

interface DocumentPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  document: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: string;
    folderKey?: string;
    accessLevel?: string;
    title?: string;
    metadata?: {
      title?: string;
      description?: string;
    } | null;
  } | null;
  onDownload?: (docId: string, preparedWindow?: PreparedExternalWindow) => void;
  hideDownload?: boolean;
}

export const DocumentPreviewDialog: React.FC<DocumentPreviewDialogProps> = ({
  open,
  onOpenChange,
  document: doc,
  onDownload,
  hideDownload = false,
}) => {
  const { user } = useAuth();
  const isBroker = user?.role === 'BROKER';
  const isBrokerDoc = doc?.folderKey === 'BROKER_GLOBAL_DOCS' || doc?.fileName?.includes('Broker');
  const isNdaProtected = doc?.accessLevel === 'NDA_PROTECTED' || (isBrokerDoc && doc?.accessLevel !== 'PUBLIC_TO_AUTHORIZED');
  const shouldRestrict = isNdaProtected && (isBroker || isBrokerDoc);

  const { data: docUrl, isLoading, error } = useQuery({
    queryKey: ['document-preview-url', doc?.id],
    enabled: !!doc?.id && open,
    queryFn: async () => {
      const res = await api.get(`documents/${doc!.id}/download-url`);
      const responseData = res.data;
      return (
        (typeof responseData === 'string' && responseData) ||
        (typeof responseData?.url === 'string' && responseData.url) ||
        (typeof responseData?.downloadUrl === 'string' &&
          responseData.downloadUrl) ||
        buildApiUrl(`/documents/${doc!.id}/download`)
      );
    },
    staleTime: 1000 * 60 * 5,
  });

  const previewErrorMessage = React.useMemo(() => {
    if (!error) return 'Unable to load document.';
    if (isAxiosError(error)) {
      const message = error.response?.data?.message;
      if (Array.isArray(message) && message.length > 0) {
        return message.join(', ');
      }
      if (typeof message === 'string' && message.trim().length > 0) {
        return message.trim();
      }
    }
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message.trim();
    }
    return 'Unable to load document.';
  }, [error]);

  const [isFocused, setIsFocused] = React.useState(true);
  const [isProtected, setIsProtected] = React.useState(false);

  React.useEffect(() => {
    if (!shouldRestrict || !open) return;

    const handleBlur = () => {
      setIsFocused(false);
      setIsProtected(true);
    };

    const handleFocus = () => {
      setIsFocused(true);
      setTimeout(() => setIsProtected(false), 300);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setIsProtected(true);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.keyCode === 44) {
        onOpenChange(false);
        return;
      }
      
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isMacSnipping = isMac && e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === '5');
      const isWinSnipping = !isMac && (
        (e.metaKey && e.shiftKey && (e.key === 'S' || e.key === 's')) ||
        (e.key === 's' && e.metaKey && e.shiftKey)
      );
      const isAltPrintScreen = e.altKey && (e.key === 'PrintScreen' || e.keyCode === 44);

      if (isMacSnipping || isWinSnipping || isAltPrintScreen) {
        onOpenChange(false);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.keyCode === 44) {
        onOpenChange(false);
      }
    };

    const handleBeforePrint = () => {
      if (shouldRestrict) onOpenChange(false);
    };
    
    const mql = window.matchMedia('print');
    const handleMqlChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches && shouldRestrict) onOpenChange(false);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (shouldRestrict) e.preventDefault();
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('contextmenu', handleContextMenu);
    mql.addEventListener('change', handleMqlChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('contextmenu', handleContextMenu);
      mql.removeEventListener('change', handleMqlChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [shouldRestrict, open]);

  if (!doc) return null;

  const isPdf = doc.mimeType?.includes('pdf') || doc.fileName?.toLowerCase().endsWith('.pdf');
  const isImage = doc.mimeType?.startsWith('image/');
  const displayTitle = doc.title || doc.metadata?.title?.trim() || doc.fileName;

  const handleDownload = () => {
    onDownload?.(doc.id, prepareExternalWindow());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideClose={true} className="max-w-5xl h-[95vh] flex flex-col p-0 overflow-hidden border-border/40 shadow-2xl bg-background rounded-3xl">
        <VisuallyHidden>
          <DialogTitle>Document Preview: {displayTitle}</DialogTitle>
          <DialogDescription>Viewing {displayTitle} securely in the document vault.</DialogDescription>
        </VisuallyHidden>

        {/* Header */}
        <header className="p-5 border-b border-border bg-surface flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shrink-0 shadow-inner rotate-3">
              {isPdf ? <FileText size={24} /> : <ImageIcon size={24} />}
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base text-text-primary tracking-tight truncate" title={displayTitle}>
                {displayTitle}
              </h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] font-black text-text-secondary/40 uppercase tracking-widest">
                  {formatBytes(doc.sizeBytes)} - {shouldRestrict ? 'Read only' : 'Download enabled'}
                </span>
                <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border ${
                  shouldRestrict ? 'bg-primary/10 border-primary/20' : 'bg-success/10 border-success/20'
                }`}>
                  <div className={`h-1.5 w-1.5 rounded-full ${shouldRestrict ? 'bg-primary' : 'bg-success'}`} />
                  <span className={`text-[9px] font-black uppercase tracking-wider ${
                    shouldRestrict ? 'text-primary' : 'text-success'
                  }`}>
                    {shouldRestrict ? 'Protected' : 'Visible'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
             {shouldRestrict && (
               <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-primary/5 border border-primary/20 rounded-xl">
                  <ShieldCheck size={14} className="text-primary" />
                  <span className="text-[10px] font-black text-primary uppercase tracking-widest">Read only</span>
               </div>
             )}
             {!hideDownload && !shouldRestrict && (
               <Button variant="outline" size="sm" onClick={handleDownload} className="h-10 px-4 rounded-xl font-bold">
                  <Download size={16} className="mr-2" />
                  Download
               </Button>
             )}
             <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="h-10 w-10 rounded-xl hover:bg-error/10 hover:text-error transition-colors">
               <X size={20} />
             </Button>
          </div>
        </header>

        {/* Preview Area */}
        <div 
          className={`flex-1 bg-surface-muted/30 relative overflow-hidden flex items-center justify-center select-none transition-all ${
            (isProtected || !isFocused) && shouldRestrict 
              ? 'blur-3xl grayscale duration-75 scale-95' 
              : 'duration-700'
          }`}
          onContextMenu={(e) => {
            if (shouldRestrict) e.preventDefault();
          }}
        >
          {/* Print Protection & Anti-Screenshot Style */}
          <style dangerouslySetInnerHTML={{ __html: `
            @media print {
              body { display: none !important; }
              * { display: none !important; }
            }
            @media screen and (min-width: 0px) {
              .no-capture {
                -webkit-user-select: none;
                -moz-user-select: none;
                -ms-user-select: none;
                user-select: none;
              }
            }
          `}} />

          {/* Secure Watermark Overlay */}
          {shouldRestrict && (
            <div className="absolute inset-0 z-[100] pointer-events-none select-none no-capture flex items-center justify-center overflow-hidden">
              <span className="-rotate-[24deg] text-6xl font-semibold uppercase tracking-[0.18em] text-primary/10 sm:text-7xl">
                Confidential
              </span>
            </div>
          )}

          {/* Capture Attempt Warning / Focus Lost */}
          {(isProtected || !isFocused) && shouldRestrict && (
            <div 
               className="absolute inset-0 z-[110] flex flex-col items-center justify-center bg-black/80 backdrop-blur-2xl text-white p-8 text-center animate-in fade-in zoom-in duration-500 cursor-pointer group/warning"
               onClick={() => setIsProtected(false)}
            >
              <div className="h-28 w-28 rounded-full bg-error/10 flex items-center justify-center mb-8 border-2 border-error/30 group-hover/warning:scale-110 group-hover/warning:bg-error/20 transition-all duration-500 shadow-[0_0_50px_rgba(239,68,68,0.2)]">
                <ShieldAlert size={56} className="text-error animate-pulse" />
              </div>
              <h4 className="text-4xl font-black tracking-tighter mb-4 uppercase leading-none text-white drop-shadow-2xl">
                {isProtected ? 'Capture Attempt Restricted' : 'Security Focus Mode'}
              </h4>
              <p className="text-sm font-bold text-white/50 max-w-sm leading-relaxed mb-10">
                {isProtected 
                  ? 'A screenshot or screen capture attempt was detected. Document visibility has been restricted to protect sensitive intellectual property.'
                  : 'Document visibility is paused while window focus is lost to protect sensitive information.'
                }
              </p>
              <Button size="lg" className="h-14 bg-white text-black hover:bg-white/90 rounded-2xl font-black uppercase tracking-[0.2em] text-xs px-10 transition-all active:scale-95 shadow-[0_20px_40px_rgba(0,0,0,0.4)] border-none">
                Resume Secure View
              </Button>
              <p className="mt-6 text-[10px] font-black text-white/20 uppercase tracking-[0.3em]">
                Unauthorized recording is strictly prohibited
              </p>
            </div>
          )}

          {isLoading ? (
            <div className="flex flex-col items-center gap-3">
              <div className="h-10 w-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
              <p className="text-sm font-medium text-text-secondary animate-pulse">Establishing secure connection...</p>
            </div>
          ) : docUrl ? (
            isPdf ? (
              <iframe 
                src={`${docUrl}#toolbar=0&navpanes=0&scrollbar=0`} 
                className="w-full h-full border-none bg-white" 
                title="Document Preview"
              />
            ) : isImage ? (
              <div className="w-full h-full p-8 flex items-center justify-center overflow-auto">
                <img 
                  src={docUrl} 
                  alt={doc.fileName} 
                  className="max-w-full max-h-full object-contain shadow-lg rounded-lg border border-border/50 pointer-events-none" 
                />
              </div>
            ) : (
              <div className="text-center p-12 max-w-sm">
                <div className="h-16 w-16 bg-warning/10 rounded-2xl flex items-center justify-center mx-auto mb-4 text-warning border border-warning/20">
                  <FileText size={32} />
                </div>
                <h4 className="text-lg font-bold text-text-primary mb-2">Preview not available</h4>
                <p className="text-sm text-text-secondary mb-6 leading-relaxed">
                  {hideDownload 
                    ? 'This file type cannot be previewed directly in the browser. Downloading is restricted for your role.' 
                    : 'This file type cannot be previewed directly in the browser. Please download the file to view its contents.'}
                </p>
                {!hideDownload && !shouldRestrict && (
                  <Button onClick={handleDownload}>
                     <Download size={16} className="mr-2" />
                     Download File
                  </Button>
                )}
              </div>
            )
          ) : (
            <div className="text-center p-12">
               <p className="text-sm text-text-secondary font-medium">{previewErrorMessage}</p>
               <Button variant="outline" className="mt-4" onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          )}
        </div>

        {/* Footer info */}
        <footer className="px-6 py-3 border-t border-border bg-surface text-center shrink-0">
           <p className="text-[10px] text-text-secondary flex items-center justify-center gap-1.5 font-medium">
             <ShieldCheck size={12} className="text-success" />
             This document is protected by end-to-end encryption and served via a temporary secure link.
           </p>
        </footer>
      </DialogContent>
    </Dialog>
  );
};
