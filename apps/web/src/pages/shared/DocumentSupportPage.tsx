import React from 'react';
import { 
  FileText, 
  ShieldCheck, 
  HelpCircle, 
  Clock, 
  MessageSquare, 
  Search,
  Download,
  Upload,
  UserCheck
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';

export default function DocumentSupportPage() {
  return (
    <div className="w-full space-y-12 animate-in fade-in duration-500">
      <PageHeader 
        title="Document Support Center" 
        breadcrumbs={[{ label: 'Knowledge Base' }, { label: 'Support' }]} 
        description="Help and guidance for managing your investment documents and compliance data."
      />

      <section>
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <HelpCircle size={20} />
          </div>
          <h2 className="text-xl font-bold text-text-primary">Frequently Asked Questions</h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <SupportCard
            title="Upload Guidelines"
            description="Learn about supported file formats (PDF, JPG, PNG) and size limits (10MB per file) for KYC and legal submissions."
            icon={Upload}
          />
          <SupportCard
            title="Verification Status"
            description="Documents are reviewed within 24-48 hours. Ensure your files are clear and government-issued for KYC."
            icon={UserCheck}
          />
          <SupportCard
            title="Secure Archiving"
            description="All documents are encrypted at rest and in transit, following ISO 27001 standards."
            icon={ShieldCheck}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-text-primary">Troubleshooting & Help</h2>
            <div className="space-y-4">
              <FaqItem 
                question="Why was my KYC document rejected?"
                answer="The most common reasons are blurry images, expired ID, or the document not showing all four corners. Please ensure high resolution and valid expiry."
              />
              <FaqItem 
                question="How do I download my Share Certificates?"
                answer="Go to the 'Share Certificate' folder in the Document Vault. Once confirmed by the administrator, certificates appear there for immediate download."
              />
              <FaqItem 
                question="Who can see my uploaded documents?"
                answer="Only authorized personnel (Administrators and your assigned Solicitor) have access to your vault for compliance review purposes."
              />
            </div>
          </section>

          <Card className="relative overflow-hidden border-border bg-surface-muted/30 p-8 shadow-sm group">
            <div className="absolute right-0 top-0 p-8 opacity-5 text-primary">
              <MessageSquare size={100} />
            </div>
            <div className="relative z-10">
              <h3 className="mb-2 text-lg font-bold text-text-primary">Direct Solicitor Support</h3>
              <p className="max-w-xl text-xs leading-relaxed text-text-secondary font-medium">
                If you encounter technical issues or have legal questions regarding your documents,
                you can contact your assigned solicitor directly through our secure messaging system.
              </p>
              <Button asChild size="sm" className="mt-6 gap-2">
                <Link to="/app/messages" className="inline-flex items-center gap-2">
                  <MessageSquare size={14} />
                  Open Secure Inbox
                </Link>
              </Button>
            </div>
          </Card>
        </div>

        <aside className="space-y-8">
          <div>
            <h2 className="mb-6 text-lg font-bold text-text-primary">Compliance Snapshot</h2>
            <Card className="border-border p-6 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary font-medium">Data Encryption</span>
                  <span className="text-success font-bold font-mono">AES-256</span>
                </div>
                <div className="h-1.5 w-full bg-surface-muted rounded-full">
                  <div className="h-full w-full bg-success rounded-full" />
                </div>
              </div>
              
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary font-medium">Data Protection</span>
                  <span className="text-primary font-bold">Verified</span>
                </div>
                <div className="h-1.5 w-full bg-surface-muted rounded-full">
                  <div className="h-full w-full bg-primary rounded-full" />
                </div>
              </div>

              <div className="pt-4 border-t border-border">
                <p className="text-[10px] text-text-secondary leading-relaxed uppercase tracking-wider font-bold opacity-60">
                  Last Security Audit: Jan 2024
                </p>
                <Link to="/app/privacy" className="text-[10px] text-primary hover:underline font-bold uppercase tracking-wider mt-2 block">
                  View Privacy Center &rarr;
                </Link>
              </div>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SupportCard({ title, description, icon: Icon }: { title: string; description: string; icon: any }) {
  return (
    <Card className="p-6 border-border flex flex-col items-start gap-4">
      <div className="p-2.5 bg-primary/5 text-primary rounded-xl">
        <Icon size={24} />
      </div>
      <div>
        <h3 className="text-sm font-bold text-text-primary mb-2">{title}</h3>
        <p className="text-xs text-text-secondary leading-relaxed">{description}</p>
      </div>
    </Card>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="p-4 rounded-xl border border-border bg-surface hover:bg-surface-muted/30 transition-colors">
      <h4 className="text-sm font-bold text-text-primary mb-2">{question}</h4>
      <p className="text-xs text-text-secondary leading-relaxed">{answer}</p>
    </div>
  );
}
