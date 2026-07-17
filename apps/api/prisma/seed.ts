import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { v4 as uuid } from 'uuid';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // ── Default tenant ──
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo-workspace' },
    update: {},
    create: {
      id: uuid(),
      name: 'Demo Workspace',
      slug: 'demo-workspace',
      plan: 'GROWTH',
      isActive: true,
      settings: { theme: 'light' },
      featureFlags: { billing: true, multiTenant: true },
    },
  });

  // ── Default organization ──
  const org = await prisma.organization.upsert({
    where: { tenantId_slug: { tenantId: tenant.id, slug: 'demo-org' } },
    update: {},
    create: {
      id: uuid(),
      tenantId: tenant.id,
      name: 'Demo Org',
      slug: 'demo-org',
    },
  });

  // ── Admin user ──
  const passwordHash = await bcrypt.hash('Admin@12345', 12);
  const user = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@demo.com' } },
    update: {},
    create: {
      id: uuid(),
      tenantId: tenant.id,
      organizationId: org.id,
      email: 'admin@demo.com',
      passwordHash,
      fullName: 'Demo Admin',
      roles: ['OrgAdmin'],
      status: 'ACTIVE',
      emailVerified: true,
      authMethods: ['PASSWORD'],
    },
  });

  // ── Sample project ──
  const project = await prisma.project.create({
    data: {
      id: uuid(),
      tenantId: tenant.id,
      organizationId: org.id,
      ownerId: user.id,
      name: 'Blog Content',
      slug: 'blog-content',
      description: 'Main company blog',
    },
  });

  // ── Built-in writing profiles ──
  const profiles = [
    {
      name: 'Technical / Developer',
      config: {
        readingLevel: 'expert', audience: 'Software engineers', tone: 'precise',
        vocabulary: 'technical', contractions: true, firstPersonUsage: true,
        storytellingLevel: 'light', technicalDepth: 'expert',
      },
    },
    {
      name: 'B2B SaaS Marketing',
      config: {
        readingLevel: 'intermediate', audience: 'Founders & marketers', tone: 'confident',
        vocabulary: 'standard', contractions: true, firstPersonUsage: false,
        storytellingLevel: 'moderate', persuasiveness: 'moderate', ctaStyle: 'direct',
      },
    },
    {
      name: 'Casual Blog',
      config: {
        readingLevel: 'intermediate', audience: 'General readers', tone: 'warm',
        vocabulary: 'simple', contractions: true, firstPersonUsage: true,
        storytellingLevel: 'heavy', humor: 'light',
      },
    },
  ];
  for (const p of profiles) {
    await prisma.writingProfile.create({
      data: { id: uuid(), tenantId: null, name: p.name, config: p.config as any, isBuiltin: true },
    });
  }

  // ── Built-in editorial rules ──
  const rules = [
    { name: 'Paragraph cap', ruleType: 'max_paragraph_length', severity: 'WARNING', params: { maxWords: 120 } },
    { name: 'Min headings', ruleType: 'min_heading_count', severity: 'WARNING', params: { min: 4 } },
    { name: 'No filler phrases', ruleType: 'forbidden_phrases', severity: 'ERROR', params: { phrases: ["in today's world", 'delve into', 'in conclusion'] } },
    { name: 'Preferred terminology', ruleType: 'preferred_terminology', severity: 'INFO', params: { map: { AI: ['artificial intelligence'] } } },
  ];
  for (const r of rules) {
    await prisma.editorialRule.create({
      data: { id: uuid(), tenantId: null, name: r.name, ruleType: r.ruleType, severity: r.severity as any, params: r.params as any, appliesTo: [] },
    });
  }

  // ── Sample knowledge doc ──
  await prisma.knowledgeDocument.create({
    data: {
      id: uuid(),
      tenantId: tenant.id,
      title: 'Brand Voice Guidelines',
      sourceType: 'brand_voice',
      contentText: '# Brand Voice\n\nOur tone is confident, specific, and helpful. Avoid hyperbole. Use contractions. Lead with the reader\'s benefit. Keep paragraphs under 120 words.',
      language: 'en',
      status: 'PENDING',
    },
  });

  console.log('✅ Seed complete.');
  console.log(`   Tenant:   ${tenant.slug} (${tenant.id})`);
  console.log(`   Login:    admin@demo.com / Admin@12345`);
  console.log(`   Project:  ${project.slug}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
