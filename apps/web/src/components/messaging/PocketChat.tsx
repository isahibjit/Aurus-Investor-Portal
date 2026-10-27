import React, { useRef, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageSquare, X, Minus, Maximize2, Send, Paperclip, Download, CheckCircle2, AlertCircle } from 'lucide-react';
import { useMessaging } from '../../contexts/MessagingContext';
import { useMessagingThread } from '../../hooks/useMessagingThread';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { formatRelativeTime, getSenderInitial, getNameInitial, formatDeliveryLabel, resolveDeliveryState, getDisplayName, formatAttachmentSize } from '../../lib/messaging';
import { useDraggable } from '../../hooks/useDraggable';
import { useAuth } from '../../contexts/AuthContext';
import { CheckCheck, GripVertical } from 'lucide-react';
import { cn } from '../../lib/utils';

export const PocketChat: React.FC = () => {
  const { 
    isPocketOpen, 
    isMinimized, 
    activePocketThreadId, 
    closePocketChat, 
    toggleMinimize, 
    unreadCount, 
    threads,
    position: globalPos,
    updatePosition
  } = useMessaging();
  
  const { user } = useAuth();
  const location = useLocation();
  
  const { position, onMouseDown } = useDraggable({
    initialPosition: globalPos,
    onDragEnd: updatePosition,
    handleSelector: isMinimized ? undefined : '.drag-handle'
  });

  // Suppress PocketChat when on the main messaging pages
  const isMessagingPage = location.pathname.includes('/messages');
  if (!isPocketOpen || isMessagingPage) return null;

  return (
    <div 
      className="fixed z-[100] flex flex-col items-end gap-4"
      style={{ 
        bottom: '24px', 
        right: '24px',
        transform: `translate(${position.x}px, ${position.y}px)`,
        pointerEvents: 'none'
      }}
    >
      {isMinimized ? (
        <ChatBubble unreadCount={unreadCount} onExpand={toggleMinimize} onMouseDown={onMouseDown} />
      ) : (
        <ChatWindow threadId={activePocketThreadId} threads={threads} onClose={closePocketChat} onMinimize={toggleMinimize} onMouseDown={onMouseDown} />
      )}
    </div>
  );
};

const ChatBubble: React.FC<{ unreadCount: number; onExpand: () => void; onMouseDown: (e: React.MouseEvent | React.TouchEvent) => void }> = ({ 
  unreadCount, 
  onExpand,
  onMouseDown 
}) => {
  return (
    <button
      onClick={onExpand}
      onMouseDown={onMouseDown}
      onTouchStart={onMouseDown}
      className="pointer-events-auto h-14 w-14 rounded-full bg-primary text-white shadow-lg shadow-primary/30 flex items-center justify-center hover:scale-105 transition-transform relative group cursor-move"
    >
      <MessageSquare size={24} />
      {unreadCount > 0 && (
        <div className="absolute -top-1 -right-1 bg-danger text-white text-[10px] font-bold h-5 w-5 rounded-full flex items-center justify-center border-2 border-white">
          {unreadCount}
        </div>
      )}
      <div className="absolute right-full mr-3 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap bg-surface-dark text-white text-xs px-2 py-1 rounded pointer-events-none">
        Open Chat
      </div>
    </button>
  );
};

const ChatWindow: React.FC<{ 
  threadId: string | null; 
  threads: any[]; 
  onClose: () => void; 
  onMinimize: () => void;
  onMouseDown: (e: React.MouseEvent | React.TouchEvent) => void;
}> = ({ 
  threadId, 
  threads,
  onClose, 
  onMinimize,
  onMouseDown
}) => {
  const { messages, message, setMessage, sendMessage, isSending, markSeen } = useMessagingThread(threadId);
  const { user } = useAuth();
  const scrollRef = useRef<HTMLDivElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [selectedAttachment, setSelectedAttachment] = React.useState<File | null>(null);

  const activeThread = useMemo(() => threads.find(t => t.id === threadId), [threads, threadId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (threadId) markSeen();
  }, [threadId, messages.length]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() && !selectedAttachment) return;
    sendMessage(selectedAttachment);
    setSelectedAttachment(null);
  };

  const isInvestor = user?.role === 'INVESTOR';
  const name = isInvestor 
    ? getDisplayName(undefined, activeThread?.assignedSolicitor?.email, 'Solicitor') 
    : activeThread?.investor.fullName || 'Investor';
  const email = isInvestor ? activeThread?.assignedSolicitor?.email : activeThread?.investor.email;
  const avatar = isInvestor ? activeThread?.assignedSolicitor?.avatarUrl : activeThread?.investor.avatarUrl;
  const initial = getNameInitial(name, email);

  return (
    <Card className="pointer-events-auto w-[360px] h-[540px] flex flex-col shadow-2xl border-primary/10 overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
      {/* Header */}
      <div 
        onMouseDown={onMouseDown}
        onTouchStart={onMouseDown}
        className="drag-handle p-3 bg-primary text-white flex items-center justify-between shadow-sm relative overflow-hidden cursor-move active:cursor-grabbing"
      >
        <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 pointer-events-none" />
        
        <div className="flex items-center gap-2.5 relative">
          <div className="flex items-center gap-1.5">
            <GripVertical size={14} className="text-white/30" />
            {avatar ? (
              <img src={avatar} className="h-9 w-9 rounded-full border border-white/20 object-cover" alt="" />
            ) : (
              <div className="h-9 w-9 rounded-full bg-white/10 flex items-center justify-center font-bold text-xs ring-1 ring-white/10">
                {initial}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h4 className="font-bold text-[13px] text-white truncate max-w-[140px] leading-tight">{name}</h4>
            <p className="text-[11px] text-white/70 truncate max-w-[140px] leading-tight">{email}</p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 relative">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/10" onClick={onMinimize}>
            <Minus size={16} />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/10" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
      </div>

      <div className="bg-success/10 border-b border-success/20 px-3 py-1.5 flex items-center gap-2">
         <div className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
         <span className="text-[10px] font-bold text-success-dark dark:text-success uppercase tracking-wider">End-to-End Encrypted</span>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-5 bg-surface-muted/20 scroll-smooth">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full opacity-50 text-center px-6">
            <MessageSquare size={32} className="mb-2 text-text-secondary" />
            <p className="text-xs font-bold text-text-primary">No messages yet</p>
            <p className="text-[10px] text-text-secondary">Your conversation is secure.</p>
          </div>
        )}
        {messages.map((msg) => {
          const isMe = msg.senderUserId === user?.id;
          const delivery = formatDeliveryLabel(msg);
          const isSeen = resolveDeliveryState(msg) === 'SEEN';

          return (
            <div key={msg.id} className={cn("flex flex-col", isMe ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[85%] px-4 py-2.5 rounded-[1.2rem] text-[0.8rem] leading-relaxed shadow-sm",
                  isMe 
                    ? "bg-primary text-white rounded-br-none shadow-primary/10" 
                    : "bg-background border border-border/80 text-text-primary rounded-bl-none shadow-sm"
                )}
              >
                {msg.kind === 'ATTACHMENT' && msg.attachment ? (
                  <div className="space-y-2">
                    {msg.body && <div>{msg.body}</div>}
                    <div className={cn(
                      "rounded-lg p-2 flex items-center gap-2",
                      isMe ? "bg-white/10" : "bg-surface-muted"
                    )}>
                      <Paperclip size={14} className={isMe ? "text-white/70" : "text-text-secondary"} />
                      <div className="min-w-0 flex-1">
                        <p className={cn("truncate font-bold text-[11px]", isMe ? "text-white" : "text-text-primary")}>
                          {msg.attachment.fileName}
                        </p>
                        <p className={cn("text-[9px]", isMe ? "text-white/60" : "text-text-secondary")}>
                          {formatAttachmentSize(Number(msg.attachment.sizeBytes))}
                        </p>
                      </div>
                      {/* Note: PocketChat might not need a download button if it's too small, but keeping for parity */}
                      {/* In a real app we'd probably trigger download on click of the whole bubble or a small icon */}
                    </div>
                  </div>
                ) : (
                  msg.body
                )}
              </div>
              <div className={cn("flex items-center gap-1.5 mt-1.5 px-1", isMe ? "flex-row-reverse" : "flex-row")}>
                <span className="text-[9px] font-medium text-text-secondary">
                  {isMe ? delivery : formatRelativeTime(msg.createdAt)}
                </span>
                {isMe && <CheckCheck size={11} className={cn(isSeen ? "text-primary" : "text-text-secondary/60")} />}
              </div>
            </div>
          );
        })}
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="p-2 border-t border-border/40 bg-surface flex flex-col gap-2">
        {selectedAttachment && (
          <div className="flex items-center justify-between bg-primary/5 border border-primary/20 rounded-md px-2 py-1 mx-1">
             <div className="flex items-center gap-2 min-w-0">
               <Paperclip size={12} className="text-primary shrink-0" />
               <span className="text-[10px] font-medium text-primary truncate">{selectedAttachment.name}</span>
             </div>
             <button type="button" onClick={() => setSelectedAttachment(null)} className="text-primary/60 hover:text-primary">
               <X size={12} />
             </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <input 
            type="file" 
            ref={attachmentInputRef} 
            className="hidden" 
            onChange={(e) => setSelectedAttachment(e.target.files?.[0] || null)} 
          />
          <Button 
            variant="ghost" 
            size="icon" 
            className="h-8 w-8 shrink-0 text-text-secondary" 
            type="button"
            onClick={() => attachmentInputRef.current?.click()}
          >
            <Paperclip size={16} />
          </Button>
          <Input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Type a message..."
            className="h-8 text-xs border-none bg-surface-muted/30 focus:ring-1 ring-primary/20"
          />
          <Button 
            variant="primary" 
            size="icon" 
            className="h-8 w-8 shrink-0 shadow-md shadow-primary/20" 
            disabled={(!message.trim() && !selectedAttachment) || isSending}
          >
            <Send size={14} />
          </Button>
        </div>
      </form>
    </Card>
  );
};
