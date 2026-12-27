import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { IdempotencyService } from './idempotency.service';
import { IDEMPOTENT_KEY } from './idempotency.decorator';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, private readonly idem: IdempotencyService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<any> {
    const routeName = this.reflector.get<string>(IDEMPOTENT_KEY, ctx.getHandler());
    if (!routeName) return next.handle();

    const http = ctx.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();

    // Only idempotent for write methods
    const method = String(req.method ?? 'GET').toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next.handle();

    const key = req.header('Idempotency-Key');
    if (!key) throw new ConflictException('Idempotency-Key header is required for this action');

    const actorId = req.user?.id ?? null;
    const tenantId = req.params?.tenantId ?? req.params?.id ?? null;
    const requestHash = this.idem.hashRequest(req.body);

    return new Observable((subscriber) => {
      this.idem
        .begin({ key, route: routeName, actorId, tenantId, requestHash })
        .then((result) => {
          if (result.replay) {
            res.status(result.responseCode ?? 200);
            subscriber.next(result.responseBody);
            subscriber.complete();
            return;
          }

          next
            .handle()
            .pipe(
              mergeMap(async (body) => {
                await this.idem.complete(result.recordId, res.statusCode ?? 200, body);
                return body;
              }),
              catchError((err) => {
                const status = err?.status ?? err?.getStatus?.() ?? 500;
                const payload = {
                  code: err?.response?.code ?? `HTTP_${status}`,
                  message: err?.response?.message ?? err?.message ?? 'Request failed',
                  details: err?.response?.details,
                };
                // For 5xx mark FAILED (retry allowed); for 4xx store completed response.
                return new Observable((sub2) => {
                  this.idem
                    .fail(result.recordId, status, payload)
                    .catch(() => undefined)
                    .finally(() => {
                      sub2.error(err);
                    });
                });
              }),
            )
            .subscribe(subscriber);
        })
        .catch((err) => subscriber.error(err));
    });
  }
}
