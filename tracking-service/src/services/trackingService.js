const Tracking = require('../models/Tracking');
const FlightEvent = require('../models/FlightEvent');

// Update a flight's current status and append the change to the event log.
async function updateFlightStatus({ flightNumber, status, currentLocation, altitude }) {
  const fn = flightNumber.trim().toUpperCase();
  let tracking = await Tracking.findOne({ flightNumber: fn });
  const fromStatus = tracking ? tracking.status : null;

  if (tracking) {
    tracking.status = status;
    tracking.currentLocation = currentLocation;
    if (altitude !== undefined && altitude !== null) tracking.altitude = altitude;
    tracking.updatedAt = Date.now();
  } else {
    tracking = new Tracking({ flightNumber: fn, status, currentLocation, altitude: altitude || 0 });
  }
  const saved = await tracking.save();

  await FlightEvent.create({
    flightNumber: fn,
    fromStatus,
    toStatus: status,
    location: currentLocation,
    altitude: saved.altitude
  });
  return saved;
}

function flightHistory(flightNumber, limit = 50) {
  const n = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  return FlightEvent.find({ flightNumber: flightNumber.trim().toUpperCase() })
    .sort({ at: -1, _id: -1 })
    .limit(n)
    .lean();
}

module.exports = { updateFlightStatus, flightHistory };
