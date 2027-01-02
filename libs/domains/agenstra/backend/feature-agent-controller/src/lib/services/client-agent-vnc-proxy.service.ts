import { CreateVncSessionResponseDto } from '@forepath/agenstra/backend/feature-agent-manager';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import { AGENT_MANAGER_CALL_FAILED } from '../constants/agent-manager.constants';
import { CreateClientVncSessionResponseDto } from '../dto/create-client-vnc-session-response.dto';
import { messageOf } from '../utils/agent-manager-answers.utils';
import { buildRemoteVncWsUrl } from '../utils/remote-manager-url.utils';

import { ControllerVncTicketService } from './controller-vnc-ticket.service';

@Injectable()
export class ClientAgentVncProxyService {
  private readonly logger = new Logger(ClientAgentVncProxyService.name);

  constructor(
    private readonly manager: AgentManagerClient,
    private readonly controllerVncTicketService: ControllerVncTicketService,
  ) {}

  async createSession(
    clientId: string,
    agentId: string,
    access: {
      subject: string;
      isApiKeyAuth: boolean;
      userRole?: import('@forepath/identity/backend').UserRole;
      amr?: string[];
    },
  ): Promise<CreateClientVncSessionResponseDto> {
    const connection = await this.manager.connect(clientId);
    const managerSession = await this.manager.request<CreateVncSessionResponseDto>(
      connection,
      { method: 'POST', path: `/agents/${agentId}/vnc/sessions`, timeout: 30_000 },
      {
        logger: this.logger,
        refusalSubject: null,
        plainMessages: true,
        onFailure: ({ response, message }) => {
          this.logger.error(
            `Failed to mint manager VNC ticket for ${clientId}/${agentId}: ${messageOf(response?.data) || message || AGENT_MANAGER_CALL_FAILED}`,
          );
          throw new BadRequestException('Failed to create VNC session');
        },
      },
    );
    const managerWsUrl = this.buildManagerVncWsUrl(connection.client.endpoint);
    const minted = await this.controllerVncTicketService.mint({
      clientId,
      agentId,
      subject: access.subject,
      isApiKeyAuth: access.isApiKeyAuth,
      userRole: access.userRole,
      ...(access.amr ? { amr: access.amr } : {}),
      managerTicket: managerSession.ticket,
      managerWsUrl,
      clientAuthHeader: connection.authorization ?? '',
      ttlMs: Math.min(60_000, Math.max(1_000, managerSession.expiresIn * 1000)),
    });

    return {
      ticket: minted.ticket,
      expiresIn: minted.expiresIn,
    };
  }

  buildManagerVncWsUrl(endpoint: string): string {
    return buildRemoteVncWsUrl(endpoint);
  }
}
