const mongoose = require('mongoose');

// Append-only log: one document per status change. Documents are never updated,
// so the collection is a full audit trail of how each flight's status evolved.
const flightEventSchema = new mongoose.Schema({
  flightNumber: { type: String, required: true, uppercase: true, trim: true },
  fromStatus: { type: String, default: null },
  toStatus: { type: String, required: true },
  location: { type: String, required: true },
  altitude: { type: Number, default: 0 },
  at: { type: Date, default: Date.now }
}, { versionKey: false });

// Latest-first history per flight is the main read pattern.
flightEventSchema.index({ flightNumber: 1, at: -1 });

// Block edits and deletes through the model so the log stays append-only.
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  flightEventSchema.pre(op, function () {
    throw new Error('FlightEvent is append-only');
  });
}

module.exports = mongoose.model('FlightEvent', flightEventSchema);
