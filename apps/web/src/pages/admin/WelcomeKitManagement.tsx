import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, 
  Save, 
  Trash2, 
  Search, 
  ClipboardCheck, 
  TrendingUp, 
  Settings, 
  Briefcase,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Info,
  Loader2,
  Undo2
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import toast from 'react-hot-toast';
import api from '../../lib/api';

const ROLES = [
  { value: 'SOLICITOR', label: 'Conveyance Solicitor', description: 'Legal review and KYC verification.' },
  { value: 'FUND_MANAGER', label: 'Fund Manager', description: 'Fund operations and investor relations.' },
  { value: 'MARKETING', label: 'Marketing Specialist', description: 'Investor acquisition and growth.' },
  { value: 'ADMIN', label: 'System Administrator', description: 'Platform governance and security.' },
];

const ICONS = [
  { name: 'Settings', icon: <Settings size={18} /> },
  { name: 'ClipboardCheck', icon: <ClipboardCheck size={18} /> },
  { name: 'TrendingUp', icon: <TrendingUp size={18} /> },
  { name: 'Search', icon: <Search size={18} /> },
  { name: 'Briefcase', icon: <Briefcase size={18} /> },
];

export default function WelcomeKitManagement() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedRole, setSelectedRole] = useState('SOLICITOR');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    focus: '',
    iconName: 'Briefcase',
    tasks: ['']
  });

  useEffect(() => {
    fetchTemplates();
  }, []);

  useEffect(() => {
    const template = templates.find(t => t.role === selectedRole);
    if (template) {
      setFormData({
        title: template.title || '',
        focus: template.focus || '',
        iconName: template.iconName || 'Briefcase',
        tasks: template.tasks && template.tasks.length > 0 ? template.tasks : ['']
      });
    }
  }, [selectedRole, templates]);

  const fetchTemplates = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/welcome-kit/templates');
      setTemplates(res.data);
    } catch (err) {
      toast.error('Failed to load templates');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddTask = () => {
    setFormData({ ...formData, tasks: [...formData.tasks, ''] });
  };

  const handleRemoveTask = (index: number) => {
    const newTasks = formData.tasks.filter((_, i) => i !== index);
    setFormData({ ...formData, tasks: newTasks.length > 0 ? newTasks : [''] });
  };

  const handleTaskChange = (index: number, value: string) => {
    const newTasks = [...formData.tasks];
    newTasks[index] = value;
    setFormData({ ...formData, tasks: newTasks });
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await api.patch(`/welcome-kit/templates/${selectedRole}`, formData);
      toast.success('Template updated successfully');
      fetchTemplates();
    } catch (err) {
      toast.error('Failed to save template');
    } finally {
      setIsSaving(false);
    }
  };

  const selectedTemplateData = useMemo(() => 
    templates.find(t => t.role === selectedRole) || templates[0], 
    [selectedRole, templates]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedTemplateData) return false;
    return (
      formData.title !== (selectedTemplateData.title || '') ||
      formData.focus !== (selectedTemplateData.focus || '') ||
      formData.iconName !== (selectedTemplateData.iconName || 'Briefcase') ||
      JSON.stringify(formData.tasks) !== JSON.stringify(selectedTemplateData.tasks || [''])
    );
  }, [formData, selectedTemplateData]);

  const IconMap: Record<string, React.ReactNode> = {
    'Search': <Search className="text-primary" size={24} />,
    'ClipboardCheck': <ClipboardCheck className="text-secondary" size={24} />,
    'TrendingUp': <TrendingUp className="text-success" size={24} />,
    'Settings': <Settings className="text-warning" size={24} />,
    'Briefcase': <Briefcase className="text-primary" size={24} />,
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500">
      <PageHeader 
        title="Welcome Kit Studio" 
        description="Personalize the first-time onboarding experience for staff. Content is role-specific."
        breadcrumbs={[{ label: 'Administration' }]}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[16rem_minmax(0,1fr)] 2xl:grid-cols-[16rem_minmax(0,1fr)_minmax(30rem,36rem)]">
        {/* Left Sidebar: Role Selection */}
        <aside className="space-y-4 self-start">
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Staff Roles</p>
            <div className="mt-3 space-y-2">
              {ROLES.map((role) => {
                const active = selectedRole === role.value;
                return (
                  <button
                    key={role.value}
                    type="button"
                    className={`w-full rounded-lg border px-3 py-3 text-left transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border hover:border-primary/40 hover:bg-surface-muted/50'
                    }`}
                    onClick={() => setSelectedRole(role.value)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-text-primary">{role.label}</p>
                      {templates.find(t => t.role === role.value) ? (
                        <CheckCircle2 size={15} className="text-success shrink-0" />
                      ) : (
                        <AlertCircle size={15} className="text-warning shrink-0" />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-text-secondary line-clamp-2">{role.description}</p>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="p-4 bg-surface-muted/30 border-dashed">
             <div className="flex gap-3">
                <Info size={16} className="text-primary shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-text-primary uppercase tracking-tight">Personalization</p>
                  <p className="text-[10px] text-text-secondary leading-tight">
                    Each role sees a customized welcome card detailing their specific focus and responsibilities.
                  </p>
                </div>
             </div>
          </Card>
        </aside>

        {/* Center Section: Editor */}
        <section className="space-y-4">
          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Role Template</p>
                <h2 className="mt-1 text-xl font-semibold text-text-primary">
                  {ROLES.find(r => r.value === selectedRole)?.label}
                </h2>
                <p className="mt-1 text-sm text-text-secondary">Configure the greeting title and primary focus area.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${
                    hasUnsavedChanges ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'
                  }`}
                >
                  {hasUnsavedChanges ? 'Unsaved changes' : 'Synchronized'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-border px-5 py-4 md:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Greeting Title</span>
                <Input 
                  placeholder="e.g. Conveyance Solicitor" 
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Primary Focus</span>
                <Input 
                  placeholder="e.g. Compliance & Legal Review" 
                  value={formData.focus}
                  onChange={(e) => setFormData({ ...formData, focus: e.target.value })}
                />
              </label>
            </div>
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Icon Representation</p>
              <p className="mt-1 text-sm text-text-secondary">
                Select a visual anchor for the welcome card.
              </p>
            </div>
            <div className="p-5">
              <div className="flex flex-wrap gap-4">
                {ICONS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setFormData({ ...formData, iconName: item.name })}
                    className={`h-12 w-12 rounded-xl flex items-center justify-center transition-all ${
                      formData.iconName === item.name 
                        ? 'bg-primary text-white shadow-lg ring-2 ring-primary ring-offset-2' 
                        : 'bg-surface-muted text-text-secondary hover:bg-surface-muted/70'
                    }`}
                  >
                    {item.icon}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-border px-5 py-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Key Responsibilities</p>
                <p className="mt-1 text-sm text-text-secondary">Define the core tasks displayed in the "Get Started" guide.</p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleAddTask} className="text-xs text-primary gap-1.5 h-8 font-bold">
                <Plus size={14} /> Add Task
              </Button>
            </div>
            <div className="p-5 space-y-3">
              {formData.tasks.map((task, index) => (
                <div key={index} className="flex gap-3 group">
                  <div className="h-10 w-10 shrink-0 bg-surface-muted rounded-lg flex items-center justify-center text-xs font-bold text-text-secondary">
                    {index + 1}
                  </div>
                  <Input 
                    placeholder="e.g. Verify KYC/AML documentation..." 
                    value={task}
                    onChange={(e) => handleTaskChange(index, e.target.value)}
                    className="flex-1"
                  />
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    onClick={() => handleRemoveTask(index)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity text-danger hover:bg-danger/10 h-10 w-10 shrink-0"
                  >
                    <Trash2 size={18} />
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* Right Sidebar: Preview & Actions */}
        <aside className="self-start space-y-4 xl:col-span-2 2xl:col-span-1 2xl:sticky 2xl:top-24">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Live Preview</p>
              <p className="text-[11px] text-text-secondary italic">Step 2 View</p>
            </div>
            
            <div className="bg-surface rounded-xl border border-border p-5 shadow-sm relative overflow-hidden bg-gradient-to-br from-surface to-surface-muted/30">
              <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                <CheckCircle2 size={100} className="text-primary" />
              </div>
              
              <div className="flex items-center gap-4 py-2 mb-6">
                <div className="h-14 w-14 rounded-xl bg-surface-muted flex items-center justify-center border border-border shadow-sm">
                  {IconMap[formData.iconName] || <Briefcase size={24} className="text-primary" />}
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-text-primary leading-tight">{formData.title || 'Role Title'}</h3>
                  <p className="text-[10px] font-bold text-primary uppercase tracking-tight">Focus: {formData.focus || 'Primary Focus'}</p>
                </div>
              </div>

              <div className="space-y-3">
                {formData.tasks.filter(t => t.trim()).slice(0, 3).map((task, i) => (
                  <div key={i} className="p-3 rounded-lg border border-border bg-surface-muted/30 shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className="h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-primary text-[10px] font-bold shrink-0 mt-0.5">
                        {i + 1}
                      </div>
                      <p className="text-[11px] text-text-primary leading-tight font-medium line-clamp-2">{task}</p>
                    </div>
                  </div>
                ))}
                {formData.tasks.filter(t => t.trim()).length > 3 && (
                  <p className="text-[10px] text-center text-text-secondary font-medium">+ {formData.tasks.filter(t => t.trim()).length - 3} more</p>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Actions</p>
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => fetchTemplates()}
                  disabled={isLoading || isSaving}
                >
                  <Undo2 size={14} />
                  Reset
                </Button>
                <Button
                  className="gap-2"
                  onClick={handleSave}
                  disabled={!hasUnsavedChanges || isSaving}
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Changes
                </Button>
              </div>
              <p className="text-[11px] text-text-secondary text-center italic">
                {selectedTemplateData?.updatedAt
                  ? `Last tailored ${new Date(selectedTemplateData.updatedAt).toLocaleDateString()}`
                  : 'Currently using baseline content'}
              </p>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
