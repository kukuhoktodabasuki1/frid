import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const payload = typeof body === 'string' ? { code: `HTTP_${status}`, message: body } : this.normalizeBody(status, body);
      return res.status(status).json(payload);
    }

    // Prisma known errors (lightweight mapping without importing Prisma types at runtime)
    const anyErr = exception as any;
    if (anyErr?.code === 'P2002') {
      return res.status(HttpStatus.CONFLICT).json({
        code: 'UNIQUE_CONSTRAINT_VIOLATION',
        message: 'Resource already exists',
        details: { target: anyErr?.meta?.target },
      });
    }
    if (anyErr?.code === 'P2025') {
      return res.status(HttpStatus.NOT_FOUND).json({
        code: 'NOT_FOUND',
        message: 'Resource not found',
      });
    }

    this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : String(exception));
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
  }

  private normalizeBody(status: number, body: Record<string, any>) {
    const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message ?? 'Request failed';
    return {
      code: body?.code ?? `HTTP_${status}`,
      message,
      details: body?.details ?? (Array.isArray(body?.message) ? body.message : undefined),
    };
  }
}
