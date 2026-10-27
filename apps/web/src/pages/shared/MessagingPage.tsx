import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  LockKeyhole,
  Paperclip,
  Send,
  Search,
  Plus,
  CheckCheck,
  MessageSquare,
  X,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { ComplianceBanner } from '../../components/ui/ComplianceBanner';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { cn } from '../../lib/utils';
import api, { buildApiUrl } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import { 
  MessagingThread, 
  ThreadMessage, 
  InvestorOption 
} from '../../types/messaging';
import { 
  formatRelativeTime, 
  formatAttachmentSize, 
  getNameInitial, 
  resolveDeliveryState, 
  formatDeliveryLabel,
  getDisplayName
} from '../../lib/messaging';
import { useMessagingThread } from '../../hooks/useMessagingThread';
import { decryptAttachmentBinary, triggerFileDownload } from '../../lib/e2ee';

export default function MessagingPage() {
  const {
    user,
    isMessagingKeyProvisioning,
    setActiveMessagingThread,
  } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollToBottomRef = useRef(false);

  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [selectedAttachment, setSelectedAttachment] = useState<File | null>(null);
  const [threadSearch, setThreadSearch] = useState('');
  const [isNewThreadDialogOpen, setIsNewThreadDialogOpen] = useState(false);
  const [newThreadSubject, setNewThreadSubject] = useState('');
  const [newThreadInvestorId, setNewThreadInvestorId] = useState('');
  const [previewDocument, setPreviewDocument] = useState<{
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: string;
    folderKey?: string;
  } | null>(null);
  const liveRefetchIntervalMs = 2000;

  const requiresInvestorSelection = user?.role !== 'INVESTOR';
  const requestedThreadId = searchParams.get('threadId');
  const requestedInvestorId = searchParams.get('investorId');

  const { 
    messages, 
    isMessagesLoading, 
    message, 
    setMessage, 
    sendMessage, 
    isSending, 
    markSeen, 
    isE2eeReady 
  } = useMessagingThread(activeThreadId);

  const { data: threads = [], isLoading: isThreadsLoading } = useQuery<MessagingThread[]>({
    queryKey: ['messaging', 'threads'],
    enabled: isE2eeReady,
    queryFn: async () => {
      const response = await api.get('/messaging/threads');
      return Array.isArray(response.data) ? response.data : [];
    },
    refetchInterval: liveRefetchIntervalMs,
    refetchOnWindowFocus: false,
  });

  const { data: investors = [] } = useQuery<InvestorOption[]>({
    queryKey: ['messaging', 'investors'],
    enabled: requiresInvestorSelection && isNewThreadDialogOpen,
    queryFn: async () => {
      const response = await api.get('/investors');
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  // Handle URL parameters for thread/investor selection
  useEffect(() => {
    if (requestedThreadId && threads.some(t => t.id === requestedThreadId)) {
      setActiveThreadId(requestedThreadId);
    } else if (requestedInvestorId && threads.length > 0) {
      const thread = threads.find(t => t.investor.id === requestedInvestorId);
      if (thread) setActiveThreadId(thread.id);
    } else if (!activeThreadId && threads.length > 0) {
      setActiveThreadId(threads[0].id);
    }
  }, [requestedThreadId, requestedInvestorId, threads.length]);

  useEffect(() => {
    setActiveMessagingThread(activeThreadId);
    if (activeThreadId) markSeen();
  }, [activeThreadId, setActiveMessagingThread, messages.length]);

  useEffect(() => {
    return () => {
      setActiveMessagingThread(null);
    };
  }, [setActiveMessagingThread]);

  const visibleThreads = useMemo(() => {
    const query = threadSearch.trim().toLowerCase();
    if (!query) return threads;
    return threads.filter((thread) => {
      const haystack = `${thread.subject} ${thread.investor.fullName} ${thread.investor.email || ''} ${
        thread.lastMessage?.body || ''
      }`.toLowerCase();
      return haystack.includes(query);
    });
  }, [threadSearch, threads]);

  const createThreadMutation = useMutation({
    mutationFn: async () => {
      const payload: { subject?: string; investorId?: string } = {};
      const cleanSubject = newThreadSubject.trim();
      if (cleanSubject) payload.subject = cleanSubject;
      if (requiresInvestorSelection) {
        payload.investorId = newThreadInvestorId;
      }
      const response = await api.post('/messaging/threads', payload);
      return response.data as MessagingThread;
    },
    onSuccess: async (createdThread) => {
      setIsNewThreadDialogOpen(false);
      setNewThreadSubject('');
      setNewThreadInvestorId('');
      await queryClient.invalidateQueries({ queryKey: ['messaging', 'threads'] });
      setActiveThreadId(createdThread.id);
      toast.success('Thread created.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to create thread.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const previewAttachmentMutation = useMutation({
    mutationFn: async (attachment: NonNullable<ThreadMessage['attachment']>) => {
      if (attachment.fileKey || attachment.fileNonce) {
        throw new Error('Encrypted chat attachments cannot be previewed in-browser.');
      }

      return {
        id: attachment.documentId,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        folderKey: 'REPORTS',
      };
    },
    onSuccess: (document) => {
      setPreviewDocument(document);
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Unable to preview attachment.');
    },
  });

  const downloadAttachmentMutation = useMutation({
    mutationFn: async (attachment: NonNullable<ThreadMessage['attachment']>) => {
      const response = await api.get(`/documents/${attachment.documentId}/download-url`);
      const responseData = response.data;
      const url =
        (typeof responseData === 'string' && responseData) ||
        (typeof responseData?.url === 'string' && responseData.url) ||
        (typeof responseData?.downloadUrl === 'string' && responseData.downloadUrl) ||
        buildApiUrl(`/documents/${attachment.documentId}/download`);

      if (attachment.fileKey && attachment.fileNonce) {
        const encryptedResponse = await fetch(url, { credentials: 'include' });
        if (!encryptedResponse.ok) {
          throw new Error('Unable to fetch encrypted attachment.');
        }
        const encryptedBuffer = await encryptedResponse.arrayBuffer();
        const blob = await decryptAttachmentBinary(
          encryptedBuffer,
          attachment.fileKey,
          attachment.fileNonce,
          attachment.mimeType,
        );
        triggerFileDownload(blob, attachment.fileName);
        return;
      }

      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Unable to download attachment.');
    },
  });

  useEffect(() => {
    if (!shouldAutoScrollToBottomRef.current) return;
    const container = messagesContainerRef.current;
    if (!container) return;

    const animationFrame = window.requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      shouldAutoScrollToBottomRef.current = false;
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [messages.length]);

  const onSendMessage = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeThreadId || !isE2eeReady) return;
    if (!message.trim() && !selectedAttachment) return;

    shouldAutoScrollToBottomRef.current = true;
    sendMessage(selectedAttachment);
    setSelectedAttachment(null);
  };

  const openThreadComposer = () => {
    if (!isE2eeReady) {
      toast.error(isMessagingKeyProvisioning ? 'Setting up secure keys...' : 'Secure messaging not ready.');
      return;
    }
    setIsNewThreadDialogOpen(true);
  };

  const selectedAttachmentPreviewUrl = useMemo(() => {
    if (!selectedAttachment) return null;
    return URL.createObjectURL(selectedAttachment);
  }, [selectedAttachment]);

  useEffect(() => {
    return () => { if (selectedAttachmentPreviewUrl) URL.revokeObjectURL(selectedAttachmentPreviewUrl); };
  }, [selectedAttachmentPreviewUrl]);

  const isSelectedAttachmentImage = selectedAttachment?.type?.startsWith('image/');
  const isSelectedAttachmentPdf = selectedAttachment?.type === 'application/pdf' || selectedAttachment?.name.toLowerCase().endsWith('.pdf');

  const selectedThread = threads.find(t => t.id === activeThreadId);
  const participantsLabel = selectedThread
    ? user?.role === 'INVESTOR'
      ? `Solicitor: ${selectedThread.assignedSolicitor?.email || 'Unassigned'}`
      : `Investor: ${selectedThread.investor.fullName}${selectedThread.investor.email ? ` (${selectedThread.investor.email})` : ''}`
    : '';

  return (
    <div className="flex w-full min-h-[36rem] flex-col gap-4 lg:h-[calc(100vh-8.5rem)] animate-in fade-in duration-500">
      <PageHeader
        title="Secure Messaging"
        breadcrumbs={[{ label: 'Inbox' }]}
        primaryAction={{ label: 'New Thread', icon: Plus, onClick: openThreadComposer }}
      />
      <ComplianceBanner />

      <Card className="mt-0 flex-1 min-h-[34rem] lg:min-h-0 p-0 overflow-hidden bg-background border-border">
        <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b border-border bg-surface-muted/10 lg:border-b-0 lg:border-r">
            <div className="border-b border-border p-4">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <Input
                  placeholder="Search threads..."
                  className="h-9 bg-background pl-9"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {!isThreadsLoading && visibleThreads.length === 0 && (
                <div className="p-6 text-center">
                  <p className="text-sm text-text-secondary">No threads found.</p>
                  <Button variant="outline" className="mt-3" onClick={openThreadComposer}>
                    <Plus size={14} className="mr-2" /> Start a Thread
                  </Button>
                </div>
              )}
              {visibleThreads.map((thread) => {
                const isInvestor = user?.role === 'INVESTOR';
                const name = isInvestor ? getDisplayName(undefined, thread.assignedSolicitor?.email, 'Solicitor') : thread.investor.fullName;
                const avatar = isInvestor ? thread.assignedSolicitor?.avatarUrl : thread.investor.avatarUrl;
                const initial = getNameInitial(name, isInvestor ? thread.assignedSolicitor?.email : thread.investor.email);
                
                return (
                  <Button
                    key={thread.id}
                    variant="ghost"
                    onClick={() => setActiveThreadId(thread.id)}
                    className={`h-auto w-full items-start justify-start gap-3 rounded-none border-b border-border px-4 py-4 text-left ${
                      activeThreadId === thread.id ? 'bg-primary/5' : ''
                    }`}
                  >
                    {avatar ? (
                      <img src={avatar} className="h-10 w-10 shrink-0 rounded-full border border-border object-cover" alt="" />
                    ) : (
                      <div className="h-10 w-10 shrink-0 rounded-full bg-surface-muted flex items-center justify-center font-bold text-text-secondary">
                        {initial}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-xs font-bold">{thread.subject}</h4>
                        <span className="text-[10px] opacity-60">{formatRelativeTime(thread.lastMessage?.createdAt || thread.createdAt)}</span>
                      </div>
                      <p className="truncate text-xs opacity-80">{thread.lastMessage?.body || 'No messages yet.'}</p>
                    </div>
                  </Button>
                );
              })}
            </div>
          </aside>

          <main className="flex min-h-0 flex-col bg-surface-muted/20">
            {selectedThread ? (
              <>
                <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-4 shadow-sm z-10">
                  <div>
                    <h3 className="text-sm font-bold">{selectedThread.subject}</h3>
                    <p className="text-xs opacity-70">{participantsLabel}</p>
                  </div>
                  <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${isE2eeReady ? 'bg-success/10 text-success' : 'bg-surface-muted text-text-secondary'}`}>
                    <LockKeyhole size={12} /> {isE2eeReady ? 'Secure' : 'Setting Up'}
                  </div>
                </header>

                <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
                  {messages.map((msg) => {
                    const isMe = msg.senderUserId === user?.id;
                    const delivery = formatDeliveryLabel(msg);
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-${isMe ? 'right' : 'left'}-2 duration-300`}>
                        <div className={`max-w-[85%] space-y-1.5 ${isMe ? 'items-end' : 'items-start'}`}>
                          <div className={`rounded-2xl px-4 py-2.5 text-sm shadow-sm transition-all hover:shadow-md ${isMe ? 'bg-primary text-white rounded-tr-none shadow-primary/10' : 'bg-surface border border-border/80 text-text-primary rounded-tl-none'}`}>
                            {msg.kind === 'ATTACHMENT' && msg.attachment ? (
                              <div className="space-y-2">
                                {msg.body && <div>{msg.body}</div>}
                                <div className={`rounded-lg p-2 flex items-center gap-3 ${isMe ? 'bg-white/10' : 'bg-surface-muted'}`}>
                                  <Paperclip size={16} />
                                  <div className="min-w-0 flex-1">
                                    <p className={cn("truncate font-bold text-xs", isMe ? "text-white" : "text-text-primary")}>{msg.attachment.fileName}</p>
                                    <p className={cn("text-[10px]", isMe ? "text-white/70" : "text-text-secondary")}>{formatAttachmentSize(Number(msg.attachment.sizeBytes))}</p>
                                  </div>
                                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => previewAttachmentMutation.mutate(msg.attachment!)}>
                                    <Eye size={14} />
                                  </Button>
                                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => downloadAttachmentMutation.mutate(msg.attachment!)}>
                                    <Download size={14} />
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              msg.body
                            )}
                          </div>
                          <div className={cn("flex items-center gap-2 px-1", isMe ? "flex-row-reverse" : "flex-row text-left")}>
                            <span className="text-[10px] font-medium text-text-secondary">{isMe ? delivery : formatRelativeTime(msg.createdAt)}</span>
                            {isMe && <CheckCheck size={12} className={resolveDeliveryState(msg) === 'SEEN' ? 'text-primary' : 'text-text-secondary/60'} />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <footer className="p-4 bg-surface border-t border-border">
                  <form onSubmit={onSendMessage} className="flex items-end gap-2 bg-surface-muted/50 rounded-xl p-2 border border-border focus-within:border-primary/40">
                    <input type="file" ref={attachmentInputRef} className="hidden" onChange={(e) => setSelectedAttachment(e.target.files?.[0] || null)} />
                    <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" onClick={() => attachmentInputRef.current?.click()}>
                      <Paperclip size={18} />
                    </Button>
                    <textarea
                      className="flex-1 bg-transparent border-none outline-none resize-none px-2 py-2 text-sm min-h-[40px] max-h-32"
                      placeholder="Type a message..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      rows={1}
                    />
                    {selectedAttachment && (
                      <div className="flex items-center gap-2 bg-background border border-border rounded-lg px-2 py-1 max-w-[150px]">
                        <span className="truncate text-xs">{selectedAttachment.name}</span>
                        <button type="button" onClick={() => setSelectedAttachment(null)}><X size={14}/></button>
                      </div>
                    )}
                    <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={isSending || (!message.trim() && !selectedAttachment)}>
                      <Send size={18} />
                    </Button>
                  </form>
                </footer>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-text-secondary/40">
                <MessageSquare size={48} className="mb-4" />
                <h3 className="text-lg font-bold">Select a conversation</h3>
                <p className="text-sm max-w-xs">Start a new thread or select one from the left to begin messaging securely.</p>
                <Button variant="outline" className="mt-4" onClick={openThreadComposer}>
                  <Plus size={14} className="mr-2" /> New Thread
                </Button>
              </div>
            )}
          </main>
        </div>
      </Card>

      <Dialog open={isNewThreadDialogOpen} onOpenChange={setIsNewThreadDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>New Conversation</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            {requiresInvestorSelection && (
              <div className="space-y-1">
                <label className="text-sm font-medium text-text-primary mb-1 block">Investor</label>
                <select 
                  className="w-full h-10 rounded-lg border border-border px-3 text-sm bg-background"
                  value={newThreadInvestorId}
                  onChange={(e) => setNewThreadInvestorId(e.target.value)}
                >
                  <option value="">Select Investor</option>
                  {investors.map(i => <option key={i.id} value={i.id}>{i.fullName}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-1">
              <label className="text-sm font-medium text-text-primary mb-1 block">Subject</label>
              <Input value={newThreadSubject} onChange={e => setNewThreadSubject(e.target.value)} placeholder="Conversation topic..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsNewThreadDialogOpen(false)}>Cancel</Button>
            <Button onClick={() => createThreadMutation.mutate()} disabled={createThreadMutation.isPending || (requiresInvestorSelection && !newThreadInvestorId)}>
              {createThreadMutation.isPending ? 'Creating...' : 'Create Thread'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DocumentPreviewDialog
        open={!!previewDocument}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDocument(null);
          }
        }}
        document={previewDocument}
        onDownload={(docId) => {
          if (!previewDocument || previewDocument.id !== docId) {
            return;
          }
          downloadAttachmentMutation.mutate({
            documentId: previewDocument.id,
            fileName: previewDocument.fileName,
            mimeType: previewDocument.mimeType,
            sizeBytes: previewDocument.sizeBytes,
          });
        }}
      />
    </div>
  );
}
