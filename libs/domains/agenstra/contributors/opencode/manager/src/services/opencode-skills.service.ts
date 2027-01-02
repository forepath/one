import { AGENT_CONTAINERS, type AgentContainersApi } from '@forepath/agenstra/backend/util-contributor-host';
import {
  AGENSTRA_CHAT_PLAN_SKILL_ABS_DIR,
  AGENSTRA_CHAT_PLAN_SKILL_MD,
  AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR,
  AGENSTRA_TICKET_AUTOMATION_SKILL_MD,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { platformSkillInstallCommand } from '../utils/platform-skill-install.utils';

/** Installs the skills of the platform, so that OpenCode finds them whatever the configuration says. */
@Injectable()
export class OpenCodeSkillsService {
  private readonly logger = new Logger(OpenCodeSkillsService.name);

  constructor(@Inject(AGENT_CONTAINERS) private readonly containers: AgentContainersApi) {}

  /** Ticket automation does not work without its skill, so an error ends the sync. */
  async installAutomationSkill(containerId: string): Promise<void> {
    const command = platformSkillInstallCommand(
      `${AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR}/SKILL.md`,
      '/opt /opt/agenstra /opt/agenstra/skills',
      AGENSTRA_TICKET_AUTOMATION_SKILL_MD,
    );

    await this.containers.sendCommandToContainer(containerId, command, undefined, true, { user: '0' });
  }

  async installPlanSkill(containerId: string): Promise<void> {
    const filePath = `${AGENSTRA_CHAT_PLAN_SKILL_ABS_DIR}/SKILL.md`;
    const command = platformSkillInstallCommand(
      filePath,
      '"/opt" "/opt/agenstra" "/opt/agenstra/skills"',
      AGENSTRA_CHAT_PLAN_SKILL_MD,
    );

    try {
      await this.containers.sendCommandToContainer(containerId, command, undefined, true, { user: '0' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.warn(`Failed to install platform plan skill at ${filePath}: ${message}`);
    }
  }
}
