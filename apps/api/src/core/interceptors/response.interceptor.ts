import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';

export interface StandardSuccess<T> {
  success: true;
  data: T;
  meta?: unknown;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, StandardSuccess<T>> {
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<StandardSuccess<T>> {
    return next.handle().pipe(
      map((payload) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in payload &&
          (payload as Record<string, unknown>).success === true
        ) {
          return payload as unknown as StandardSuccess<T>;
        }
        return {
          success: true,
          data: payload,
        };
      }),
    );
  }
}
