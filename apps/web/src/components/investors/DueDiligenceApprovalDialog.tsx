import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { AlertTriangle, CheckCircle2, ExternalLink, FileText } from 'lucide-react';
import api from '../../lib/api';

interface DueDiligenceApprovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investorName: string;
  document: {
    id: string;
    fileName: string;
    mimeType?: string | null;
  } | null;
  uploadedAt?: string | null;
  onApprove: () => void;
  isApproving: boolean;
  onDownload: (docId: string) => void;
}

export const DueDiligenceApprovalDialog: React.FC<DueDiligenceApprovalDialogProps> = ({
  open,
  onOpenChange,
  investorName,
  document,
  uploadedAt,
  onApprove,
  isApproving,
  onDownload,
}) => {
  const { data: documentUrl, isLoading } = useQuery({
    queryKey: ['due-diligence-approval-preview', document?.id],
    enabled: open && !!document?.id,
    queryFn: async () => {
      const res = await api.get(`documents/${document!.id}/download-url`);
      return res.data?.url as string;
    },
  });

  const isPdf =
    document?.mimeType?.includes('pdf') ||
    document?.fileName?.toLowerCase().endsWith('.pdf');
  const isImage = document?.mimeType?.startsWith('image/');
  const uploadedLabel = uploadedAt
    ? new Date(uploadedAt).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[92vw] p-6">
        <DialogHeader>
          <DialogTitle>Review Due Diligence Report</DialogTitle>
          <DialogDescription>
            Review the DD report uploaded for {investorName} before granting final approval.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-muted/30 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text-primary truncate">
                {document?.fileName || 'Due diligence report'}
              </p>
              {uploadedLabel && (
                <p className="text-xs text-text-secondary mt-1">
                  Uploaded on {uploadedLabel}
                </p>
              )}
            </div>
            {document?.id && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onDownload(document.id)}
              >
                <ExternalLink size={14} className="mr-2" />
                Open
              </Button>
            )}
          </div>

          <div className="h-[65vh] overflow-hidden rounded-2xl border border-border bg-surface-muted/20 flex items-center justify-center">
            {!document ? (
              <div className="text-center p-8">
                <AlertTriangle size={32} className="text-warning mx-auto mb-3 opacity-60" />
                <p className="text-sm font-medium text-text-secondary">
                  No due diligence report is available for review.
                </p>
              </div>
            ) : isLoading ? (
              <div className="flex flex-col items-center gap-3">
                <div className="h-8 w-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-xs font-medium text-text-secondary">Loading report preview...</p>
              </div>
            ) : documentUrl ? (
              isPdf ? (
                <iframe
                  src={documentUrl}
                  className="w-full h-full border-none bg-white"
                  title="Due Diligence Report Preview"
                />
              ) : isImage ? (
                <img
                  src={documentUrl}
                  alt={document.fileName}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <div className="text-center p-8">
                  <FileText size={32} className="text-text-secondary mx-auto mb-3 opacity-60" />
                  <p className="text-sm font-medium text-text-secondary">
                    Preview is not available for this file type.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => onDownload(document.id)}
                  >
                    <ExternalLink size={14} className="mr-2" />
                    Open in New Tab
                  </Button>
                </div>
              )
            ) : (
              <div className="text-center p-8">
                <AlertTriangle size={32} className="text-warning mx-auto mb-3 opacity-60" />
                <p className="text-sm font-medium text-text-secondary">
                  Report preview is unavailable.
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isApproving}>
            Cancel
          </Button>
          <Button onClick={onApprove} disabled={isApproving || !document}>
            {isApproving ? (
              'Approving...'
            ) : (
              <>
                <CheckCircle2 size={16} className="mr-2" />
                Approve KYC
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
