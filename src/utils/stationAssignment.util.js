const Station = require("../db/schemas/onboarding/station.schema");

// One DB call. Returns Map<userIdString, { role, stationId, stationName }>
const buildAssignmentMap = async () => {
  const stations = await Station.find(
    {},
    { userId: 1, fleetIds: 1, stationName: 1 },
  ).lean();

  const map = new Map();
  const add = (id, role, station) => {
    const key = String(id);
    if (!map.has(key)) {
      map.set(key, {
        role,
        stationId: station._id,
        stationName: station.stationName,
      });
    }
  };

  stations.forEach((station) => {
    (station.userId || []).forEach((id) => add(id, "manager", station));
    (station.fleetIds || []).forEach((id) => add(id, "fleet", station));
  });

  return map;
};

module.exports = { buildAssignmentMap };
