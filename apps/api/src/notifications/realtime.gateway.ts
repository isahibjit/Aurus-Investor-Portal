import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

type JwtPayload = {
  sub: string;
  role: string;
};

@Injectable()
@WebSocketGateway({
  namespace: '/ws',
  path: '/ws/socket.io',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket) {
    const token = this.extractToken(client);

    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      client.data.user = { sub: payload.sub, role: payload.role };
      client.data.activeMessagingThreadId = null;
      client.join(this.userRoom(payload.sub));
      client.join(this.roleRoom(payload.role));
      client.on(
        'messaging:thread-focus',
        (message: { threadId?: string } | null) => {
          const threadId =
            typeof message?.threadId === 'string'
              ? message.threadId.trim()
              : '';
          client.data.activeMessagingThreadId = threadId || null;
        },
      );
      client.on('messaging:thread-blur', () => {
        client.data.activeMessagingThreadId = null;
      });
      this.logger.debug(
        `Socket connected: user=${payload.sub} role=${payload.role}`,
      );
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.user?.sub ?? 'unknown';
    this.logger.debug(`Socket disconnected: user=${userId}`);
  }

  emitToUser(userId: string, event: string, payload: Record<string, any>) {
    this.server.to(this.userRoom(userId)).emit(event, payload);
  }

  emitToRole(role: string, event: string, payload: Record<string, any>) {
    this.server.to(this.roleRoom(role)).emit(event, payload);
  }

  isUserViewingThread(userId: string, threadId: string) {
    const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
    const normalizedThreadId =
      typeof threadId === 'string' ? threadId.trim() : '';

    if (!normalizedUserId || !normalizedThreadId) {
      return false;
    }

    const room = this.server?.sockets?.adapter?.rooms?.get(
      this.userRoom(normalizedUserId),
    );
    if (!room || room.size === 0) {
      return false;
    }

    for (const socketId of room) {
      const socket = this.server.sockets.sockets.get(socketId);
      const activeThreadId =
        typeof socket?.data?.activeMessagingThreadId === 'string'
          ? socket.data.activeMessagingThreadId.trim()
          : '';
      if (activeThreadId === normalizedThreadId) {
        return true;
      }
    }

    return false;
  }

  private extractToken(client: Socket): string | null {
    const bearerHeader = client.handshake.headers.authorization;
    if (
      typeof bearerHeader === 'string' &&
      bearerHeader.startsWith('Bearer ')
    ) {
      return bearerHeader.slice(7);
    }

    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) {
      return authToken;
    }

    const cookieHeader = client.handshake.headers.cookie;
    if (!cookieHeader) return null;

    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const [key, value] = part.trim().split('=');
      if (key === 'accessToken' && value) {
        return decodeURIComponent(value);
      }
    }

    return null;
  }

  private userRoom(userId: string) {
    return `user:${userId}`;
  }

  private roleRoom(role: string) {
    return `role:${role}`;
  }
}
