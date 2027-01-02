import { Public } from '@forepath/shared/backend/util-access';
import { Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';

import { MCP_OAUTH_CALLBACK_ROUTE } from '../constants/mcp-oauth.constants';
import { McpSignInService } from '../services/mcp-sign-in.service';
import type { McpOAuthCallbackResult } from '../types/mcp-oauth.types';
import { renderMcpOAuthPage } from '../utils/mcp-oauth-page.utils';

/** The browser comes back here from the sign-in to an MCP server. The route is outside of `/api`. */
@Controller(MCP_OAUTH_CALLBACK_ROUTE)
export class McpOAuthCallbackController {
  constructor(private readonly signIn: McpSignInService) {}

  @Public({
    reason: 'The browser comes back from the sign-in of another provider',
    protectedBy: 'single-use state of the sign-in',
  })
  @Get('callback')
  async callback(
    @Param('clientId', new ParseUUIDPipe({ version: '4' })) clientId: string,
    @Param('agentId', new ParseUUIDPipe({ version: '4' })) agentId: string,
    @Param('name') name: string,
    @Query('code') codeRaw: unknown,
    @Query('state') stateRaw: unknown,
    @Query('iss') issRaw: unknown,
    @Query('error') errorRaw: unknown,
    @Query('error_description') errorDescriptionRaw: unknown,
    @Query('exp') expRaw: unknown,
    @Query('sig') sigRaw: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const serverName = decodeURIComponent(name);
    const values = [codeRaw, stateRaw, issRaw, errorRaw, errorDescriptionRaw, expRaw, sigRaw];

    // Repeated keys arrive as lists and keys with brackets as objects.
    if (values.some((value) => value !== undefined && typeof value !== 'string')) {
      this.sendPage(res, { status: 400, success: false, message: 'Invalid callback parameters' });

      return;
    }

    const [code, state, iss, error, errorDescription, exp, sig] = values as (string | undefined)[];
    const query = { code, state, iss, error, errorDescription, exp, sig };

    this.sendPage(res, await this.signIn.completeFromBrowser({ clientId, agentId, serverName }, query));
  }

  private sendPage(res: Response, { status, success, message }: McpOAuthCallbackResult): void {
    res.status(status).type('html').send(renderMcpOAuthPage(success, message));
  }
}
