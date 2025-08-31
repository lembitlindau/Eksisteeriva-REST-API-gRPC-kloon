const grpc = require('@grpc/grpc-js');
const { ObjectId } = require('mongodb');
const database = require('../database');
const Utils = require('../utils');
const AuthMiddleware = require('../auth');

class UserService {
  async registerUser(call, callback) {
    try {
      const { username, email, password } = call.request;

      // Validation
      const missing = Utils.validateRequired(['username', 'email', 'password'], { username, email, password });
      if (missing.length > 0) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: `Missing required fields: ${missing.join(', ')}`
        });
      }

      if (!Utils.validateEmail(email)) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Invalid email format'
        });
      }

      if (!Utils.validateUsername(username)) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Username must be 3-20 characters and contain only letters, numbers, and underscores'
        });
      }

      // Check if user exists
      const existingUser = await database.users.findOne({
        $or: [{ email }, { username }]
      });

      if (existingUser) {
        return callback({
          code: grpc.status.ALREADY_EXISTS,
          message: 'User with this email or username already exists'
        });
      }

      // Create user
      const hashedPassword = await Utils.hashPassword(password);
      const now = new Date();
      
      const newUser = {
        username,
        email,
        password: hashedPassword,
        bio: '',
        image: '',
        created_at: now,
        updated_at: now
      };

      const result = await database.users.insertOne(newUser);
      const userId = result.insertedId.toString();
      const token = Utils.generateToken(userId);

      const user = {
        id: parseInt(userId.slice(-8), 16), // Convert to int32 for proto
        email,
        username,
        bio: '',
        image: '',
        created_at: Utils.formatDate(now),
        updated_at: Utils.formatDate(now)
      };

      callback(null, { user, token });
    } catch (error) {
      console.error('RegisterUser error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async loginUser(call, callback) {
    try {
      const { email, password } = call.request;

      // Validation
      const missing = Utils.validateRequired(['email', 'password'], { email, password });
      if (missing.length > 0) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: `Missing required fields: ${missing.join(', ')}`
        });
      }

      // Find user
      const user = await database.users.findOne({ email });
      if (!user) {
        return callback({
          code: grpc.status.UNAUTHENTICATED,
          message: 'Invalid email or password'
        });
      }

      // Check password
      const isValidPassword = await Utils.comparePassword(password, user.password);
      if (!isValidPassword) {
        return callback({
          code: grpc.status.UNAUTHENTICATED,
          message: 'Invalid email or password'
        });
      }

      const token = Utils.generateToken(user._id.toString());

      const userResponse = {
        id: parseInt(user._id.toString().slice(-8), 16),
        email: user.email,
        username: user.username,
        bio: user.bio || '',
        image: user.image || '',
        created_at: Utils.formatDate(user.created_at),
        updated_at: Utils.formatDate(user.updated_at)
      };

      callback(null, { user: userResponse, token });
    } catch (error) {
      console.error('LoginUser error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async getCurrentUser(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);

      const userResponse = {
        id: parseInt(user._id.toString().slice(-8), 16),
        email: user.email,
        username: user.username,
        bio: user.bio || '',
        image: user.image || '',
        created_at: Utils.formatDate(user.created_at),
        updated_at: Utils.formatDate(user.updated_at)
      };

      callback(null, { user: userResponse, token: '' });
    } catch (error) {
      callback(error);
    }
  }

  async updateUser(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const updates = {};
      const { email, username, bio, image, password } = call.request;

      if (email && email !== user.email) {
        if (!Utils.validateEmail(email)) {
          return callback({
            code: grpc.status.INVALID_ARGUMENT,
            message: 'Invalid email format'
          });
        }

        const existingUser = await database.users.findOne({ email });
        if (existingUser && existingUser._id.toString() !== user._id.toString()) {
          return callback({
            code: grpc.status.ALREADY_EXISTS,
            message: 'Email already taken'
          });
        }
        updates.email = email;
      }

      if (username && username !== user.username) {
        if (!Utils.validateUsername(username)) {
          return callback({
            code: grpc.status.INVALID_ARGUMENT,
            message: 'Username must be 3-20 characters and contain only letters, numbers, and underscores'
          });
        }

        const existingUser = await database.users.findOne({ username });
        if (existingUser && existingUser._id.toString() !== user._id.toString()) {
          return callback({
            code: grpc.status.ALREADY_EXISTS,
            message: 'Username already taken'
          });
        }
        updates.username = username;
      }

      if (bio !== undefined) updates.bio = bio;
      if (image !== undefined) updates.image = image;

      if (password) {
        updates.password = await Utils.hashPassword(password);
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = new Date();
        await database.users.updateOne(
          { _id: user._id },
          { $set: updates }
        );
      }

      const updatedUser = await database.users.findOne({ _id: user._id });

      const userResponse = {
        id: parseInt(updatedUser._id.toString().slice(-8), 16),
        email: updatedUser.email,
        username: updatedUser.username,
        bio: updatedUser.bio || '',
        image: updatedUser.image || '',
        created_at: Utils.formatDate(updatedUser.created_at),
        updated_at: Utils.formatDate(updatedUser.updated_at)
      };

      callback(null, { user: userResponse, token: '' });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('UpdateUser error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async getProfile(call, callback) {
    try {
      const currentUser = await AuthMiddleware.optionalAuth(call);
      const { username } = call.request;

      if (!username) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Username is required'
        });
      }

      const user = await database.users.findOne({ username });
      if (!user) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Profile not found'
        });
      }

      let following = false;
      if (currentUser) {
        const followRecord = await database.follows.findOne({
          follower_id: currentUser._id,
          following_id: user._id
        });
        following = !!followRecord;
      }

      const profile = {
        username: user.username,
        bio: user.bio || '',
        image: user.image || '',
        following
      };

      callback(null, { profile });
    } catch (error) {
      console.error('GetProfile error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async followUser(call, callback) {
    try {
      const currentUser = await AuthMiddleware.authenticateUser(call);
      const { username } = call.request;

      const userToFollow = await database.users.findOne({ username });
      if (!userToFollow) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'User not found'
        });
      }

      if (userToFollow._id.toString() === currentUser._id.toString()) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Cannot follow yourself'
        });
      }

      // Check if already following
      const existingFollow = await database.follows.findOne({
        follower_id: currentUser._id,
        following_id: userToFollow._id
      });

      if (!existingFollow) {
        await database.follows.insertOne({
          follower_id: currentUser._id,
          following_id: userToFollow._id,
          created_at: new Date()
        });
      }

      const profile = {
        username: userToFollow.username,
        bio: userToFollow.bio || '',
        image: userToFollow.image || '',
        following: true
      };

      callback(null, { profile });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('FollowUser error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async unfollowUser(call, callback) {
    try {
      const currentUser = await AuthMiddleware.authenticateUser(call);
      const { username } = call.request;

      const userToUnfollow = await database.users.findOne({ username });
      if (!userToUnfollow) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'User not found'
        });
      }

      await database.follows.deleteOne({
        follower_id: currentUser._id,
        following_id: userToUnfollow._id
      });

      const profile = {
        username: userToUnfollow.username,
        bio: userToUnfollow.bio || '',
        image: userToUnfollow.image || '',
        following: false
      };

      callback(null, { profile });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('UnfollowUser error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }
}

module.exports = UserService;
