const { GraphQLObjectType, GraphQLSchema, GraphQLString, GraphQLFloat, GraphQLInt, GraphQLList, GraphQLNonNull } = require('graphql');
const Tracking = require('../models/Tracking');
const { updateFlightStatus, flightHistory } = require('../services/trackingService');

const TrackingType = new GraphQLObjectType({
  name: 'Tracking',
  fields: () => ({
    id: { type: GraphQLString },
    flightNumber: { type: GraphQLString },
    status: { type: GraphQLString },
    currentLocation: { type: GraphQLString },
    altitude: { type: GraphQLFloat },
    updatedAt: { type: GraphQLString }
  })
});

const FlightEventType = new GraphQLObjectType({
  name: 'FlightEvent',
  fields: () => ({
    id: { type: GraphQLString, resolve: (e) => String(e._id) },
    flightNumber: { type: GraphQLString },
    fromStatus: { type: GraphQLString },
    toStatus: { type: GraphQLString },
    location: { type: GraphQLString },
    altitude: { type: GraphQLFloat },
    at: { type: GraphQLString, resolve: (e) => new Date(e.at).toISOString() }
  })
});

const RootQuery = new GraphQLObjectType({
  name: 'RootQueryType',
  fields: {
    getTracking: {
      type: TrackingType,
      args: { flightNumber: { type: GraphQLString } },
      resolve: (parent, args) => Tracking.findOne({ flightNumber: args.flightNumber.trim().toUpperCase() })
    },
    getAllTracking: {
      type: new GraphQLList(TrackingType),
      resolve: () => Tracking.find({})
    },
    flightHistory: {
      type: new GraphQLList(FlightEventType),
      args: { flightNumber: { type: new GraphQLNonNull(GraphQLString) }, limit: { type: GraphQLInt } },
      resolve: (parent, args) => flightHistory(args.flightNumber, args.limit)
    }
  }
});

const Mutation = new GraphQLObjectType({
  name: 'Mutation',
  fields: {
    updateFlightStatus: {
      type: TrackingType,
      args: {
        flightNumber: { type: new GraphQLNonNull(GraphQLString) },
        status: { type: new GraphQLNonNull(GraphQLString) },
        currentLocation: { type: new GraphQLNonNull(GraphQLString) },
        altitude: { type: GraphQLFloat }
      },
      resolve: (parent, args) => updateFlightStatus(args)
    }
  }
});

module.exports = new GraphQLSchema({ query: RootQuery, mutation: Mutation });
