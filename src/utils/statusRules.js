export const STATUSES = ['Open', 'In Progress', 'Done', 'Resolved', 'Reopened', 'Reproduced'];

const ADMIN_ROLES = new Set(['Admin', 'org_admin', 'super_admin', 'Superadmin', 'Manager', 'OrgOwner']);

export const isAdminRole = (role) => ADMIN_ROLES.has(role);

export const normalizeStatus = (status) => (status === 'Reopen' ? 'Reopened' : status);

export const getValidStatusTransitions = (currentStatus, role) => {
  const normalized = normalizeStatus(currentStatus);

  // Admin / OrgOwner can move any bug to any status
  if (isAdminRole(role)) {
    return STATUSES.includes(currentStatus) ? STATUSES : [currentStatus, ...STATUSES];
  }

  if (role === 'Developer') {
    switch (normalized) {
      case 'Open':
        return ['Open', 'In Progress'];
      case 'In Progress':
        return ['In Progress', 'Done'];
      case 'Reopened':
      case 'Reproduced':
        return [currentStatus, 'In Progress'];
      case 'Done':
      case 'Resolved':
      default:
        return [currentStatus]; // Developer cannot mark Resolved or change Done/Resolved bugs
    }
  }

  // QA role (default)
  switch (normalized) {
    case 'Done':
      return ['Done', 'Resolved', 'Reopened', 'Reproduced'];
    case 'Open':
    case 'In Progress':
    case 'Resolved':
    case 'Reopened':
    case 'Reproduced':
    default:
      return [currentStatus]; // QA can only transition bugs from Done -> Resolved / Reopened / Reproduced
  }
};

export const isValidStatusTransition = (currentStatus, nextStatus, role) => {
  if (!nextStatus || currentStatus === nextStatus) return true;
  return getValidStatusTransitions(currentStatus, role).includes(nextStatus);
};
