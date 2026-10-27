import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertCircle, X } from 'lucide-react';
import { Button } from './Button';
import { cn } from '../../lib/utils';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
  typeToConfirm?: string;
  open?: boolean;
  lightweight?: boolean;
  className?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive,
  typeToConfirm,
  open,
  lightweight = false,
  className,
}) => {
  const [inputValue, setInputValue] = React.useState('');

  return (
    <Dialog.Root open={open} onOpenChange={(val) => !val && onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-50 bg-black/45 modal-overlay-motion"
        />
        <Dialog.Content
          className={cn(
            'fixed left-[50%] top-[50%] z-50 w-[calc(100%-2rem)] max-w-md translate-x-[-50%] translate-y-[-50%] border border-border bg-surface p-0 shadow-md modal-content-motion sm:rounded-xl focus:outline-none',
            className
          )}
        >
          <div className="p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4 mb-5">
              <Dialog.Title className="text-xl font-semibold text-text-primary tracking-tight">
                {title}
              </Dialog.Title>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" className="text-text-secondary hover:text-text-primary">
                  <X size={18} />
                </Button>
              </Dialog.Close>
            </div>
            
            <div className="flex gap-4 mb-6">
              {destructive && (
                <div className="shrink-0 h-9 w-9 rounded-lg border border-danger/25 bg-danger/10 text-danger flex items-center justify-center">
                  <AlertCircle size={18} />
                </div>
              )}
              <Dialog.Description className="text-sm text-text-secondary leading-relaxed">
                {description}
              </Dialog.Description>
            </div>

            {typeToConfirm && (
              <div className="mb-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
                  Type <span className="text-text-primary select-all font-mono normal-case">"{typeToConfirm}"</span> to confirm
                </p>
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary outline-none focus:border-primary"
                  placeholder={`Type ${typeToConfirm}...`}
                />
              </div>
            )}

            <div className="flex items-center gap-3">
              <Dialog.Close asChild>
                <Button 
                  variant="outline"
                  className="flex-1 h-10 rounded-lg text-text-secondary"
                >
                  Cancel
                </Button>
              </Dialog.Close>
              <Button 
                variant={destructive ? 'destructive' : 'primary'}
                onClick={() => {
                  onConfirm();
                  onCancel();
                }}
                disabled={typeToConfirm ? inputValue !== typeToConfirm : false}
                className="flex-1 h-10 rounded-lg"
              >
                {confirmLabel}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
