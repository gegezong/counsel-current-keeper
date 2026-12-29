/** Resolve a linked lawyer's current name without changing original mail evidence. */
export function withCurrentLawyerName<T extends { consult_lawyer: string; consulting_lawyer: { name: string } | null }>(record: T): T {
  return { ...record, consult_lawyer: record.consulting_lawyer?.name ?? record.consult_lawyer };
}

/** Ambiguous or manually entered names must not be linked to an arbitrary lawyer. */
export function lawyerIdForName(lawyers: Array<{ id: string; name: string }>, name: string): string | null {
  const matches = lawyers.filter((lawyer) => lawyer.name === name);
  return matches.length === 1 ? matches[0]!.id : null;
}

export function isLawyerNameUnchanged(record: { consult_lawyer: string; consulting_lawyer: { name: string } | null }, submitted: string): boolean {
  return submitted === record.consult_lawyer || submitted === record.consulting_lawyer?.name;
}