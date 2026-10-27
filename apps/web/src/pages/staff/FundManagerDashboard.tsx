import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowUpRight,
  AlertTriangle,
  BarChart3,
  Calendar,
  Clock3,
  FileText,
  ShieldCheck,
  Upload,
  Users,
  Maximize,
  Minimize,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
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
import { useRef } from 'react';
import { cn } from '../../lib/utils';

type ReportRow = {
  id: string;
  investorId: string;
  fileName: string;
  createdAt: string;
  docType?: string;
  accessLevel?: string;
  investor?: {
    id: string;
    fullName: string;
    email?: string | null;
  };
};

type InvestorOption = {
  id: string;
  fullName: string;
  email: string;
  status: string;
};

const REPORT_TYPES = new Set(['ANNUAL', 'QUARTERLY', 'MONTHLY', 'REPORT']);
const REPORT_TYPE_OPTIONS = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'ANNUAL', label: 'Annual' },
] as const;

const REPORT_TYPE_LABELS: Record<string, string> = {
  ANNUAL: 'Annual',
  QUARTERLY: 'Quarterly',
  MONTHLY: 'Monthly',
  REPORT: 'General',
};

export default function FundManagerDashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [selectedInvestorId, setSelectedInvestorId] = useState('');
  const [selectedReportType, setSelectedReportType] = useState<'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('QUARTERLY');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!previewContainerRef.current) return;
    if (!document.fullscreenElement) {
      previewContainerRef.current.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  useEffect(() => {
    if (!selectedFile) {
      setUploadPreviewUrl(null);
      setIsPreviewLoading(false);
      return;
    }
    const isPdf =
      selectedFile.type === 'application/pdf' ||
      selectedFile.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setUploadPreviewUrl(null);
      setIsPreviewLoading(false);
      return;
    }
    setIsPreviewLoading(true);
    const objectUrl = URL.createObjectURL(selectedFile);
    setUploadPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const { data: investors = [] } = useQuery<InvestorOption[]>({
    queryKey: ['fund-manager-investors'],
    queryFn: async () => {
      const response = await api.get('/investors');
      const rows = Array.isArray(response.data) ? response.data : [];
      return rows.map((row: any) => ({
        id: String(row.id),
        fullName: String(row.fullName || 'Investor'),
        email: String(row.user?.email || ''),
        status: String(row.status || ''),
      }));
    },
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['fund-manager-reports'],
    queryFn: async () => {
      const response = await api.get('/documents', {
        params: { folderKey: 'REPORTS' },
      });
      const rows = (Array.isArray(response.data) ? response.data : []) as ReportRow[];
      return rows.filter((row) => REPORT_TYPES.has(String(row.docType || '')));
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
      toast.success('Report uploaded for review. Send it after verification.');
      setIsUploadDialogOpen(false);
      setSelectedInvestorId('');
      setSelectedReportType('QUARTERLY');
      setSelectedFile(null);
      await Promise.all([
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
      toast.success('Reviewed report sent to investor and email dispatched.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fund-manager-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-vault'] }),
      ]);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to send reviewed report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const sentReports = useMemo(
    () => reports.filter((item) => item.accessLevel === 'INVESTOR_VISIBLE'),
    [reports],
  );
  const pendingReviewReports = useMemo(
    () => reports.filter((item) => item.accessLevel === 'INTERNAL_REVIEW'),
    [reports],
  );

  const summary = useMemo(() => {
    const monthly = sentReports.filter((item) => item.docType === 'MONTHLY').length;
    const quarterly = sentReports.filter((item) => item.docType === 'QUARTERLY').length;
    const annual = sentReports.filter((item) => item.docType === 'ANNUAL').length;
    const now = new Date();
    const currentMonth = sentReports.filter((item) => {
      const createdAt = new Date(item.createdAt);
      return (
        createdAt.getFullYear() === now.getFullYear() &&
        createdAt.getMonth() === now.getMonth()
      );
    }).length;

    return {
      monthly,
      quarterly,
      annual,
      currentMonth,
      total: sentReports.length,
      pendingReview: pendingReviewReports.length,
      investorCoverage: new Set(sentReports.map((item) => item.investorId)).size,
    };
  }, [pendingReviewReports.length, sentReports]);

  const recentReports = useMemo(() => sentReports.slice(0, 8), [sentReports]);
  const completedInvestors = useMemo(
    () => investors.filter((item) => item.status === 'COMPLETED'),
    [investors],
  );

  const selectedInvestor = useMemo(
    () => completedInvestors.find((item) => item.id === selectedInvestorId) || null,
    [completedInvestors, selectedInvestorId],
  );
  const eligibleInvestorCount = completedInvestors.length;
  const monthlyTarget = eligibleInvestorCount;
  const monthlyCompletionPercent =
    monthlyTarget > 0
      ? Math.min(100, Math.round((summary.currentMonth / monthlyTarget) * 100))
      : 0;
  const coveragePercent =
    eligibleInvestorCount > 0
      ? Math.min(
          100,
          Math.round((summary.investorCoverage / eligibleInvestorCount) * 100),
        )
      : 0;
  const reviewBacklogPercent =
    summary.total + summary.pendingReview > 0
      ? Math.round(
          (summary.pendingReview / (summary.total + summary.pendingReview)) * 100,
        )
      : 0;

  const canSubmitUpload = Boolean(selectedInvestor && selectedFile);

  const handleUploadSubmit = () => {
    if (!selectedInvestor || !selectedFile) {
      toast.error('Select a completed investor and report file first.');
      return;
    }
    const lowerName = selectedFile.name.toLowerCase();
    if (
      selectedFile.type !== 'application/pdf' &&
      !lowerName.endsWith('.pdf')
    ) {
      toast.error('Only PDF reports are allowed.');
      return;
    }

    uploadReportMutation.mutate({
      investorId: selectedInvestor.id,
      reportType: selectedReportType,
      file: selectedFile,
    });
  };

  return (
    <>
      <div className="space-y-8 w-full animate-in fade-in duration-500">
        <PageHeader
          title="Fund Reporting Desk"
          breadcrumbs={[{ label: 'Operations' }, { label: 'Reports' }]}
          primaryAction={{
            label: 'Open Investor Directory',
            icon: Upload,
            onClick: () => navigate('/app/investors'),
          }}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          <Card className="p-5 border-border/60 bg-gradient-to-br from-primary/10 via-surface to-surface">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">Monthly</p>
              <Calendar size={16} className="text-primary" />
            </div>
            <p className="mt-3 text-3xl font-bold text-text-primary">{summary.monthly}</p>
            <p className="text-xs text-text-secondary mt-1">Statements delivered this cycle</p>
          </Card>

          <Card className="p-5 border-border/60 bg-gradient-to-br from-surface-muted/70 via-surface to-surface">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">Quarterly</p>
              <BarChart3 size={16} className="text-primary" />
            </div>
            <p className="mt-3 text-3xl font-bold text-text-primary">{summary.quarterly}</p>
            <p className="text-xs text-text-secondary mt-1">Quarterly performance packs</p>
          </Card>

          <Card className="p-5 border-border/60 bg-gradient-to-br from-surface via-surface to-primary/10">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">Annual</p>
              <FileText size={16} className="text-primary" />
            </div>
            <p className="mt-3 text-3xl font-bold text-text-primary">{summary.annual}</p>
            <p className="text-xs text-text-secondary mt-1">Year-end consolidated reports</p>
          </Card>

          <Card className="p-5 border-border/60 bg-gradient-to-br from-warning/10 via-surface to-surface">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">Pending Review</p>
              <Clock3 size={16} className="text-warning" />
            </div>
            <p className="mt-3 text-3xl font-bold text-text-primary">{summary.pendingReview}</p>
            <p className="text-xs text-text-secondary mt-1">Awaiting approval before send</p>
          </Card>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <Card className="xl:col-span-8 p-6 border-border/60">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Pending Review Queue</h2>
                <p className="text-xs text-text-secondary">Verify report then send to investor with direct email notification</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('/app/reports')}>
                Open Reports
              </Button>
            </div>

            <div className="space-y-3">
              {pendingReviewReports.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-text-secondary">
                  No reports pending review.
                </div>
              ) : (
                pendingReviewReports.map((report) => (
                  <div
                    key={report.id}
                    className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between rounded-xl border border-border/60 p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary truncate">{report.fileName}</p>
                      <p className="text-xs text-text-secondary mt-1">
                        {report.investor?.fullName || 'Investor'} | {REPORT_TYPE_LABELS[String(report.docType || 'REPORT')] || report.docType || 'General'} | {new Date(report.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 self-start md:self-auto">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openReportMutation.mutate(report.id)}
                      >
                        Review
                        <ArrowUpRight size={14} className="ml-1" />
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => sendReviewedReportMutation.mutate(report.id)}
                        disabled={sendReviewedReportMutation.isPending}
                      >
                        {sendReviewedReportMutation.isPending ? 'Sending...' : 'Send to Investor'}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="xl:col-span-4 space-y-6">
            <Card className="p-0 overflow-hidden border-border/60">
              <div className="px-6 py-5 border-b border-border/60 bg-gradient-to-br from-primary/15 via-surface to-surface">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-text-primary">Dispatch Performance</h3>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
                    Monthly Cadence
                  </span>
                </div>
                <div className="mt-4 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-text-secondary">
                      Sent This Month
                    </p>
                    <p className="text-4xl leading-none font-bold text-text-primary mt-1">
                      {summary.currentMonth}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wide text-text-secondary">
                      Progress
                    </p>
                    <p className="text-2xl leading-none font-bold text-primary mt-1">
                      {monthlyCompletionPercent}%
                    </p>
                    <p className="text-[11px] text-text-secondary mt-1">
                      Target {monthlyTarget}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text-primary">Monthly target coverage</span>
                    <span className="text-text-secondary">
                      {summary.currentMonth}/{monthlyTarget || 0}
                    </span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-500"
                      style={{ width: `${monthlyCompletionPercent}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-border/70 bg-surface-muted/50 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-text-secondary">Pending Queue</p>
                    <p className="text-xl font-bold text-text-primary mt-1">
                      {summary.pendingReview}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-surface-muted/50 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-text-secondary">Published</p>
                    <p className="text-xl font-bold text-text-primary mt-1">{summary.total}</p>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-6 border-border/60">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-text-primary">Investor Coverage</h3>
                <Users size={16} className="text-primary" />
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text-primary">Eligible investors covered</span>
                    <span className="text-text-secondary">
                      {summary.investorCoverage}/{eligibleInvestorCount}
                    </span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-success transition-all duration-500"
                      style={{ width: `${coveragePercent}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-text-secondary">
                    {coveragePercent}% coverage of completed investor base
                  </p>
                </div>

                <div className="rounded-lg border border-border/70 bg-surface-muted/40 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text-primary">Review backlog ratio</span>
                    <span className="text-text-secondary">{reviewBacklogPercent}%</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-warning transition-all duration-500"
                      style={{ width: `${reviewBacklogPercent}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-border/70 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-text-secondary mb-2">
                    Access Guardrails
                  </p>
                  <div className="space-y-2 text-xs text-text-secondary">
                    <div className="flex items-start gap-2">
                      <ShieldCheck size={14} className="mt-0.5 text-primary" />
                      <span>Only COMPLETED investors are eligible for report upload.</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Clock3 size={14} className="mt-0.5 text-primary" />
                      <span>Reports are staged for review before investor delivery.</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>

        <Card className="p-6 border-border/60">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-text-primary">Recently Sent Reports</h2>
              <p className="text-xs text-text-secondary">Investor-visible reports already dispatched by email</p>
            </div>
          </div>
          <div className="space-y-3">
            {recentReports.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-text-secondary">
                No sent reports yet.
              </div>
            ) : (
              recentReports.map((report) => (
                <div
                  key={report.id}
                  className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between rounded-xl border border-border/60 p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">{report.fileName}</p>
                    <p className="text-xs text-text-secondary mt-1">
                      {report.investor?.fullName || 'Investor'} | {REPORT_TYPE_LABELS[String(report.docType || 'REPORT')] || report.docType || 'General'} | {new Date(report.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="self-start md:self-auto"
                    onClick={() => openReportMutation.mutate(report.id)}
                  >
                    Open
                    <ArrowUpRight size={14} className="ml-1" />
                  </Button>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Dialog
        open={isUploadDialogOpen}
        onOpenChange={(open) => {
          setIsUploadDialogOpen(open);
          if (!open) {
            setSelectedFile(null);
            setIsPreviewLoading(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle>Upload Investor Report</DialogTitle>
            <DialogDescription>
              Choose investor and report frequency. The selected PDF is rendered below automatically for review before upload.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 overflow-y-auto pr-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-primary mb-1 block tracking-wide">Investor</label>
                <Select value={selectedInvestorId} onValueChange={setSelectedInvestorId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select investor" />
                  </SelectTrigger>
                  <SelectContent>
                    {completedInvestors.length === 0 && (
                      <div className="px-3 py-2 text-xs text-text-secondary">
                        No investors are COMPLETED yet.
                      </div>
                    )}
                    {completedInvestors.map((investor) => (
                      <SelectItem key={investor.id} value={investor.id}>
                        {investor.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedInvestor?.email && (
                  <p className="text-[11px] text-text-secondary">Mail target: {selectedInvestor.email}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-text-primary mb-1 block tracking-wide">Report Frequency</label>
                <Select value={selectedReportType} onValueChange={(value) => setSelectedReportType(value as 'MONTHLY' | 'QUARTERLY' | 'ANNUAL')}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select frequency" />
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
            </div>


            <div className="space-y-3">
              {!selectedFile ? (
                <div className="relative group">
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(event) => {
                      const file = event.target.files?.[0] || null;
                      setSelectedFile(file);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <div className="w-full h-[52vh] min-h-[320px] rounded-2xl border-2 border-dashed border-border/60 bg-surface-muted/30 flex flex-col items-center justify-center gap-6 p-8 transition-all group-hover:border-primary/40 group-hover:bg-primary/5">
                    <div className="p-6 rounded-3xl bg-surface shadow-xl border border-border/50 text-text-secondary group-hover:text-primary transition-all group-hover:scale-110 group-hover:-rotate-3">
                      <Upload size={40} strokeWidth={1.5} />
                    </div>
                    <div className="text-center space-y-2">
                       <h3 className="text-lg font-bold text-text-primary">Upload Report Document</h3>
                       <p className="text-sm text-text-secondary max-w-[320px] mx-auto leading-relaxed">
                         Drag and drop your PDF report here, or click to browse your local storage.
                       </p>
                    </div>
                    <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-surface-muted border border-border/60 text-[10px] font-bold uppercase tracking-wider text-text-secondary">
                        <ShieldCheck size={14} className="text-success" />
                        Secure Document Processor
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 animate-in fade-in zoom-in-95 duration-500">
                  <div className="w-full overflow-hidden rounded-xl border border-border/60 bg-surface shadow-sm group">
                    <header className="border-b border-border bg-surface px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                            <FileText size={18} />
                          </div>
                          <div className="min-w-0">
                            <p
                              className="truncate text-sm font-semibold text-text-primary"
                              title={selectedFile?.name || 'No report selected'}
                            >
                              {selectedFile?.name || 'No report selected'}
                            </p>
                            <p className="text-[10px] uppercase tracking-wide text-text-secondary">
                              {selectedFile ? `${formatBytes(selectedFile.size)} | Local draft` : 'Upload-ready preview'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button 
                                variant="ghost" 
                                size="sm" 
                                onClick={() => setSelectedFile(null)}
                                className="h-8 px-2 text-text-secondary hover:text-danger hover:bg-danger/5 text-[10px] font-bold uppercase"
                            >
                                <X size={14} className="mr-1.5" />
                                Replace
                            </Button>
                            <div className="flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2.5 py-1">
                                <ShieldCheck size={10} className="text-success" />
                                <span className="text-[9px] font-bold uppercase text-success tracking-wider">
                                    Encrypted
                                </span>
                            </div>
                        </div>
                      </div>
                    </header>

                    <div 
                      ref={previewContainerRef}
                      className={cn(
                        "relative w-full overflow-hidden bg-surface-muted/30 transition-all duration-300",
                        isFullscreen ? "h-screen w-screen z-[9999] fixed inset-0" : "h-[45vh] min-h-[300px]"
                      )}
                    >
                      <Button 
                        variant="primary" 
                        size="sm" 
                        onClick={toggleFullscreen}
                        className={cn(
                          "absolute top-4 right-4 z-20 transition-opacity shadow-lg",
                          isFullscreen ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        )}
                      >
                        {isFullscreen ? <Minimize size={14} className="mr-2" /> : <Maximize size={14} className="mr-2" />}
                        {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                      </Button>

                      {uploadPreviewUrl ? (
                        <>
                          {isPreviewLoading && (
                            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/80 backdrop-blur-sm">
                              <div className="h-10 w-10 border-4 border-primary/10 border-t-primary rounded-full animate-spin" />
                              <p className="text-[11px] font-bold uppercase tracking-widest text-text-secondary animate-pulse">
                                Reviewing Document...
                              </p>
                            </div>
                          )}
                          <iframe
                            src={`${uploadPreviewUrl}#toolbar=0&navpanes=0`}
                            title="Report PDF Review"
                            className="h-full w-full border-0 bg-white"
                            onLoad={() => setIsPreviewLoading(false)}
                          />
                        </>
                      ) : (
                        <div className="flex h-full items-center justify-center px-8 text-center">
                          <p className="text-sm text-text-secondary">Preparing preview...</p>
                        </div>
                      )}
                    </div>

                    <footer className="border-t border-border bg-surface px-4 py-2.5">
                      <p className="text-[10px] text-text-secondary flex items-center gap-1.5">
                        <AlertTriangle size={12} className="text-warning" />
                        Please review the document above to ensure all data is accurate before finalizing the upload.
                      </p>
                    </footer>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsUploadDialogOpen(false);
                setSelectedFile(null);
                setIsPreviewLoading(false);
              }}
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
    </>
  );
}
