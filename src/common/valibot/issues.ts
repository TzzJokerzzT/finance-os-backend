import type * as v from 'valibot';

export type FieldErrors = Record<string, string[]>;

/** Construye la ruta legible de un error de valibot: `user.address.city`. */
export function issuePath(issue: v.BaseIssue<unknown>): string {
  const segments = (issue.path ?? [])
    .map((item) => ('key' in item && typeof item.key === 'string' ? item.key : '?'))
    .filter((segment) => segment.length > 0);

  return segments.length > 0 ? segments.join('.') : '_root';
}

/** Agrupa los errores por campo para que el cliente pinte un mensaje por input. */
export function toFieldErrors(issues: readonly v.BaseIssue<unknown>[]): FieldErrors {
  const fields: FieldErrors = {};

  for (const issue of issues) {
    const key = issuePath(issue);
    fields[key] = [...(fields[key] ?? []), issue.message];
  }

  return fields;
}

export function formatIssues(issues: readonly v.BaseIssue<unknown>[]): string {
  return issues.map((issue) => `- ${issuePath(issue)}: ${issue.message}`).join('\n');
}
