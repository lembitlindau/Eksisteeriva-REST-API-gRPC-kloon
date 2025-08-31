const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const database = require('./database');

// Import services
const UserService = require('./services/userService');
const ArticleService = require('./services/articleService');
const CommentService = require('./services/commentService');
const TagService = require('./services/tagService');

// Load proto file
const PROTO_PATH = path.join(__dirname, '../proto/medium.proto');
const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
  includeDirs: [path.join(__dirname, '../proto')]
});

const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
const medium = protoDescriptor.medium;

// Create service instances
const userService = new UserService();
const articleService = new ArticleService();
const commentService = new CommentService();
const tagService = new TagService();

// Server creation
function getServer() {
  const server = new grpc.Server();

  // Add User Service
  server.addService(medium.UserService.service, {
    registerUser: userService.registerUser.bind(userService),
    loginUser: userService.loginUser.bind(userService),
    getCurrentUser: userService.getCurrentUser.bind(userService),
    updateUser: userService.updateUser.bind(userService),
    getProfile: userService.getProfile.bind(userService),
    followUser: userService.followUser.bind(userService),
    unfollowUser: userService.unfollowUser.bind(userService)
  });

  // Add Article Service
  server.addService(medium.ArticleService.service, {
    createArticle: articleService.createArticle.bind(articleService),
    getArticle: articleService.getArticle.bind(articleService),
    updateArticle: articleService.updateArticle.bind(articleService),
    deleteArticle: articleService.deleteArticle.bind(articleService),
    listArticles: articleService.listArticles.bind(articleService),
    getFeedArticles: articleService.getFeedArticles.bind(articleService),
    favoriteArticle: articleService.favoriteArticle.bind(articleService),
    unfavoriteArticle: articleService.unfavoriteArticle.bind(articleService)
  });

  // Add Comment Service
  server.addService(medium.CommentService.service, {
    addComment: commentService.addComment.bind(commentService),
    getComments: commentService.getComments.bind(commentService),
    deleteComment: commentService.deleteComment.bind(commentService)
  });

  // Add Tag Service
  server.addService(medium.TagService.service, {
    getTags: tagService.getTags.bind(tagService)
  });

  return server;
}

async function main() {
  try {
    // Connect to database
    await database.connect();

    // Create and start server
    const server = getServer();
    const port = process.env.PORT || 50051;
    const host = process.env.HOST || '0.0.0.0';

    server.bindAsync(
      `${host}:${port}`,
      grpc.ServerCredentials.createInsecure(),
      (error, port) => {
        if (error) {
          console.error('Failed to start server:', error);
          process.exit(1);
        }
        
        console.log(`gRPC server running on ${host}:${port}`);
        // Note: server.start() is deprecated and no longer needed
      }
    );

    // Graceful shutdown
    process.on('SIGINT', async () => {
      console.log('\nReceived SIGINT, shutting down gracefully...');
      server.forceShutdown();
      await database.disconnect();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      console.log('\nReceived SIGTERM, shutting down gracefully...');
      server.forceShutdown();
      await database.disconnect();
      process.exit(0);
    });

  } catch (error) {
    console.error('Failed to start application:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { getServer, main };
