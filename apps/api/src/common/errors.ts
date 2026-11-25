import { HttpException, HttpStatus } from '@nestjs/common';
/** Egységes API hiba: { code, message } – a kód gépi, az üzenet magyar. */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, public code: string, message: string, extra?: Record<string, unknown>) {
    super({ code, message, ...(extra || {}) }, status);
  }
}
export const bad = (code: string, msg: string, extra?: Record<string, unknown>) => new ApiError(HttpStatus.BAD_REQUEST, code, msg, extra);
export const unauthorized = (code: string, msg: string, extra?: Record<string, unknown>) => new ApiError(HttpStatus.UNAUTHORIZED, code, msg, extra);
export const forbidden = (code: string, msg: string, extra?: Record<string, unknown>) => new ApiError(HttpStatus.FORBIDDEN, code, msg, extra);
export const notFound = (code: string, msg: string) => new ApiError(HttpStatus.NOT_FOUND, code, msg);
export const conflict = (code: string, msg: string, extra?: Record<string, unknown>) => new ApiError(HttpStatus.CONFLICT, code, msg, extra);
export const tooMany = (msg = 'Túl sok kérés, próbáld újra később.') => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', msg);
