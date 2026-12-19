/** An ERP failure turned into a short message Claude can act on. Never contains a key. */
export class ErpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ErpError';
  }
}

/** Filled in by the client during one tool call, for the audit log. */
export interface CallTrace {
  status?: number;
  calls: number;
}

/** Maps an ERP HTTP status to a plain message. */
export function toErpError(status: number, thing: string): ErpError {
  switch (status) {
    case 401:
      return new ErpError('The ERP rejected the API key. Check ERP_API_KEY.', status);
    case 403:
      return new ErpError('The ERP API key is not allowed to do this. This server only reads data.', status);
    case 404:
      return new ErpError(`No ${thing} with this id.`, status);
    case 400:
    case 422:
      return new ErpError('The ERP rejected the request parameters. Check the filters and try again.', status);
    case 429:
      return new ErpError('The ERP is rate limiting requests. Wait a minute and try again.', status);
    default:
      return status >= 500
        ? new ErpError(`The ERP is unavailable right now (HTTP ${status}). Try again in a few minutes.`, status)
        : new ErpError(`The ERP returned HTTP ${status}.`, status);
  }
}
