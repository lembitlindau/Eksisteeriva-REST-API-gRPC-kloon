const grpc = require('@grpc/grpc-js');
const { ObjectId } = require('mongodb');
const Utils = require('./utils');
const database = require('./database');

class AuthMiddleware {
  static async authenticateUser(call) {
    const metadata = call.metadata.getMap();
    const authorization = metadata.authorization;

    if (!authorization) {
      throw {
        code: grpc.status.UNAUTHENTICATED,
        message: 'No authorization token provided'
      };
    }

    const token = authorization.replace('Bearer ', '');
    const decoded = Utils.verifyToken(token);

    if (!decoded) {
      throw {
        code: grpc.status.UNAUTHENTICATED,
        message: 'Invalid or expired token'
      };
    }

    try {
      const user = await database.users.findOne({ _id: new ObjectId(decoded.userId) });
      if (!user) {
        throw {
          code: grpc.status.UNAUTHENTICATED,
          message: 'User not found'
        };
      }

      return user;
    } catch (error) {
      throw {
        code: grpc.status.INTERNAL,
        message: 'Authentication error'
      };
    }
  }

  static async optionalAuth(call) {
    try {
      return await this.authenticateUser(call);
    } catch (error) {
      return null; // Optional auth - return null if not authenticated
    }
  }
}

module.exports = AuthMiddleware;
