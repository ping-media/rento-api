const STAFF_ROLES = ["admin", "manager"];

const isStaff = (user) => STAFF_ROLES.includes(user?.userType);

// staff powers only from admin panel
const toActor = (user, source) =>
  !user || source === "admin" ? user : { ...user, userType: "customer" };

module.exports = { isStaff, toActor };
