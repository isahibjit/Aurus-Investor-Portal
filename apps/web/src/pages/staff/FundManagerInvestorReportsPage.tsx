import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Clock3,
  Eye,
  FileText,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/Select';
import api from '../../lib/api';
import { formatBytes } from '../../lib/documents';

type InvestorRow = {
  id: string;
  fullName: string;
  status: string;
  avatarUrl?: string | null;
  user?: {
    email?: string | null;
  } | null;
};

type ReportRow = {
  id: string;
  investorId: string;
  fileName: string;
  createdAt: string;
  mimeType?: string;
  docType?: string;
  accessLevel?: string;
  sizeBytes: string;
};

const REPORT_TYPE_OPTIONS = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'ANNUAL', label: 'Annual' },
] as const;

const REPORT_TYPE_LABELS: Record<string, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  ANNUAL: 'Annual',
  REPORT: 'General',
};

export default function FundManagerInvestorReportsPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [selectedReportType, setSelectedReportType] = useState<'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('QUARTERLY');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewReport, setPreviewReport] = useState<ReportRow | null>(null);
  const [reportToDelete, setReportToDelete] = useState<ReportRow | null>(null);

  const { data: investors = [], isLoading: isInvestorsLoading } = useQuery<InvestorRow[]>({
    queryKey: ['fund-manager-directory-investors'],
    queryFn: async () => {
      const response = await api.get('/investors');
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  const investor = useMemo(
    () => investors.find((row) => row.id === id) || null,
    [id, investors],
  );

  const { data: reports = [], isLoading: isReportsLoading } = useQuery<ReportRow[]>({
    queryKey: ['fund-manager-investor-reports', id],
    enabled: Boolean(id && investor?.status === 'COMPLETED'),
    queryFn: async () => {
      const response = await api.get('/documents', {
        params: {
          folderKey: 'REPORTS',
          investorId: id,
        },
      });
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  const openReportMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const response = await api.get(`/documents/${documentId}/download-url`);
      return response.data?.url as string;
    },
    onSuccess: (url) => {
      if (!url) {
        toast.error('Secure report URL was not returned.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: () => {
      toast.error('Unable to open this report.');
    },
  });

  const uploadReportMutation = useMutation({
    mutationFn: async (payload: {
      investorId: string;
      reportType: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
      file: File;
    }) => {
      const formData = new FormData();
      formData.append('file', payload.file);
      formData.append('investorId', payload.investorId);
      formData.append('folderKey', 'REPORTS');
      formData.append('docType', payload.reportType);
      await api.post('/documents/upload', formData);
    },
    onSuccess: async () => {
      toast.success('Report uploaded for review.');
      setIsUploadDialogOpen(false);
      setSelectedReportType('QUARTERLY');
      setSelectedFile(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fund-manager-directory-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-investor-reports', id] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-vault'] }),
      ]);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to upload report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const sendReviewedReportMutation = useMutation({
    mutationFn: async (documentId: string) => {
      await api.post(`/documents/${documentId}/reports/send`);
    },
    onSuccess: async () => {
      toast.success('Reviewed report sent to investor.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fund-manager-directory-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-investor-reports', id] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-vault'] }),
      ]);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to send reviewed report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const deleteReportMutation = useMutation({
    mutationFn: async (documentId: string) => {
      await api.delete(`/documents/${documentId}`);
    },
    onSuccess: async (_data, documentId) => {
      toast.success('Report deleted permanently.');
      if (previewReport?.id === documentId) {
        setPreviewReport(null);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fund-manager-directory-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-investor-reports', id] }),
        queryClient.invalidateQueries({ queryKey: ['fund-manager-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-vault'] }),
      ]);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to delete report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const pendingReports = useMemo(
    () => reports.filter((row) => row.accessLevel === 'INTERNAL_REVIEW'),
    [reports],
  );
  const publishedReports = useMemo(
    () => reports.filter((row) => row.accessLevel === 'INVESTOR_VISIBLE' || !row.accessLevel),
    [reports],
  );

  const shortId = investor?.id?.split('-')[0] || id.split('-')[0] || 'N/A';
  const canUpload = investor?.status === 'COMPLETED';
  const canSubmitUpload = Boolean(canUpload && investor?.id && selectedFile);
  const latestPendingReport = pendingReports[0] || null;
  const latestPublishedReport = publishedReports[0] || null;

  if (!isInvestorsLoading && !investor) {
    return (
      <div className="w-full space-y-6 animate-in fade-in duration-500">
        <PageHeader
          title="Investor Unavailable"
          description="Fund managers can access only investors with completed onboarding."
          breadcrumbs={[
            { label: 'Investors', path: '/app/investors' },
            { label: shortId },
          ]}
          secondaryAction={{
            label: 'Back to Directory',
            onClick: () => navigate('/app/investors'),
          }}
        />

        <Card className="border-border/60 p-8 text-center">
          <p className="text-base font-semibold text-text-primary">
            This investor is not available in the fund manager directory.
          </p>
          <p className="mt-2 text-sm text-text-secondary">
            Only fully onboarded investors are visible here.
          </p>
          <div className="mt-5">
            <Button onClick={() => navigate('/app/investors')}>
              Return to Investor Directory
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const handleUploadSubmit = () => {
    if (!investor?.id || !selectedFile) {
      toast.error('Choose a report file first.');
      return;
    }

    const lowerName = selectedFile.name.toLowerCase();
    if (selectedFile.type !== 'application/pdf' && !lowerName.endsWith('.pdf')) {
      toast.error('Only PDF reports are allowed.');
      return;
    }

    uploadReportMutation.mutate({
      investorId: investor.id,
      reportType: selectedReportType,
      file: selectedFile,
    });
  };

  return (
    <>
      <div className="w-full space-y-6 animate-in fade-in duration-500">
        <PageHeader
          title={investor?.fullName || 'Investor Report Desk'}
          description="Upload investor reports, review staged files, and publish them to the investor vault."
          breadcrumbs={[
            { label: 'Investors', path: '/app/investors' },
            { label: shortId },
          ]}
          secondaryAction={{
            label: 'Back to Directory',
            onClick: () => navigate('/app/investors'),
          }}
          primaryAction={
            canUpload
              ? {
                  label: 'Upload Report',
                  icon: Upload,
                  onClick: () => setIsUploadDialogOpen(true),
                }
              : undefined
          }
        />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <Card className="overflow-hidden border-border/60 xl:col-span-1">
            <div className="border-b border-border/60 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
                    Investor Report Desk
                  </p>
                  <p className="mt-2 truncate text-2xl font-bold text-text-primary">
                    {investor?.fullName || 'Loading investor'}
                  </p>
                  <p className="mt-1 truncate text-sm text-text-secondary">
                    {investor?.user?.email || 'No email available'}
                  </p>
                </div>
                {investor?.avatarUrl ? (
                  <img
                    src={investor.avatarUrl}
                    alt={investor.fullName}
                    className="h-14 w-14 rounded-full border border-border object-cover"
                  />
                ) : null}
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                <StatusPill label="Investor ID" value={shortId} tone="neutral" />
                <StatusPill
                  label="Onboarding"
                  value={investor?.status === 'COMPLETED' ? 'Completed' : investor?.status || 'Loading'}
                  tone={canUpload ? 'success' : 'warning'}
                />
                <StatusPill
                  label="Access"
                  value={canUpload ? 'Upload enabled' : 'Locked'}
                  tone={canUpload ? 'primary' : 'warning'}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3">
              <InfoBlock
                label="Pending Review"
                value={
                  latestPendingReport
                    ? `${REPORT_TYPE_LABELS[String(latestPendingReport.docType || 'REPORT')] || 'General'} report ready for review`
                    : 'No report waiting right now'
                }
              />
              <InfoBlock
                label="Latest Published"
                value={
                  latestPublishedReport
                    ? latestPublishedReport.fileName
                    : 'Nothing has been published yet'
                }
              />
              <InfoBlock
                label="Workflow"
                value={
                  canUpload
                    ? 'Upload, review in modal, then publish to the investor vault.'
                    : 'Reports remain locked until onboarding is completed.'
                }
              />
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-1">
            <SummaryCard
              label="Pending Review"
              value={String(pendingReports.length)}
              helper="Uploaded and waiting to be sent"
              icon={<Clock3 size={16} className="text-warning" />}
            />
            <SummaryCard
              label="Published"
              value={String(publishedReports.length)}
              helper="Visible in the investor vault"
              icon={<Eye size={16} className="text-success" />}
            />
            <SummaryCard
              label="Total Reports"
              value={String(reports.length)}
              helper="All report files for this investor"
              icon={<FileText size={16} className="text-primary" />}
            />
          </div>
        </div>

        {!canUpload && !isInvestorsLoading ? (
          <Card className="border-warning/40 bg-warning/5 p-5">
            <p className="text-sm font-semibold text-text-primary">
              Report uploads are available only after this investor reaches completed onboarding.
            </p>
          </Card>
        ) : null}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card className="border-border/60 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Pending Review</h2>
                <p className="text-sm text-text-secondary">
                  Review the uploaded report, then publish it to the investor.
                </p>
              </div>
              <div className="rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-xs font-semibold text-warning">
                {pendingReports.length} waiting
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {isReportsLoading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={`pending-loading-${idx}`}
                    className="h-20 animate-pulse rounded-2xl border border-border/60 bg-surface-muted/40"
                  />
                ))
              ) : pendingReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-text-secondary">
                  No reports are awaiting review for this investor.
                </div>
              ) : (
                pendingReports.map((report) => (
                  <ReportRowCard
                    key={report.id}
                    report={report}
                    primaryLabel={sendReviewedReportMutation.isPending ? 'Sending...' : 'Send to Investor'}
                    primaryIcon={<Send size={14} />}
                    onPrimaryClick={() => sendReviewedReportMutation.mutate(report.id)}
                    primaryDisabled={sendReviewedReportMutation.isPending}
                    onSecondaryClick={() => setPreviewReport(report)}
                    onDeleteClick={() => setReportToDelete(report)}
                    deleteDisabled={deleteReportMutation.isPending}
                  />
                ))
              )}
            </div>
          </Card>

          <Card className="border-border/60 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Published Reports</h2>
                <p className="text-sm text-text-secondary">
                  Reports already visible to the investor.
                </p>
              </div>
              <div className="rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs font-semibold text-success">
                {publishedReports.length} live
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {isReportsLoading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={`published-loading-${idx}`}
                    className="h-20 animate-pulse rounded-2xl border border-border/60 bg-surface-muted/40"
                  />
                ))
              ) : publishedReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-text-secondary">
                  No published reports yet for this investor.
                </div>
              ) : (
                publishedReports.map((report) => (
                  <ReportRowCard
                    key={report.id}
                    report={report}
                    primaryLabel="View Report"
                    primaryIcon={<ArrowUpRight size={14} />}
                    onPrimaryClick={() => openReportMutation.mutate(report.id)}
                    onDeleteClick={() => setReportToDelete(report)}
                    deleteDisabled={deleteReportMutation.isPending}
                  />
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <DocumentPreviewDialog
        open={!!previewReport}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewReport(null);
          }
        }}
        document={
          previewReport
            ? {
                id: previewReport.id,
                fileName: previewReport.fileName,
                mimeType: previewReport.mimeType || 'application/pdf',
                sizeBytes: previewReport.sizeBytes,
              }
            : null
        }
        onDownload={(docId) => openReportMutation.mutate(docId)}
      />

      <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Upload Investor Report</DialogTitle>
            <DialogDescription>
              Reports uploaded by fund managers are staged for internal review before investor delivery.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="rounded-2xl border border-border/70 bg-surface-muted/30 p-4">
              <p className="text-sm font-semibold text-text-primary">
                {investor?.fullName || 'Investor'}
              </p>
              <p className="mt-1 text-xs text-text-secondary">Investor ID {shortId}</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">Report Type</label>
              <Select
                value={selectedReportType}
                onValueChange={(value) =>
                  setSelectedReportType(value as 'MONTHLY' | 'QUARTERLY' | 'ANNUAL')
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose report type" />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">PDF File</label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
                className="block w-full text-sm text-text-secondary file:mr-4 file:rounded-lg file:border-0 file:bg-primary/10 file:px-4 file:py-2 file:font-semibold file:text-primary hover:file:bg-primary/15"
              />
              <p className="text-xs text-text-secondary">
                Only PDF reports are accepted. The uploaded file remains internal until you send it.
              </p>
            </div>

            {selectedFile ? (
              <div className="rounded-2xl border border-border/70 bg-surface-muted/30 p-4 text-sm">
                <p className="font-semibold text-text-primary">{selectedFile.name}</p>
                <p className="mt-1 text-text-secondary">
                  {formatBytes(String(selectedFile.size))}
                </p>
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsUploadDialogOpen(false)}
              disabled={uploadReportMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUploadSubmit}
              disabled={!canSubmitUpload || uploadReportMutation.isPending}
            >
              {uploadReportMutation.isPending ? 'Uploading...' : 'Upload for Review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!reportToDelete}
        title="Delete Report"
        description={`Are you sure you want to permanently delete "${reportToDelete?.fileName || 'this report'}"? This cannot be undone and removes it from the investor vault if it was already published.`}
        confirmLabel={deleteReportMutation.isPending ? 'Deleting...' : 'Delete Forever'}
        destructive
        onConfirm={() => {
          if (reportToDelete) {
            deleteReportMutation.mutate(reportToDelete.id);
          }
        }}
        onCancel={() => {
          if (!deleteReportMutation.isPending) {
            setReportToDelete(null);
          }
        }}
      />
    </>
  );
}

function SummaryCard({
  label,
  value,
  helper,
  icon,
}: {
  label: string;
  value: string;
  helper: string;
  icon: ReactNode;
}) {
  return (
    <Card className="border-border/60 p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
          {label}
        </p>
        {icon}
      </div>
      <p className="mt-3 text-3xl font-bold text-text-primary">{value}</p>
      <p className="mt-1 text-xs text-text-secondary">{helper}</p>
    </Card>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-surface-muted/40 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
        {label}
      </p>
      <p className="mt-1 text-text-primary">{value}</p>
    </div>
  );
}

function StatusPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'neutral' | 'primary' | 'success' | 'warning';
}) {
  const toneClassName =
    tone === 'success'
      ? 'border-success/20 bg-success/10 text-success'
      : tone === 'warning'
        ? 'border-warning/20 bg-warning/10 text-warning'
        : tone === 'primary'
          ? 'border-primary/20 bg-primary/10 text-primary'
          : 'border-border/70 bg-background text-text-primary';

  return (
    <div className={`rounded-full border px-3 py-2 ${toneClassName}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] opacity-70">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-semibold">{value}</p>
    </div>
  );
}

function ReportRowCard({
  report,
  primaryLabel,
  primaryIcon,
  onPrimaryClick,
  onSecondaryClick,
  onDeleteClick,
  primaryDisabled = false,
  deleteDisabled = false,
}: {
  report: ReportRow;
  primaryLabel: string;
  primaryIcon: ReactNode;
  onPrimaryClick: () => void;
  onSecondaryClick?: () => void;
  onDeleteClick?: () => void;
  primaryDisabled?: boolean;
  deleteDisabled?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-surface/80 p-4 transition-colors hover:border-primary/30">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-text-primary">
            {report.fileName}
          </p>
          <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface-muted/40 px-2.5 py-1 text-[11px] font-semibold text-text-secondary">
            <ShieldCheck size={12} className="text-primary" />
            Ready for secure review
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
            <span>{REPORT_TYPE_LABELS[String(report.docType || 'REPORT')] || 'General'}</span>
            <span>|</span>
            <span>{new Date(report.createdAt).toLocaleDateString()}</span>
            <span>|</span>
            <span>{formatBytes(report.sizeBytes)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onSecondaryClick ? (
            <Button size="sm" variant="outline" onClick={onSecondaryClick}>
              Review
            </Button>
          ) : null}
          {onDeleteClick ? (
            <Button
              size="sm"
              variant="destructive"
              onClick={onDeleteClick}
              disabled={deleteDisabled}
              className="gap-2"
            >
              <Trash2 size={14} />
              Delete
            </Button>
          ) : null}
          <Button
            size="sm"
            onClick={onPrimaryClick}
            disabled={primaryDisabled}
            className="gap-2"
          >
            {primaryIcon}
            {primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
