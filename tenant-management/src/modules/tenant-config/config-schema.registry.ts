import { Injectable } from '@nestjs/common';

export type ConfigValueType = 'boolean' | 'string' | 'number' | 'object' | 'string[]';

export interface ConfigKeyDef {
  key: string;
  type: ConfigValueType;
  isSecret: boolean;
  description?: string;
  defaultValue?: unknown;
  allowedValues?: unknown[];
  planFeature?: string;
  visibleToTenantAdmin?: boolean;
  editableByTenantAdmin?: boolean;
}

const DEFINITIONS: ConfigKeyDef[] = [
  { key: 'auth.sso.enabled', type: 'boolean', isSecret: false, defaultValue: false, planFeature: 'sso', visibleToTenantAdmin: true, editableByTenantAdmin: true, description: 'Enable SSO login' },
  { key: 'auth.sso.issuerUrl', type: 'string', isSecret: false, defaultValue: null, planFeature: 'sso', visibleToTenantAdmin: true, editableByTenantAdmin: true, description: 'SSO issuer URL' },
  { key: 'auth.sso.clientId', type: 'string', isSecret: false, defaultValue: null, planFeature: 'sso', visibleToTenantAdmin: true, editableByTenantAdmin: true, description: 'SSO client ID' },
  { key: 'auth.sso.clientSecret', type: 'string', isSecret: true, defaultValue: null, planFeature: 'sso', visibleToTenantAdmin: true, editableByTenantAdmin: true, description: 'SSO client secret' },
  { key: 'notifications.email.enabled', type: 'boolean', isSecret: false, defaultValue: true, visibleToTenantAdmin: true, editableByTenantAdmin: true, description: 'Enable tenant email notifications' },
  { key: 'limits.apiCalls.override', type: 'number', isSecret: false, defaultValue: null, planFeature: 'custom_limits', visibleToTenantAdmin: true, editableByTenantAdmin: false, description: 'Override API call limit (super admin only)' },
  { key: 'features.beta.enabled', type: 'boolean', isSecret: false, defaultValue: false, visibleToTenantAdmin: false, editableByTenantAdmin: false, description: 'Enable beta features' },
];

@Injectable()
export class ConfigSchemaRegistry {
  private readonly defs = new Map(DEFINITIONS.map((d) => [d.key, d]));

  get(key: string): ConfigKeyDef | undefined {
    return this.defs.get(key);
  }

  list(): ConfigKeyDef[] {
    return [...this.defs.values()];
  }
}
