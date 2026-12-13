const express = require('express');
const { graphqlHTTP } = require('express-graphql');
const schema = require('./schema/schema');
const { updateFlightStatus, flightHistory } = require('./services/trackingService');

const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// REST: record a status change, and read a flight's event history (latest first).
app.post('/api/flights/:flightNumber/status', async (req, res, next) => {
  try {
    const { status, currentLocation, altitude } = req.body || {};
    if (!status || !currentLocation) {
      return res.status(400).json({ error: 'status and currentLocation are required' });
    }
    const saved = await updateFlightStatus({ flightNumber: req.params.flightNumber, status, currentLocation, altitude });
    res.status(201).json(saved);
  } catch (err) { next(err); }
});

app.get('/api/flights/:flightNumber/events', async (req, res, next) => {
  try {
    res.json(await flightHistory(req.params.flightNumber, req.query.limit));
  } catch (err) { next(err); }
});

app.use('/graphql', graphqlHTTP({ schema, graphiql: true }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'internal error' });
});

module.exports = app;
