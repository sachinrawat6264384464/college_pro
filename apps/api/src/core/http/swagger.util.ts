import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

function parseBooleanFlag(value: boolean | string | undefined): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
  }
  return undefined;
}

export function shouldEnableSwagger(
  nodeEnv: string,
  swaggerEnabled?: boolean | string,
): boolean {
  const parsed = parseBooleanFlag(swaggerEnabled);
  if (parsed !== undefined) {
    return parsed;
  }
  return nodeEnv !== 'production';
}

export function configureSwagger(
  app: INestApplication,
  nodeEnv: string,
  swaggerEnabled?: boolean | string,
): boolean {
  if (!shouldEnableSwagger(nodeEnv, swaggerEnabled)) {
    return false;
  }

  const swaggerConfig = new DocumentBuilder()
    .setTitle('College Management System API')
    .setDescription('Enterprise Multi-Department College Management & Student Achievement API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
  return true;
}
