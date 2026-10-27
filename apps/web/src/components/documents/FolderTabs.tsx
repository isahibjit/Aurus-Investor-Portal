import React from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { 
  FileText, 
  UserCheck, 
  FileSignature, 
  Award, 
  PieChart 
} from 'lucide-react';

export type FolderKey = '01_Engagement_Letter' | '02_KYC_Documents' | '03_Subscription_Documents' | '04_Share_Certificate' | '05_Reports' | '06_Broker_Documents';

interface FolderTabsProps {
  activeFolder: FolderKey;
  onFolderChange: (key: FolderKey) => void;
  role?: string;
}

const FOLDERS: { key: FolderKey, label: string, icon: any }[] = [
  { key: '01_Engagement_Letter', label: 'Engagement', icon: FileText },
  { key: '02_KYC_Documents', label: 'KYC Docs', icon: UserCheck },
  { key: '03_Subscription_Documents', label: 'Subscription', icon: FileSignature },
  { key: '04_Share_Certificate', label: 'Share Cert', icon: Award },
  { key: '05_Reports', label: 'Reports', icon: PieChart },
  { key: '06_Broker_Documents', label: 'Broker Docs', icon: Files },
];

import { Files } from 'lucide-react';

export const FolderTabs: React.FC<FolderTabsProps> = ({ activeFolder, onFolderChange, role }) => {
  const visibleFolders = FOLDERS.filter(f => {
    if (role === 'SUPER_ADMIN') return f.key === '06_Broker_Documents';
    if (f.key === '06_Broker_Documents') return false;
    return true;
  });

  return (
    <Tabs.Root value={activeFolder} onValueChange={(val) => onFolderChange(val as FolderKey)}>
      <Tabs.List className="flex max-w-full items-center gap-1.5 overflow-x-auto p-1 bg-surface-muted/50 rounded-xl border border-border/60">
        {visibleFolders.map((folder) => (
          <Tabs.Trigger
            key={folder.key}
            value={folder.key}
            className="group shrink-0 flex items-center gap-2.5 px-4 py-2 rounded-lg text-xs font-medium transition-all data-[state=active]:bg-surface data-[state=active]:text-primary data-[state=active]:shadow-sm data-[state=active]:border-border/50 border border-transparent text-text-secondary hover:text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
          >
            <div className="transition-transform duration-200 group-hover:scale-110 group-data-[state=active]:scale-110">
              <folder.icon size={15} />
            </div>
            <span className="hidden sm:inline">{folder.label}</span>
            <span className="sm:hidden">{folder.key.split('_')[0]}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
};
