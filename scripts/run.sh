#!/bin/bash

# Medium Clone gRPC Server Setup and Run Script

set -e

echo "🚀 Starting Medium Clone gRPC Server Setup..."

# Check if bun is installed
if ! command -v bun &> /dev/null; then
    echo "❌ Bun is not installed. Please install Bun first:"
    echo "   curl -fsSL https://bun.sh/install | bash"
    exit 1
fi

# Check if protoc is installed
if ! command -v protoc &> /dev/null; then
    echo "❌ protoc is not installed. Installing..."
    
    # Detect OS and install protoc
    if [[ "$OSTYPE" == "linux-gnu"* ]]; then
        # Linux
        echo "📦 Installing protoc on Linux..."
        sudo apt-get update
        sudo apt-get install -y protobuf-compiler
    elif [[ "$OSTYPE" == "darwin"* ]]; then
        # macOS
        echo "📦 Installing protoc on macOS..."
        if command -v brew &> /dev/null; then
            brew install protobuf
        else
            echo "❌ Homebrew not found. Please install protoc manually:"
            echo "   https://grpc.io/docs/protoc-installation/"
            exit 1
        fi
    else
        echo "❌ Unsupported OS. Please install protoc manually:"
        echo "   https://grpc.io/docs/protoc-installation/"
        exit 1
    fi
fi

echo "📦 Installing dependencies..."
bun install

echo "✅ Protocol buffers will be loaded dynamically using @grpc/proto-loader"
echo "   No pre-compilation needed - proto files are loaded at runtime"

echo "📋 Setting up environment..."
# Create .env file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file..."
    cat > .env << EOF
# MongoDB Configuration
MONGODB_URI=mongodb://localhost:27017
DB_NAME=medium_clone_grpc

# Server Configuration
PORT=50051
HOST=0.0.0.0

# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production

# Environment
NODE_ENV=development
EOF
    echo "✅ .env file created. Please review and update the configuration."
else
    echo "✅ .env file already exists."
fi

echo "🗄️  Starting MongoDB (if using Docker)..."
# Check if docker-compose.yml exists, if not create one
if [ ! -f docker-compose.yml ]; then
    echo "📝 Creating docker-compose.yml for MongoDB..."
    cat > docker-compose.yml << EOF
version: '3.8'

services:
  mongodb:
    image: mongo:6.0
    container_name: medium_clone_mongodb
    restart: unless-stopped
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_DATABASE: medium_clone_grpc
    volumes:
      - mongodb_data:/data/db
    networks:
      - medium_network

networks:
  medium_network:
    driver: bridge

volumes:
  mongodb_data:
EOF
    echo "✅ docker-compose.yml created."
fi

# Start MongoDB with Docker if docker is available
if command -v docker &> /dev/null && command -v docker-compose &> /dev/null; then
    echo "🐳 Starting MongoDB with Docker..."
    docker-compose up -d mongodb
    echo "⏳ Waiting for MongoDB to be ready..."
    sleep 5
else
    echo "⚠️  Docker not found. Please ensure MongoDB is running on localhost:27017"
    echo "   You can install MongoDB locally or use Docker:"
    echo "   https://docs.mongodb.com/manual/installation/"
fi

echo "✅ Setup complete!"
echo ""
echo "🚀 Starting gRPC server..."
echo "   Server will be available at: localhost:50051"
echo "   Press Ctrl+C to stop the server"
echo ""

# Load environment variables
if [ -f .env ]; then
    export $(cat .env | grep -v '^#' | xargs)
fi

# Start the server
bun src/server.js
