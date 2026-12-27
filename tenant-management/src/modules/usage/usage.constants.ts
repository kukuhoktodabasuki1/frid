export const SUPPORTED_METRICS = ['users', 'storage_gb', 'api_calls', 'projects'] as const;
export type MetricKey = (typeof SUPPORTED_METRICS)[number];

export const DEFAULT_ALERT_THRESHOLDS = [80, 100] as const;
export type LimitPolicy = 'soft_block' | 'hard_block' | 'rate_limit';
