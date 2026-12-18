export const BUG_STATUSES = [
  "Open",
  "In Progress",
  "Testing",
  "Resolved",
];

export function getBugStatus(bug) {
  if (bug?.status === "Fixed") {
    return "Resolved";
  }

  return BUG_STATUSES.includes(bug?.status)
    ? bug.status
    : "Open";
}

export function getStatusClass(status, prefix) {
  const statusClass = {
    Open: "open",
    "In Progress": "progress",
    Testing: "testing",
    Resolved: "resolved",
  }[status] || "open";

  return `${prefix}-${statusClass}`;
}

export function canUserChangeBugStatus(bug, user) {
  if (user?.role === "admin") {
    return true;
  }

  if (user?.role !== "developer") {
    return false;
  }

  if (
    bug?.developerId !== undefined &&
    bug?.developerId !== null &&
    bug?.developerId !== ""
  ) {
    return String(bug.developerId) === String(user.id);
  }

  const legacyAssignments = [
    bug?.developerName,
    bug?.developerEmail,
    bug?.developer,
  ]
    .filter(Boolean)
    .map((value) => String(value).trim().toLowerCase());

  return legacyAssignments.includes(
    String(user.name || "").trim().toLowerCase()
  ) || legacyAssignments.includes(
    String(user.email || "").trim().toLowerCase()
  );
}
