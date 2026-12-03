import { Controller, Get } from '@nestjs/common';
import { isConnectedToDatabase } from '../../../shared/database';

@Controller('health')
export class HealthController {
  @Get()
  async check() {
    const database = await isConnectedToDatabase();
    return {
      status: database ? 'ok' : 'degraded',
      service: 'nabdew-api',
      database,
      time: new Date().toISOString()
    };
  }
}
