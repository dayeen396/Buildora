import { type HealthResponse, HealthStatus } from '@buildora/shared';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { Public } from '../../common/auth/auth.decorators';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get('healthz')
  @ApiOperation({ summary: 'Check API, database connectivity, and migration state' })
  @ApiResponse({ status: 200, description: 'Service and database are healthy' })
  @ApiResponse({ status: 503, description: 'Service or database migrations are unhealthy' })
  async getHealthz(@Res() res: Response): Promise<void> {
    const health: HealthResponse = await this.healthService.check();
    const statusCode =
      health.status === HealthStatus.OK ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
    res.status(statusCode).json(health);
  }
}
