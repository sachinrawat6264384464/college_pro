import type { Request } from 'express';
import type { RequestClientMeta } from '../../modules/auth/auth.types';
import { REQUEST_ID_HEADER, type RequestWithCorrelation } from './request-correlation.middleware';

export function extractRequestClientMeta(req: Request): RequestClientMeta {
  const withCorrelation = req as RequestWithCorrelation;
  const requestIdHeader = req.headers[REQUEST_ID_HEADER];
  const userAgentHeader = req.headers['user-agent'];
  const headerId = Array.isArray(requestIdHeader) ? requestIdHeader[0] : requestIdHeader;
  return {
    ipAddress: req.ip ?? null,
    userAgent: typeof userAgentHeader === 'string' ? userAgentHeader : null,
    requestId: withCorrelation.requestId ?? (typeof headerId === 'string' ? headerId : null),
  };
}
