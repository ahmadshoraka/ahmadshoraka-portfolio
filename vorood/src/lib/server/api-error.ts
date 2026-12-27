/** An answer the caller should see, unlike an unexpected failure. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly options: { retryAfter?: number } = {},
  ) {
    super(code);
  }

  toResponse(): Response {
    const { retryAfter } = this.options;
    return Response.json(
      { error: this.code, ...(retryAfter ? { retryAfter } : {}) },
      {
        status: this.status,
        headers: retryAfter ? { "Retry-After": String(retryAfter) } : undefined,
      },
    );
  }
}
