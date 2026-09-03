import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ExpressAdapter } from '@nestjs/platform-express';
const helmet = require('helmet') as any;
const cors = require('cors') as any;
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { RequestIdMiddleware } from './common/middleware/tenant.middleware';
import { validateConfig } from './config';

async function bootstrap() {
  const config = validateConfig();
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
    logger: ['error', 'warn', 'log', 'debug'],
    bufferLogs: true,
  });

  // ── Security ──
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN, credentials: true }));

  // ── Middleware ──
  app.use(new RequestIdMiddleware().use);

  // ── Global pipes/filters/interceptors ──
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  // ── Prefix ──
  const prefix = `/${config.API_PREFIX}/${config.API_VERSION}`;
  app.setGlobalPrefix(prefix);

  // ── Swagger ──
  if (config.NODE_ENV !== 'production') {
    const sw = new DocumentBuilder()
      .setTitle('AI Writing Platform')
      .setDescription('Enterprise Multi-Agent AI Writing Platform API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'api-key')
      .build();
    const doc = SwaggerModule.createDocument(app, sw);
    SwaggerModule.setup(`${prefix}/docs`, app, doc);
    logger.log(`Swagger at ${prefix}/docs`);
  }

  // ── Start ──
  await app.listen(config.PORT, '0.0.0.0');
  logger.log(`🚀 API running at http://0.0.0.0:${config.PORT}${prefix}`);
  logger.log(`Environment: ${config.NODE_ENV}`);
}

bootstrap();
