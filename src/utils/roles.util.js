const STAFF_ROLES = ["admin", "manager"];

const isStaff = (user) => STAFF_ROLES.includes(user?.userType);

module.exports = { isStaff };
