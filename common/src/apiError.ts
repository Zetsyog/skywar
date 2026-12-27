/**
 * Error returned by the server as a JSON:API error document, for the apps that call it
 */
export class ApiError extends Error {
    readonly status: number;
    readonly title: string;

    constructor(status: number, title: string, detail: string) {
        super(detail);
        this.status = status;
        this.title = title;
    }
}

interface ErrorDocument {
    errors?: { status?: string; title?: string; detail?: string }[];
}

/**
 * Read the answer to an API request
 * @param body the parsed JSON body, or null when there was none
 * @returns the primary data of the document, whose shape the caller knows by contract
 * @throws ApiError when the status is not 2xx or the document carries errors (the first one)
 */
export function readApiDocument(response: { ok: boolean; status: number; statusText: string }, body: unknown): unknown {
    const errors = (body as ErrorDocument | null)?.errors;
    if (!response.ok || errors?.length) {
        const first = errors?.[0];
        throw new ApiError(
            response.status,
            first?.title ?? response.statusText,
            first?.detail ?? `Request failed with status ${response.status.toString()}`,
        );
    }
    return (body as { data: unknown }).data;
}

/**
 * Read the answer to an API request whose document has a meta, such as a page of a list
 * @returns the primary data and the meta of the document, whose shapes the caller knows by contract
 * @throws ApiError as readApiDocument
 */
export function readApiDocumentWithMeta(
    response: { ok: boolean; status: number; statusText: string },
    body: unknown,
): { data: unknown; meta: unknown } {
    const data = readApiDocument(response, body);
    return { data, meta: (body as { meta?: unknown }).meta };
}
