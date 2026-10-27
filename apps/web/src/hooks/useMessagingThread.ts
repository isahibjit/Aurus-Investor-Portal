import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import {
  decryptMessageEnvelope,
  encryptAttachmentBinary,
  encryptPayloadForRecipients,
  getUserPublicKey,
  setStoredUserEncryptionKeyPair,
  type RecipientKey,
} from '../lib/e2ee';
import {
  RawThreadMessage,
  ThreadMessage,
  DecryptedMessagePayload,
  ThreadKeyBundleEntry,
  UserEncryptionKeyMeta,
} from '../types/messaging';
import {
  normalizePlainMessage,
  normalizeDecryptedMessage,
} from '../lib/messaging';

export function useMessagingThread(threadId: string | null) {
  const { user, isMessagingKeyReady } = useAuth();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [isE2eeReady, setIsE2eeReady] = useState(false);

  useEffect(() => {
    setIsE2eeReady(isMessagingKeyReady);
  }, [isMessagingKeyReady]);

  const liveRefetchIntervalMs = 3000;

  const { data: messages = [], isLoading: isMessagesLoading } = useQuery<ThreadMessage[]>({
    queryKey: ['messaging', 'messages', threadId, user?.id],
    enabled: !!threadId && !!user?.id && isE2eeReady,
    queryFn: async () => {
      const response = await api.get(`/messaging/threads/${threadId}/messages`);
      const rawMessages = Array.isArray(response.data)
        ? (response.data as RawThreadMessage[])
        : [];
      let didAttemptEscrowRecovery = false;

      const recoverEscrowKeyIfNeeded = async () => {
        if (didAttemptEscrowRecovery || !user?.id) return false;
        didAttemptEscrowRecovery = true;
        try {
          const escrowResponse = await api.get('/messaging/keys/me/private');
          const escrowKey = escrowResponse.data as any;
          if (!escrowKey?.publicKey || !escrowKey?.privateKey) return false;
          setStoredUserEncryptionKeyPair(user.id, {
            publicKey: escrowKey.publicKey,
            privateKey: escrowKey.privateKey,
          });
          return true;
        } catch {
          return false;
        }
      };

      const mapped = rawMessages.map((rawMessage) => {
        return normalizePlainMessage(rawMessage);
      });
      return mapped;
    },
    refetchInterval: liveRefetchIntervalMs,
  });

  const { data: myEncryptionKeyMeta = null } = useQuery<UserEncryptionKeyMeta | null>({
    queryKey: ['messaging', 'key-meta', user?.id],
    enabled: !!user?.id && isE2eeReady,
    queryFn: async () => {
      const response = await api.get('/messaging/keys/me');
      return response.data || null;
    },
  });

  const visibleMessages = useMemo(() => {
    const keyUpdatedAt = myEncryptionKeyMeta?.updatedAt;
    if (!keyUpdatedAt) return messages;
    const keyUpdatedAtMs = new Date(keyUpdatedAt).getTime();
    return messages.filter((msg) => {
      if (!msg.decryptionFailed) return true;
      const createdAtMs = new Date(msg.createdAt).getTime();
      return createdAtMs >= keyUpdatedAtMs;
    });
  }, [messages, myEncryptionKeyMeta?.updatedAt]);

  const sendSecureMessageMutation = useMutation({
    mutationFn: async ({ text, file }: { text: string; file?: File | null }) => {
      if (!user?.id || !threadId) throw new Error('Not initialized');

      if (file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('fileName', file.name);
        formData.append('mimeType', file.type || 'application/octet-stream');

        const uploadResponse = await api.post(`/messaging/threads/${threadId}/attachments`, formData);
        const uploaded = uploadResponse.data as { id: string };

        const legacyAttachmentPayload = {
          documentId: uploaded.id,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: String(file.size),
          caption: text.trim() || null,
        };
        
        return (await api.post(`/messaging/threads/${threadId}/messages`, {
          contentKind: 'ATTACHMENT',
          body: `__ATTACHMENT__:${JSON.stringify(legacyAttachmentPayload)}`,
        })).data;
      }

      return (await api.post(`/messaging/threads/${threadId}/messages`, {
        contentKind: 'TEXT',
        body: text,
      })).data;
    },
    onSuccess: () => {
      setMessage('');
      queryClient.invalidateQueries({ queryKey: ['messaging', 'messages', threadId] });
      queryClient.invalidateQueries({ queryKey: ['messaging', 'threads'] });
    },
    onError: (err: any) => {
      toast.error(err?.message || 'Failed to send message');
    }
  });

  const markSeenMutation = useMutation({
    mutationFn: async () => {
      if (!threadId) return;
      return (await api.post(`/messaging/threads/${threadId}/seen`)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['messaging', 'threads'] });
    }
  });

  return {
    messages: visibleMessages,
    isMessagesLoading,
    message,
    setMessage,
    sendMessage: (file?: File | null) => sendSecureMessageMutation.mutate({ text: message, file }),
    isSending: sendSecureMessageMutation.isPending,
    markSeen: () => markSeenMutation.mutate(),
    isE2eeReady
  };
}
