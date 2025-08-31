const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');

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

// Create clients
const userClient = new medium.UserService('localhost:50051', grpc.credentials.createInsecure());
const articleClient = new medium.ArticleService('localhost:50051', grpc.credentials.createInsecure());
const commentClient = new medium.CommentService('localhost:50051', grpc.credentials.createInsecure());
const tagClient = new medium.TagService('localhost:50051', grpc.credentials.createInsecure());

class MediumGrpcClient {
  constructor() {
    this.token = null;
    this.currentUser = null;
  }

  // Helper method to create metadata with token
  createMetadata() {
    const metadata = new grpc.Metadata();
    if (this.token) {
      metadata.add('authorization', `Bearer ${this.token}`);
    }
    return metadata;
  }

  // Promise wrapper for gRPC calls
  promisify(client, method, request, metadata = new grpc.Metadata()) {
    return new Promise((resolve, reject) => {
      client[method](request, metadata, (error, response) => {
        if (error) {
          reject(error);
        } else {
          resolve(response);
        }
      });
    });
  }

  // User operations
  async registerUser(username, email, password) {
    console.log(`📝 Registering user: ${username}`);
    try {
      const response = await this.promisify(userClient, 'registerUser', {
        username,
        email,
        password
      });
      this.token = response.token;
      this.currentUser = response.user;
      console.log(`✅ User registered successfully: ${response.user.username}`);
      return response;
    } catch (error) {
      console.error(`❌ Registration failed:`, error.message);
      throw error;
    }
  }

  async loginUser(email, password) {
    console.log(`🔐 Logging in user: ${email}`);
    try {
      const response = await this.promisify(userClient, 'loginUser', {
        email,
        password
      });
      this.token = response.token;
      this.currentUser = response.user;
      console.log(`✅ Login successful: ${response.user.username}`);
      return response;
    } catch (error) {
      console.error(`❌ Login failed:`, error.message);
      throw error;
    }
  }

  async getCurrentUser() {
    console.log('👤 Getting current user');
    try {
      const response = await this.promisify(userClient, 'getCurrentUser', {}, this.createMetadata());
      console.log(`✅ Current user: ${response.user.username}`);
      return response;
    } catch (error) {
      console.error(`❌ Get current user failed:`, error.message);
      throw error;
    }
  }

  async getProfile(username) {
    console.log(`👁️  Getting profile: ${username}`);
    try {
      const response = await this.promisify(userClient, 'getProfile', {
        username
      }, this.createMetadata());
      console.log(`✅ Profile retrieved: ${response.profile.username} (following: ${response.profile.following})`);
      return response;
    } catch (error) {
      console.error(`❌ Get profile failed:`, error.message);
      throw error;
    }
  }

  // Article operations
  async createArticle(title, description, body, tagList = []) {
    console.log(`📄 Creating article: ${title}`);
    try {
      const response = await this.promisify(articleClient, 'createArticle', {
        title,
        description,
        body,
        tag_list: tagList
      }, this.createMetadata());
      console.log(`✅ Article created: ${response.article.slug}`);
      return response;
    } catch (error) {
      console.error(`❌ Create article failed:`, error.message);
      throw error;
    }
  }

  async getArticle(slug) {
    console.log(`📖 Getting article: ${slug}`);
    try {
      const response = await this.promisify(articleClient, 'getArticle', {
        slug
      }, this.createMetadata());
      console.log(`✅ Article retrieved: ${response.article.title} by ${response.article.author.username}`);
      return response;
    } catch (error) {
      console.error(`❌ Get article failed:`, error.message);
      throw error;
    }
  }

  async listArticles(options = {}) {
    console.log('📚 Listing articles');
    try {
      const response = await this.promisify(articleClient, 'listArticles', {
        tag: options.tag || '',
        author: options.author || '',
        favorited: options.favorited || '',
        limit: options.limit || 20,
        offset: options.offset || 0
      }, this.createMetadata());
      console.log(`✅ Found ${response.articles.length} articles (total: ${response.articles_count})`);
      return response;
    } catch (error) {
      console.error(`❌ List articles failed:`, error.message);
      throw error;
    }
  }

  async favoriteArticle(slug) {
    console.log(`❤️  Favoriting article: ${slug}`);
    try {
      const response = await this.promisify(articleClient, 'favoriteArticle', {
        slug
      }, this.createMetadata());
      console.log(`✅ Article favorited: ${response.article.favorites_count} favorites`);
      return response;
    } catch (error) {
      console.error(`❌ Favorite article failed:`, error.message);
      throw error;
    }
  }

  // Comment operations
  async addComment(slug, body) {
    console.log(`💬 Adding comment to: ${slug}`);
    try {
      const response = await this.promisify(commentClient, 'addComment', {
        slug,
        body
      }, this.createMetadata());
      console.log(`✅ Comment added by ${response.comment.author.username}`);
      return response;
    } catch (error) {
      console.error(`❌ Add comment failed:`, error.message);
      throw error;
    }
  }

  async getComments(slug) {
    console.log(`💭 Getting comments for: ${slug}`);
    try {
      const response = await this.promisify(commentClient, 'getComments', {
        slug
      }, this.createMetadata());
      console.log(`✅ Found ${response.comments.length} comments`);
      return response;
    } catch (error) {
      console.error(`❌ Get comments failed:`, error.message);
      throw error;
    }
  }

  // Tag operations
  async getTags() {
    console.log('🏷️  Getting tags');
    try {
      const response = await this.promisify(tagClient, 'getTags', {});
      console.log(`✅ Found ${response.tags.length} tags`);
      return response;
    } catch (error) {
      console.error(`❌ Get tags failed:`, error.message);
      throw error;
    }
  }
}

// Demo function
async function runDemo() {
  const client = new MediumGrpcClient();

  try {
    console.log('🚀 Starting Medium gRPC Client Demo\n');

    // 1. Try to register a new user, or login if exists
    try {
      await client.registerUser('testuser2', 'test2@example.com', 'password123');
    } catch (error) {
      if (error.message.includes('ALREADY_EXISTS')) {
        console.log('👤 User already exists, logging in instead...');
        await client.loginUser('test2@example.com', 'password123');
      } else {
        throw error;
      }
    }
    console.log();

    // 2. Get current user
    await client.getCurrentUser();
    console.log();

    // 3. Create an article
    const article = await client.createArticle(
      'Test Article',
      'This is a test article',
      'This is the body of the test article with some content.',
      ['test', 'demo', 'grpc']
    );
    console.log();

    // 4. Get the article
    await client.getArticle(article.article.slug);
    console.log();

    // 5. List articles
    await client.listArticles({ limit: 5 });
    console.log();

    // 6. Favorite the article
    await client.favoriteArticle(article.article.slug);
    console.log();

    // 7. Add a comment
    await client.addComment(article.article.slug, 'Great article! Thanks for sharing.');
    console.log();

    // 8. Get comments
    await client.getComments(article.article.slug);
    console.log();

    // 9. Get tags
    await client.getTags();
    console.log();

    // 10. Get profile
    await client.getProfile('testuser2');

    console.log('\n✅ Demo completed successfully!');

  } catch (error) {
    console.error('\n❌ Demo failed:', error.message);
    process.exit(1);
  }
}

// Run demo if called directly
if (require.main === module) {
  runDemo();
}

module.exports = MediumGrpcClient;
