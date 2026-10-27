import React, { useState, useEffect, useRef } from 'react';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { 
  FileText, 
  CheckCircle2, 
  ExternalLink, 
  AlertTriangle, 
  Maximize, 
  Minimize,
  Undo2,
  AlertCircle,
  X
} from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { cn } from '../../lib/utils';

interface SubscriptionConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investor: any;
  onConfirm: () => void;
  isConfirming: boolean;
  onReject: (remarks: string) => void;
  isRejecting: boolean;
  onDownload: (docId: string) => void;
}

export const SubscriptionConfirmationDialog: React.FC<SubscriptionConfirmationDialogProps> = ({
  open,
  onOpenChange,
  investor,
  onConfirm,
  isConfirming,
  onReject,
  isRejecting,
  onDownload,
}) => {
  const [reviewIndex, setReviewIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRejectMode, setIsRejectMode] = useState(false);
  const [remarks, setRemarks] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setReviewIndex(0);
      setIsRejectMode(false);
      setRemarks('');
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
    (doc: any) => 
      doc.docType === 'SUBSCRIPTION' || 
      doc.folderKey === 'SUBSCRIPTION_DOCUMENTS' || 
      doc.folderKey === '03_Subscription_Documents'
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

  const handleReject = () => {
    if (!remarks.trim()) return;
    onReject(remarks);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className={cn(
          "max-w-4xl w-[90vw] p-6 overflow-hidden border-border/40 shadow-2xl transition-all duration-300",
          isRejectMode ? "max-w-md" : "max-w-4xl"
        )}
      >
        <VisuallyHidden>
            <DialogTitle>{isRejectMode ? 'Request Resignature' : 'Confirm Subscription'}</DialogTitle>
            <DialogDescription>
              {isRejectMode 
                ? `Provide a reason for requesting a resignature from ${investor?.fullName}.`
                : `Review signed subscription documents for ${investor?.fullName}.`
              }
            </DialogDescription>
        </VisuallyHidden>

        <DialogHeader>
            <div className="flex items-center justify-between gap-4">
                <DialogTitle>
                  {isRejectMode 
                    ? 'Request Resignature' 
                    : `Confirm Subscription (${reviewIndex + 1} of ${docCount})`
                  }
                </DialogTitle>
                {isRejectMode && (
                  <Button variant="ghost" size="icon" onClick={() => setIsRejectMode(false)} className="h-8 w-8 rounded-full">
                    <X size={16} />
                  </Button>
                )}
            </div>
            <DialogDescription>
              {isRejectMode 
                ? "Enter the remarks that will be sent to the investor explaining why they need to sign again."
                : `Review the signed subscription documents for ${investor?.fullName} before confirming.`
              }
            </DialogDescription>
        </DialogHeader>

        {!isRejectMode ? (
          <div className="space-y-4 my-4">
            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-[10px] font-bold uppercase tracking-widest text-text-secondary">
                <span>Review Progress</span>
                <span>{reviewIndex + 1} of {docCount} Documents</span>
              </div>
              <div className="w-full bg-surface-muted h-1 rounded-full overflow-hidden">
                <div 
                  className="bg-primary h-full transition-all duration-500 ease-in-out" 
                  style={{ width: docCount > 0 ? `${((reviewIndex + 1) / docCount) * 100}%` : '0%' }}
                />
              </div>
            </div>

            <div 
              ref={containerRef}
              className={cn(
                "bg-surface rounded-xl border border-border overflow-hidden flex items-center justify-center relative shadow-inner group",
                isFullscreen ? "h-screen w-screen" : "h-[500px]"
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

              {docCount === 0 ? (
                <div className="text-center p-8">
                  <AlertTriangle size={32} className="text-warning mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-medium text-text-secondary">No subscription documents found.</p>
                </div>
              ) : isLoadingUrl ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="h-8 w-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                  <p className="text-xs font-medium text-text-secondary">Securing connection...</p>
                </div>
              ) : currentDocUrl ? (
                currentDoc?.mimeType?.includes('pdf') || currentDoc?.fileName?.toLowerCase().endsWith('.pdf') ? (
                  <iframe 
                    src={currentDocUrl} 
                    className="w-full h-full border-none" 
                    title="Subscription Document Preview"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-4">
                      <FileText size={48} className="text-text-secondary" />
                      <p className="text-sm font-medium text-text-secondary">Preview not available for this file type.</p>
                       <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={() => onDownload(currentDoc?.id)}
                          >
                          <ExternalLink size={14} className="mr-2" />
                          Open in New Tab
                      </Button>
                  </div>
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
              
             {currentDoc && (
              <div className="flex items-center justify-between p-3 bg-surface-muted/50 rounded-lg border border-border/50">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 bg-primary/10 rounded-md text-primary">
                        <FileText size={14} />
                    </div>
                    <span className="text-xs font-bold text-text-primary truncate" title={currentDoc?.fileName}>
                        {currentDoc?.fileName}
                    </span>
                </div>
                <span className="shrink-0 text-[10px] font-bold text-text-secondary opacity-40 uppercase tracking-widest">
                    Signed Document
                </span>
              </div>
             )}
          </div>
        ) : (
          <div className="my-6 space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="p-4 bg-warning/5 border border-warning/20 rounded-xl flex gap-3">
              <AlertCircle size={20} className="text-warning shrink-0 mt-0.5" />
              <p className="text-xs text-text-secondary leading-relaxed">
                Requesting a resignature will move the investor back to the <strong>KYC Approved</strong> stage and notify them that they need to sign the documents again.
              </p>
            </div>
            
            <div className="space-y-2">
              <label htmlFor="remarks" className="text-sm font-medium text-text-primary mb-1 block">
                Remarks / Reason for Resignature
              </label>
              <textarea
                id="remarks"
                className="w-full h-32 p-3 bg-surface border border-border rounded-xl text-sm focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition-all resize-none"
                placeholder="e.g. The signature on page 4 is illegible. Please sign again clearly."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
          {!isRejectMode ? (
            <>
              <div className="flex items-center gap-2">
                  <Button 
                      variant="outline" 
                      onClick={() => onOpenChange(false)}
                      disabled={isConfirming}
                  >
                      Cancel
                  </Button>
                  <Button 
                      variant="ghost" 
                      onClick={() => setIsRejectMode(true)}
                      disabled={isConfirming || docCount === 0}
                      className="text-text-secondary hover:text-danger hover:bg-danger/5 font-bold"
                  >
                      Request Resignature
                  </Button>
              </div>
              
              <div className="flex items-center gap-2">
                  {reviewIndex > 0 && (
                  <Button 
                      variant="outline" 
                      onClick={() => setReviewIndex(prev => prev - 1)}
                      disabled={isConfirming}
                  >
                      Previous
                  </Button>
                  )}
                  
                  {reviewIndex < docCount - 1 ? (
                  <Button 
                      onClick={() => setReviewIndex(prev => prev + 1)}
                      disabled={isConfirming}
                  >
                      Next Document
                  </Button>
                  ) : (
                  <Button 
                      onClick={onConfirm}
                      disabled={isConfirming || docCount === 0}
                      variant="primary"
                      className="min-w-[150px]"
                  >
                      {isConfirming ? (
                      <div className="flex items-center gap-2">
                          <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          Confirming...
                      </div>
                      ) : (
                      <>
                          <CheckCircle2 size={16} className="mr-2" />
                          Confirm Subscription
                      </>
                      )}
                  </Button>
                  )}
              </div>
            </>
          ) : (
            <>
              <Button 
                variant="outline" 
                onClick={() => setIsRejectMode(false)}
                disabled={isRejecting}
              >
                Back to Review
              </Button>
              <Button 
                variant="destructive"
                onClick={handleReject}
                disabled={isRejecting || !remarks.trim()}
                className="min-w-[150px]"
              >
                {isRejecting ? (
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Sending...
                  </div>
                ) : (
                  <>
                    <Undo2 size={16} className="mr-2" />
                    Send Request
                  </>
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
