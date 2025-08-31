#!/bin/bash

# Medium Clone gRPC Server Test Suite

set -e

echo "🧪 Starting Medium Clone gRPC Test Suite..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Test results
TESTS_PASSED=0
TESTS_FAILED=0
TESTS_TOTAL=0

# Function to run a test
run_test() {
    local test_name="$1"
    local test_command="$2"
    
    echo -e "${YELLOW}Running test: $test_name${NC}"
    TESTS_TOTAL=$((TESTS_TOTAL + 1))
    
    if eval "$test_command"; then
        echo -e "${GREEN}✅ PASS: $test_name${NC}"
        TESTS_PASSED=$((TESTS_PASSED + 1))
    else
        echo -e "${RED}❌ FAIL: $test_name${NC}"
        TESTS_FAILED=$((TESTS_FAILED + 1))
    fi
    echo ""
}

# Function to check if server is running
check_server() {
    local max_attempts=30
    local attempt=1
    
    echo "🔍 Checking if gRPC server is running..."
    
    while [ $attempt -le $max_attempts ]; do
        if grpcurl -plaintext localhost:50051 list >/dev/null 2>&1; then
            echo "✅ gRPC server is responding"
            return 0
        fi
        
        echo "⏳ Attempt $attempt/$max_attempts - waiting for server..."
        sleep 1
        attempt=$((attempt + 1))
    done
    
    echo "❌ gRPC server is not responding after $max_attempts attempts"
    return 1
}

# Function to test proto compilation
test_proto_compilation() {
    echo "🔧 Testing proto syntax validation..."
    
    # Check if proto files exist
    if [ ! -f "proto/medium.proto" ]; then
        echo "❌ Proto file not found"
        return 1
    fi
    
    # Test proto syntax validation
    if protoc --descriptor_set_out=/dev/null proto/*.proto >/dev/null 2>&1; then
        echo "✅ Proto syntax validation successful"
        return 0
    else
        echo "❌ Proto syntax validation failed"
        return 1
    fi
}

# Function to test gRPC client
test_grpc_client() {
    echo "📞 Testing gRPC client..."
    
    # Create a simple test script
    cat > temp_client_test.js << 'EOF'
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');

const PROTO_PATH = path.join(__dirname, 'proto/medium.proto');
const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const protoDescriptor = grpc.loadPackageDefinition(packageDefinition);
const medium = protoDescriptor.medium;

const client = new medium.UserService('localhost:50051', grpc.credentials.createInsecure());

// Test connection
client.waitForReady(Date.now() + 5000, (error) => {
  if (error) {
    console.error('Connection failed:', error.message);
    process.exit(1);
  } else {
    console.log('Connection successful');
    process.exit(0);
  }
});
EOF

    if timeout 10s bun temp_client_test.js >/dev/null 2>&1; then
        rm -f temp_client_test.js
        echo "✅ gRPC client connection successful"
        return 0
    else
        rm -f temp_client_test.js
        echo "❌ gRPC client connection failed"
        return 1
    fi
}

# Function to test user registration and login
test_user_operations() {
    echo "👤 Testing user operations..."
    
    # Create test script for user operations
    cat > temp_user_test.js << 'EOF'
const MediumGrpcClient = require('./client/example.js');

async function testUserOps() {
  const client = new MediumGrpcClient();
  
  try {
    // Test registration
    const testEmail = `test${Date.now()}@example.com`;
    const testUsername = `testuser${Date.now()}`;
    
    await client.registerUser(testUsername, testEmail, 'password123');
    
    // Test get current user
    await client.getCurrentUser();
    
    // Test get profile
    await client.getProfile(testUsername);
    
    console.log('User operations test passed');
  } catch (error) {
    console.error('User operations test failed:', error.message);
    process.exit(1);
  }
}

testUserOps();
EOF

    if timeout 15s bun temp_user_test.js >/dev/null 2>&1; then
        rm -f temp_user_test.js
        echo "✅ User operations test successful"
        return 0
    else
        rm -f temp_user_test.js
        echo "❌ User operations test failed"
        return 1
    fi
}

# Function to test article operations
test_article_operations() {
    echo "📄 Testing article operations..."
    
    cat > temp_article_test.js << 'EOF'
const MediumGrpcClient = require('./client/example.js');

async function testArticleOps() {
  const client = new MediumGrpcClient();
  
  try {
    // Register user first
    const testEmail = `test${Date.now()}@example.com`;
    const testUsername = `testuser${Date.now()}`;
    
    await client.registerUser(testUsername, testEmail, 'password123');
    
    // Test create article
    const article = await client.createArticle(
      'Test Article',
      'Test Description',
      'Test Body Content',
      ['test', 'grpc']
    );
    
    // Test get article
    await client.getArticle(article.article.slug);
    
    // Test list articles
    await client.listArticles({ limit: 5 });
    
    console.log('Article operations test passed');
  } catch (error) {
    console.error('Article operations test failed:', error.message);
    process.exit(1);
  }
}

testArticleOps();
EOF

    if timeout 15s bun temp_article_test.js >/dev/null 2>&1; then
        rm -f temp_article_test.js
        echo "✅ Article operations test successful"
        return 0
    else
        rm -f temp_article_test.js
        echo "❌ Article operations test failed"
        return 1
    fi
}

# Function to test error handling
test_error_handling() {
    echo "🚨 Testing error handling..."
    
    cat > temp_error_test.js << 'EOF'
const MediumGrpcClient = require('./client/example.js');

async function testErrors() {
  const client = new MediumGrpcClient();
  
  try {
    // Test invalid login
    try {
      await client.loginUser('nonexistent@example.com', 'wrongpassword');
      console.error('Should have failed');
      process.exit(1);
    } catch (error) {
      // Expected error
    }
    
    // Test unauthorized access
    try {
      await client.getCurrentUser(); // No token set
      console.error('Should have failed');
      process.exit(1);
    } catch (error) {
      // Expected error
    }
    
    console.log('Error handling test passed');
  } catch (error) {
    console.error('Error handling test failed:', error.message);
    process.exit(1);
  }
}

testErrors();
EOF

    if timeout 10s bun temp_error_test.js >/dev/null 2>&1; then
        rm -f temp_error_test.js
        echo "✅ Error handling test successful"
        return 0
    else
        rm -f temp_error_test.js
        echo "❌ Error handling test failed"
        return 1
    fi
}

# Main test execution
main() {
    echo "🔄 Preparing test environment..."
    
    # Change to project directory
    cd "$(dirname "$0")/.."
    
    # Check dependencies
    if ! command -v bun &> /dev/null; then
        echo "❌ Bun is not installed"
        exit 1
    fi
    
    if ! command -v protoc &> /dev/null; then
        echo "❌ protoc is not installed"
        exit 1
    fi
    
    # Install dependencies if needed
    if [ ! -d "node_modules" ]; then
        echo "📦 Installing dependencies..."
        bun install
    fi
    
    # Run tests
    run_test "Proto Syntax Validation" "test_proto_compilation"
    
    # Check if server is running
    if check_server; then
        run_test "gRPC Client Connection" "test_grpc_client"
        run_test "User Operations" "test_user_operations"
        run_test "Article Operations" "test_article_operations"
        run_test "Error Handling" "test_error_handling"
    else
        echo "⚠️  Server not running - skipping integration tests"
        echo "   To run full tests, start the server with: ./scripts/run.sh"
    fi
    
    # Print results
    echo "📊 Test Results:"
    echo "   Total tests: $TESTS_TOTAL"
    echo "   Passed: $TESTS_PASSED"
    echo "   Failed: $TESTS_FAILED"
    
    if [ $TESTS_FAILED -eq 0 ]; then
        echo -e "${GREEN}🎉 All tests passed!${NC}"
        exit 0
    else
        echo -e "${RED}💥 Some tests failed!${NC}"
        exit 1
    fi
}

# Run main function
main
