import { PrismaClient, BillingCycle } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const plans = [
    {
      code: 'basic-monthly',
      name: 'Basic',
      tier: 'basic',
      billingCycle: BillingCycle.MONTHLY,
      limits: { users: 10, storage_gb: 10, api_calls: 10000, projects: 5 },
      features: { sso: false, custom_limits: false, audit_logs: false, priority_support: false },
      isActive: true,
    },
    {
      code: 'pro-monthly',
      name: 'Pro',
      tier: 'pro',
      billingCycle: BillingCycle.MONTHLY,
      limits: { users: 100, storage_gb: 100, api_calls: 100000, projects: 50 },
      features: { sso: true, custom_limits: false, audit_logs: true, priority_support: false },
      isActive: true,
    },
    {
      code: 'enterprise-monthly',
      name: 'Enterprise',
      tier: 'enterprise',
      billingCycle: BillingCycle.MONTHLY,
      limits: { users: 1000, storage_gb: 1000, api_calls: 1000000, projects: 500 },
      features: { sso: true, custom_limits: true, audit_logs: true, priority_support: true },
      isActive: true,
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        tier: plan.tier,
        billingCycle: plan.billingCycle,
        limits: plan.limits,
        features: plan.features,
        isActive: plan.isActive,
      },
      create: plan,
    });
  }

  console.log(`Seeded ${plans.length} subscription plans.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
