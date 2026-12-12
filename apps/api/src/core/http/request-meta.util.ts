import type { Request } from 'express';
import type { RequestClientMeta } from '../../modules/auth/auth.types';

export function extractRequestClientMeta(req: Request): RequestClientMeta {
  const requestIdHeader = req.headers['x-request-id'];
  const userAgentHeader = req.headers['user-agent'];
  return {
    ipAddress: req.ip ?? null,
    userAgent: typeof userAgentHeader === 'string' ? userAgentHeader : null,
    requestId: typeof requestIdHeader === 'string' ? requestIdHeader : null,
  };
}
