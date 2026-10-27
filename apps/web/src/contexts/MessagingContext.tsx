import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../lib/api';
import { useAuth } from './AuthContext';
import { MessagingThread } from '../types/messaging';

interface MessagingContextType {
  isPocketOpen: boolean;
  isMinimized: boolean;
  activePocketThreadId: string | null;
  openPocketChat: (threadId?: string | null) => void;
  closePocketChat: () => void;
  toggleMinimize: () => void;
  unreadCount: number;
  threads: MessagingThread[];
  position: { x: number; y: number };
  updatePosition: (pos: { x: number; y: number }) => void;
}

const MessagingContext = createContext<MessagingContextType | null>(null);

export const MessagingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isMessagingKeyReady } = useAuth();
  const canUseMessaging =
    user?.role === 'INVESTOR' ||
    user?.role === 'SOLICITOR' ||
    user?.role === 'ADMIN';
  const [isPocketOpen, setIsPocketOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activePocketThreadId, setActivePocketThreadId] = useState<string | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 }); // Offset from default bottom-right

  const updatePosition = useCallback((pos: { x: number; y: number }) => {
    setPosition(pos);
  }, []);

  // Fetch threads to calculate unread counts and show badges
  const { data: threads = [] } = useQuery<MessagingThread[]>({
    queryKey: ['messaging', 'threads'],
    enabled: !!user && canUseMessaging && isMessagingKeyReady,
    queryFn: async () => {
      const response = await api.get('/messaging/threads');
      return Array.isArray(response.data) ? response.data : [];
    },
    refetchInterval: canUseMessaging ? 5000 : false, // Background poll for notifications
    retry: (failureCount, error: any) => {
      const status = error?.response?.status;
      if (status === 403) return false;
      return failureCount < 2;
    },
  });

  const unreadCount = !canUseMessaging
    ? 0
    : threads.reduce((acc, thread) => {
    // Basic unread check: if last message is not by me and not seen
    const lastMsg = thread.lastMessage;
    if (lastMsg && lastMsg.senderUserId !== user?.id && !lastMsg.seenAt) {
      return acc + 1;
    }
    return acc;
  }, 0);

  const openPocketChat = useCallback((id?: string | null) => {
    if (!canUseMessaging) {
      return;
    }

    setIsPocketOpen(true);
    setIsMinimized(false);
    
    if (!id) {
      if (!activePocketThreadId && threads.length > 0) {
        setActivePocketThreadId(threads[0].id);
      }
      return;
    }

    // Try finding by thread ID
    if (threads.some(t => t.id === id)) {
      setActivePocketThreadId(id);
      return;
    }

    // Try finding by investor ID
    const threadByInvestor = threads.find(t => t.investor.id === id);
    if (threadByInvestor) {
      setActivePocketThreadId(threadByInvestor.id);
    }
  }, [activePocketThreadId, canUseMessaging, threads]);

  useEffect(() => {
    if (!canUseMessaging) {
      setIsPocketOpen(false);
      setIsMinimized(false);
      setActivePocketThreadId(null);
    }
  }, [canUseMessaging]);

  const closePocketChat = useCallback(() => {
    setIsPocketOpen(false);
  }, []);

  const toggleMinimize = useCallback(() => {
    setIsMinimized(prev => !prev);
  }, []);

  return (
    <MessagingContext.Provider
      value={{
        isPocketOpen,
        isMinimized,
        activePocketThreadId,
        openPocketChat,
        closePocketChat,
        toggleMinimize,
        unreadCount,
        threads,
        position,
        updatePosition,
      }}
    >
      {children}
    </MessagingContext.Provider>
  );
};

export const useMessaging = () => {
  const context = useContext(MessagingContext);
  if (!context) {
    throw new Error('useMessaging must be used within a MessagingProvider');
  }
  return context;
};
