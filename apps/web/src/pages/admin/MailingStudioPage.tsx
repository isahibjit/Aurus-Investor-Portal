import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Eye,
  FileCheck,
  FileText,
  Filter,
  Key,
  Loader2,
  Lock,
  Mail,
  Monitor,
  Paperclip,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  UploadCloud,
  UserPlus,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';

const RichEmailEditor = lazy(() =>
  import('../../components/mail/RichEmailEditor').then((module) => ({
    default: module.RichEmailEditor,
  })),
);

type TemplateAttachment = {
  fileName: string;
  url: string;
  storageKey?: string;
  mimeType?: string;
  sizeBytes?: number;
};

type MailTemplate = {
  key: string;
  label: string;
  description: string;
  sampleVariables: Record<string, string>;
  subject: string;
  htmlBody: string;
  fromName: string;
  isEnabled: boolean;
  attachments?: TemplateAttachment[];
  defaultSubject: string;
  defaultHtmlBody: string;
  defaultFromName: string;
  isCustomized: boolean;
  updatedAt: string | null;
  updatedByUserId: string | null;
};

type ParsedTemplateLayout = {
  logoUrl: string;
  bannerColor: string;
  contentHtml: string;
};

const DEFAULT_EDITOR_HTML =
  '<p>Hello {{fullName}},</p><p>Write your email content here. Use variables where needed.</p>';

function normalizeHtml(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getTemplateIcon(key: string) {
  const k = key.toLowerCase();
  if (k.includes('code') || k.includes('2fa')) return Key;
  if (k.includes('password')) return Lock;
  if (k.includes('invite') || k.includes('invitation')) return UserPlus;
  if (k.includes('onboarding') || k.includes('step')) return FileCheck;
  if (k.includes('kyc') || k.includes('approval') || k.includes('diligence')) return ShieldCheck;
  if (k.includes('funds') || k.includes('fee') || k.includes('payment')) return Coins;
  if (k.includes('report')) return FileText;
  return Mail;
}

function stripLegacyBrandingMarkup(html: string): string {
  if (!html.trim()) return html;
  try {
    const documentRef = new DOMParser().parseFromString(`<div id="mail-content-root">${html}</div>`, 'text/html');
    const root = documentRef.querySelector('#mail-content-root');
    if (!root) return html;

    root
      .querySelectorAll(
        '[data-mail-logo="true"], [data-mail-banner="true"], [data-mail-banner-color="true"], [data-mail-header="true"]',
      )
      .forEach((node) => {
        const parent = node.parentElement;
        node.remove();
        if (parent && parent.children.length === 0 && !parent.textContent?.trim()) {
          parent.remove();
        }
      });

    return root.innerHTML.trim() || DEFAULT_EDITOR_HTML;
  } catch {
    return html;
  }
}

function parseTemplateLayout(htmlBody: string): ParsedTemplateLayout {
  const fallback: ParsedTemplateLayout = {
    logoUrl: '',
    bannerColor: '',
    contentHtml: DEFAULT_EDITOR_HTML,
  };

  if (!htmlBody || !htmlBody.trim()) {
    return fallback;
  }

  try {
    const documentRef = new DOMParser().parseFromString(htmlBody, 'text/html');
    const contentNode = documentRef.querySelector('[data-mail-content="true"]');
    const logoNode = documentRef.querySelector('[data-mail-logo="true"]');
    const bannerColorNode = documentRef.querySelector('[data-mail-banner-color="true"]');

    const rawContentHtml = contentNode?.innerHTML?.trim() || documentRef.body?.innerHTML?.trim() || DEFAULT_EDITOR_HTML;
    const contentHtml = stripLegacyBrandingMarkup(rawContentHtml);
    const logoUrl = logoNode?.getAttribute('src')?.trim() || '';
    const bannerColor = bannerColorNode?.getAttribute('data-banner-color-value')?.trim() || '';

    return { contentHtml, logoUrl, bannerColor };
  } catch {
    return {
      ...fallback,
      contentHtml: htmlBody,
    };
  }
}

function buildTemplateHtml({
  logoUrl,
  bannerColor,
  contentHtml,
}: {
  logoUrl: string;
  bannerColor: string;
  contentHtml: string;
}) {
  const trimmedLogoUrl = logoUrl.trim();
  const resolvedBannerColor = bannerColor.trim() || '#1d4ed8';
  const normalizedContent = contentHtml.trim() || DEFAULT_EDITOR_HTML;
  const bannerBlock = `
    <table
      data-mail-header="true"
      role="presentation"
      width="100%"
      cellspacing="0"
      cellpadding="0"
      style="margin:0 0 20px 0; border-collapse:separate; border-spacing:0;"
    >
      <tr>
        <td
        data-mail-banner-color="true"
        data-banner-color-value="${escapeAttribute(resolvedBannerColor)}"
          align="center"
          valign="middle"
          height="140"
          style="height:140px; width:100%; background:${escapeAttribute(resolvedBannerColor)}; border-radius:10px; text-align:center;"
        >
      ${
        trimmedLogoUrl
          ? `
          <img
            data-mail-logo="true"
            src="${escapeAttribute(trimmedLogoUrl)}"
            alt="Company logo"
            style="display:block; margin:0 auto; width:220px; max-width:80%; height:auto; max-height:56px; object-fit:contain; object-position:center;"
          />
      `
          : '&nbsp;'
      }
        </td>
      </tr>
    </table>
  `;

  return `
    <!doctype html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Email Template</title>
      </head>
      <body style="margin:0; padding:24px; background:#f1f5f9; font-family: 'Segoe UI', Arial, sans-serif; color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 680px; margin: 0 auto;">
          <tr>
            <td>
              <div style="background:#ffffff; border-radius:14px; border:1px solid #e2e8f0; padding:28px;">
                ${bannerBlock}
                <div data-mail-content="true" style="font-size:15px; line-height:1.65; color:#334155;">
                  ${normalizedContent}
                </div>
              </div>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `.trim();
}

export default function MailingStudioPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [selectedKey, setSelectedKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'investor' | 'staff' | 'kyc' | 'auth'>('all');
  const [subject, setSubject] = useState('');
  const [fromName, setFromName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerColor, setBannerColor] = useState('');
  const [brandingInitialized, setBrandingInitialized] = useState(false);
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [logoLocalPreviewUrl, setLogoLocalPreviewUrl] = useState('');
  const [editorHtml, setEditorHtml] = useState(DEFAULT_EDITOR_HTML);
  const [isEnabled, setIsEnabled] = useState(true);
  const [attachments, setAttachments] = useState<TemplateAttachment[]>([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentFileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: templates = [], isLoading } = useQuery<MailTemplate[]>({
    queryKey: ['mail-templates-admin'],
    queryFn: async () => {
      const res = await api.get('/mail/templates');
      return res.data;
    },
  });

  const filteredTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return templates.filter((template) => {
      const matchesQuery =
        !query ||
        template.label.toLowerCase().includes(query) ||
        template.description.toLowerCase().includes(query) ||
        template.subject.toLowerCase().includes(query) ||
        template.key.toLowerCase().includes(query);

      const key = template.key.toLowerCase();
      const matchesCategory =
        categoryFilter === 'all' ||
        (categoryFilter === 'investor' && key.includes('investor')) ||
        (categoryFilter === 'staff' && (key.includes('staff') || key.includes('solicitor') || key.includes('admin'))) ||
        (categoryFilter === 'kyc' &&
          (key.includes('kyc') ||
            key.includes('onboarding-step') ||
            key.includes('engagement') ||
            key.includes('subscription') ||
            key.includes('diligence') ||
            key.includes('funds'))) ||
        (categoryFilter === 'auth' && (key.includes('code') || key.includes('password') || key.includes('2fa')));

      return matchesQuery && matchesCategory;
    });
  }, [templates, searchQuery, categoryFilter]);

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.key === selectedKey) || filteredTemplates[0] || templates[0] || null,
    [selectedKey, templates, filteredTemplates],
  );

  const templateVariables = useMemo(
    () => Object.entries(selectedTemplate?.sampleVariables || {}),
    [selectedTemplate],
  );

  useEffect(() => {
    if (!pendingLogoFile) {
      setLogoLocalPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(pendingLogoFile);
    setLogoLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingLogoFile]);

  const activeLogoSource = logoLocalPreviewUrl || logoUrl;

  const renderedPreviewHtml = useMemo(
    () =>
      buildTemplateHtml({
        logoUrl: activeLogoSource,
        bannerColor,
        contentHtml: editorHtml,
      }),
    [activeLogoSource, bannerColor, editorHtml],
  );

  useEffect(() => {
    if (!selectedKey && templates.length > 0) {
      setSelectedKey(templates[0].key);
    }
  }, [selectedKey, templates]);

  useEffect(() => {
    if (brandingInitialized || templates.length === 0) return;

    const parsedBranding =
      templates
        .map((template) => parseTemplateLayout(template.htmlBody))
        .find((parsed) => parsed.logoUrl || parsed.bannerColor) ||
      parseTemplateLayout(templates[0].htmlBody);

    setLogoUrl(parsedBranding.logoUrl);
    setBannerColor(parsedBranding.bannerColor);
    setBrandingInitialized(true);
  }, [brandingInitialized, templates]);

  useEffect(() => {
    if (!selectedTemplate) return;

    const parsedTemplate = parseTemplateLayout(selectedTemplate.htmlBody);
    setSubject(selectedTemplate.subject);
    setFromName(selectedTemplate.fromName);
    setEditorHtml(parsedTemplate.contentHtml);
    setIsEnabled(selectedTemplate.isEnabled);
    setAttachments(selectedTemplate.attachments || []);
    setTestEmail(user?.email || '');
  }, [selectedTemplate, user?.email]);

  const hasUnsavedChanges = Boolean(
    selectedTemplate &&
      (subject !== selectedTemplate.subject ||
        fromName !== selectedTemplate.fromName ||
        isEnabled !== selectedTemplate.isEnabled ||
        normalizeHtml(renderedPreviewHtml) !== normalizeHtml(selectedTemplate.htmlBody) ||
        JSON.stringify(attachments) !== JSON.stringify(selectedTemplate.attachments || []) ||
        Boolean(pendingLogoFile)),
  );
  const hasPendingLogoChanges = Boolean(pendingLogoFile);

  const uploadAssetToS3 = async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('kind', 'logo');
    const res = await api.post('/mail/templates/assets/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return (res.data?.url as string) || '';
  };

  const uploadAttachmentFile = async (file: File) => {
    setIsUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('kind', 'attachment');
      const res = await api.post('/mail/templates/assets/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const newAttachment: TemplateAttachment = {
        fileName: file.name,
        url: res.data?.url || '',
        storageKey: res.data?.storageKey || '',
        mimeType: file.type || res.data?.mimeType || '',
        sizeBytes: file.size || res.data?.sizeBytes || 0,
      };
      setAttachments((prev) => [...prev, newAttachment]);
      toast.success(`Attachment "${file.name}" added.`);
    } catch (error: any) {
      const message = error?.response?.data?.message || 'Failed to upload attachment file.';
      toast.error(message);
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const copyTokenToClipboard = (token: string) => {
    const tag = `{{${token}}}`;
    navigator.clipboard.writeText(tag);
    setCopiedToken(token);
    toast.success(`Copied ${tag} to clipboard`);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTemplate) return null;

      let nextLogoUrl = logoUrl;
      const nextBannerColor = bannerColor;

      if (pendingLogoFile) {
        nextLogoUrl = await uploadAssetToS3(pendingLogoFile);
        if (!nextLogoUrl) {
          throw new Error('Logo upload failed.');
        }
      }

      const brandingFields = {
        logoUrl: nextLogoUrl,
        bannerColor: nextBannerColor,
      };

      const updates = await Promise.all(
        templates.map(async (template) => {
          const parsedTemplate = parseTemplateLayout(template.htmlBody);
          const nextContentHtml = template.key === selectedTemplate.key ? editorHtml : parsedTemplate.contentHtml;
          const nextHtmlBody = buildTemplateHtml({
            ...brandingFields,
            contentHtml: nextContentHtml,
          });

          const updatePayload: {
            htmlBody?: string;
            subject?: string;
            fromName?: string | null;
            isEnabled?: boolean;
            attachments?: TemplateAttachment[];
          } = {};

          if (normalizeHtml(nextHtmlBody) !== normalizeHtml(template.htmlBody)) {
            updatePayload.htmlBody = nextHtmlBody;
          }

          if (template.key === selectedTemplate.key) {
            if (subject !== template.subject) updatePayload.subject = subject;
            if (fromName !== template.fromName) updatePayload.fromName = fromName;
            if (isEnabled !== template.isEnabled) updatePayload.isEnabled = isEnabled;
            if (JSON.stringify(attachments) !== JSON.stringify(template.attachments || [])) {
              updatePayload.attachments = attachments;
            }
          }

          if (Object.keys(updatePayload).length === 0) {
            return null;
          }

          const res = await api.patch(`/mail/templates/${template.key}`, updatePayload);
          return res.data;
        }),
      );

      return {
        updates,
        nextLogoUrl,
      };
    },
    onSuccess: (payload) => {
      if (!payload) return;
      setLogoUrl(payload.nextLogoUrl);
      setPendingLogoFile(null);
      toast.success('Template saved successfully.');
      void queryClient.invalidateQueries({ queryKey: ['mail-templates-admin'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Unable to save template.';
      toast.error(message);
    },
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTemplate) return null;
      const resetRes = await api.post(`/mail/templates/${selectedTemplate.key}/reset`);
      const resetTemplate = resetRes.data as MailTemplate;
      const parsedTemplate = parseTemplateLayout(resetTemplate.htmlBody);
      const brandedHtml = buildTemplateHtml({
        logoUrl,
        bannerColor,
        contentHtml: parsedTemplate.contentHtml,
      });
      const res = await api.patch(`/mail/templates/${selectedTemplate.key}`, {
        htmlBody: brandedHtml,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Template reset to default.');
      setPendingLogoFile(null);
      void queryClient.invalidateQueries({ queryKey: ['mail-templates-admin'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to reset template.';
      toast.error(message);
    },
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTemplate) return null;
      const res = await api.post(`/mail/templates/${selectedTemplate.key}/test-send`, {
        toEmail: testEmail,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Test email sent.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to send test email.';
      toast.error(message);
    },
  });

  const handleLogoFilePicked = (file?: File | null) => {
    if (!file) return;
    setPendingLogoFile(file);
    toast.success('Logo added. Save template to apply it to all email templates.');
  };

  const clearLogo = () => {
    setPendingLogoFile(null);
    setLogoUrl('');
  };

  if (user?.role !== 'SUPER_ADMIN') {
    return <Navigate to="/app/dashboard" replace />;
  }

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500">
      <PageHeader
        title="Mailing Studio"
        description="Design & manage automated transactional email templates. Branding, attachments, and messaging rules."
        breadcrumbs={[{ label: 'Administration' }]}
      />

      {isLoading || !selectedTemplate ? (
        <Card className="p-12 text-center">
          <div className="flex flex-col items-center justify-center space-y-3">
            <Loader2 size={24} className="animate-spin text-primary" />
            <p className="text-sm font-medium text-text-secondary">Loading email templates studio...</p>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[18rem_minmax(0,1fr)] 2xl:grid-cols-[20rem_minmax(0,1fr)_minmax(28rem,34rem)]">
          {/* SIDEBAR: TEMPLATES DIRECTORY WITH SEARCH & CATEGORY FILTERS */}
          <aside className="space-y-4 self-start">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail size={16} className="text-primary" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Email Templates</p>
                </div>
                <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-text-secondary">
                  {filteredTemplates.length} / {templates.length}
                </span>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search template name, topic..."
                  className="w-full rounded-md border border-border bg-surface pl-9 pr-8 py-2 text-xs text-text-primary placeholder:text-text-secondary/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary p-0.5 rounded-full"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Category Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'investor', label: 'Investor' },
                  { id: 'staff', label: 'Staff' },
                  { id: 'kyc', label: 'Compliance' },
                  { id: 'auth', label: 'Security' },
                ].map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id as any)}
                      className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all ${
                        active
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'bg-surface-muted/60 text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Template Items List */}
              <div className="mt-2 space-y-2 max-h-[calc(100vh-320px)] min-h-[440px] overflow-y-auto pr-1.5 perfect-scrollbar">
                {filteredTemplates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center">
                    <Search size={20} className="mx-auto text-text-secondary opacity-40 mb-2" />
                    <p className="text-xs font-semibold text-text-primary">No templates found</p>
                    <p className="mt-1 text-[11px] text-text-secondary">Try adjusting your search query or filter.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setCategoryFilter('all');
                      }}
                      className="mt-3 text-xs font-semibold text-primary hover:underline"
                    >
                      Clear search & filters
                    </button>
                  </div>
                ) : (
                  filteredTemplates.map((template) => {
                    const active = selectedTemplate?.key === template.key;
                    const IconComponent = getTemplateIcon(template.key);
                    return (
                      <button
                        key={template.key}
                        type="button"
                        className={`w-full rounded-lg border text-left transition-all ${
                          active
                            ? 'border-l-4 border-l-primary border-primary/50 bg-primary/5 dark:bg-primary/10 shadow-xs'
                            : 'border-border hover:border-primary/40 hover:bg-surface-muted/40'
                        } p-3.5`}
                        onClick={() => setSelectedKey(template.key)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`p-1.5 rounded-md shrink-0 transition-colors ${
                                active
                                  ? 'bg-primary/10 text-primary border border-primary/20'
                                  : 'bg-surface-muted/80 text-text-secondary border border-transparent'
                              }`}
                            >
                              <IconComponent size={14} />
                            </div>
                            <p className="text-xs font-semibold text-text-primary truncate">{template.label}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {template.isCustomized && (
                              <span className="rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold px-1.5 py-0.5">
                                Custom
                              </span>
                            )}
                            {template.isEnabled ? (
                              <span title="Enabled"><CheckCircle2 size={14} className="text-success shrink-0" /></span>
                            ) : (
                              <span title="Disabled"><ShieldAlert size={14} className="text-warning shrink-0" /></span>
                            )}
                          </div>
                        </div>
                        <p className="mt-2 text-[11px] text-text-secondary line-clamp-2 leading-relaxed">
                          {template.description}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </Card>
          </aside>

          {/* MAIN EDITING AREA */}
          <section className="space-y-4">
            {/* Header Meta Card */}
            <Card className="overflow-hidden p-0">
              <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 border-b border-border bg-surface-muted/20">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Template Settings</span>
                    {selectedTemplate.isCustomized && (
                      <span className="rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-extrabold px-2 py-0.5">
                        Customized by Admin
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-text-primary flex items-center gap-2">
                    <span>{selectedTemplate.label}</span>
                  </h2>
                  <p className="mt-1 text-xs text-text-secondary">{selectedTemplate.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold tracking-wide transition-colors ${
                      hasUnsavedChanges ? 'bg-warning/15 text-warning border border-warning/30' : 'bg-success/15 text-success border border-success/30'
                    }`}
                  >
                    {hasUnsavedChanges ? '● Unsaved Changes' : '✓ Saved'}
                  </span>

                  <label className="text-xs font-bold text-text-primary inline-flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 cursor-pointer hover:bg-surface-muted transition-colors">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                      checked={isEnabled}
                      onChange={(event) => setIsEnabled(event.target.checked)}
                    />
                    <span>{isEnabled ? 'Template Active' : 'Template Disabled'}</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 px-5 py-4 md:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                    <Mail size={13} /> From Display Name
                  </span>
                  <Input
                    value={fromName}
                    onChange={(event) => setFromName(event.target.value)}
                    placeholder="e.g. Aurus Investor Operations"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                    <Sparkles size={13} /> Subject Line Template
                  </span>
                  <Input
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="e.g. Welcome to Aurus Impact Capital"
                  />
                </label>
              </div>
            </Card>

            {hasPendingLogoChanges && (
              <Card className="border-warning/40 bg-warning/10 p-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-warning text-xs font-semibold">
                  <AlertCircle size={16} />
                  <span>Your new header logo is ready. Click <strong>Save Template</strong> to publish it across all email templates.</span>
                </div>
              </Card>
            )}

            {/* Shared Branding Card */}
            <Card className="overflow-hidden p-0">
              <div className="border-b border-border px-5 py-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Shared Header Branding</p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Logo & header banner styling managed centrally and applied to all outgoing emails.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-text-secondary">
                  <SlidersHorizontal size={14} /> Shared Config
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 px-5 py-4 lg:grid-cols-2">
                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-text-primary uppercase tracking-wider">Company Logo</p>
                    <span className="text-[11px] text-text-secondary">Centered in header</span>
                  </div>
                  {activeLogoSource ? (
                    <div className="overflow-hidden rounded-md border border-border bg-white p-3 text-center flex items-center justify-center min-h-[60px]">
                      <img src={activeLogoSource} alt="Logo preview" className="max-h-12 max-w-full object-contain" />
                    </div>
                  ) : (
                    <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-text-secondary">
                      No custom logo uploaded
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-2 text-xs font-semibold"
                      onClick={() => logoFileInputRef.current?.click()}
                      disabled={saveMutation.isPending}
                    >
                      <UploadCloud size={14} />
                      Upload New Logo
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={clearLogo} disabled={!activeLogoSource}>
                      <Trash2 size={14} /> Remove
                    </Button>
                  </div>
                  <input
                    ref={logoFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      handleLogoFilePicked(event.target.files?.[0]);
                      event.currentTarget.value = '';
                    }}
                  />
                </div>

                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-text-primary uppercase tracking-wider">Header Banner Color</p>
                    <span className="text-[11px] font-mono text-text-secondary">{bannerColor || '#1d4ed8'}</span>
                  </div>
                  <div
                    className="h-16 w-full rounded-md border border-border transition-colors shadow-inner flex items-center justify-center"
                    style={{ background: bannerColor || '#1d4ed8' }}
                  >
                    {activeLogoSource && (
                      <img src={activeLogoSource} alt="Logo sample" className="max-h-8 max-w-[70%] object-contain drop-shadow" />
                    )}
                  </div>
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                    <input
                      type="color"
                      value={bannerColor || '#1d4ed8'}
                      onChange={(event) => setBannerColor(event.target.value)}
                      className="h-7 w-9 rounded border border-border bg-surface p-0 cursor-pointer"
                    />
                    <Input
                      value={bannerColor}
                      onChange={(event) => setBannerColor(event.target.value)}
                      placeholder="#1d4ed8"
                      className="h-8 font-mono text-xs"
                    />
                    <Button type="button" variant="ghost" size="sm" onClick={() => setBannerColor('#1d4ed8')} className="text-xs">
                      Reset
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            {/* Email Content Editor Card */}
            <Card className="overflow-hidden p-0">
              <div className="border-b border-border px-5 py-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Email Content & Dynamic Variables</p>
                  <span className="text-[11px] text-text-secondary">Click token to copy variable tag</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {templateVariables.length === 0 ? (
                    <span className="text-xs text-text-secondary">No dynamic variables defined for this template.</span>
                  ) : (
                    templateVariables.map(([token, sample]) => {
                      const isCopied = copiedToken === token;
                      return (
                        <button
                          key={token}
                          type="button"
                          onClick={() => copyTokenToClipboard(token)}
                          className="group rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary hover:border-primary hover:bg-primary/5 transition-all flex items-center gap-1.5"
                          title={`Click to copy {{${token}}}`}
                        >
                          <code className="font-mono text-primary font-semibold">{`{{${token}}}`}</code>
                          <span className="text-text-secondary text-[11px]">→ {sample}</span>
                          {isCopied ? (
                            <Check size={12} className="text-success ml-1 shrink-0" />
                          ) : (
                            <Copy size={12} className="text-text-secondary group-hover:text-primary ml-1 shrink-0 opacity-60" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="p-5">
                <Suspense
                  fallback={
                    <div className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-text-secondary">
                      <Loader2 size={20} className="animate-spin mx-auto mb-2 text-primary" />
                      Loading rich editor...
                    </div>
                  }
                >
                  <RichEmailEditor
                    value={editorHtml}
                    onChange={setEditorHtml}
                    variableTokens={templateVariables.map(([token]) => token)}
                  />
                </Suspense>
              </div>
            </Card>

            {/* Template Attachments Card */}
            <Card className="overflow-hidden p-0">
              <div className="border-b border-border px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Template Attachments</p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Upload static document attachments (FAQs, Subscription Letter, Offering Document, FATCA Declaration) dispatched with this template.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-2 shrink-0 text-xs font-semibold"
                  onClick={() => attachmentFileInputRef.current?.click()}
                  disabled={isUploadingAttachment || saveMutation.isPending}
                >
                  {isUploadingAttachment ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />}
                  Add Attachment Document
                </Button>
                <input
                  ref={attachmentFileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadAttachmentFile(file);
                    event.currentTarget.value = '';
                  }}
                />
              </div>
              <div className="p-5">
                {attachments.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center">
                    <Paperclip size={20} className="mx-auto text-text-secondary opacity-40 mb-2" />
                    <p className="text-xs font-semibold text-text-primary">No document attachments configured</p>
                    <p className="mt-1 text-[11px] text-text-secondary">Click "Add Attachment Document" to upload PDFs or files for this email.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {attachments.map((att, idx) => (
                      <div
                        key={`${att.fileName}-${idx}`}
                        className="flex items-center justify-between rounded-lg border border-border bg-surface p-3.5 transition-all hover:border-primary/40 shadow-xs"
                      >
                        <div className="flex items-center gap-3 overflow-hidden min-w-0">
                          <div className="rounded-md bg-primary/10 p-2 text-primary shrink-0">
                            <FileText size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-text-primary truncate">{att.fileName}</p>
                            <p className="text-[11px] text-text-secondary font-mono">
                              {att.sizeBytes ? `${(att.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : 'Attached file'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 ml-2">
                          {att.url && (
                            <a
                              href={att.url}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded text-text-secondary hover:text-primary hover:bg-surface-muted transition-colors"
                              title="Preview / Download Document"
                            >
                              <Paperclip size={15} />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded text-text-secondary hover:text-danger hover:bg-danger/10 transition-colors"
                            title="Remove attachment"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </section>

          {/* ASIDE: LIVE PREVIEW & ACTIONS */}
          <aside className="self-start space-y-4 xl:col-span-2 2xl:col-span-1 2xl:sticky 2xl:top-24">
            {/* Live Preview Frame Card */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Eye size={15} className="text-primary" />
                  <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">Live Email Preview</p>
                </div>

                {/* Device Mode Switcher */}
                <div className="flex items-center rounded-md border border-border bg-surface-muted/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`rounded p-1 text-xs font-semibold transition-colors ${
                      previewDevice === 'desktop'
                        ? 'bg-surface text-text-primary shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                    title="Desktop preview"
                  >
                    <Monitor size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`rounded p-1 text-xs font-semibold transition-colors ${
                      previewDevice === 'mobile'
                        ? 'bg-surface text-text-primary shadow-xs'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                    title="Mobile screen preview"
                  >
                    <Smartphone size={13} />
                  </button>
                </div>
              </div>

              <div
                className={`mx-auto overflow-hidden rounded-lg border border-border bg-white transition-all duration-300 shadow-sm ${
                  previewDevice === 'mobile' ? 'max-w-[360px]' : 'w-full'
                }`}
              >
                <iframe title="Live email preview" className="h-[560px] w-full bg-white" srcDoc={renderedPreviewHtml} />
              </div>
            </Card>

            {/* Save & Test Actions Card */}
            <Card className="p-4 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                <Send size={13} /> Dispatch & Testing
              </p>

              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-text-secondary">Send Test Email</label>
                <Input
                  type="email"
                  value={testEmail}
                  onChange={(event) => setTestEmail(event.target.value)}
                  placeholder="Enter test email address..."
                />
                <Button
                  variant="outline"
                  className="w-full gap-2 text-xs font-semibold"
                  onClick={() => testMutation.mutate()}
                  disabled={testMutation.isPending || !testEmail.trim()}
                >
                  {testMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  Send Test Mail (with Attachments)
                </Button>
              </div>

              <div className="pt-2 border-t border-border space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="gap-2 text-xs font-semibold"
                    onClick={() => resetMutation.mutate()}
                    disabled={resetMutation.isPending || saveMutation.isPending}
                  >
                    <RotateCcw size={14} />
                    Reset Default
                  </Button>
                  <Button
                    className="gap-2 text-xs font-bold shadow-sm"
                    onClick={() => saveMutation.mutate()}
                    disabled={!hasUnsavedChanges || saveMutation.isPending}
                  >
                    {saveMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                    Save Template
                  </Button>
                </div>

                <p className="text-[11px] text-text-secondary text-center">
                  {selectedTemplate.updatedAt
                    ? `Last tailored ${new Date(selectedTemplate.updatedAt).toLocaleString()}`
                    : 'Currently using system default template'}
                </p>
              </div>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
