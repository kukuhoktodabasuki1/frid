import { Module } from '@nestjs/common';
import { TenantConfigController } from './tenant-config.controller';
import { TenantConfigService } from './tenant-config.service';
import { ConfigSchemaRegistry } from './config-schema.registry';
import { ConfigCryptoService } from './crypto/config-crypto.service';

@Module({
  controllers: [TenantConfigController],
  providers: [TenantConfigService, ConfigSchemaRegistry, ConfigCryptoService],
  exports: [TenantConfigService, ConfigSchemaRegistry],
})
export class TenantConfigModule {}
