export function canChangeStaffState(actorId: string, targetId: string, enabled: boolean): boolean {
  return enabled || actorId !== targetId;
}
