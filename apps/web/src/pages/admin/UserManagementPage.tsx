import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import {
  UserPlus,
  Shield,
  XCircle,
  Key,
  Mail,
  Search,
  Briefcase,
  Users,
  Pencil,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { DataTable } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Input } from '../../components/ui/Input';
import { CreateStaffDialog } from '../../components/admin/CreateStaffDialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../components/ui/Tabs';
import { ColumnDef } from '@tanstack/react-table';
import InvestorsList from '../staff/InvestorsList';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { InvitationDeliveryBadge, getInvitationDelivery } from '../../components/admin/InvitationDeliveryStatus';

type ManagedUser = {
  id: string;
  email: string;
  role: string;
  status: string;
  lastLogin?: string | null;
  fullName: string;
  encryptionKeyReady?: boolean;
  avatarUrl?: string | null;
  investorId?: string;
  metadata?: Record<string, unknown> | null;
  createdInvestorsCount?: number;
  hasSignedDocuments?: boolean;
  signedDocumentCount?: number;
  signedDocumentTypes?: string[];
};

const STAFF_ROLES = [
  'ADMIN',
  'SUPER_ADMIN',
  'SOLICITOR',
  'FUND_MANAGER',
  'MARKETING',
  'BROKER',
] as const;

type StaffRole = (typeof STAFF_ROLES)[number];

function isStaffRole(role: string): role is StaffRole {
  return STAFF_ROLES.includes(role as StaffRole);
}

function getBrokerType(metadata?: Record<string, unknown> | null) {
  return typeof metadata?.brokerType === 'string' && metadata.brokerType.trim()
    ? metadata.brokerType.trim()
    : 'INDIVIDUAL';
}

export default function UserManagementPage() {
  const { user } = useAuth();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('staff');
  const [staffSearch, setStaffSearch] = useState('');
  const [investorSearch, setInvestorSearch] = useState('');
  const [brokerSearch, setBrokerSearch] = useState('');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [selectedBroker, setSelectedBroker] = useState<ManagedUser | null>(null);
  const [editingBroker, setEditingBroker] = useState<ManagedUser | null>(null);
  const [isEditBrokerDialogOpen, setIsEditBrokerDialogOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ManagedUser | null>(null);
  const [isEditStaffDialogOpen, setIsEditStaffDialogOpen] = useState(false);
  const [retryBrokerInvite, setRetryBrokerInvite] = useState<ManagedUser | null>(null);
  const [brokerToDelete, setBrokerToDelete] = useState<ManagedUser | null>(null);

  const isMarketingBrokerDirectory = user?.role === 'MARKETING';

  const { data: users = [], isLoading } = useQuery<ManagedUser[]>({
    queryKey: isMarketingBrokerDirectory ? ['brokers-directory'] : ['users-mgmt'],
    queryFn: async () => {
      const res = await api.get(isMarketingBrokerDirectory ? '/users/brokers' : '/users');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  useEffect(() => {
    const hasQueuedBrokerInvitation = users.some(
      (item) =>
        item.role === 'BROKER' &&
        getInvitationDelivery(item.metadata)?.status === 'QUEUED',
    );
    if (!hasQueuedBrokerInvitation) {
      return;
    }

    const intervalId = window.setInterval(() => {
      queryClient.invalidateQueries({
        queryKey: isMarketingBrokerDirectory ? ['brokers-directory'] : ['users-mgmt'],
      });
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [isMarketingBrokerDirectory, queryClient, users]);

  const resendStaffInvitationMutation = useMutation({
    mutationFn: async (staffUserId: string) => {
      const response = await api.post(`/users/staff/${staffUserId}/resend-invitation`);
      return response.data as { email?: string };
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users-mgmt'] }),
        queryClient.invalidateQueries({ queryKey: ['brokers-directory'] }),
      ]);
      toast.success(
        result?.email
          ? `Invitation retry queued for ${result.email}.`
          : 'Invitation retry queued.',
      );
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to resend invitation email.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const deleteBrokerMutation = useMutation({
    mutationFn: async (staffUserId: string) => {
      const response = await api.delete(`/users/staff/${staffUserId}`);
      return response.data as { email?: string; detachedInvestorCount?: number };
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users-mgmt'] }),
        queryClient.invalidateQueries({ queryKey: ['brokers-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['investors'] }),
      ]);
      if (selectedBroker?.id === brokerToDelete?.id) {
        setSelectedBroker(null);
      }
      toast.success(
        result?.email
          ? `Broker ${result.email} was permanently deleted.`
          : 'Broker was permanently deleted.',
      );
      setBrokerToDelete(null);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to delete broker.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const staffUsers = useMemo(
    () =>
      users.filter((item) =>
        isStaffRole(item.role),
      ),
    [users],
  );
  const brokerUsers = useMemo(() => users.filter((item) => item.role === 'BROKER'), [users]);
  const investorUsers = useMemo(() => users.filter((item) => item.role === 'INVESTOR'), [users]);

  const filteredStaffUsers = useMemo(
    () => filterUsers(staffUsers, staffSearch),
    [staffUsers, staffSearch],
  );
  const filteredInvestorUsers = useMemo(
    () => filterUsers(investorUsers, investorSearch),
    [investorUsers, investorSearch],
  );
  const filteredBrokerUsers = useMemo(
    () => filterUsers(brokerUsers, brokerSearch),
    [brokerUsers, brokerSearch],
  );

  const staffColumns: ColumnDef<ManagedUser>[] = [
    {
      accessorKey: 'email',
      header: isMarketingBrokerDirectory ? 'Broker identity' : 'User identity',
      cell: ({ getValue, row }) => (
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-full bg-slate-900 flex items-center justify-center text-white text-xs font-bold">
            {(getValue() as string)[0].toUpperCase()}
          </div>
          <div>
            <p className="font-bold text-text-primary text-sm">{getValue() as string}</p>
            <p className="text-xs text-text-secondary mt-0.5 font-medium">{row.original.fullName || 'N/A'}</p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'role',
      header: isMarketingBrokerDirectory ? 'Access Type' : 'Permission Group',
      cell: ({ getValue }) => {
        const role = String(getValue());
        const label =
          role === 'ADMIN'
            ? 'Administrator'
            : role === 'SUPER_ADMIN'
              ? 'Super Admin'
              : role === 'BROKER'
                ? 'Broker'
                : role.charAt(0) + role.slice(1).toLowerCase().replace('_', ' ');
        return (
          <div className="flex items-center gap-2">
            {role === 'BROKER' ? <Briefcase size={14} className="text-primary" /> : <Shield size={14} className="text-primary" />}
            <span className="text-sm text-text-secondary font-medium">{label}</span>
          </div>
        );
      },
    },
    {
      accessorKey: 'status',
      header: 'Account Status',
      cell: ({ getValue }) => <StatusPill status={String(getValue() || 'ACTIVE')} />,
    },
    {
      accessorKey: 'lastLogin',
      header: 'Last Authentication',
      cell: ({ getValue }) => (
        <span className="text-sm text-text-secondary">
          {getValue() ? new Date(String(getValue())).toLocaleString() : 'Never'}
        </span>
      ),
    },
  ];

  const brokerColumns: ColumnDef<ManagedUser>[] = [
    {
      accessorKey: 'email',
      header: 'Broker Identity',
      cell: ({ getValue, row }) => (
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-full bg-slate-900 flex items-center justify-center text-white text-xs font-bold">
            {(getValue() as string)[0].toUpperCase()}
          </div>
          <div>
            <p className="font-bold text-text-primary text-sm">{getValue() as string}</p>
            <p className="text-xs text-text-secondary mt-0.5 font-medium">{row.original.fullName || 'N/A'}</p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'metadata.brokerType',
      header: 'Broker Type',
      cell: ({ row }) => {
        const type = getBrokerType(row.original.metadata);
        return <span className="text-sm text-text-secondary font-medium">{type.charAt(0) + type.slice(1).toLowerCase()}</span>;
      },
    },
    {
      id: 'invitationDelivery',
      header: 'Invitation',
      cell: ({ row }) => <InvitationDeliveryBadge delivery={getInvitationDelivery(row.original.metadata)} />,
    },
    {
      accessorKey: 'createdInvestorsCount',
      header: 'Created Investors',
      cell: ({ getValue }) => <span className="text-sm font-bold text-primary">{(getValue() as number) || 0}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Account Status',
      cell: ({ getValue }) => <StatusPill status={String(getValue() || 'ACTIVE')} />,
    },
    {
      accessorKey: 'lastLogin',
      header: 'Last Authentication',
      cell: ({ getValue }) => (
        <span className="text-sm text-text-secondary">
          {getValue() ? new Date(String(getValue())).toLocaleString() : 'Never'}
        </span>
      ),
    },
  ];

  const investorColumns: ColumnDef<ManagedUser>[] = [
    {
      accessorKey: 'email',
      header: 'Investor',
      cell: ({ getValue, row }) => (
        <div className="flex items-center gap-3">
          {row.original.avatarUrl ? (
            <img
              src={row.original.avatarUrl}
              alt={row.original.fullName}
              className="h-8 w-8 rounded-full object-cover"
            />
          ) : (
            <div className="h-8 w-8 rounded-full bg-blue-900 flex items-center justify-center text-white text-xs font-bold">
              {(getValue() as string)[0].toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-bold text-text-primary text-sm">{row.original.fullName || 'Unknown'}</p>
            <p className="text-xs text-text-secondary mt-0.5 font-medium">{getValue() as string}</p>
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ getValue }) => <StatusPill status={String(getValue() || 'ACTIVE')} />,
    },
    {
      accessorKey: 'lastLogin',
      header: 'Last Login',
      cell: ({ getValue }) => (
        <span className="text-sm text-text-secondary">
          {getValue() ? new Date(String(getValue())).toLocaleString() : 'Never'}
        </span>
      ),
    },
  ];

  if (isMarketingBrokerDirectory) {
    if (selectedBroker) {
      return (
        <div className="space-y-8 w-full animate-in fade-in duration-500">
          <PageHeader
            title={`${selectedBroker.fullName}'s Onboarded Investors`}
            breadcrumbs={[{ label: 'Directory', onClick: () => setSelectedBroker(null) }, { label: 'Investors' }]}
          />
          <InvestorsList embeddedBrokerId={selectedBroker.id} />
        </div>
      );
    }

    return (
      <div className="space-y-8 w-full animate-in fade-in duration-500">
        <PageHeader
          title="Brokers"
          breadcrumbs={[{ label: 'Directory' }]}
          primaryAction={{ label: 'Add Broker', icon: UserPlus, onClick: () => setIsCreateDialogOpen(true) }}
        />

        <div className="flex items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
            <Input
              type="text"
              placeholder="Search brokers..."
              className="pl-9 h-10"
              value={brokerSearch}
              onChange={(event) => setBrokerSearch(event.target.value)}
            />
          </div>
        </div>

        <DataTable
          columns={brokerColumns}
          data={filteredBrokerUsers}
          loading={isLoading}
          actions={[
            {
              label: 'Edit broker',
              icon: <Pencil size={16} />,
              onClick: (item) => {
                setEditingBroker(item);
                setIsEditBrokerDialogOpen(true);
              },
            },
            {
              label: 'View investors',
              icon: <Users size={16} />,
              onClick: (item) => setSelectedBroker(item),
            },
            {
              label: 'Retry invite',
              icon: <Mail size={16} />,
              onClick: (item) => setRetryBrokerInvite(item),
            },
            {
              label: 'Delete broker',
              icon: <Trash2 size={16} />,
              destructive: true,
              onClick: (item) => setBrokerToDelete(item),
            },
          ]}
          onRowClick={(row) => setSelectedBroker(row)}
          emptyMessage="No brokers found."
        />

        <CreateStaffDialog
          isOpen={isCreateDialogOpen}
          onClose={() => setIsCreateDialogOpen(false)}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ['brokers-directory'] })}
          lockedRole="BROKER"
        />
        <CreateStaffDialog
          isOpen={isEditBrokerDialogOpen}
          onClose={() => {
            setIsEditBrokerDialogOpen(false);
            setEditingBroker(null);
          }}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ['brokers-directory'] })}
          lockedRole="BROKER"
          mode="edit"
          staffUser={
            editingBroker
              ? {
                  id: editingBroker.id,
                  fullName: editingBroker.fullName,
                  email: editingBroker.email,
                  role: 'BROKER',
                  metadata: (editingBroker.metadata as Record<string, unknown> | null) || null,
                }
              : null
          }
        />
        <ConfirmDialog
          open={Boolean(retryBrokerInvite)}
          title="Retry broker invitation"
          description={
            retryBrokerInvite
              ? `Send a fresh broker invitation to ${retryBrokerInvite.email}. This creates a new setup link, so any older invitation email will no longer work.`
              : 'Send a fresh broker invitation. This creates a new setup link.'
          }
          confirmLabel={resendStaffInvitationMutation.isPending ? 'Sending...' : 'Retry invite'}
          onConfirm={() => {
            if (retryBrokerInvite) {
              resendStaffInvitationMutation.mutate(retryBrokerInvite.id);
            }
            setRetryBrokerInvite(null);
          }}
          onCancel={() => setRetryBrokerInvite(null)}
        />

        <ConfirmDialog
          open={Boolean(brokerToDelete)}
          title="Delete broker permanently"
          description={
            brokerToDelete?.hasSignedDocuments
              ? `${brokerToDelete.fullName || brokerToDelete.email} has signed document activity. Deleting this broker permanently removes their account access and audit-linked profile data. Any investors they created will remain in the portal but will no longer be attached to this broker.`
              : brokerToDelete
                ? `Delete ${brokerToDelete.fullName || brokerToDelete.email} permanently? Any investors they created will remain in the portal but will no longer be attached to this broker.`
                : 'Delete this broker permanently?'
          }
          confirmLabel={deleteBrokerMutation.isPending ? 'Deleting...' : 'Delete broker'}
          destructive
          typeToConfirm={brokerToDelete?.hasSignedDocuments ? 'DELETE' : undefined}
          onConfirm={() => {
            if (brokerToDelete) {
              deleteBrokerMutation.mutate(brokerToDelete.id);
            }
          }}
          onCancel={() => {
            if (!deleteBrokerMutation.isPending) {
              setBrokerToDelete(null);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8 w-full animate-in fade-in duration-500">
      <PageHeader
        title="Access Control"
        breadcrumbs={[{ label: 'System' }]}
        primaryAction={
          activeTab === 'staff'
            ? { label: 'Add Team Member', icon: UserPlus, onClick: () => setIsCreateDialogOpen(true) }
            : undefined
        }
      />

      <div className="space-y-4">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList>
            <TabsTrigger value="staff">Staff Members ({staffUsers.length})</TabsTrigger>
            <TabsTrigger value="investors">Investors ({investorUsers.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="staff" className="mt-4">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="relative max-w-sm w-full">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <Input
                  type="text"
                  placeholder="Search staff..."
                  className="pl-9 h-10"
                  value={staffSearch}
                  onChange={(event) => setStaffSearch(event.target.value)}
                />
              </div>
            </div>
            <DataTable
              columns={staffColumns}
              data={filteredStaffUsers}
              loading={isLoading}
              actions={
                user?.role === 'SUPER_ADMIN'
                  ? [
                      {
                        label: 'Edit staff member',
                        icon: <Pencil size={16} />,
                        onClick: (item) => {
                          setEditingStaff(item);
                          setIsEditStaffDialogOpen(true);
                        },
                      },
                      { label: 'Reset 2FA', icon: <Key size={16} />, onClick: () => {} },
                      { label: 'Deactivate', icon: <XCircle size={16} />, destructive: true, onClick: () => {} },
                    ]
                  : []
              }
              emptyMessage="No staff members found."
            />
          </TabsContent>

          <TabsContent value="investors" className="mt-4">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="relative max-w-sm w-full">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <Input
                  type="text"
                  placeholder="Search investors..."
                  className="pl-9 h-10"
                  value={investorSearch}
                  onChange={(event) => setInvestorSearch(event.target.value)}
                />
              </div>
            </div>
            <DataTable
              columns={investorColumns}
              data={filteredInvestorUsers}
              loading={isLoading}
              actions={[
                ...(user?.role !== 'MARKETING'
                  ? [
                      {
                        label: 'View Profile',
                        icon: <UserPlus size={16} />,
                        onClick: (item: ManagedUser) => {
                          if (item.investorId) {
                            navigate(`/app/investors/${item.investorId}`);
                          }
                        },
                      },
                    ]
                  : []),
                { label: 'Deactivate', icon: <XCircle size={16} />, destructive: true, onClick: () => {} },
              ]}
              emptyMessage="No investors found."
            />
          </TabsContent>
        </Tabs>
      </div>

      <CreateStaffDialog
        isOpen={isCreateDialogOpen}
        onClose={() => setIsCreateDialogOpen(false)}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['users-mgmt'] })}
      />
      <CreateStaffDialog
        isOpen={isEditStaffDialogOpen}
        onClose={() => {
          setIsEditStaffDialogOpen(false);
          setEditingStaff(null);
        }}
        onSuccess={() => queryClient.invalidateQueries({ queryKey: ['users-mgmt'] })}
        mode="edit"
        staffUser={
          editingStaff && isStaffRole(editingStaff.role)
            ? {
                id: editingStaff.id,
                fullName: editingStaff.fullName,
                email: editingStaff.email,
                role: editingStaff.role,
                metadata:
                  (editingStaff.metadata as Record<string, unknown> | null) || null,
              }
            : null
        }
      />
    </div>
  );
}

function filterUsers(users: ManagedUser[], query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return users;

  return users.filter((item) =>
    `${item.email} ${item.fullName} ${item.role} ${item.status}`.toLowerCase().includes(normalizedQuery),
  );
}
