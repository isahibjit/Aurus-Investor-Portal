import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Check,
  FileText,
  Lock,
  Download,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';

export interface ReorderableDocument {
  id: string;
  fileName: string;
  docType?: string;
  accessLevel?: string;
  displayOrder?: number;
  metadata?: {
    title?: string;
    description?: string;
  } | null;
}

interface DocumentReorderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documents: ReorderableDocument[];
  queryKeyToInvalidate?: string[];
}

export const DocumentReorderModal: React.FC<DocumentReorderModalProps> = ({
  open,
  onOpenChange,
  documents: initialDocuments = [],
  queryKeyToInvalidate = ['documents', 'BROKER_GLOBAL_DOCS'],
}) => {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<ReorderableDocument[]>([]);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Sync internal items when modal opens or documents change
  useEffect(() => {
    if (open) {
      setItems([...(initialDocuments || [])]);
      setDraggedIndex(null);
      setDragOverIndex(null);
    }
  }, [open, initialDocuments]);

  const reorderMutation = useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const res = await api.patch('documents/reorder', {
        documentIds: orderedIds,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Document order saved successfully');
      queryClient.invalidateQueries({ queryKey: queryKeyToInvalidate });
      onOpenChange(false);
    },
    onError: (error: any) => {
      const message =
        error?.response?.data?.message || 'Failed to update document order';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    // Set transparent image or drag data if needed
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragLeave = (index: number) => {
    if (dragOverIndex === index) {
      setDragOverIndex(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, dropIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    const nextItems = [...items];
    const [movedItem] = nextItems.splice(draggedIndex, 1);
    nextItems.splice(dropIndex, 0, movedItem);

    setItems(nextItems);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const moveItem = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= items.length) return;

    const nextItems = [...items];
    const temp = nextItems[index];
    nextItems[index] = nextItems[targetIndex];
    nextItems[targetIndex] = temp;
    setItems(nextItems);
  };

  const handleReset = () => {
    setItems([...(initialDocuments || [])]);
    toast.success('Reset to original order');
  };

  const handleSave = () => {
    const orderedIds = (items || []).map((doc) => doc.id);
    reorderMutation.mutate(orderedIds);
  };

  const isOrderChanged = React.useMemo(() => {
    const initList = initialDocuments || [];
    const itemList = items || [];
    if (itemList.length !== initList.length) return true;
    return itemList.some((item, i) => item?.id !== initList[i]?.id);
  }, [items, initialDocuments]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid h-[min(720px,90vh)] w-[95vw] max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden p-0 rounded-2xl shadow-2xl">
        <DialogHeader className="border-b border-border/60 bg-surface px-6 py-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold text-text-primary">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Reorder Broker Documents
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-text-secondary">
                Drag and drop documents to set their display sequence in the Broker Portal.
              </DialogDescription>
            </div>
            {isOrderChanged && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-8 gap-1.5 text-xs text-text-secondary hover:text-text-primary"
              >
                <RotateCcw size={13} />
                Reset Order
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="perfect-scrollbar space-y-2 overflow-y-auto bg-surface-muted/20 p-6">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-text-secondary">
              <FileText className="h-10 w-10 opacity-40 mb-2" />
              <p className="text-sm font-semibold">No documents available to reorder</p>
            </div>
          ) : (
            items.map((doc, index) => {
              const displayTitle =
                doc.metadata?.title?.trim() || doc.fileName;
              const isDownloading = doc.accessLevel === 'PUBLIC_TO_AUTHORIZED';
              const isDragging = draggedIndex === index;
              const isDragOver = dragOverIndex === index;

              return (
                <div
                  key={doc.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragLeave={() => handleDragLeave(index)}
                  onDrop={(e) => handleDrop(e, index)}
                  onDragEnd={handleDragEnd}
                  className={`group relative flex items-center gap-3 rounded-xl border p-3.5 transition-all duration-200 ${
                    isDragging
                      ? 'border-primary/50 bg-primary/10 opacity-40 shadow-inner'
                      : isDragOver
                        ? 'border-primary bg-primary/5 shadow-md scale-[1.01]'
                        : 'border-border/70 bg-surface hover:border-primary/30 hover:shadow-sm'
                  }`}
                >
                  {/* Drag Handle & Position Index */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex h-8 w-8 cursor-grab items-center justify-center rounded-lg border border-border/60 bg-surface-muted text-text-secondary transition-colors group-hover:border-primary/30 group-hover:text-primary active:cursor-grabbing">
                      <GripVertical size={16} />
                    </div>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/20 bg-primary/5 text-xs font-bold text-primary">
                      {index + 1}
                    </span>
                  </div>

                  {/* Document Information */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold text-text-primary" title={displayTitle}>
                        {displayTitle}
                      </h4>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                          isDownloading
                            ? 'border-success/30 bg-success/10 text-success'
                            : 'border-primary/30 bg-primary/10 text-primary'
                        }`}
                      >
                        {isDownloading ? (
                          <>
                            <Download size={10} /> Downloadable
                          </>
                        ) : (
                          <>
                            <Lock size={10} /> Read only
                          </>
                        )}
                      </span>
                    </div>
                    {doc.metadata?.description && (
                      <p className="mt-0.5 truncate text-xs text-text-secondary">
                        {doc.metadata.description}
                      </p>
                    )}
                    <p className="mt-0.5 truncate text-[11px] font-medium text-text-secondary/70">
                      {doc.fileName}
                    </p>
                  </div>

                  {/* Move Up / Down Accessible Controls */}
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={index === 0}
                      onClick={() => moveItem(index, 'up')}
                      className="h-8 w-8 rounded-lg hover:bg-surface-muted text-text-secondary disabled:opacity-30"
                      title="Move Up"
                    >
                      <ArrowUp size={14} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={index === items.length - 1}
                      onClick={() => moveItem(index, 'down')}
                      className="h-8 w-8 rounded-lg hover:bg-surface-muted text-text-secondary disabled:opacity-30"
                      title="Move Down"
                    >
                      <ArrowDown size={14} />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="flex items-center justify-between gap-3 border-t border-border/60 bg-surface px-6 py-4">
          <p className="text-xs text-text-secondary font-medium">
            {isOrderChanged
              ? 'Order modified — click Save Changes to persist'
              : 'Drag items or use arrows to change position'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={reorderMutation.isPending || !isOrderChanged}
              className="gap-1.5 font-semibold"
            >
              {reorderMutation.isPending ? (
                'Saving...'
              ) : (
                <>
                  <Check size={14} /> Save Order
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
