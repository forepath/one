import { Public } from '@forepath/shared/backend/util-access';
import { Controller, Get } from '@nestjs/common';

/**
 * Health check response DTO.
 */
export interface HealthResponseDto {
  status: 'ok';
  timestamp: number;
}

const OPEN_TO_MONITORING = {
  reason: 'Monitoring has to work before anybody signs in',
  protectedBy: 'only returns the state and the time',
};

/**
 * Controller for health check endpoints.
 * Provides health status for monitoring and load balancer checks.
 */
@Public(OPEN_TO_MONITORING)
@Controller('health')
export class HealthController {
  /**
   * Get health status of the application.
   * @returns Health status with timestamp
   */
  @Public(OPEN_TO_MONITORING)
  @Get()
  getHealth(): HealthResponseDto {
    return {
      status: 'ok',
      timestamp: Date.now(),
    };
  }
}
