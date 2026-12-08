import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError, type ZodIssue } from "zod";

/** Errors use the same `{ statusCode, name, message }` shape as Resend so SDKs surface them unchanged. */
export class ApiError extends Error {
  constructor(
    public statusCode: ContentfulStatusCode,
    public name: string,
    message: string,
  ) {
    super(message);
  }
}

export const errors = {
  missingApiKey: () => new ApiError(401, "missing_api_key", "Missing API key in the authorization header."),
  invalidApiKey: () => new ApiError(403, "invalid_api_key", "API key is invalid."),
  restrictedApiKey: () =>
    new ApiError(401, "restricted_api_key", "This API key is restricted to only send emails."),
  notFound: (what: string) => new ApiError(404, "not_found", `${what} not found.`),
  validation: (message: string, status: ContentfulStatusCode = 422) => new ApiError(status, "validation_error", message),
  rateLimited: () =>
    new ApiError(429, "rate_limit_exceeded", "Too many requests. Please limit the number of requests per second."),
};

function isMissing(issue: ZodIssue | undefined): boolean {
  if (!issue) return false;
  if (issue.code === "invalid_type") return issue.received === "undefined";
  // `to: string | string[]` fails as a union; it is "missing" if every branch saw undefined.
  if (issue.code === "invalid_union") return issue.unionErrors.every((e) => isMissing(e.issues[0]));
  return false;
}

function describeZod(err: ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "Invalid request body.";
  const path = issue.path.join(".");
  if (isMissing(issue)) return `Missing \`${path}\` field.`;
  if (issue.code === "invalid_union") {
    const inner = issue.unionErrors.flatMap((e) => e.issues).find((i) => i.code !== "invalid_type");
    if (inner) return `Invalid \`${path}\`: ${inner.message}`;
  }
  return path ? `Invalid \`${path}\`: ${issue.message}` : issue.message;
}

export function errorResponse(c: Context, err: unknown) {
  if (err instanceof ApiError) {
    return c.json({ statusCode: err.statusCode, name: err.name, message: err.message }, err.statusCode);
  }
  if (err instanceof ZodError) {
    const missing = isMissing(err.issues[0]);
    return c.json(
      { statusCode: 422, name: missing ? "missing_required_field" : "validation_error", message: describeZod(err) },
      422,
    );
  }
  if (err instanceof SyntaxError) {
    return c.json({ statusCode: 400, name: "invalid_json", message: "Request body is not valid JSON." }, 400);
  }
  console.error(err);
  return c.json(
    { statusCode: 500, name: "application_error", message: "Something went wrong on our side. Please try again." },
    500,
  );
}
