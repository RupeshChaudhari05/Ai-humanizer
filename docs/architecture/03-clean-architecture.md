# 3. Clean Architecture Layers

> Deliverable #3. How DDD, CQRS, Repository pattern, SOLID and events are applied.

## 3.1 Layered Dependency Rule

```mermaid
flowchart TB
  P[Presentation<br/>Controllers / DTOs / Guards]
  A[Application<br/>Commands / Queries / Services<br/>Event Handlers]
  D[Domain<br/>Entities / Value Objects<br/>Aggregates / Domain Events / Ports]
  I[Infrastructure<br/>Prisma Repos / LLM / Redis / Qdrant<br/>External SDKs]

  P --> A
  A --> D
  I -.implements.-> D
  I -.used by.-> A
```

**The dependency arrow always points inward.** Domain knows nothing about
NestJS, Prisma, or LLM SDKs. Infrastructure depends on Domain (implements its
ports); Application depends on Domain (uses entities & ports). Outer layers are
swappable without touching the domain.

## 3.2 Layer Responsibilities

| Layer | Responsibility | Depends on |
|-------|----------------|-----------|
| **Presentation** | HTTP/WS entrypoints, DTOs, validation, serialization, auth | Application |
| **Application** | Use-case orchestration (commands/queries), transaction script, maps DTO↔domain | Domain |
| **Domain** | Business invariants, entities, aggregates, value objects, domain events, repository ports | nothing |
| **Infrastructure** | Adapters: Prisma repositories, LLM clients, Redis, Qdrant, MinIO, external APIs | Domain ports |

## 3.3 DDD building blocks

- **Entity**: identity + lifecycle (e.g., `Article`).
- **Aggregate**: consistency boundary with a root (`Article` root owns
  `Section`s, `Citation`s, etc.). All mutations go through the root.
- **Value Object**: immutable, compared by value (`Slug`, `WordCount`,
  `EmailAddress`, `QualityScore`).
- **Repository (port)**: collection-like interface in domain; implemented in infra.
- **Domain Event**: something that happened (`ArticlePublished`) — published via
  an in-process event bus (`EventEmitter2`) and/or queue for cross-service.

## 3.4 CQRS split

Reads and writes are separated at the application layer:

```
application/
├── commands/
│   ├── create-article.command.ts
│   ├── generate-article.command.ts
│   └── publish-article.command.ts
└── queries/
    ├── list-articles.query.ts
    └── get-article.query.ts
```

- **Commands** mutate state, run inside a transaction, emit domain events.
- **Queries** are read-optimized, may bypass the domain and read directly via a
  repository `find*` or even a separate read-model (Meilisearch).

CQRS is **not** enforced everywhere — only where the read/write shapes diverge
(lists with filters/aggregations vs. strict create/update). This avoids
over-engineering simple CRUD.

## 3.5 SOLID application

| Principle | Application in this codebase |
|-----------|------------------------------|
| **S**RP | Each agent, service, repository has one reason to change. |
| **O**CP | New agent = new class implementing `AgentBase`; no edits to orchestrator. |
| **L**SP | Any `LlmProvider`/`Repository<T>` impl is substitutable. |
| **I**SP | Small role interfaces (`IArticleReader`, `IArticleWriter`). |
| **D**IP | Domain defines ports; infra provides adapters; wired via Nest DI. |

## 3.6 Event-driven boundaries

Domain events (`ArticlePublished`, `GenerationCompleted`, `QualityScored`)
flow through Nest's `EventEmitter2` for in-process handlers and are also
published to BullMQ for cross-service/notification/analytics consumers.
This decouples side-effects (notifications, search indexing, audit) from the
primary use case.

## 3.7 Concrete example — Article module (excerpt)

```ts
// domain/article.entity.ts — pure, no framework imports
export class Article {
  private constructor(
    readonly id: string,
    private _title: string,
    private _slug: Slug,
    private _status: ArticleStatus,
    readonly tenantId: string,
    private _wordCount: number,
    private _events: DomainEvent[] = [],
  ) {}

  static create(input: { id: string; tenantId: string; title: string; projectId: string }): Article {
    const slug = Slug.fromTitle(input.title);
    const a = new Article(input.id, input.title, slug, 'DRAFT', input.tenantId, 0);
    a._events.push(new ArticleCreated(a.id, input.tenantId));
    return a;
  }

  publish(now = new Date()): void {
    if (this._status !== 'REVIEW' && this._status !== 'DRAFT')
      throw new DomainError('Only DRAFT/REVIEW articles can be published');
    if (this._wordCount < 50) throw new DomainError('Article too short to publish');
    this._status = 'PUBLISHED';
    this._events.push(new ArticlePublished(this.id, this.tenantId, now));
  }

  get events(): DomainEvent[] { return this._events; }
}

// domain/article.repository.ts — port
export interface IArticleRepository {
  findById(id: string, tenantId: string): Promise<Article | null>;
  save(article: Article): Promise<void>;
}

// application/commands/publish-article.command.ts
@Injectable()
export class PublishArticleHandler {
  constructor(
    private readonly repo: IArticleRepository,
    private readonly bus: EventBus,
  ) {}
  async execute(cmd: { articleId: string; tenantId: string; userId: string }): Promise<void> {
    const article = await this.repo.findById(cmd.articleId, cmd.tenantId);
    if (!article) throw new NotFoundError('Article');
    article.publish();
    await this.repo.save(article);        // persists + status transition
    await this.bus.publishAll(article.events); // fans out
  }
}

// infrastructure/prisma-article.repository.ts — adapter
@Injectable()
export class PrismaArticleRepository implements IArticleRepository {
  constructor(private readonly prisma: PrismaService) {}
  async findById(id: string, tenantId: string): Promise<Article | null> {
    const row = await this.prisma.article.findFirst({ where: { id, tenantId, deletedAt: null } });
    return row ? ArticleMapper.toDomain(row) : null;
  }
  async save(article: Article): Promise<void> {
    await this.prisma.article.update({ where: { id: article.id }, data: ArticleMapper.toPersistence(article) });
  }
}
```

The module wires the port to the adapter via DI, so a future microservice
implementation of `IArticleRepository` is a drop-in replacement.
