"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcrypt = __importStar(require("bcrypt"));
const uuid_1 = require("uuid");
const prisma = new client_1.PrismaClient();
async function main() {
    console.log('🌱 Seeding database...');
    // ── Default tenant ──
    const tenant = await prisma.tenant.upsert({
        where: { slug: 'demo-workspace' },
        update: {},
        create: {
            id: (0, uuid_1.v4)(),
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
            id: (0, uuid_1.v4)(),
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
            id: (0, uuid_1.v4)(),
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
            id: (0, uuid_1.v4)(),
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
            data: { id: (0, uuid_1.v4)(), tenantId: null, name: p.name, config: p.config, isBuiltin: true },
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
            data: { id: (0, uuid_1.v4)(), tenantId: null, name: r.name, ruleType: r.ruleType, severity: r.severity, params: r.params, appliesTo: [] },
        });
    }
    // ── Sample knowledge doc ──
    await prisma.knowledgeDocument.create({
        data: {
            id: (0, uuid_1.v4)(),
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
//# sourceMappingURL=seed.js.map