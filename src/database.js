const { MongoClient } = require('mongodb');

class Database {
  constructor() {
    this.client = null;
    this.db = null;
  }

  async connect() {
    try {
      const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017';
      this.client = new MongoClient(uri);
      await this.client.connect();
      this.db = this.client.db(process.env.DB_NAME || 'medium_clone_grpc');
      console.log('Connected to MongoDB');
    } catch (error) {
      console.error('Database connection error:', error);
      throw error;
    }
  }

  async disconnect() {
    if (this.client) {
      await this.client.close();
      console.log('Disconnected from MongoDB');
    }
  }

  getDb() {
    if (!this.db) {
      throw new Error('Database not connected');
    }
    return this.db;
  }

  // Collections
  get users() {
    return this.getDb().collection('users');
  }

  get articles() {
    return this.getDb().collection('articles');
  }

  get comments() {
    return this.getDb().collection('comments');
  }

  get follows() {
    return this.getDb().collection('follows');
  }

  get favorites() {
    return this.getDb().collection('favorites');
  }

  get tags() {
    return this.getDb().collection('tags');
  }
}

module.exports = new Database();
