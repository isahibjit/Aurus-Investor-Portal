import React, { useEffect, useState } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { X, FileText, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../../lib/documents';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';

interface LocalFilePreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
}

export const LocalFilePreviewDialog: React.FC<LocalFilePreviewDialogProps> = ({
  open,
  onOpenChange,
  file,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (file && open) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setPreviewUrl(null);
    }
  }, [file, open]);

  if (!file) return null;

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[90vh] flex flex-col p-0 overflow-hidden border-border/40 shadow-2xl bg-background">
        <VisuallyHidden>
            <DialogTitle>Local File Preview: {file.name}</DialogTitle>
            <DialogDescription>Previewing local file before upload and signature request.</DialogDescription>
        </VisuallyHidden>

        {/* Header */}
        <header className="p-4 border-b border-border bg-surface flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shrink-0">
              <FileText size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-text-primary truncate" title={file.name}>
                  {file.name}
                </h3>
                <span className="px-1.5 py-0.5 bg-surface-muted text-[10px] font-bold text-text-secondary rounded border border-border uppercase">
                  Local Draft
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[10px] font-bold text-text-secondary uppercase opacity-60">
                  {formatBytes(file.size)} • PDF Document
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Preview Area */}
        <div className="flex-1 bg-surface-muted/30 relative overflow-hidden flex items-center justify-center">
          {previewUrl && isPdf ? (
            <iframe 
              src={`${previewUrl}#toolbar=0`} 
              className="w-full h-full border-none bg-white" 
              title="Local PDF Preview"
            />
          ) : (
            <div className="text-center p-12 max-w-sm">
              <div className="h-16 w-16 bg-warning/10 rounded-2xl flex items-center justify-center mx-auto mb-4 text-warning border border-warning/20">
                <FileText size={32} />
              </div>
              <h4 className="text-lg font-bold text-text-primary mb-2">Preview not available</h4>
              <p className="text-sm text-text-secondary leading-relaxed">
                This file type cannot be previewed directly. Only PDF files are supported for preview in this workflow.
              </p>
            </div>
          )}
        </div>

        {/* Footer info */}
        <footer className="px-6 py-3 border-t border-border bg-surface text-center shrink-0">
           <p className="text-[10px] text-text-secondary flex items-center justify-center gap-1.5 font-medium">
             <ShieldCheck size={12} className="text-success" />
             This is a local preview of the file before it is securely uploaded to our storage.
           </p>
        </footer>
      </DialogContent>
    </Dialog>
  );
};
