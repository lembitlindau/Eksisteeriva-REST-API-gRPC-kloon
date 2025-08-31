const grpc = require('@grpc/grpc-js');
const { ObjectId } = require('mongodb');
const database = require('../database');
const Utils = require('../utils');
const AuthMiddleware = require('../auth');

class ArticleService {
  async createArticle(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { title, description, body, tag_list } = call.request;

      // Validation
      const missing = Utils.validateRequired(['title', 'description', 'body'], { title, description, body });
      if (missing.length > 0) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: `Missing required fields: ${missing.join(', ')}`
        });
      }

      const slug = Utils.generateSlug(title);
      const now = new Date();

      const newArticle = {
        slug,
        title,
        description,
        body,
        tag_list: tag_list || [],
        author_id: user._id,
        created_at: now,
        updated_at: now,
        favorites_count: 0
      };

      await database.articles.insertOne(newArticle);

      // Update tags collection
      if (tag_list && tag_list.length > 0) {
        for (const tag of tag_list) {
          await database.tags.updateOne(
            { name: tag },
            { $inc: { count: 1 } },
            { upsert: true }
          );
        }
      }

      const article = await this.buildArticleResponse(newArticle, user, user);
      callback(null, { article });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('CreateArticle error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async getArticle(call, callback) {
    try {
      const currentUser = await AuthMiddleware.optionalAuth(call);
      const { slug } = call.request;

      if (!slug) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Slug is required'
        });
      }

      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      const author = await database.users.findOne({ _id: article.author_id });
      if (!author) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article author not found'
        });
      }

      const articleResponse = await this.buildArticleResponse(article, author, currentUser);
      callback(null, { article: articleResponse });
    } catch (error) {
      console.error('GetArticle error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async updateArticle(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug, title, description, body, tag_list } = call.request;

      if (!slug) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Slug is required'
        });
      }

      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      if (article.author_id.toString() !== user._id.toString()) {
        return callback({
          code: grpc.status.PERMISSION_DENIED,
          message: 'Not authorized to update this article'
        });
      }

      const updates = {};
      if (title) {
        updates.title = title;
        updates.slug = Utils.generateSlug(title);
      }
      if (description) updates.description = description;
      if (body) updates.body = body;
      if (tag_list) {
        updates.tag_list = tag_list;
        // Update tags collection
        for (const tag of tag_list) {
          await database.tags.updateOne(
            { name: tag },
            { $inc: { count: 1 } },
            { upsert: true }
          );
        }
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = new Date();
        await database.articles.updateOne(
          { slug },
          { $set: updates }
        );
      }

      const updatedArticle = await database.articles.findOne({ 
        slug: updates.slug || slug 
      });
      
      const articleResponse = await this.buildArticleResponse(updatedArticle, user, user);
      callback(null, { article: articleResponse });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('UpdateArticle error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async deleteArticle(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug } = call.request;

      if (!slug) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Slug is required'
        });
      }

      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      if (article.author_id.toString() !== user._id.toString()) {
        return callback({
          code: grpc.status.PERMISSION_DENIED,
          message: 'Not authorized to delete this article'
        });
      }

      await database.articles.deleteOne({ slug });
      await database.comments.deleteMany({ article_slug: slug });
      await database.favorites.deleteMany({ article_slug: slug });

      callback(null, {});
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('DeleteArticle error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async listArticles(call, callback) {
    try {
      const currentUser = await AuthMiddleware.optionalAuth(call);
      const { tag, author, favorited, limit = 20, offset = 0 } = call.request;

      const query = {};
      
      if (tag) {
        query.tag_list = { $in: [tag] };
      }
      
      if (author) {
        const authorUser = await database.users.findOne({ username: author });
        if (authorUser) {
          query.author_id = authorUser._id;
        } else {
          return callback(null, { articles: [], articles_count: 0 });
        }
      }

      if (favorited) {
        const favoritedUser = await database.users.findOne({ username: favorited });
        if (favoritedUser) {
          const favoriteArticles = await database.favorites.find({
            user_id: favoritedUser._id
          }).toArray();
          
          const articleSlugs = favoriteArticles.map(f => f.article_slug);
          query.slug = { $in: articleSlugs };
        } else {
          return callback(null, { articles: [], articles_count: 0 });
        }
      }

      const articles = await database.articles
        .find(query)
        .sort({ created_at: -1 })
        .skip(offset)
        .limit(limit)
        .toArray();

      const articlesCount = await database.articles.countDocuments(query);

      const articleResponses = [];
      for (const article of articles) {
        const author = await database.users.findOne({ _id: article.author_id });
        if (author) {
          const articleResponse = await this.buildArticleResponse(article, author, currentUser);
          articleResponses.push(articleResponse);
        }
      }

      callback(null, { 
        articles: articleResponses, 
        articles_count: articlesCount 
      });
    } catch (error) {
      console.error('ListArticles error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }

  async getFeedArticles(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { limit = 20, offset = 0 } = call.request;

      // Get followed users
      const follows = await database.follows.find({
        follower_id: user._id
      }).toArray();

      if (follows.length === 0) {
        return callback(null, { articles: [], articles_count: 0 });
      }

      const followedUserIds = follows.map(f => f.following_id);

      const articles = await database.articles
        .find({ author_id: { $in: followedUserIds } })
        .sort({ created_at: -1 })
        .skip(offset)
        .limit(limit)
        .toArray();

      const articlesCount = await database.articles.countDocuments({
        author_id: { $in: followedUserIds }
      });

      const articleResponses = [];
      for (const article of articles) {
        const author = await database.users.findOne({ _id: article.author_id });
        if (author) {
          const articleResponse = await this.buildArticleResponse(article, author, user);
          articleResponses.push(articleResponse);
        }
      }

      callback(null, { 
        articles: articleResponses, 
        articles_count: articlesCount 
      });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('GetFeedArticles error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async favoriteArticle(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug } = call.request;

      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      const existingFavorite = await database.favorites.findOne({
        user_id: user._id,
        article_slug: slug
      });

      if (!existingFavorite) {
        await database.favorites.insertOne({
          user_id: user._id,
          article_slug: slug,
          created_at: new Date()
        });

        await database.articles.updateOne(
          { slug },
          { $inc: { favorites_count: 1 } }
        );
      }

      const updatedArticle = await database.articles.findOne({ slug });
      const author = await database.users.findOne({ _id: article.author_id });
      
      const articleResponse = await this.buildArticleResponse(updatedArticle, author, user);
      callback(null, { article: articleResponse });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('FavoriteArticle error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async unfavoriteArticle(call, callback) {
    try {
      const user = await AuthMiddleware.authenticateUser(call);
      const { slug } = call.request;

      const article = await database.articles.findOne({ slug });
      if (!article) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: 'Article not found'
        });
      }

      const result = await database.favorites.deleteOne({
        user_id: user._id,
        article_slug: slug
      });

      if (result.deletedCount > 0) {
        await database.articles.updateOne(
          { slug },
          { $inc: { favorites_count: -1 } }
        );
      }

      const updatedArticle = await database.articles.findOne({ slug });
      const author = await database.users.findOne({ _id: article.author_id });
      
      const articleResponse = await this.buildArticleResponse(updatedArticle, author, user);
      callback(null, { article: articleResponse });
    } catch (error) {
      if (error.code) {
        callback(error);
      } else {
        console.error('UnfavoriteArticle error:', error);
        callback({
          code: grpc.status.INTERNAL,
          message: 'Internal server error'
        });
      }
    }
  }

  async buildArticleResponse(article, author, currentUser) {
    let favorited = false;
    let following = false;

    if (currentUser) {
      const favorite = await database.favorites.findOne({
        user_id: currentUser._id,
        article_slug: article.slug
      });
      favorited = !!favorite;

      if (author._id.toString() !== currentUser._id.toString()) {
        const followRecord = await database.follows.findOne({
          follower_id: currentUser._id,
          following_id: author._id
        });
        following = !!followRecord;
      }
    }

    return {
      slug: article.slug,
      title: article.title,
      description: article.description,
      body: article.body,
      tag_list: article.tag_list || [],
      created_at: Utils.formatDate(article.created_at),
      updated_at: Utils.formatDate(article.updated_at),
      favorited,
      favorites_count: article.favorites_count || 0,
      author: {
        username: author.username,
        bio: author.bio || '',
        image: author.image || '',
        following
      }
    };
  }
}

module.exports = ArticleService;
