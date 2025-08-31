const grpc = require('@grpc/grpc-js');
const database = require('../database');

class TagService {
  async getTags(call, callback) {
    try {
      const tags = await database.tags
        .find({})
        .sort({ count: -1 })
        .limit(20)
        .toArray();

      const tagNames = tags.map(tag => tag.name);

      callback(null, { tags: tagNames });
    } catch (error) {
      console.error('GetTags error:', error);
      callback({
        code: grpc.status.INTERNAL,
        message: 'Internal server error'
      });
    }
  }
}

module.exports = TagService;
