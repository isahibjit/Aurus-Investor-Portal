import React, { useState, useEffect } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { FileText, Send, AlertCircle, CheckCircle2, ChevronRight } from 'lucide-react';
import { formatBytes } from '../../lib/documents';
import { cn } from '../../lib/utils';

interface SubscriptionPackageReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  files: File[];
  onConfirm: () => void;
  isSending: boolean;
}

export const SubscriptionPackageReviewDialog: React.FC<SubscriptionPackageReviewDialogProps> = ({
  open,
  onOpenChange,
  files,
  onConfirm,
  isSending,
}) => {
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Reset to first file when modal opens
  useEffect(() => {
    if (open && files.length > 0) {
      setActiveFileIndex(0);
    }
  }, [open, files.length]);

  // Handle preview URL generation/revocation
  useEffect(() => {
    if (open && files[activeFileIndex]) {
      const url = URL.createObjectURL(files[activeFileIndex]);
      setPreviewUrl(url);
      
      // Cleanup function to revoke URL when file changes or modal closes
      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      setPreviewUrl(null);
    }
  }, [open, files, activeFileIndex]);

  const totalSize = files.reduce((acc, file) => acc + file.size, 0);
  const activeFile = files[activeFileIndex];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className="max-w-6xl w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden border-border/40 shadow-2xl bg-surface"
      >
        <div className="flex flex-1 h-full overflow-hidden">
          {/* LEFT SIDEBAR: File List */}
          <aside className="w-80 bg-surface border-r border-border flex flex-col shrink-0 z-10">
            <div className="p-5 border-b border-border">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary border border-primary/20 mb-3">
                <Send size={20} />
              </div>
              <DialogTitle className="text-lg font-bold text-text-primary">Package Review</DialogTitle>
              <DialogDescription className="text-xs text-text-secondary mt-1 leading-normal">
                Review all documents before sending.
              </DialogDescription>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              <div className="flex items-center justify-between px-2 mb-2">
                <span className="text-[10px] font-bold text-text-secondary uppercase tracking-wider">
                  Documents ({files.length})
                </span>
              </div>
              
              {files.map((file, idx) => {
                const isActive = idx === activeFileIndex;
                return (
                  <button
                    key={`${file.name}-${idx}`}
                    onClick={() => setActiveFileIndex(idx)}
                    className={cn(
                      "w-full text-left flex items-start gap-3 p-3 rounded-lg transition-all border",
                      isActive 
                        ? "bg-primary/5 border-primary/20 ring-1 ring-primary/10" 
                        : "hover:bg-surface-muted border-transparent hover:border-border/60"
                    )}
                  >
                    <div className={cn(
                      "mt-0.5 shrink-0 transition-colors",
                      isActive ? "text-primary" : "text-text-secondary"
                    )}>
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={cn(
                        "text-sm font-medium truncate mb-0.5 leading-tight",
                        isActive ? "text-primary" : "text-text-primary"
                      )}>
                        {file.name}
                      </p>
                      <p className="text-[10px] text-text-secondary font-mono">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                    {isActive && (
                      <ChevronRight size={14} className="text-primary mt-1 shrink-0 animate-in fade-in slide-in-from-left-1 duration-200" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-border bg-surface-muted/20">
              <div className="flex justify-between items-center text-xs font-bold mb-3">
                <span className="text-text-secondary">Total Size</span>
                <span className="text-text-primary">{formatBytes(totalSize)}</span>
              </div>
              <div className="flex items-start gap-2 p-2.5 rounded bg-info/5 border border-info/10 text-info">
                 <AlertCircle size={14} className="shrink-0 mt-0.5" />
                 <p className="text-[10px] leading-relaxed font-medium opacity-90">
                   Investor will receive these files via secure signature request.
                 </p>
              </div>
            </div>
          </aside>

          {/* RIGHT MAIN AREA: Preview */}
          <main className="flex-1 flex flex-col bg-surface-muted/30 relative overflow-hidden">
            {/* Toolbar / Header for preview */}
            <header className="h-14 border-b border-border bg-surface flex items-center justify-between px-6 shrink-0">
               <div className="flex items-center gap-2 overflow-hidden">
                 <span className="px-2 py-0.5 rounded-full bg-surface-muted border border-border text-[10px] font-bold text-text-secondary uppercase">
                   Previewing {activeFileIndex + 1} of {files.length}
                 </span>
                 <h3 className="font-medium text-sm text-text-primary truncate max-w-[400px]" title={activeFile?.name}>
                    {activeFile?.name}
                 </h3>
               </div>
            </header>

            {/* Content Preview */}
            <div className="flex-1 relative w-full h-full bg-white/50 pattern-grid-lg">
               {previewUrl ? (
                 <iframe 
                   src={`${previewUrl}#toolbar=0&navpanes=0`} 
                   className="w-full h-full border-none bg-white" 
                   title={`Preview of ${activeFile?.name}`}
                 />
               ) : (
                 <div className="flex flex-col items-center justify-center h-full text-text-secondary animate-pulse gap-3">
                    <div className="h-8 w-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
                    <span className="text-sm font-medium">Loading preview...</span>
                 </div>
               )}
            </div>

            {/* Footer Actions */}
            <footer className="h-20 bg-surface border-t border-border flex items-center justify-end gap-3 px-8 shrink-0 z-20 shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)]">
              <Button 
                variant="ghost" 
                onClick={() => onOpenChange(false)} 
                disabled={isSending}
                className="h-11 px-6 text-text-secondary hover:text-text-primary"
              >
                Cancel and Review
              </Button>
              <Button 
                variant="primary" 
                onClick={onConfirm} 
                disabled={isSending} 
                className="h-11 px-8 min-w-[200px] transition-all"
              >
                {isSending ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white/20 border-t-white rounded-full animate-spin mr-2" />
                    Initiating Envelope...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} className="mr-2" />
                    Send for Signature
                  </>
                )}
              </Button>
            </footer>
          </main>
        </div>
      </DialogContent>
    </Dialog>
  );
};
