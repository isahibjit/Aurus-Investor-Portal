import React, { useState, useEffect } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
} from '../ui/Dialog';
import { X, FileText, CheckCircle2, ShieldCheck, ExternalLink, AlertCircle, AlertTriangle, Maximize, Minimize } from 'lucide-react';
import { Button } from '../ui/Button';
import { getFileIcon, formatBytes } from '../../lib/documents';
import { cn } from '../../lib/utils';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';

interface KYCReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investor: any;
  onApprove: () => void;
  onReject: (remarks: string) => void;
  isApproving: boolean;
  isRejecting: boolean;
  onDownload: (docId: string) => void;
  canApprove?: boolean;
}

export const KYCReviewDialog: React.FC<KYCReviewDialogProps> = ({
  open,
  onOpenChange,
  investor,
  onApprove,
  onReject,
  isApproving,
  isRejecting,
  onDownload,
  canApprove = true,
}) => {
  const [reviewIndex, setReviewIndex] = useState(0);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectRemarks, setRejectRemarks] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setReviewIndex(0);
      setShowRejectForm(false);
      setRejectRemarks('');
    }
  }, [open]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  const documents = (investor?.documents || []).filter(
    (doc: any) => doc.folderKey === 'KYC_DOCUMENTS' || ['KYC_ID', 'KYC_ADDRESS'].includes(doc.docType)
  );

  const docCount = documents.length;
  const currentDoc = documents[reviewIndex];

  const { data: currentDocUrl, isLoading: isLoadingUrl } = useQuery({
    queryKey: ['document-url', currentDoc?.id],
    enabled: !!currentDoc?.id && open,
    queryFn: async () => {
      const res = await api.get(`documents/${currentDoc.id}/download-url`);
      return res.data?.url as string;
    },
  });

  const handleRejectClick = () => {
    if (showRejectForm) {
      if (!rejectRemarks.trim()) return;
      onReject(rejectRemarks);
    } else {
      setShowRejectForm(true);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className={cn(
          "max-w-3xl p-6 overflow-hidden border-border/40 shadow-2xl transition-all duration-300",
          isFullscreen ? "max-w-none w-screen h-screen p-0 rounded-none border-none" : "max-w-3xl"
        )}
      >
        <VisuallyHidden>
            <DialogTitle>Review Investor KYC</DialogTitle>
            <DialogDescription>Verify the authenticity of uploaded documents for {investor?.fullName}.</DialogDescription>
        </VisuallyHidden>

        <DialogHeader className={cn(isFullscreen && "hidden")}>
            <div className="flex items-center justify-between gap-4">
                <DialogTitle>Review KYC Document ({reviewIndex + 1} of {docCount})</DialogTitle>
            </div>
            <DialogDescription>
                Verify the authenticity of uploaded documents for {investor?.fullName}.
            </DialogDescription>
        </DialogHeader>

        <div className={cn("space-y-4 my-4", isFullscreen && "m-0 space-y-0 h-full")}>
          {/* Progress Bar */}
          {!isFullscreen && (
            <div className="space-y-2">
              <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-widest text-text-secondary">
                <span>Review Progress</span>
                <span>{reviewIndex + 1} of {docCount} Documents</span>
              </div>
              <div className="w-full bg-surface-muted h-1 rounded-full overflow-hidden">
                <div 
                  className="bg-primary h-full transition-all duration-500 ease-in-out" 
                  style={{ width: `${((reviewIndex + 1) / docCount) * 100}%` }}
                />
              </div>
            </div>
          )}

          <div 
            ref={containerRef}
            className={cn(
              "bg-surface rounded-xl border border-border overflow-hidden flex items-center justify-center relative shadow-inner group",
              isFullscreen ? "h-full w-full rounded-none border-none" : "h-[450px]"
            )}
          >
            <Button 
              variant="primary" 
              size="sm" 
              onClick={toggleFullscreen}
              className="absolute top-4 right-4 z-20 opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
            >
              {isFullscreen ? <Minimize size={14} className="mr-2" /> : <Maximize size={14} className="mr-2" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </Button>

            {isLoadingUrl ? (
              <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-xs font-medium text-text-secondary">Securing connection...</p>
              </div>
            ) : currentDocUrl ? (
              currentDoc?.mimeType?.includes('pdf') || currentDoc?.fileName?.toLowerCase().endsWith('.pdf') ? (
                <iframe 
                  src={currentDocUrl} 
                  className="w-full h-full border-none" 
                  title="KYC Document Preview"
                />
              ) : (
                <img 
                  src={currentDocUrl} 
                  alt="KYC Document" 
                  className="max-w-full max-h-full object-contain p-4" 
                />
              )
            ) : (
              <div className="text-center p-8">
                <AlertTriangle size={32} className="text-warning mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium text-text-secondary">Preview Unavailable</p>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="mt-4"
                  onClick={() => onDownload(currentDoc?.id)}
                >
                  <ExternalLink size={14} className="mr-2" />
                  Open in New Tab
                </Button>
              </div>
            )}
          </div>

          {showRejectForm ? (
            <div className="space-y-3 p-4 bg-danger/5 rounded-xl border border-danger/20 animate-in slide-in-from-top-4 duration-300">
                <div className="flex items-center gap-2 text-danger">
                    <AlertCircle size={16} />
                    <span className="text-xs font-bold uppercase tracking-wider">Request Document Resend</span>
                </div>
                <textarea 
                    className="w-full h-24 p-3 text-sm bg-surface border border-border rounded-lg focus:ring-2 focus:ring-danger/20 focus:border-danger/40 outline-none transition-all resize-none"
                    placeholder="Provide professional feedback to the investor (e.g., 'The image is blurry, please provide a clearer scan of your Passport page')..."
                    value={rejectRemarks}
                    onChange={(e) => setRejectRemarks(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setShowRejectForm(false)} disabled={isRejecting}>
                        Cancel
                    </Button>
                    <Button 
                        variant="destructive" 
                        size="sm" 
                        onClick={handleRejectClick} 
                        disabled={isRejecting || !rejectRemarks.trim()}
                    >
                        {isRejecting ? 'Sending Request...' : 'Confirm & Request Resend'}
                    </Button>
                </div>
            </div>
          ) : (
            <div className="flex items-center justify-between p-3 bg-surface-muted/50 rounded-lg border border-border/50">
              <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 bg-primary/10 rounded-md text-primary">
                      <CheckCircle2 size={14} />
                  </div>
                  <span className="text-xs font-bold text-text-primary truncate" title={currentDoc?.fileName}>
                      {currentDoc?.fileName}
                  </span>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-text-secondary opacity-40 uppercase tracking-widest">
                  Verified Secure
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {!showRejectForm && !isFullscreen && (
            <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
            <div className="flex items-center gap-2">
                <Button 
                    variant="outline" 
                    onClick={() => onOpenChange(false)}
                    disabled={isApproving || isRejecting}
                >
                    Cancel
                </Button>
                <Button 
                    variant="ghost" 
                    className="text-danger hover:text-danger hover:bg-danger/5"
                    onClick={() => setShowRejectForm(true)}
                    disabled={isApproving || isRejecting || docCount === 0}
                >
                    Ask for Resend
                </Button>
            </div>
            
            <div className="flex items-center gap-2">
                {reviewIndex > 0 && (
                <Button 
                    variant="outline" 
                    onClick={() => setReviewIndex(prev => prev - 1)}
                    disabled={isApproving || isRejecting}
                >
                    Previous
                </Button>
                )}
                
                {reviewIndex < docCount - 1 ? (
                <Button 
                    onClick={() => setReviewIndex(prev => prev + 1)}
                    disabled={isApproving || isRejecting}
                >
                    Next Document
                </Button>
                ) : canApprove ? (
                <Button 
                    onClick={onApprove}
                    disabled={isApproving || isRejecting || docCount === 0}
                >
                    {isApproving ? (
                    <div className="flex items-center gap-2">
                        <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Approving...
                    </div>
                    ) : (
                    'Confirm & Approve'
                    )}
                </Button>
                ) : null}
            </div>
            </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};
