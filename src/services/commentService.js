const grpc = require('@grpc/grpc-js');
const { ObjectId } = require('mongodb');
const database = require('../database');
const Utils = require('../utils');
const AuthMiddleware = require('../auth');

class CommentService {
  async addComment(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug, body } = call.request;

      // Validation
      const missing = Utils.validateRequired(['slug', 'body'], { slug, body });
      if (missing.length > 0) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: `Missing required fields: ${missing.join(', ')}`
        });
      }

      // Check if article exists
      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      const now = new Date();
      const commentId = new ObjectId();

      const newComment = {
        _id: commentId,
        article_slug: slug,
        body,
        author_id: user._id,
        created_at: now,
        updated_at: now
      };

      await database.comments.insertOne(newComment);

      const comment = await this.buildCommentResponse(newComment, user, user);
      callback(null, { comment });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('AddComment error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async getComments(call, callback) {
    try {
      const currentUser = await AuthMiddleware.optionalAuth(call);
      const { slug } = call.request;

      if (!slug) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Slug is required'
        });
      }

      // Check if article exists
      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      const comments = await database.comments
        .find({ article_slug: slug })
        .sort({ created_at: -1 })
        .toArray();

      const commentResponses = [];
      for (const comment of comments) {
        const author = await database.users.findOne({ _id: comment.author_id });
        if (author) {
          const commentResponse = await this.buildCommentResponse(comment, author, currentUser);
          commentResponses.push(commentResponse);
        }
      }

      callback(null, { comments: commentResponses });
    } catch (error) {
      console.error('GetComments error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async deleteComment(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug, id } = call.request;

      if (!slug || !id) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Slug and comment ID are required'
        });
      }

      // Check if article exists
      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      // Find comment
      const comment = await database.comments.findOne({
        _id: new ObjectId(id.toString().padStart(24, '0')),
        article_slug: slug
      });

      if (!comment) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Comment not found'
        });
      }

      // Check authorization
      if (comment.author_id.toString() !== user._id.toString()) {
        return callback({
          code: grpc.status.PERMISSION_DENIED,
          message: 'Not authorized to delete this comment'
        });
      }

      await database.comments.deleteOne({
        _id: comment._id,
        article_slug: slug
      });

      callback(null, {});
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('DeleteComment error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async buildCommentResponse(comment, author, currentUser) {
    let following = false;

    if (currentUser && author._id.toString() !== currentUser._id.toString()) {
      const followRecord = await database.follows.findOne({
        follower_id: currentUser._id,
        following_id: author._id
      });
      following = !!followRecord;
    }

    return {
      id: parseInt(comment._id.toString().slice(-8), 16), // Convert to int32
      created_at: Utils.formatDate(comment.created_at),
      updated_at: Utils.formatDate(comment.updated_at),
      body: comment.body,
      author: {
        username: author.username,
        bio: author.bio || '',
        image: author.image || '',
        following
      }
    };
  }
}

module.exports = CommentService;
