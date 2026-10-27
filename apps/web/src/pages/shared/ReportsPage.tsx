import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FileText, Download, Eye, TrendingUp, Calendar, Lock, BellRing } from 'lucide-react';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import { PageHeader } from '../../components/layout/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../lib/api';

type ReportRow = {
  id: string;
  investorId: string;
  fileName: string;
  mimeType?: string;
  docType?: string;
  accessLevel?: string;
  createdAt: string;
  sizeBytes: string;
  investor?: {
    id: string;
    fullName: string;
    email?: string | null;
  };
};

type ReportType = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL' | 'REPORT';

const REPORT_TYPE_LABELS: Record<string, string> = {
  ANNUAL: 'Annual Summary',
  QUARTERLY: 'Quarterly Report',
  MONTHLY: 'Monthly Statement',
  REPORT: 'General Report',
};

const REPORT_DOC_TYPES = new Set(['ANNUAL', 'QUARTERLY', 'MONTHLY', 'REPORT']);

function parseReportType(value: string | null): ReportType | null {
  if (value === 'MONTHLY' || value === 'QUARTERLY' || value === 'ANNUAL' || value === 'REPORT') {
    return value;
  }
  return null;
}

const formatBytes = (rawSize: string) => {
  const bytes = Number(rawSize || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

export default function ReportsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [previewReport, setPreviewReport] = useState<ReportRow | null>(null);
  const canUploadReports = user?.role === 'ADMIN' || user?.role === 'FUND_MANAGER';
  const canRequestReports = user?.role === 'INVESTOR';
  const activeReportType = parseReportType(searchParams.get('reportType'));
  const activeReportYear = searchParams.get('year') || 'FY2025';
  const isAnnualReviewContext = canUploadReports && activeReportType === 'ANNUAL';

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['reports-vault'],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const res = await api.get('/documents', {
        params: { folderKey: 'REPORTS' },
      });
      const rows = (Array.isArray(res.data) ? res.data : []) as ReportRow[];
      return rows.filter(
        (row) =>
          REPORT_DOC_TYPES.has(String(row.docType || '')) &&
          (row.accessLevel === 'INVESTOR_VISIBLE' || !row.accessLevel),
      );
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const res = await api.get(`/documents/${documentId}/download-url`);
      return res.data?.url as string;
    },
    onSuccess: (url) => {
      if (!url) {
        toast.error('Download URL was not returned.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to download report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const requestReportMutation = useMutation({
    mutationFn: async (reportType: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL') => {
      const response = await api.post('/investors/me/reports/request', {
        reportType,
      });
      return response.data as {
        reportType: string;
        fundManagerNotifiedCount: number;
      };
    },
    onSuccess: (result) => {
      const count = Number(result?.fundManagerNotifiedCount || 0);
      const reportType = String(result?.reportType || 'REPORT').toLowerCase();
      toast.success(
        count > 0
          ? `${capitalize(reportType)} report request sent to ${count} fund manager${count === 1 ? '' : 's'}.`
          : `${capitalize(reportType)} report request sent.`,
      );
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to send report request.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const monthlyCount = useMemo(
    () => reports.filter((item) => item.docType === 'MONTHLY').length,
    [reports],
  );
  const quarterlyCount = useMemo(
    () => reports.filter((item) => item.docType === 'QUARTERLY').length,
    [reports],
  );
  const annualCount = useMemo(
    () => reports.filter((item) => item.docType === 'ANNUAL').length,
    [reports],
  );
  const activeTypePublishedCount = useMemo(
    () => (activeReportType ? reports.filter((item) => item.docType === activeReportType).length : 0),
    [activeReportType, reports],
  );

  const openUploadWorkspace = () => {
    const params = new URLSearchParams({
      folder: '05_Reports',
      docType: activeReportType || 'ANNUAL',
      year: activeReportYear,
    });
    navigate(`/app/documents?${params.toString()}`);
  };

  return (
    <>
      <div className="space-y-10 w-full">
        <PageHeader
          title="Reports & Insights"
          breadcrumbs={[{ label: 'Vault' }]}
          primaryAction={
            canUploadReports
              ? {
                  label: user?.role === 'FUND_MANAGER' ? 'Open Investor Directory' : 'Upload Investor Report',
                  icon: TrendingUp,
                  onClick: () => {
                    if (user?.role === 'FUND_MANAGER') {
                      navigate('/app/investors');
                      return;
                    }
                    openUploadWorkspace();
                  },
                }
              : undefined
          }
        />

        {isAnnualReviewContext ? (
          <Card className="border-primary/20 bg-primary/5 p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">Annual report workflow</p>
                <h2 className="mt-1 text-lg font-bold text-text-primary">{activeReportYear} annual summary</h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Review the annual report package, then upload it to the Reports folder for completed investors.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
                  <span className="font-semibold text-text-primary">{activeTypePublishedCount}</span>
                  <span className="ml-1 text-text-secondary">annual reports published</span>
                </div>
                <Button className="gap-2" onClick={openUploadWorkspace}>
                  <TrendingUp size={14} />
                  Open annual upload
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {canRequestReports ? (
          <Card className="border-border p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-lg font-bold text-text-primary">Need a Report Uploaded?</h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Alert the fund manager immediately for the report type you need.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <BellRing size={14} />
                Immediate fund manager alert
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  value: 'MONTHLY' as const,
                  label: 'Monthly Statement',
                  description: 'Request the latest monthly investor statement.',
                },
                {
                  value: 'QUARTERLY' as const,
                  label: 'Quarterly Report',
                  description: 'Ask for the current quarter performance report.',
                },
                {
                  value: 'ANNUAL' as const,
                  label: 'Annual Summary',
                  description: 'Request the year-end investor report package.',
                },
              ].map((option) => (
                <div
                  key={option.value}
                  className="rounded-2xl border border-border bg-surface p-5"
                >
                  <p className="text-sm font-bold text-text-primary">{option.label}</p>
                  <p className="mt-2 text-sm text-text-secondary">{option.description}</p>
                  <Button
                    className="mt-4 w-full gap-2"
                    onClick={() => requestReportMutation.mutate(option.value)}
                    disabled={requestReportMutation.isPending}
                  >
                    <BellRing size={14} />
                    {requestReportMutation.isPending ? 'Sending...' : `Request ${option.label}`}
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <Card className="p-6 border-border">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-primary/10 text-primary">
                <FileText size={20} />
              </div>
              <div>
                <p className="text-xs font-medium text-text-secondary mb-1">Total Reports</p>
                <p className="text-xl font-bold text-text-primary">{reports.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-6 border-border">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-info/10 text-info">
                <Calendar size={20} />
              </div>
              <div>
                <p className="text-xs font-medium text-text-secondary mb-1">Monthly</p>
                <p className="text-xl font-bold text-text-primary">{monthlyCount}</p>
              </div>
            </div>
          </Card>
          <Card className="p-6 border-border">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-warning/10 text-warning">
                <Calendar size={20} />
              </div>
              <div>
                <p className="text-xs font-medium text-text-secondary mb-1">Quarterly</p>
                <p className="text-xl font-bold text-text-primary">{quarterlyCount}</p>
              </div>
            </div>
          </Card>
          <Card className="p-6 border-border">
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-surface-muted text-text-secondary">
                <Lock size={20} />
              </div>
              <div>
                <p className="text-xs font-medium text-text-secondary mb-1">Annual</p>
                <p className="text-xl font-bold text-text-primary">{annualCount}</p>
              </div>
            </div>
          </Card>
        </div>

        <DataTable
          columns={[
            {
              accessorKey: 'fileName',
              header: 'Report Name',
              cell: ({ row }) => (
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-surface-muted rounded-lg text-text-secondary">
                    <FileText size={16} />
                  </div>
                  <span className="font-bold text-text-primary text-sm">{row.original.fileName}</span>
                </div>
              ),
            },
            {
              accessorKey: 'docType',
              header: 'Category',
              cell: ({ row }) => {
                const docType = String(row.original.docType || 'REPORT');
                return <span>{REPORT_TYPE_LABELS[docType] || docType}</span>;
              },
            },
            {
              accessorKey: 'createdAt',
              header: 'Uploaded Date',
              cell: ({ row }) => (
                <span className="text-text-secondary text-sm">
                  {new Date(row.original.createdAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              ),
            },
            {
              accessorKey: 'sizeBytes',
              header: 'Size',
              cell: ({ row }) => <span>{formatBytes(row.original.sizeBytes)}</span>,
            },
            {
              accessorKey: 'investor',
              header: 'Investor',
              cell: ({ row }) => row.original.investor?.fullName || '-',
            },
          ]}
          data={reports}
          loading={isLoading}
          actions={[
            {
              label: 'View',
              icon: <Eye size={16} />,
              onClick: (item) => setPreviewReport(item as ReportRow),
            },
            {
              label: 'Download',
              icon: <Download size={16} />,
              onClick: (item) => downloadMutation.mutate((item as ReportRow).id),
            },
          ]}
        />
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
                folderKey: 'REPORTS',
              }
            : null
        }
        onDownload={(docId) => downloadMutation.mutate(docId)}
      />
    </>
  );
}

function capitalize(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}
