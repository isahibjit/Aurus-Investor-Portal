export function normalizeEmailInput(value: string) {
  return value.toLowerCase();
}

export function normalizeEmailForSubmit(value: string) {
  return normalizeEmailInput(value).trim();
}
